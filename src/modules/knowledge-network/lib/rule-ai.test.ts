/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { expect, it } from "vitest";

import {
  applyRuleActionPlan,
  parseRuleAiDraft,
  planRuleActions,
  type RuleAiSchema,
  type RuleFormValues,
} from "./rule-ai";

const schema: RuleAiSchema = {
  objectTypes: [
    {
      value: "order",
      label: "Order",
      properties: [
        { name: "orderId", displayName: "Order number", type: "string" },
        { name: "amount", displayName: "Amount", type: "double" },
      ],
    },
    {
      value: "customer",
      label: "Customer",
      properties: [{ name: "customer_name", displayName: "Customer name", type: "string" }],
    },
  ],
  relations: [
    { id: "buyer", sourceObjectTypeId: "order", targetObjectTypeId: "customer", type: "direct" },
  ],
  actionTypes: [
    {
      value: "builtin:delete_instance:order",
      label: "Delete",
      objectTypeId: "order",
      parameters: ["orderId"],
      inputs: [{ name: "orderId", type: "string", required: true, primary_key: true }],
    },
  ],
  functions: [],
};

function response(field: string) {
  return {
    name: "Order alert",
    comment: "",
    branches: [100000, 50000, 10000].map((value) => ({
      objectTypeId: "order",
      condition: { object_type_id: "order", field, operation: ">=", value },
      action: {
        kind: "execute_operation",
        targetType: "action_type",
        actionTypeId: "builtin:delete_instance:order",
        parameters: [
          { name: "orderId", value: { kind: "instance_property", property: "orderId" } },
        ],
      },
    })),
  };
}

const t = (key: string) => key;

it("preserves tier order and maps subject fields to fixed inputs", () => {
  const { draft } = parseRuleAiDraft(response("amount"), schema, t);
  expect(draft.branches.map((branch) => branch.condition.value)).toEqual([100000, 50000, 10000]);
  expect(draft.branches[0].action).toEqual(response("amount").branches[0].action);
});

it("does not discard an invalid condition to make a rule applicable", () => {
  expect(() => parseRuleAiDraft(response("customer_name"), schema, t)).toThrow(
    "knowledgeNetwork.ruleAiUnknown",
  );
});

it("rejects aggregate expressions disguised as text constants", () => {
  const result = response("orderId");
  Object.assign(result.branches[0].condition, {
    operation: "==",
    value_from: "const",
    value: "SUM(LATEST(available_quantity, snapshot_time BY warehouse_id))",
  });
  expect(() => parseRuleAiDraft(result, schema, t)).toThrow("knowledgeNetwork.ruleAiConstantRequired");
});

const current: RuleFormValues = {
  name: "Orders",
  comment: "",
  branches: [
    {
      objectTypeId: "order",
      condition: { object_type_id: "order", field: "amount", operation: ">", value: 0 },
      action: { kind: "text", template: "Review {{orderId}}" },
    },
  ],
};

it("rejects a text substitute or an unavailable action", () => {
  const operation = {
    objectTypeId: "order",
    kind: "execute_operation",
    targetId: schema.actionTypes[0].value,
  };
  const plan = planRuleActions([operation], schema, current, t);
  expect(applyRuleActionPlan({ branches: current.branches }, plan, current)).toBeUndefined();
  for (const targetId of ["custom", "builtin:delete_instance:missing"]) {
    expect(() => planRuleActions([{ ...operation, targetId }], schema, current, t)).toThrow(
      "knowledgeNetwork.ruleAiActionMissing",
    );
  }
});

it("retains ordered actions, mappings and transition settings when editing conditions", () => {
  const { action, condition } = response("amount").branches[0];
  const first = {
    ...action,
    parameters: [{ name: "orderId", value: { kind: "const", value: "another" } }],
  };
  const branch = { objectTypeId: "order", condition, actions: [first, action], onlyOnEnter: true };
  const { draft } = parseRuleAiDraft(
    { name: "Review", comment: "", branches: [branch] },
    schema,
    t,
  );
  expect(draft.branches[0].additionalActions).toEqual([action]);
  const plan = planRuleActions([{ objectTypeId: "order", keepActionFrom: 1 }], schema, draft, t);
  const edited = applyRuleActionPlan(
    { branches: [{ objectTypeId: "order", condition }] },
    plan,
    draft,
  );
  expect(edited?.branches).toMatchObject([branch]);
});

it("rejects a missing step or an unknown target in a later action", () => {
  const row = response("amount").branches[0];
  const target = row.action.actionTypeId;
  const plan = planRuleActions(
    [{ objectTypeId: "order", targetIds: [target, target] }],
    schema,
    current,
    t,
  );
  expect(applyRuleActionPlan({ branches: [row] }, plan, current)).toBeUndefined();
  expect(() =>
    planRuleActions(
      [{ objectTypeId: "order", targetIds: [target, "missing"] }],
      schema,
      current,
      t,
    ),
  ).toThrow("knowledgeNetwork.ruleAiActionMissing");
});
