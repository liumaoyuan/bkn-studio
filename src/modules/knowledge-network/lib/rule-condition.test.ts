/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  coerceRuleConditionValue,
  isEmptyRuleCondition,
  normalizeRuleCondition,
  pruneRuleCondition,
  ruleConditionToText,
  ruleOperatorKind,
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
        sub_conditions: [{ field: "amount", operation: ">" }],
      }),
    ).toBe(false);
  });

  it("prunes incomplete leaves and keeps complete groups", () => {
    const condition: RuleCondition = {
      operation: "or",
      sub_conditions: [
        { field: "amount", operation: ">" },
        { field: "status", operation: "==", value: "paid" },
        { field: "missing-value", operation: ">" },
        { field: "", operation: "exist" },
        {
          operation: "and",
          sub_conditions: [{ field: "type", operation: "in", value: ["a", "b"] }],
        },
        { operation: "and", sub_conditions: [] },
      ],
    };

    const pruned = pruneRuleCondition(condition);
    expect(pruned).toEqual({
      operation: "or",
      sub_conditions: [
        { field: "status", operation: "==", value_from: "const", value: "paid" },
        {
          operation: "and",
          sub_conditions: [
            { field: "type", operation: "in", value_from: "const", value: ["a", "b"] },
          ],
        },
      ],
    });
    expect(pruneRuleCondition({ operation: "and", sub_conditions: [] })).toBeUndefined();
  });

  it("renders a readable expression", () => {
    expect(
      ruleConditionToText({
        operation: "and",
        sub_conditions: [
          { field: "amount", operation: ">" },
          { field: "status", operation: "==", value: "paid" },
        ],
      }),
    ).toBe("(amount > AND status == paid)");
    expect(ruleConditionToText(undefined)).toBe("");
  });
});
