/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  emptyRuleAction,
  isRuleActionValueEmpty,
  branchRelatedScopes,
  ruleActionSummary,
  ruleBranchActionKinds,
  ruleBranchSubjects,
  supportsRuleTransition,
  validateRuleBranches,
} from "@/modules/knowledge-network/lib/rule-action";
import type {
  RuleAction,
  RuleBranch,
  RuleBranchDraft,
  RuleCondition,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

const PROPERTIES: Record<string, RulePropertyOption[]> = {
  ot1: [
    { displayName: "ID", name: "id", primaryKey: true, type: "string" },
    { displayName: "Amount", name: "amount", type: "double" },
    { displayName: "Status", name: "status", type: "string" },
  ],
  ot2: [
    { displayName: "Invoice amount", name: "invoice_amount", type: "double" },
    { displayName: "Overdue", name: "overdue", type: "boolean" },
  ],
};

const t = (key: string) => key;

const context = {
  propertiesOf: (objectTypeId: string) => PROPERTIES[objectTypeId] ?? [],
  t,
};

function subjectLeaf(): RuleCondition {
  return { field: "amount", object_type_id: "ot1", operation: ">", value: 100 };
}

function relatedLeaf(): RuleCondition {
  return {
    field: "overdue",
    object_type_id: "ot2",
    operation: "==",
    relation_direction: "forward",
    relation_type_id: "rel1",
    value: true,
  };
}

function branch(action: RuleAction, condition: RuleCondition = root()): RuleBranch {
  return { action, condition, objectTypeId: "ot1" };
}

function root(...subs: RuleCondition[]): RuleCondition {
  return { operation: "and", sub_conditions: subs.length > 0 ? subs : [subjectLeaf()] };
}

describe("rule-action", () => {
  it("builds a blank update action and recognizes empty target-property values", () => {
    expect(emptyRuleAction("update_property")).toEqual({
      kind: "update_property",
      properties: [],
      updateTargetTypeId: "",
    });
    expect(isRuleActionValueEmpty({ kind: "target_property", property: " " })).toBe(true);
    expect(isRuleActionValueEmpty({ kind: "target_property", property: "status" })).toBe(false);
  });

  it("rejects a branch whose first condition is not a subject leaf", () => {
    const action: RuleAction = { kind: "text", template: "ok" };
    expect(
      validateRuleBranches(
        [branch(action, { operation: "and", sub_conditions: [relatedLeaf()] })],
        context,
      ),
    ).toBe("knowledgeNetwork.ruleBranchFirstConditionMustBeSubject");
  });

  it("rejects a branch subject that does not match the first condition", () => {
    const input = branch({ kind: "text", template: "ok" });
    input.objectTypeId = "ot2";
    expect(validateRuleBranches([input], context)).toBe(
      "knowledgeNetwork.ruleBranchSubjectMismatch",
    );
  });

  it("requires the full key and a non-key change, and rejects unknown inputs", () => {
    const schema = {
      value: "builtin:update_instance:ot1",
      label: "Update",
      objectTypeId: "ot1",
      inputs: [
        { name: "id", type: "string", primary_key: true, required: true },
        { name: "status", type: "string", required: false },
      ],
    };
    const action: RuleAction = {
      kind: "execute_operation",
      targetType: "action_type",
      actionTypeId: schema.value,
      parameters: [],
    };
    const validate = () =>
      validateRuleBranches([branch(action)], { ...context, actionTypes: [schema] });
    expect(validate()).toBe("knowledgeNetwork.fixedRequired");
    action.parameters.push({ name: "id", value: { kind: "instance_property", property: "id" } });
    expect(validate()).toBe("knowledgeNetwork.fixedUpdateRequired");
    action.parameters.push({ name: "status", value: { kind: "const", value: "reviewed" } });
    expect(validate()).toBeNull();
    action.parameters.push({ name: "unexpected", value: { kind: "const", value: "x" } });
    expect(validate()).toBe("knowledgeNetwork.fixedLegacy");
  });

  it("allows untested data properties and keeps each related source on its own branch path", () => {
    const condition = root(subjectLeaf(), root(relatedLeaf(), relatedLeaf()));
    const scope = {
      object_type_id: "ot2",
      relation_type_id: "rel1",
      relation_direction: "forward" as const,
    };
    expect([...branchRelatedScopes(condition).values()]).toEqual([scope]);
    const action: RuleAction = {
      kind: "execute_operation",
      targetType: "action_type",
      actionTypeId: "builtin:create_instance:ot1",
      parameters: [
        { name: "amount", value: { kind: "instance_property", property: "invoice_amount", scope } },
        { name: "status", value: { kind: "instance_property", property: "status" } },
      ],
    };
    expect(validateRuleBranches([branch(action, condition)], context)).toBeNull();
    expect(validateRuleBranches([branch(action, condition), branch(action)], context)).toBe(
      "knowledgeNetwork.fixedBranchFieldInvalid",
    );
    action.parameters[0].value = {
      kind: "instance_property",
      property: "invoice_amount",
      scope: { ...scope, relation_direction: "backward" },
    };
    expect(validateRuleBranches([branch(action, condition)], context)).toBe(
      "knowledgeNetwork.fixedBranchFieldInvalid",
    );
    action.parameters[0].value = { kind: "instance_property", property: "amount", scope };
    expect(validateRuleBranches([branch(action, condition)], context)).toBe(
      "knowledgeNetwork.ruleActionValuePropertyInvalid",
    );
    action.parameters[0].value = { kind: "instance_property", property: "invoice_amount" };
    expect(validateRuleBranches([branch(action, condition)], context)).toBe(
      "knowledgeNetwork.ruleActionValuePropertyInvalid",
    );
  });

  it("binds a direct relation to the subject and one matching related scope", () => {
    const relation = {
      id: "rel1",
      sourceObjectTypeId: "ot1",
      targetObjectTypeId: "ot2",
      type: "direct",
    };
    const action: RuleAction = {
      kind: "execute_operation",
      targetType: "action_type",
      actionTypeId: "builtin:create_relation_instance",
      parameters: [
        { name: "relation_type_id", value: { kind: "const", value: "rel1" } },
        {
          name: "source_instance",
          value: { kind: "branch_instance", scope: { object_type_id: "ot1" } },
        },
        {
          name: "target_instance",
          value: {
            kind: "branch_instance",
            scope: {
              object_type_id: "ot2",
              relation_type_id: "rel1",
              relation_direction: "forward",
            },
          },
        },
        { name: "write_side", value: { kind: "const", value: "source" } },
      ],
    };
    const validate = (condition: RuleCondition) =>
      validateRuleBranches([branch(action, condition)], { ...context, relations: [relation] });
    expect(validate(root(subjectLeaf(), relatedLeaf()))).toBeNull();
    expect(validate(root())).toBe("knowledgeNetwork.linkChooseInstance");
    action.parameters[2].value = { kind: "const", value: '{"invoice_id":"i1"}' };
    expect(validate(root())).toBeNull();
    relation.type = "indirect";
    expect(validate(root())).toBe("knowledgeNetwork.linkWriteSide");
    action.parameters.pop();
    expect(validate(root())).toBeNull();
    relation.type = "filtered_cross_join";
    expect(validate(root())).toBe("knowledgeNetwork.linkChooseRelation");
  });

  it("rejects direct functions and text actions", () => {
    expect(validateRuleBranches([branch({ kind: "text", template: "message" })], context)).toBe(
      "knowledgeNetwork.fixedLegacy",
    );
    expect(
      validateRuleBranches(
        [
          branch({
            kind: "execute_operation",
            targetType: "function",
            parameters: [],
            function: { boxId: "b", toolId: "t" },
          }),
        ],
        context,
      ),
    ).toBe("knowledgeNetwork.fixedLegacy");
  });

  it("summarizes an update action by its target object type", () => {
    expect(
      ruleActionSummary(
        {
          kind: "update_property",
          properties: [],
          updateTargetTypeId: "ot2",
        },
        t,
        { objectTypeName: (id) => (id === "ot2" ? "Invoice" : undefined) },
      ),
    ).toBe("knowledgeNetwork.ruleActionSummaryUpdateProperty");
  });
});

describe("ruleBranchSubjects", () => {
  it("derives distinct subjects from first leaves and falls back to the stored anchor", () => {
    const invoiceRoot: RuleCondition = {
      operation: "and",
      sub_conditions: [
        { field: "invoice_amount", object_type_id: "ot2", operation: ">", value: 0 },
      ],
    };
    const branches = [
      branch({ kind: "text", template: "ok" }),
      branch({ kind: "text", template: "ok" }, invoiceRoot),
      branch({ kind: "text", template: "ok" }),
    ];
    expect(ruleBranchSubjects(branches)).toEqual(["ot1", "ot2"]);

    expect(
      ruleBranchSubjects([
        {
          action: { kind: "text", template: "ok" },
          condition: { operation: "and", sub_conditions: [] },
          objectTypeId: "ot9",
        },
      ]),
    ).toEqual(["ot9"]);
  });
});

describe("ruleBranchActionKinds", () => {
  it("returns each kind once, in branch order", () => {
    const branches = [
      branch({ kind: "text", template: "ok" }),
      branch({ kind: "update_property", properties: [], updateTargetTypeId: "ot1" }),
      branch({ kind: "text", template: "still ok" }),
    ];
    expect(ruleBranchActionKinds(branches)).toEqual(["text", "update_property"]);
  });

  it("skips branches whose action is not configured yet", () => {
    const draftBranches: RuleBranchDraft[] = [{ condition: root(), objectTypeId: "ot1" }];
    expect(ruleBranchActionKinds(draftBranches)).toEqual([]);
  });

  it("returns nothing when the list payload omits branches", () => {
    expect(ruleBranchActionKinds(undefined)).toEqual([]);
    expect(ruleBranchActionKinds(null)).toEqual([]);
    expect(ruleBranchActionKinds([])).toEqual([]);
  });
});

describe("supportsRuleTransition", () => {
  it("accepts subject conditions and rejects related or unsupported leaves", () => {
    const status = { object_type_id: "ot1", field: "status", operation: "==", value: "pending" };
    expect(
      supportsRuleTransition({ operation: "and", sub_conditions: [subjectLeaf(), status] }),
    ).toBe(true);
    expect(
      supportsRuleTransition({ operation: "or", sub_conditions: [subjectLeaf(), relatedLeaf()] }),
    ).toBe(false);
    expect(supportsRuleTransition({ ...status, operation: "like" })).toBe(false);
  });
});
