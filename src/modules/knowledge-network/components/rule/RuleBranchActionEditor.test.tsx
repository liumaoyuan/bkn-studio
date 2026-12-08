/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Form } from "antd";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RuleBranchActionEditor } from "@/modules/knowledge-network/components/rule/RuleBranchActionEditor";
import type { RuleRelationScopeSource } from "@/modules/knowledge-network/lib/rule-condition";
import { validateRuleBranches } from "@/modules/knowledge-network/lib/rule-action";
import { getKnowledgeNetworkObjectTypeDetail } from "@/modules/knowledge-network/services/object-type.service";
import type { RuleBranch, RuleBranchDraft } from "@/modules/knowledge-network/types/rule";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/modules/execution-factory/services/tool.service", () => ({
  getToolDetail: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/action-type.service", () => ({
  getKnowledgeNetworkActionTypeDetail: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getKnowledgeNetworkObjectTypeDetail: vi.fn(() => Promise.resolve({ dataProperties: [] })),
}));

const PROPERTIES = [{ displayName: "金额", name: "amount", type: "double" }];
const OBJECT_TYPES = [
  { label: "订单", value: "object-order" },
  { label: "发票", value: "object-invoice" },
];
const CONDITION = { field: "amount", object_type_id: "object-order", operation: ">", value: 100 };
const RELATIONS: RuleRelationScopeSource[] = [
  {
    id: "rel-1",
    mappingMode: "direct",
    name: "hasInvoices",
    sourceObjectTypeId: "object-order",
    targetObjectTypeId: "object-invoice",
    type: "direct",
  },
];

function ControlledEditor({
  initial,
  onChange,
  propertiesByObjectType = { "object-order": PROPERTIES },
  relations = [],
}: {
  initial: RuleBranchDraft[];
  onChange: (value: RuleBranchDraft[]) => void;
  propertiesByObjectType?: Record<string, typeof PROPERTIES>;
  relations?: RuleRelationScopeSource[];
}) {
  const [value, setValue] = useState(initial);
  return (
    <RuleBranchActionEditor
      actionTypes={[]}
      functions={[]}
      networkId="kn-1"
      objectTypes={OBJECT_TYPES}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      propertiesByObjectType={propertiesByObjectType}
      relations={relations}
      value={value}
    />
  );
}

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

describe("RuleBranchActionEditor", () => {
  it("adds a branch with an empty condition and no action", () => {
    const onChange = vi.fn();
    render(<ControlledEditor initial={[]} onChange={onChange} />);

    fireEvent.click(screen.getByText("knowledgeNetwork.ruleBranchAdd"));

    const latest = onChange.mock.calls.at(-1)?.[0] as RuleBranchDraft[];
    expect(latest).toHaveLength(1);
    expect(latest[0].objectTypeId).toBe("");
    expect(latest[0].action).toBeUndefined();
  });

  it("asks the user to choose an action instead of defaulting to one", () => {
    render(
      <ControlledEditor
        initial={[
          { condition: { operation: "and", sub_conditions: [] }, objectTypeId: "object-order" },
        ]}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByText("knowledgeNetwork.ruleActionKindPlaceholder")).toBeTruthy();
    expect(screen.queryByText("knowledgeNetwork.ruleActionKindText")).toBeNull();
  });

  it("edits create-object properties in a dialog and requires primary keys", async () => {
    vi.mocked(getKnowledgeNetworkObjectTypeDetail).mockResolvedValueOnce({
      dataProperties: [
        {
          displayKey: false,
          displayName: "单据号",
          incrementalKey: false,
          name: "id",
          primaryKey: true,
          type: "string",
        },
        {
          displayKey: false,
          displayName: "金额",
          incrementalKey: false,
          name: "amount",
          primaryKey: false,
          type: "double",
        },
      ],
    } as unknown as Awaited<ReturnType<typeof getKnowledgeNetworkObjectTypeDetail>>);
    const onChange = vi.fn();
    render(
      <ControlledEditor
        initial={[
          {
            action: { kind: "create_object", objectTypeId: "object-order", properties: [] },
            condition: CONDITION,
            objectTypeId: "object-order",
          },
        ]}
        onChange={onChange}
      />,
    );

    const editButton = screen.getByRole("button", {
      name: /ruleActionCreateObjectEditProperties/,
    });
    await waitFor(() => expect(editButton).toBeEnabled());
    fireEvent.click(editButton);

    // Only the primary key is required; the dialog names it.
    expect(screen.getByText("knowledgeNetwork.ruleActionCreateObjectRequired")).toBeTruthy();
    // Values are constants only; the property-reference toggle is gone.
    expect(screen.queryByText("knowledgeNetwork.ruleActionValueInstanceProperty")).toBeNull();

    // Confirming with the primary key empty refuses to close or emit.
    fireEvent.click(screen.getByText("common.confirm"));
    expect(screen.getByText("knowledgeNetwork.ruleActionCreateObjectRequiredMissing")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    // Fill the primary key: the confirmed action maps it and drops the untouched optional property.
    const [primaryKeyInput] = screen.getAllByPlaceholderText(
      "knowledgeNetwork.ruleActionValueConstPlaceholder",
    );
    if (!primaryKeyInput) {
      throw new Error("primary key input is missing");
    }
    fireEvent.change(primaryKeyInput, { target: { value: "SO-1" } });
    fireEvent.click(screen.getByText("common.confirm"));

    const latest = onChange.mock.calls.at(-1)?.[0] as RuleBranchDraft[];
    expect(latest[0]?.action).toEqual({
      kind: "create_object",
      objectTypeId: "object-order",
      properties: [{ property: "id", value: { kind: "const", value: "SO-1" } }],
    });
  });

  it("adds a condition to an existing branch", () => {
    const onChange = vi.fn();
    render(
      <ControlledEditor
        initial={[
          {
            action: { kind: "text", template: "风险" },
            condition: { operation: "and", sub_conditions: [] },
            objectTypeId: "object-order",
          },
        ]}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByText("knowledgeNetwork.ruleConditionAdd"));

    const latest = onChange.mock.calls.at(-1)?.[0] as RuleBranch[];
    expect(latest[0].condition.sub_conditions).toHaveLength(1);
    // New rows inherit the branch subject derived from the first leaf.
    expect(latest[0].condition.sub_conditions?.[0]?.object_type_id).toBe("object-order");
  });

  it("renders update property values as constant inputs only", () => {
    render(
      <ControlledEditor
        initial={[
          {
            action: {
              kind: "update_property",
              properties: [{ property: "amount", value: { kind: "const", value: "10" } }],
              updateTargetTypeId: "object-order",
            },
            condition: CONDITION,
            objectTypeId: "object-order",
          },
        ]}
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByText("knowledgeNetwork.ruleActionUpdatePropertiesLabel")).toBeNull();
    expect(screen.queryByText("knowledgeNetwork.ruleActionValueConst")).toBeNull();
    expect(screen.queryByText("knowledgeNetwork.ruleActionValueInstanceProperty")).toBeNull();
    expect(screen.getByDisplayValue("10")).toBeTruthy();
  });

  it("offers direct relations not used by the condition and labels class before relation", () => {
    render(
      <ControlledEditor
        initial={[
          {
            action: {
              kind: "update_property",
              properties: [{ property: "amount", value: { kind: "const", value: "10" } }],
              updateTargetRelationDirection: "forward",
              updateTargetRelationTypeId: "rel-1",
              updateTargetTypeId: "object-invoice",
            },
            condition: CONDITION,
            objectTypeId: "object-order",
          },
        ]}
        onChange={vi.fn()}
        relations={RELATIONS}
      />,
    );

    // The selected target proves the relation is offered even though the condition never uses it.
    const relation = screen.getByText(/hasInvoices/);
    expect(relation.textContent?.trim()).toBe("hasInvoices");
    expect(relation.parentElement?.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "发票 ← hasInvoices",
    );
  });

  it("keeps working inside a form item", () => {
    const onChange = vi.fn();
    render(
      <Form
        initialValues={{
          branches: [
            {
              action: { kind: "text", template: "" },
              condition: { operation: "and", sub_conditions: [] },
              objectTypeId: "object-order",
            },
          ],
        }}
        onValuesChange={onChange}
      >
        <Form.Item name="branches">
          <RuleBranchActionEditor
            actionTypes={[]}
            functions={[]}
            networkId="kn-1"
            objectTypes={OBJECT_TYPES}
            propertiesByObjectType={{ "object-order": PROPERTIES }}
          />
        </Form.Item>
      </Form>,
    );

    fireEvent.click(screen.getByText("knowledgeNetwork.ruleConditionAdd"));

    const latest = onChange.mock.calls.at(-1)?.[1] as { branches?: RuleBranch[] };
    expect(latest.branches?.[0].condition.sub_conditions).toHaveLength(1);
  });
});

describe("validateRuleBranches", () => {
  const t = (key: string) => key;
  const propertiesOf = () => PROPERTIES;

  it("requires at least one branch", () => {
    expect(validateRuleBranches([], { propertiesOf, t })).toBe(
      "knowledgeNetwork.ruleBranchesRequired",
    );
  });

  it("requires a condition and derives the branch subject from its first leaf", () => {
    const branch: RuleBranch = {
      action: { kind: "text", template: "风险" },
      condition: { operation: "and", sub_conditions: [] },
      objectTypeId: "",
    };
    expect(validateRuleBranches([branch], { propertiesOf, t })).toBe(
      "knowledgeNetwork.ruleConditionRootRequired",
    );

    // The first leaf must be a subject leaf.
    expect(
      validateRuleBranches(
        [
          {
            ...branch,
            condition: {
              operation: "and",
              sub_conditions: [
                {
                  field: "amount",
                  object_type_id: "object-invoice",
                  operation: ">",
                  relation_direction: "forward",
                  relation_type_id: "rel-1",
                  value: 100,
                },
              ],
            },
          },
        ],
        { propertiesOf, t },
      ),
    ).toBe("knowledgeNetwork.ruleBranchFirstConditionMustBeSubject");

    // The persisted branch subject must match the first leaf.
    expect(validateRuleBranches([{ ...branch, condition: CONDITION }], { propertiesOf, t })).toBe(
      "knowledgeNetwork.ruleBranchSubjectMismatch",
    );
  });

  it("rejects templates that reference unknown properties", () => {
    const branch: RuleBranch = {
      action: { kind: "text", template: "{{unknown}}" },
      condition: CONDITION,
      objectTypeId: "object-order",
    };
    expect(validateRuleBranches([branch], { propertiesOf, t })).toBe(
      "knowledgeNetwork.ruleActionTemplatePropertyInvalid",
    );
  });

  it("accepts a fully configured branch", () => {
    const branch: RuleBranch = {
      action: { kind: "text", template: "{{amount}}" },
      condition: CONDITION,
      objectTypeId: "object-order",
    };
    expect(validateRuleBranches([branch], { propertiesOf, t })).toBeNull();
  });
});
