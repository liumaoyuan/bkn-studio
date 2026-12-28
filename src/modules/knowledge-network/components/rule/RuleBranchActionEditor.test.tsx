/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { Form } from "antd";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RuleActionEditor } from "./RuleActionEditor";
import { RuleBranchActionEditor } from "@/modules/knowledge-network/components/rule/RuleBranchActionEditor";
import type { RuleRelationScopeSource } from "@/modules/knowledge-network/lib/rule-condition";
import { validateRuleBranches } from "@/modules/knowledge-network/lib/rule-action";
import type { RuleBranch, RuleBranchDraft } from "@/modules/knowledge-network/types/rule";

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: vi.fn() },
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
const ACTIONS = [
  {
    label: "Delete order",
    value: "builtin:delete_instance:object-order",
    objectTypeId: "object-order",
    inputs: [{ name: "id", type: "string", required: true, primary_key: true }],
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
      actionTypes={ACTIONS}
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

    expect(
      screen.getByText("knowledgeNetwork.ruleActionExecuteActionTypePlaceholder"),
    ).toBeTruthy();
    expect(screen.queryByText("knowledgeNetwork.ruleActionKindText")).toBeNull();
  });

  it("exposes the bound key and the permanent delete warning", () => {
    const onChange = vi.fn();
    render(
      <ControlledEditor
        onChange={onChange}
        initial={[
          {
            condition: CONDITION,
            objectTypeId: "object-order",
            action: {
              kind: "execute_operation",
              targetType: "action_type",
              actionTypeId: "builtin:delete_instance:object-order",
              parameters: [{ name: "id", value: { kind: "const", value: "o1" } }],
            },
          },
        ]}
      />,
    );
    expect(screen.getByText("knowledgeNetwork.fixedDeleteInfo")).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue("o1"), { target: { value: "o2" } });
    const lastChange = onChange.mock.calls.at(-1)?.[0] as
      Array<{ action: { parameters: unknown } }> | undefined;
    expect(lastChange?.[0].action.parameters).toEqual([
      { name: "id", value: { kind: "const", value: "o2" } },
    ]);
  });

  it("lists all subject properties for each input without exposing other loaded object types", async () => {
    const onChange = vi.fn();
    const update = {
      ...ACTIONS[0],
      value: "builtin:update_instance:object-order",
      inputs: [
        ...ACTIONS[0].inputs,
        { name: "amount", type: "number", required: false },
        { name: "status", type: "string", required: false },
      ],
    };
    const key = { name: "id", value: { kind: "instance_property" as const, property: "id" } };
    const status = { name: "status", value: { kind: "const" as const, value: "待审核" } };
    render(
      <RuleBranchActionEditor
        actionTypes={[update]}
        objectTypes={OBJECT_TYPES}
        propertiesByObjectType={{
          "object-order": [
            ...PROPERTIES,
            { displayName: "订单ID", name: "id", type: "string" },
            { displayName: "订单状态", name: "status", type: "string" },
            { displayName: "实付金额", name: "paid", type: "double" },
          ],
          "object-invoice": [{ displayName: "发票号", name: "number", type: "string" }],
        }}
        value={[{
          objectTypeId: "object-order",
          condition: CONDITION,
          action: {
            kind: "execute_operation",
            targetType: "action_type",
            actionTypeId: update.value,
            parameters: [key, status, { name: "amount", value: { kind: "instance_property", property: "" } }],
          },
        }]}
        onChange={onChange}
      />,
    );
    expect(screen.getByText("knowledgeNetwork.fixedSubjectKey")).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: /ruleActionValueInstanceProperty/ }));
    const paid = await screen.findByText("订单 · 实付金额 (paid)");
    expect(screen.getByText("订单 · 订单ID (id)")).toBeTruthy();
    expect(screen.getByText("订单 · 订单状态 (status)")).toBeTruthy();
    expect(screen.queryByText("发票 · 发票号 (number)")).toBeNull();
    fireEvent.click(paid);
    expect(onChange.mock.calls.at(-1)?.[0][0].action.parameters).toEqual([
      key,
      status,
      { name: "amount", value: { kind: "instance_property", property: "paid" } },
    ]);
  });

  it("keeps the exact relation when reading an untested property of a matching instance", async () => {
    const onChange = vi.fn();
    const scope = {
      object_type_id: "object-invoice",
      relation_type_id: "original",
      relation_direction: "forward" as const,
    };
    const related = { ...scope, field: "status", operation: "==", value: "已开票" };
    render(
      <ControlledEditor
        propertiesByObjectType={{
          "object-order": PROPERTIES,
          "object-invoice": [
            { displayName: "状态", name: "status", type: "string" },
            { displayName: "订单ID", name: "order_id", type: "string" },
          ],
        }}
        relations={["original", "replacement"].map((id) => ({
          id,
          name: id,
          sourceObjectTypeId: "object-order",
          targetObjectTypeId: "object-invoice",
          type: "direct",
        }))}
        initial={[{
          objectTypeId: "object-order",
          condition: { operation: "and", sub_conditions: [CONDITION, related] },
          action: {
            kind: "execute_operation",
            targetType: "action_type",
            actionTypeId: ACTIONS[0].value,
            parameters: [{ name: "id", value: { kind: "instance_property", property: "" } }],
          },
        }]}
        onChange={onChange}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("combobox", { name: /ruleActionValueInstanceProperty/ }));
    const option = await screen.findByText("original → 发票 · 订单ID (order_id)");
    expect(screen.queryByText("replacement → 发票 · 订单ID (order_id)")).toBeNull();
    fireEvent.click(option);
    expect(onChange.mock.calls.at(-1)?.[0][0].action.parameters).toEqual([
      { name: "id", value: { kind: "instance_property", property: "order_id", scope } },
    ]);
  });

  it("selects multiple parameters without losing existing values or required keys", async () => {
    const onChange = vi.fn();
    const update = {
      ...ACTIONS[0],
      value: "builtin:update_instance:object-order",
      label: "Update",
      inputs: [
        ...ACTIONS[0].inputs,
        { name: "amount", type: "number", required: false },
        { name: "status", type: "string", required: false },
      ],
    };
    const initial: RuleBranch["action"] = {
      kind: "execute_operation",
      targetType: "action_type",
      actionTypeId: update.value,
      parameters: [{ name: "id", value: { kind: "const", value: "o1" } }],
    };
    function Editor() {
      const [action, setAction] = useState<RuleBranch["action"]>(initial);
      return (
        <RuleActionEditor
          actionTypes={[update]}
          objectTypes={OBJECT_TYPES}
          subjectId="object-order"
          branchProperties={[]}
          value={action}
          onChange={(next) => {
            setAction(next);
            onChange(next);
          }}
        />
      );
    }
    render(<Editor />);
    fireEvent.mouseDown(
      screen.getByRole("combobox", { name: "knowledgeNetwork.ruleActionParametersLabel" }),
    );
    fireEvent.click(await screen.findByText("amount (amount)"));
    fireEvent.click(await screen.findByText("status (status)"));
    const lastAction = onChange.mock.calls.at(-1)?.[0] as { parameters: unknown } | undefined;
    expect(lastAction?.parameters).toEqual([
      { name: "id", value: { kind: "const", value: "o1" } },
      { name: "amount", value: { kind: "const", value: "" } },
      { name: "status", value: { kind: "const", value: "" } },
    ]);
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
            actionTypes={ACTIONS}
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

  it("requires legacy templates to be remapped", () => {
    const branch: RuleBranch = {
      action: { kind: "text", template: "{{unknown}}" },
      condition: CONDITION,
      objectTypeId: "object-order",
    };
    expect(validateRuleBranches([branch], { propertiesOf, t })).toBe(
      "knowledgeNetwork.fixedLegacy",
    );
  });

  it("accepts a fully configured branch", () => {
    const branch: RuleBranch = {
      action: {
        kind: "execute_operation",
        targetType: "action_type",
        actionTypeId: ACTIONS[0].value,
        parameters: [{ name: "id", value: { kind: "const", value: "o1" } }],
      },
      condition: CONDITION,
      objectTypeId: "object-order",
    };
    expect(validateRuleBranches([branch], { propertiesOf, t })).toBeNull();
  });
});
