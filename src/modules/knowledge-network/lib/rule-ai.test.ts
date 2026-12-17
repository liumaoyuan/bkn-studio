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
  actionTypes: [],
  functions: [],
};

function response(field: string) {
  return {
    name: "Order alert",
    comment: "",
    branches: [100000, 50000, 10000].map((value) => ({
      objectTypeId: "order",
      condition: { object_type_id: "order", field, operation: ">=", value },
      action: { kind: "text", template: "{{Order number}} / {{customer_name}} / {{amount}}" },
    })),
  };
}

const t = (key: string) => key;

it("keeps tier order and flags related properties that cannot be used in subject messages", () => {
  const { draft, issues } = parseRuleAiDraft(response("amount"), schema, t);
  expect(draft.branches.map((branch) => branch.condition.value)).toEqual([100000, 50000, 10000]);
  expect(issues.map((item) => item.branch)).toEqual([1, 2, 3]);
  expect(issues[0].missing).toEqual(["customer_name"]);
  expect(draft.branches[0].action).toEqual({
    kind: "text",
    template: "{{orderId}} / knowledgeNetwork.ruleAiUnavailableValue / {{amount}}",
  });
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

it("matches each branch to the chosen action and rejects a text substitute for a function", () => {
  const catalog = {
    ...schema,
    functions: [{ boxId: "mail", toolId: "send", label: "Send", toolName: "Send" }],
  };
  const plan = planRuleActions(
    [
      { objectTypeId: "order", kind: "create_object", targetId: "customer" },
      { objectTypeId: "order", kind: "execute_operation", targetId: "send", boxId: "mail" },
      { objectTypeId: "order", kind: "update_property", targetId: "order" },
      { objectTypeId: "order", keepActionFrom: 1 },
    ],
    catalog,
    current,
    t,
  );
  const branches = [
    { kind: "create_object", objectTypeId: "customer" },
    {
      kind: "execute_operation",
      targetType: "function",
      function: { boxId: "mail", toolId: "send" },
    },
    { kind: "update_property", updateTargetTypeId: "order" },
    { kind: "text", template: "Unrequested edit" },
  ].map((action) => ({ objectTypeId: "order", action }));
  expect(applyRuleActionPlan({ branches }, plan, current)?.branches).toEqual([
    ...branches.slice(0, 3),
    { objectTypeId: "order", action: current.branches[0].action },
  ]);
  branches[1] = branches[3];
  expect(applyRuleActionPlan({ branches }, plan, current)).toBeUndefined();
});

it("only accepts operations available in this network", () => {
  const operation = { objectTypeId: "order", kind: "execute_operation", targetId: "review" };
  expect(() => planRuleActions([operation], schema, current, t)).toThrow(
    "knowledgeNetwork.ruleAiActionMissing",
  );
  const catalog = { ...schema, actionTypes: [{ label: "Review", value: "review" }] };
  expect(planRuleActions([operation], catalog, current, t)[0]).toMatchObject(operation);
});
