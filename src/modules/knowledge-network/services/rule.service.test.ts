/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const getMock = vi.hoisted(() => vi.fn());
const postMock = vi.hoisted(() => vi.fn());
const putMock = vi.hoisted(() => vi.fn());
const deleteMock = vi.hoisted(() => vi.fn());

vi.mock("@/framework/request/http", () => ({
  http: { get: getMock, post: postMock, put: putMock, delete: deleteMock },
}));

describe("rule.service · skipErrorToast forwarding", () => {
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

  it("sends a single-instance test and forwards skipErrorToast", async () => {
    const { testKnowledgeNetworkRule } =
      await import("@/modules/knowledge-network/services/rule.service");

    await testKnowledgeNetworkRule(
      "kn-1",
      "rule-1",
      { includeSource: true, primaryKeyValues: { order_id: "o-1" }, traceLimit: 5 },
      { skipErrorToast: true },
    );

    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules/rule-1/test",
      {
        branch: undefined,
        filter: undefined,
        include_source: true,
        limit: undefined,
        primary_key_values: { order_id: "o-1" },
        trace_limit: 5,
      },
      { skipErrorToast: true },
    );
  });

  it("sends a batch test with filter and limit", async () => {
    const { testKnowledgeNetworkRule } =
      await import("@/modules/knowledge-network/services/rule.service");
    const filter = { field: "amount", operation: ">", value: 1000, value_from: "const" as const };

    await testKnowledgeNetworkRule("kn-1", "rule-1", { filter, limit: 50 });

    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules/rule-1/test",
      {
        branch: undefined,
        filter,
        include_source: undefined,
        limit: 50,
        primary_key_values: undefined,
        trace_limit: undefined,
      },
      { skipErrorToast: undefined },
    );
  });

  it("forwards skipErrorToast to the create and update request configs", async () => {
    const { createKnowledgeNetworkRules, updateKnowledgeNetworkRule } =
      await import("@/modules/knowledge-network/services/rule.service");
    const payload = {
      branches: [],
      comment: "",
      condition: undefined,
      conclusionType: "enum" as const,
      defaultResult: "",
      enumOptions: [],
      level: "medium" as const,
      messageTemplate: "",
      name: "规则",
      objectTypeId: "object-1",
      riskTypeId: "",
      status: "enabled" as const,
      tags: [],
      titleTemplate: "",
      triggerCondition: "",
    };

    postMock.mockResolvedValue({ data: [] });
    await createKnowledgeNetworkRules("kn-1", [payload], { skipErrorToast: true });
    await updateKnowledgeNetworkRule("kn-1", "rule-1", payload, { skipErrorToast: true });

    expect(postMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules",
      { entries: [expect.anything()] },
      { skipErrorToast: true },
    );
    expect(putMock).toHaveBeenCalledWith(
      "/bkn-backend/v1/knowledge-networks/kn-1/rules/rule-1",
      expect.anything(),
      { skipErrorToast: true },
    );
  });
});
