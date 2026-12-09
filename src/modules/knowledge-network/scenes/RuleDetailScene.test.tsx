/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RuleDetailScene } from "@/modules/knowledge-network/scenes/RuleDetailScene";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/framework/request/error-message", () => ({
  extractRequestErrorMessage: () => "request failed",
}));

vi.mock(
  "@/modules/knowledge-network/components/shared/KnowledgeNetworkResourceConfigShell",
  () => ({
    KnowledgeNetworkResourceConfigShell: ({
      actions,
      children,
    }: {
      actions?: ReactNode;
      children: ReactNode;
    }) => (
      <div>
        {actions}
        {children}
      </div>
    ),
  }),
);

vi.mock("@/modules/knowledge-network/components/rule/RuleRunModal", () => ({
  RuleRunModal: () => null,
}));

const RULE: KnowledgeNetworkRule = vi.hoisted(() => ({
  branch: "main",
  branches: [
    {
      action: {
        kind: "update_property",
        properties: [
          { property: "status", value: { kind: "target_property", property: "status" } },
        ],
        updateTargetRelationDirection: "forward",
        updateTargetRelationTypeId: "rel-1",
        updateTargetTypeId: "ot2",
      },
      condition: {
        operation: "and",
        sub_conditions: [
          { field: "amount", object_type_id: "ot1", operation: ">", value: 100 },
          {
            field: "invoice_amount",
            object_type_id: "ot2",
            operation: "==",
            relation_direction: "forward",
            relation_type_id: "rel-1",
            value: 100,
          },
        ],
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

vi.mock("@/modules/knowledge-network/services/rule.service", () => ({
  getKnowledgeNetworkRule: vi.fn(() => Promise.resolve(RULE)),
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getKnowledgeNetworkObjectType: vi.fn((_networkId: string, objectTypeId: string) =>
    Promise.resolve({ name: objectTypeId === "ot1" ? "Order" : "Invoice" }),
  ),
}));

vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  listKnowledgeNetworkRelationTypes: vi.fn(() =>
    Promise.resolve([{ id: "rel-1", name: "hasInvoices" }]),
  ),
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

describe("RuleDetailScene", () => {
  it("renders relation-qualified conditions and both run entries", async () => {
    render(
      <MemoryRouter initialEntries={["/knowledge-network/workspace/kn-1/rules/rule-1/detail"]}>
        <Routes>
          <Route
            element={<RuleDetailScene />}
            path="/knowledge-network/workspace/:networkId/rules/:ruleId/detail"
          />
        </Routes>
      </MemoryRouter>,
    );

    expect((await screen.findAllByText(/Order/)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/hasInvoices\.invoice_amount == 100/)).toBeTruthy();
    expect(screen.getByText(/knowledgeNetwork\.ruleBranchSubjectLabel/)).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.ruleActionSummaryUpdateProperty")).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.ruleRunTrialAction")).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.ruleRunExecuteAction")).toBeTruthy();
  });
});
