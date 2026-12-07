/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  buildRuleScopeOptions,
  coerceRuleConditionValue,
  collectRuleConditionObjectTypeIds,
  collectRuleConditionScopes,
  deriveRuleSubjectObjectTypeId,
  isEmptyRuleCondition,
  isDirectRuleRelation,
  normalizeRuleCondition,
  pruneRuleCondition,
  ruleConditionToText,
  ruleOperatorKind,
  ruleScopeKey,
  ruleScopeOptionText,
} from "@/modules/knowledge-network/lib/rule-condition";
import type { RuleCondition } from "@/modules/knowledge-network/types/rule";

describe("rule-condition", () => {
  it("resolves operator kinds", () => {
    expect(ruleOperatorKind(">")).toBe("single");
    expect(ruleOperatorKind("in")).toBe("list");
    expect(ruleOperatorKind("between")).toBe("pair");
    expect(ruleOperatorKind("exist")).toBe("none");
    expect(ruleOperatorKind(undefined)).toBe("single");
  });

  it("coerces numeric values for numeric property types", () => {
    expect(coerceRuleConditionValue("double", "1200")).toBe(1200);
    expect(coerceRuleConditionValue("int", "abc")).toBe("abc");
    expect(coerceRuleConditionValue("string", "1200")).toBe("1200");
    expect(coerceRuleConditionValue("boolean", "true")).toBe(true);
  });

  it("normalizes a leaf into a root group", () => {
    const normalized = normalizeRuleCondition({ field: "amount", operation: ">" });
    expect(normalized.operation).toBe("and");
    expect(normalized.sub_conditions).toHaveLength(1);
  });

  it("recognizes empty conditions", () => {
    expect(isEmptyRuleCondition(undefined)).toBe(true);
    expect(isEmptyRuleCondition({ operation: "and", sub_conditions: [] })).toBe(true);
    expect(
      isEmptyRuleCondition({
        operation: "and",
        sub_conditions: [{ object_type_id: "ot1", field: "amount", operation: ">" }],
      }),
    ).toBe(false);
    // A leaf without an object type is still incomplete.
    expect(isEmptyRuleCondition({ field: "amount", operation: ">" })).toBe(true);
  });

  it("prunes incomplete leaves and keeps the leaf scope", () => {
    const condition: RuleCondition = {
      operation: "or",
      sub_conditions: [
        { object_type_id: "ot1", field: "amount", operation: ">" },
        { object_type_id: "ot1", field: "status", operation: "==", value: "paid" },
        {
          object_type_id: "ot2",
          relation_type_id: "rel1",
          relation_direction: "backward",
          field: "overdue",
          operation: "==",
          value: true,
        },
        { field: "missing-type", operation: "==", value: "x" },
        { object_type_id: "ot1", field: "missing-value", operation: ">" },
        { object_type_id: "ot1", field: "", operation: "exist" },
        {
          operation: "and",
          sub_conditions: [{ object_type_id: "ot1", field: "type", operation: "in", value: ["a"] }],
        },
        { operation: "and", sub_conditions: [] },
      ],
    };

    expect(pruneRuleCondition(condition)).toEqual({
      operation: "or",
      sub_conditions: [
        {
          object_type_id: "ot1",
          field: "status",
          operation: "==",
          value_from: "const",
          value: "paid",
        },
        {
          object_type_id: "ot2",
          relation_type_id: "rel1",
          relation_direction: "backward",
          field: "overdue",
          operation: "==",
          value_from: "const",
          value: true,
        },
        {
          operation: "and",
          sub_conditions: [
            {
              object_type_id: "ot1",
              field: "type",
              operation: "in",
              value_from: "const",
              value: ["a"],
            },
          ],
        },
      ],
    });
    expect(pruneRuleCondition({ operation: "and", sub_conditions: [] })).toBeUndefined();
  });

  it("renders a readable expression with a relation label on associated leaves", () => {
    expect(
      ruleConditionToText({
        operation: "and",
        sub_conditions: [
          { object_type_id: "ot1", field: "amount", operation: ">" },
          { object_type_id: "ot1", field: "status", operation: "==", value: "paid" },
        ],
      }),
    ).toBe("(amount > AND status == paid)");
    expect(
      ruleConditionToText(
        {
          operation: "and",
          sub_conditions: [
            { object_type_id: "ot1", field: "amount", operation: ">" },
            {
              object_type_id: "ot2",
              relation_type_id: "rel1",
              relation_direction: "forward",
              field: "overdue",
              operation: "==",
              value: true,
            },
          ],
        },
        { relationName: (id) => (id === "rel1" ? "hasInvoice" : undefined) },
      ),
    ).toBe("(amount > AND hasInvoice.overdue == true)");
    expect(ruleConditionToText(undefined)).toBe("");
  });

  it("derives the branch subject from the first condition leaf only", () => {
    expect(
      deriveRuleSubjectObjectTypeId({
        operation: "and",
        sub_conditions: [
          { object_type_id: "ot1", field: "amount", operation: ">" },
          {
            object_type_id: "ot2",
            relation_type_id: "rel1",
            relation_direction: "forward",
            field: "overdue",
            operation: "==",
          },
        ],
      }),
    ).toBe("ot1");
    expect(
      deriveRuleSubjectObjectTypeId({
        operation: "and",
        sub_conditions: [
          {
            object_type_id: "ot2",
            relation_type_id: "rel1",
            relation_direction: "forward",
            field: "overdue",
            operation: "==",
          },
          { object_type_id: "ot1", field: "amount", operation: ">" },
        ],
      }),
    ).toBeUndefined();
    expect(deriveRuleSubjectObjectTypeId(undefined)).toBeUndefined();
  });

  it("collects distinct scopes and object types in first-appearance order", () => {
    const condition: RuleCondition = {
      operation: "or",
      sub_conditions: [
        { object_type_id: "ot1", field: "amount", operation: ">" },
        {
          object_type_id: "ot2",
          relation_type_id: "rel1",
          relation_direction: "forward",
          field: "overdue",
          operation: "==",
        },
        {
          object_type_id: "ot3",
          relation_type_id: "rel2",
          relation_direction: "backward",
          field: "active",
          operation: "==",
        },
        {
          object_type_id: "ot2",
          relation_type_id: "rel1",
          relation_direction: "forward",
          field: "paid",
          operation: "==",
        },
      ],
    };

    expect(collectRuleConditionScopes(condition)).toEqual([
      { key: "subject", objectTypeId: "ot1", isSubject: true },
      {
        key: "rel1:forward",
        objectTypeId: "ot2",
        relationTypeId: "rel1",
        relationDirection: "forward",
        isSubject: false,
      },
      {
        key: "rel2:backward",
        objectTypeId: "ot3",
        relationTypeId: "rel2",
        relationDirection: "backward",
        isSubject: false,
      },
    ]);
    expect(collectRuleConditionObjectTypeIds(condition)).toEqual(["ot1", "ot2", "ot3"]);
  });

  it("builds scope options from direct relations only, including both self directions", () => {
    // Records without a raw type fall back to mappingMode.
    expect(isDirectRuleRelation({ mappingMode: "direct" })).toBe(true);
    expect(isDirectRuleRelation({ mappingMode: "resource", type: "direct" })).toBe(true);
    expect(isDirectRuleRelation({ mappingMode: "direct", type: "filtered_cross_join" })).toBe(
      false,
    );

    const options = buildRuleScopeOptions("ot1", [
      {
        id: "rel-forward",
        sourceObjectTypeId: "ot1",
        targetObjectTypeId: "ot2",
        type: "direct",
      },
      {
        id: "rel-backward",
        sourceObjectTypeId: "ot3",
        targetObjectTypeId: "ot1",
        type: "direct",
      },
      {
        id: "rel-filtered",
        sourceObjectTypeId: "ot1",
        targetObjectTypeId: "ot4",
        type: "filtered_cross_join",
      },
      {
        id: "rel-self",
        sourceObjectTypeId: "ot1",
        targetObjectTypeId: "ot1",
        type: "direct",
      },
      {
        id: "rel-unrelated",
        sourceObjectTypeId: "ot5",
        targetObjectTypeId: "ot6",
        type: "direct",
      },
    ]);

    expect(options.map((option) => option.key)).toEqual([
      "subject",
      "rel-forward:forward",
      "rel-backward:backward",
      "rel-self:forward",
      "rel-self:backward",
    ]);
    expect(options.map((option) => option.objectTypeId)).toEqual([
      "ot1",
      "ot2",
      "ot3",
      "ot1",
      "ot1",
    ]);
    expect(ruleScopeKey("rel1", "backward")).toBe("rel1:backward");
    expect(ruleScopeKey()).toBe("subject");
  });

  it("formats scope labels with the class first and direction arrows", () => {
    expect(
      ruleScopeOptionText(
        { relationDirection: "forward", relationTypeId: "rel1" },
        { objectType: "Invoice" },
      ),
    ).toBe("Invoice ← rel1");
    expect(
      ruleScopeOptionText(
        { relationDirection: "backward", relationName: "hasInvoice", relationTypeId: "rel1" },
        { objectType: "Order" },
      ),
    ).toBe("Order → hasInvoice");
    expect(ruleScopeOptionText({ relationDirection: "forward" }, { objectType: "Order" })).toBe(
      "Order",
    );
  });
});
