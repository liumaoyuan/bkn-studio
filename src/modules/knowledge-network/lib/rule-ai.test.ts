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
  actionTypes: [{
    value: "builtin:delete_instance:order", label: "Delete", objectTypeId: "order",
    parameters: ["orderId"], inputs: [{ name: "orderId", type: "string", required: true, primary_key: true }],
  }],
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
        kind: "execute_operation", targetType: "action_type", actionTypeId: "builtin:delete_instance:order",
        parameters: [{ name: "orderId", value: { kind: "instance_property", property: "orderId" } }],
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
  const operation = { objectTypeId: "order", kind: "execute_operation", targetId: schema.actionTypes[0].value };
  const plan = planRuleActions([operation], schema, current, t);
  expect(applyRuleActionPlan({ branches: current.branches }, plan, current)).toBeUndefined();
  for (const targetId of ["custom", "builtin:delete_instance:missing"]) {
    expect(() => planRuleActions([{ ...operation, targetId }], schema, current, t))
      .toThrow("knowledgeNetwork.ruleAiActionMissing");
  }
});
