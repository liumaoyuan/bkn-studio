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
  ruleActionSummary,
  ruleBranchActionKinds,
  ruleBranchSubjects,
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

  it("accepts an update target that the condition references", () => {
    const action: RuleAction = {
      kind: "update_property",
      properties: [{ property: "overdue", value: { kind: "const", value: false } }],
      updateTargetRelationDirection: "forward",
      updateTargetRelationTypeId: "rel1",
      updateTargetTypeId: "ot2",
    };
    expect(
      validateRuleBranches([branch(action, root(subjectLeaf(), relatedLeaf()))], context),
    ).toBe(null);
  });

  it("accepts an update target the condition does not reference", () => {
    const action: RuleAction = {
      kind: "update_property",
      properties: [{ property: "status", value: { kind: "const", value: "done" } }],
      updateTargetRelationDirection: "forward",
      updateTargetRelationTypeId: "rel2",
      updateTargetTypeId: "ot3",
    };
    const condition: RuleCondition = {
      operation: "or",
      sub_conditions: [
        subjectLeaf(),
        {
          field: "overdue",
          object_type_id: "ot2",
          operation: "==",
          relation_direction: "backward",
          relation_type_id: "rel1",
          value: true,
        },
      ],
    };
    expect(validateRuleBranches([branch(action, condition)], context)).toBeNull();
  });

  it("rejects primary key updates and unknown target properties", () => {
    const primaryKeyAction: RuleAction = {
      kind: "update_property",
      properties: [{ property: "id", value: { kind: "const", value: "x" } }],
      updateTargetTypeId: "ot1",
    };
    expect(validateRuleBranches([branch(primaryKeyAction)], context)).toBe(
      "knowledgeNetwork.ruleActionUpdatePrimaryKeyForbidden",
    );

    const unknownAction: RuleAction = {
      kind: "update_property",
      properties: [{ property: "unknown", value: { kind: "const", value: "x" } }],
      updateTargetTypeId: "ot1",
    };
    expect(validateRuleBranches([branch(unknownAction)], context)).toBe(
      "knowledgeNetwork.ruleActionUpdatePropertyInvalid",
    );
  });

  it("allows target_property only on update actions and checks the target object type", () => {
    const textWithTarget: RuleAction = {
      kind: "update_property",
      properties: [{ property: "status", value: { kind: "target_property", property: "status" } }],
      updateTargetTypeId: "ot1",
    };
    expect(validateRuleBranches([branch(textWithTarget)], context)).toBe(null);

    const invalidTarget: RuleAction = {
      kind: "update_property",
      properties: [
        { property: "status", value: { kind: "target_property", property: "invoice_amount" } },
      ],
      updateTargetTypeId: "ot1",
    };
    expect(validateRuleBranches([branch(invalidTarget)], context)).toBe(
      "knowledgeNetwork.ruleActionValuePropertyInvalid",
    );

    const createWithTarget: RuleAction = {
      kind: "create_object",
      objectTypeId: "ot2",
      properties: [
        { property: "overdue", value: { kind: "target_property", property: "overdue" } },
      ],
    };
    expect(validateRuleBranches([branch(createWithTarget)], context)).toBe(
      "knowledgeNetwork.ruleActionValueTargetPropertyForbidden",
    );
  });

  it("rejects an instance property that the subject does not have", () => {
    const action: RuleAction = {
      kind: "create_object",
      objectTypeId: "ot2",
      properties: [
        { property: "invoice_amount", value: { kind: "instance_property", property: "nope" } },
      ],
    };
    expect(validateRuleBranches([branch(action)], context)).toBe(
      "knowledgeNetwork.ruleActionValuePropertyInvalid",
    );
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
