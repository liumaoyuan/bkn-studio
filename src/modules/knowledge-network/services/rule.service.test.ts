/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  RuleInstanceIdentity,
  RuleMutationPayload,
} from "@/modules/knowledge-network/types/rule";

const getMock = vi.hoisted(() => vi.fn());
const postMock = vi.hoisted(() => vi.fn());
const putMock = vi.hoisted(() => vi.fn());
const deleteMock = vi.hoisted(() => vi.fn());

vi.mock("@/framework/request/http", () => ({
  http: { get: getMock, post: postMock, put: putMock, delete: deleteMock },
}));

describe("rule.service · request payloads", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_USE_MOCK", "false");
    getMock.mockReset();
    postMock.mockReset();
    putMock.mockReset();
    deleteMock.mockReset();
    getMock.mockResolvedValue({ data: {} });
    postMock.mockResolvedValue({ data: {} });
    putMock.mockResolvedValue({ data: {} });
    deleteMock.mockResolvedValue({ data: {} });
  });

  it("round-trips all actions and keeps their order through list and edit", async () => {
    const { listKnowledgeNetworkRules, updateKnowledgeNetworkRule } =
      await import("./rule.service");
    const actions = ["builtin:update_instance:order", "builtin:create_instance:alert"].map(
      (id) => ({
        kind: "execute_operation",
        target_type: "action_type",
        action_type_id: id,
        parameters: [{ name: "id", value: id.includes("create_instance")
          ? { kind: "auto_id" } : { kind: "instance_property", property: "id" } }],
      }),
    );
    const branch = {
      object_type_id: "order",
      condition: { field: "qty", operation: ">", value_from: "property",
        compare_property: { field: "available", aggregate: "sum",
          path: [{ object_type_id: "stock", relation_type_id: "stock_for", relation_direction: "backward" }] } },
      actions,
    };
    getMock.mockResolvedValueOnce({ data: { entries: [{ id: "r", branches: [branch] }] } });
    const { entries } = await listKnowledgeNetworkRules("kn");
    expect(entries[0].branches[0].additionalActions).toHaveLength(1);
    await updateKnowledgeNetworkRule("kn", "r", entries[0]);
    const [, payload] = putMock.mock.calls[0] as [
      string,
      { branches: Array<{ action?: unknown; actions?: unknown }> },
    ];
    const saved = payload.branches[0];
    expect(saved).not.toHaveProperty("action");
    expect(saved.actions).toMatchObject(actions);
    expect(saved).toMatchObject({ condition: branch.condition });
  });

  it("sends one instance and the target object type to run", async () => {
    const { runKnowledgeNetworkRule } =
      await import("@/modules/knowledge-network/services/rule.service");

    await runKnowledgeNetworkRule(
      "kn-1",
      "rule-1",
      {
        includeSource: true,
        instanceIdentities: [{ order_id: "o-1" }],
        objectTypeId: "object-1",
        traceLimit: 5,
      },
      { skipErrorToast: true },
    );

    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules/rule-1/run",
      {
        branch: undefined,
        include_source: true,
        instance_identities: [{ order_id: "o-1" }],
        object_type_id: "object-1",
        trace_limit: 5,
      },
      { skipErrorToast: true },
    );
  });

  it("treats a missing rule-list endpoint as empty during silent loading", async () => {
    getMock.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 404 },
    });
    const { listKnowledgeNetworkRules } =
      await import("@/modules/knowledge-network/services/rule.service");

    await expect(
      listKnowledgeNetworkRules("kn-1", { page: 1, pageSize: 1 }, { skipErrorToast: true }),
    ).resolves.toEqual({ entries: [], totalCount: 0 });
  });

  it("sends every listed instance to run", async () => {
    const { runKnowledgeNetworkRule } =
      await import("@/modules/knowledge-network/services/rule.service");
    const instanceIdentities: RuleInstanceIdentity[] = [
      { order_id: "o-1" },
      { line_no: 3, order_id: "o-2" },
    ];

    await runKnowledgeNetworkRule("kn-1", "rule-1", { instanceIdentities });

    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules/rule-1/run",
      {
        branch: undefined,
        include_source: undefined,
        instance_identities: instanceIdentities,
        object_type_id: undefined,
        trace_limit: undefined,
      },
      { skipErrorToast: undefined },
    );
  });

  it("forwards skipErrorToast to the create and update request configs", async () => {
    const { createKnowledgeNetworkRules, updateKnowledgeNetworkRule } =
      await import("@/modules/knowledge-network/services/rule.service");
    const payload: RuleMutationPayload = {
      branches: [
        {
          action: { kind: "text", template: "风险" },
          condition: { operation: "exist", field: "order_id" },
          objectTypeId: "object-1",
          onlyOnEnter: true,
        },
      ],
      comment: "",
      level: "medium",
      name: "规则",
      riskTypeId: "",
      status: "enabled",
      tags: [],
    };

    postMock.mockResolvedValue({ data: [] });
    await createKnowledgeNetworkRules("kn-1", [payload], { skipErrorToast: true });
    await updateKnowledgeNetworkRule("kn-1", "rule-1", payload, { skipErrorToast: true });

    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules",
      {
        entries: [
          expect.objectContaining({
            branches: [
              {
                action: { kind: "text", template: "风险" },
                condition: { operation: "exist", field: "order_id" },
                object_type_id: "object-1",
                only_on_enter: true,
              },
            ],
            conclusion_type: "action",
          }),
        ],
      },
      { skipErrorToast: true },
    );
    expect(putMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules/rule-1",
      expect.objectContaining({ conclusion_type: "action" }),
      { skipErrorToast: true },
    );
  });

  it("requests a one-time initial run and distinguishes zero queued from an older server", async () => {
    const { createRuleAndTriggerExisting } =
      await import("@/modules/knowledge-network/services/rule.service");
    const payload: RuleMutationPayload = {
      branches: [],
      comment: "",
      level: "medium",
      name: "Orders",
      riskTypeId: "",
      status: "enabled",
      tags: [],
    };
    postMock.mockResolvedValueOnce({ data: [{ id: "r", existing_queued: 0 }] });
    expect(await createRuleAndTriggerExisting("kn-1", payload)).toBe(0);
    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules",
      { entries: [expect.not.objectContaining({ trigger_existing: true })], trigger_existing: true },
      expect.objectContaining({ skipErrorToast: true }),
    );
    postMock.mockResolvedValueOnce({ data: [{ id: "r" }] });
    expect(await createRuleAndTriggerExisting("kn-1", payload)).toBeUndefined();
  });

  it("serializes update_property actions", async () => {
    const { createKnowledgeNetworkRules } =
      await import("@/modules/knowledge-network/services/rule.service");
    const payload: RuleMutationPayload = {
      branches: [
        {
          action: {
            kind: "update_property",
            properties: [
              { property: "status", value: { kind: "target_property", property: "status" } },
            ],
            updateTargetRelationDirection: "forward",
            updateTargetRelationTypeId: "rel-1",
            updateTargetTypeId: "object-2",
          },
          condition: {
            operation: "and",
            sub_conditions: [
              { field: "order_id", object_type_id: "object-1", operation: "exist" },
              {
                field: "status",
                object_type_id: "object-2",
                operation: "==",
                relation_direction: "forward",
                relation_type_id: "rel-1",
                value: "open",
              },
            ],
          },
          objectTypeId: "object-1",
        },
      ],
      comment: "",
      level: "medium",
      name: "规则",
      riskTypeId: "",
      status: "enabled",
      tags: [],
    };

    postMock.mockResolvedValue({ data: [] });
    await createKnowledgeNetworkRules("kn-1", [payload], { skipErrorToast: true });

    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules",
      {
        entries: [
          expect.objectContaining({
            branches: [
              expect.objectContaining({
                action: {
                  kind: "update_property",
                  properties: [
                    { property: "status", value: { kind: "target_property", property: "status" } },
                  ],
                  update_target_relation_direction: "forward",
                  update_target_relation_type_id: "rel-1",
                  update_target_type_id: "object-2",
                },
              }),
            ],
          }),
        ],
      },
      { skipErrorToast: true },
    );
  });

  it("posts instance identities to execute and maps per-item results", async () => {
    postMock.mockResolvedValue({
      data: {
        index_name: "idx",
        matched: 1,
        mode: "list",
        object_type_id: "object-1",
        results: [
          {
            action: {
              kind: "update_property",
              status: "succeeded",
              update_total: 1,
              updates: [
                {
                  instance_display: "o-1",
                  instance_id: "o-1",
                  object_type_id: "object-1",
                  primary_key_values: { order_id: "o-1" },
                  properties: [{ previous: 1500, property: "amount", value: 2000 }],
                  status: "succeeded",
                  target_kind: "subject",
                },
              ],
            },
            branch_index: 0,
            instance_display: "o-1",
            instance_id: "o-1",
            matched: true,
            object_type_id: "object-1",
          },
          {
            branch_index: -1,
            instance_display: "o-2",
            instance_id: "o-2",
            matched: false,
            object_type_id: "object-1",
          },
        ],
        rule_id: "rule-1",
        rule_version: 2,
        scanned: 2,
        succeeded: 1,
        unmatched: 1,
      },
    });
    const { executeKnowledgeNetworkRule } =
      await import("@/modules/knowledge-network/services/rule.service");

    const result = await executeKnowledgeNetworkRule(
      "kn-1",
      "rule-1",
      {
        instanceIdentities: [{ order_id: "o-1" }, { order_id: "o-2" }],
        objectTypeId: "object-1",
      },
      { skipErrorToast: true },
    );

    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules/rule-1/execute",
      {
        branch: undefined,
        instance_identities: [{ order_id: "o-1" }, { order_id: "o-2" }],
        object_type_id: "object-1",
      },
      { skipErrorToast: true },
    );
    expect(result.succeeded).toBe(1);
    expect(result.unmatched).toBe(1);
    expect(result.results[0]?.action?.status).toBe("succeeded");
    expect(result.results[0]?.action?.updates?.[0]?.properties[0]?.value).toBe(2000);
    expect(result.results[1]?.action).toBeUndefined();
  });

  it("reports an unknown action status as failed", async () => {
    postMock.mockResolvedValue({
      data: {
        results: [
          {
            action: { kind: "execute_operation", status: "mystery" },
            instance_id: "o-1",
            matched: true,
            object_type_id: "object-1",
          },
        ],
      },
    });
    const { executeKnowledgeNetworkRule } =
      await import("@/modules/knowledge-network/services/rule.service");

    const result = await executeKnowledgeNetworkRule("kn-1", "rule-1", {
      instanceIdentities: [{ order_id: "o-1" }],
    });

    expect(result.results[0]?.action?.status).toBe("failed");
  });
});
