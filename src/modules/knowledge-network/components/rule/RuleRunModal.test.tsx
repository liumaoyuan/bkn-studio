/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { RuleRunModal } from "@/modules/knowledge-network/components/rule/RuleRunModal";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const messageMock = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
const confirmMock = vi.hoisted(() => vi.fn());

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: messageMock, modal: { confirm: confirmMock } }),
}));

vi.mock("@/framework/request/error-message", () => ({
  extractRequestErrorMessage: () => "request failed",
}));

const runRuleMock = vi.hoisted(() => vi.fn());
const executeRuleMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/rule.service", () => ({
  executeKnowledgeNetworkRule: executeRuleMock,
  runKnowledgeNetworkRule: runRuleMock,
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getKnowledgeNetworkObjectType: vi.fn(() => Promise.resolve({ name: "Order" })),
  getKnowledgeNetworkObjectTypeDetail: vi.fn(() => Promise.resolve({ primaryKeys: ["order_id"] })),
  getObjectTypeSampleData: vi.fn(() =>
    Promise.resolve({
      columns: [{ dataIndex: "order_id", title: "order_id" }],
      rows: [{ order_id: "o-1" }],
    }),
  ),
}));

const RULE: KnowledgeNetworkRule = vi.hoisted(() => ({
  branch: "main",
  branches: [
    {
      action: { kind: "text", template: "risk" },
      condition: {
        operation: "and",
        sub_conditions: [{ field: "order_id", object_type_id: "ot1", operation: "exist" }],
      },
      objectTypeId: "ot1",
    },
  ],
  color: "",
  comment: "",
  conclusionType: "action",
  creatorName: "",
  icon: "",
  id: "rule-1",
  knId: "kn-1",
  level: "medium",
  name: "Rule",
  riskTypeId: "",
  ruleVersion: 1,
  status: "enabled",
  tags: [],
  updateTime: 0,
}));

const RUN_RESULT = {
  branchCounts: {},
  indexName: "idx",
  matched: 0,
  mode: "list",
  objectTypeId: "ot1",
  ruleId: "rule-1",
  ruleVersion: 1,
  scanned: 2,
  trace: [
    {
      branchIndex: -1,
      instanceDisplay: "o-1",
      instanceId: "o-1",
      matched: false,
      objectTypeId: "ot1",
    },
    {
      branchIndex: -1,
      instanceDisplay: "o-2",
      instanceId: "o-2",
      matched: false,
      objectTypeId: "ot1",
    },
  ],
  traceTotal: 2,
  traceTruncated: false,
  unmatched: 2,
};

const EXECUTE_RESULT = {
  accepted: 0,
  failed: 0,
  indexName: "idx",
  matched: 1,
  mode: "list",
  objectTypeId: "ot1",
  partial: 0,
  results: [
    {
      action: {
        kind: "update_property",
        status: "succeeded",
        updateTotal: 1,
        updates: [
          {
            instanceDisplay: "o-1",
            instanceId: "o-1",
            objectTypeId: "ot1",
            properties: [{ previous: 1, property: "amount", value: 2 }],
            status: "succeeded",
            targetKind: "subject",
          },
        ],
      },
      branchIndex: 0,
      instanceDisplay: "o-1",
      instanceId: "o-1",
      matched: true,
      objectTypeId: "ot1",
    },
  ],
  ruleId: "rule-1",
  ruleVersion: 1,
  scanned: 1,
  skipped: 0,
  succeeded: 1,
  unmatched: 0,
};

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      addEventListener: () => undefined,
      addListener: () => undefined,
      dispatchEvent: () => false,
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: () => undefined,
      removeListener: () => undefined,
    }),
    writable: true,
  });
});

beforeEach(() => {
  runRuleMock.mockReset();
  runRuleMock.mockResolvedValue(RUN_RESULT);
  executeRuleMock.mockReset();
  executeRuleMock.mockResolvedValue(EXECUTE_RESULT);
  confirmMock.mockReset();
  confirmMock.mockImplementation((config: { onOk?: () => Promise<void> }) => {
    void config.onOk?.();
  });
});

async function selectManualInstance() {
  await screen.findByText("o-1");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "o-1" } });
  fireEvent.click(screen.getByRole("button", { name: "knowledgeNetwork.ruleRunAddInstance" }));
  expect(await screen.findByText("order_id=o-1")).toBeTruthy();
}

describe("RuleRunModal", () => {
  it("trial runs the branch subject without triggers", async () => {
    render(
      <RuleRunModal mode="trial" networkId="kn-1" onClose={() => undefined} open rule={RULE} />,
    );

    await selectManualInstance();
    fireEvent.click(screen.getByRole("button", { name: "knowledgeNetwork.ruleRunSubmit" }));

    expect(await screen.findByText("o-2")).toBeTruthy();
    expect(runRuleMock).toHaveBeenCalledWith(
      "kn-1",
      "rule-1",
      expect.objectContaining({
        instanceIdentities: [{ order_id: "o-1" }],
        objectTypeId: "ot1",
      }),
      { skipErrorToast: true },
    );
    expect(executeRuleMock).not.toHaveBeenCalled();
    expect(screen.getAllByText("knowledgeNetwork.ruleRunUnmatched").length).toBeGreaterThan(1);
    expect(screen.queryByText("knowledgeNetwork.ruleRunNotTriggered")).toBeNull();
  });

  it("executes after confirmation and renders per-instance writes", async () => {
    render(
      <RuleRunModal mode="execute" networkId="kn-1" onClose={() => undefined} open rule={RULE} />,
    );

    await selectManualInstance();
    fireEvent.click(screen.getByRole("button", { name: "knowledgeNetwork.ruleRunExecuteAction" }));

    expect(confirmMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: "knowledgeNetwork.ruleExecuteConfirmTitle" }),
    );
    expect(executeRuleMock).toHaveBeenCalledWith(
      "kn-1",
      "rule-1",
      { instanceIdentities: [{ order_id: "o-1" }], objectTypeId: "ot1" },
      { skipErrorToast: true },
    );
    expect(runRuleMock).not.toHaveBeenCalled();
    expect(
      (await screen.findAllByText("knowledgeNetwork.ruleExecuteStatusSucceeded")).length,
    ).toBeGreaterThan(1);
  });

  it("asks for an object type when branches have several subjects", async () => {
    const multiSubjectRule: KnowledgeNetworkRule = {
      ...RULE,
      branches: [
        RULE.branches[0],
        {
          ...RULE.branches[0],
          objectTypeId: "ot2",
          condition: {
            operation: "and",
            sub_conditions: [{ field: "invoice_id", object_type_id: "ot2", operation: "exist" }],
          },
        },
      ],
    };

    render(
      <RuleRunModal
        mode="trial"
        networkId="kn-1"
        onClose={() => undefined}
        open
        rule={multiSubjectRule}
      />,
    );

    expect(await screen.findByText("knowledgeNetwork.ruleRunObjectTypeAmbiguous")).toBeTruthy();
  });
});
