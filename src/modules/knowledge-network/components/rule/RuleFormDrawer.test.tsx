/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RuleFormDrawer } from "@/modules/knowledge-network/components/rule/RuleFormDrawer";
import { updateKnowledgeNetworkRule } from "@/modules/knowledge-network/services/rule.service";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";

vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return {
    initReactI18next: { type: "3rdParty", init: vi.fn() },
    useTranslation: () => ({ t }),
  };
});

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: { error: vi.fn(), success: vi.fn() },
  }),
}));

vi.mock("@/framework/request/error-message", () => ({
  extractRequestErrorMessage: () => "request failed",
}));

vi.mock("@/modules/execution-factory/services/tool.service", () => ({
  getToolDetail: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/action-type.service", () => ({
  listFixedActionTypes: vi.fn(() =>
    Promise.resolve([
      {
        id: "builtin:delete_instance:ot1",
        object_type_id: "ot1",
        object_type_name: "Order",
        parameters: [{ name: "id", type: "string", required: true, primary_key: true }],
      },
    ]),
  ),
}));

vi.mock("@/modules/knowledge-network/services/capability-binding.service", () => ({
  listKnowledgeNetworkCapabilities: vi.fn(() => Promise.resolve({ entries: [] })),
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getKnowledgeNetworkObjectTypeDetail: vi.fn(() =>
    Promise.resolve({
      dataProperties: [{ displayName: "Amount", name: "amount", type: "double" }],
    }),
  ),
  listKnowledgeNetworkObjectTypes: vi.fn(() =>
    Promise.resolve([
      { id: "ot1", name: "Order" },
      { id: "ot2", name: "Invoice" },
    ]),
  ),
}));

vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  listKnowledgeNetworkRelationTypes: vi.fn(() =>
    Promise.resolve([
      {
        id: "rel-1",
        mappingMode: "direct",
        name: "hasInvoices",
        sourceObjectTypeId: "ot1",
        targetObjectTypeId: "ot2",
        type: "direct",
      },
    ]),
  ),
}));

vi.mock("@/modules/knowledge-network/services/rule.service", () => ({
  createKnowledgeNetworkRules: vi.fn(),
  updateKnowledgeNetworkRule: vi.fn(() => Promise.resolve(undefined)),
}));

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

const RULE: KnowledgeNetworkRule = {
  branch: "main",
  branches: [
    {
      action: {
        kind: "execute_operation",
        targetType: "action_type",
        actionTypeId: "builtin:delete_instance:ot1",
        parameters: [{ name: "id", value: { kind: "const", value: "order-1" } }],
      },
      condition: {
        operation: "and",
        sub_conditions: [{ field: "amount", object_type_id: "ot1", operation: ">", value: 100 }],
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
};

const RULE_WITH_RELATED_CONDITION: KnowledgeNetworkRule = {
  ...RULE,
  branches: [
    {
      ...RULE.branches[0],
      condition: {
        operation: "and",
        sub_conditions: [
          { field: "amount", object_type_id: "ot1", operation: ">", value: 100 },
          {
            field: "amount",
            object_type_id: "ot2",
            operation: ">",
            relation_direction: "forward",
            relation_type_id: "rel-1",
            value: 50,
          },
        ],
      },
    },
  ],
};

describe("RuleFormDrawer", () => {
  it("leaves existing instances unchecked and resets the choice on reopen", async () => {
    const props = { networkId: "kn-1", onClose: vi.fn(), onSaved: vi.fn() };
    const { rerender } = render(<RuleFormDrawer {...props} open />);
    const option = () =>
      screen.getByRole<HTMLInputElement>("checkbox", { name: "knowledgeNetwork.ruleTriggerExisting" });
    expect(option().checked).toBe(false);
    fireEvent.click(option());
    expect(option().checked).toBe(true);
    rerender(<RuleFormDrawer {...props} open={false} />);
    rerender(<RuleFormDrawer {...props} open />);
    await waitFor(() => expect(option().checked).toBe(false));
  });

  it("saves the branches without any trigger conditions", async () => {
    render(
      <RuleFormDrawer
        networkId="kn-1"
        onClose={() => undefined}
        onSaved={() => undefined}
        open
        rule={RULE}
      />,
    );

    expect(screen.queryByText("knowledgeNetwork.ruleTriggerConditionsLabel")).toBeNull();
    expect(screen.queryByText("knowledgeNetwork.ruleTriggerExisting")).toBeNull();

    await screen.findByText("knowledgeNetwork.fixedDeleteInfo");
    fireEvent.click(screen.getByText("common.save"));

    await waitFor(() => expect(updateKnowledgeNetworkRule).toHaveBeenCalled());
    const payload = vi.mocked(updateKnowledgeNetworkRule).mock.calls.at(-1)?.[2];
    expect(payload?.branches).toEqual(RULE.branches);
    expect(payload).not.toHaveProperty("triggerConditions");
  });

  it("offers direct relations as branch condition scopes", async () => {
    render(
      <RuleFormDrawer
        networkId="kn-1"
        onClose={() => undefined}
        onSaved={() => undefined}
        open
        rule={RULE_WITH_RELATED_CONDITION}
      />,
    );

    expect(await screen.findByText(/hasInvoices/)).toBeTruthy();
  });
});
