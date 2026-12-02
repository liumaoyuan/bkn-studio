/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { RuleCondition } from "@/modules/knowledge-network/types/rule";

export type RuleOperatorKind = "single" | "list" | "pair" | "none";

export type RuleOperatorDefinition = {
  value: string;
  labelKey: string;
  kind: RuleOperatorKind;
};

/** Operators supported by the backend condition engine. */
export const RULE_OPERATORS: RuleOperatorDefinition[] = [
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorEq", value: "==" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorNotEq", value: "!=" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorGt", value: ">" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorGte", value: ">=" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorLt", value: "<" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorLte", value: "<=" },
  { kind: "list", labelKey: "knowledgeNetwork.ruleOperatorIn", value: "in" },
  { kind: "list", labelKey: "knowledgeNetwork.ruleOperatorNotIn", value: "not_in" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorLike", value: "like" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorNotLike", value: "not_like" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorRegex", value: "regex" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorMatch", value: "match" },
  { kind: "single", labelKey: "knowledgeNetwork.ruleOperatorMatchPhrase", value: "match_phrase" },
  { kind: "pair", labelKey: "knowledgeNetwork.ruleOperatorBetween", value: "between" },
  { kind: "pair", labelKey: "knowledgeNetwork.ruleOperatorRange", value: "range" },
  { kind: "pair", labelKey: "knowledgeNetwork.ruleOperatorOutRange", value: "out_range" },
  { kind: "none", labelKey: "knowledgeNetwork.ruleOperatorExist", value: "exist" },
  { kind: "none", labelKey: "knowledgeNetwork.ruleOperatorNotExist", value: "not_exist" },
];

const NUMERIC_TYPES = new Set([
  "int",
  "integer",
  "long",
  "bigint",
  "float",
  "double",
  "decimal",
  "number",
]);

export function ruleOperatorDefinition(operation?: string) {
  return RULE_OPERATORS.find((item) => item.value === operation);
}

export function ruleOperatorKind(operation?: string): RuleOperatorKind {
  return ruleOperatorDefinition(operation)?.kind ?? "single";
}

export function isRuleLogicalOperation(operation?: string): operation is "and" | "or" {
  return operation === "and" || operation === "or";
}

export function isNumericRuleType(type?: string) {
  return type !== undefined && NUMERIC_TYPES.has(type.toLowerCase());
}

export function createRuleLeaf(): RuleCondition {
  return { field: undefined, operation: undefined, value: undefined, value_from: "const" };
}

export function createRuleGroup(operation: "and" | "or" = "and"): RuleCondition {
  return { operation, sub_conditions: [createRuleLeaf()] };
}

/** Normalizes an arbitrary condition into a root group for editing. */
export function normalizeRuleCondition(condition?: RuleCondition | null): RuleCondition {
  if (!condition) {
    return { operation: "and", sub_conditions: [] };
  }
  if (isRuleLogicalOperation(condition.operation)) {
    return {
      ...condition,
      sub_conditions: condition.sub_conditions ?? [],
    };
  }
  return { operation: "and", sub_conditions: [condition] };
}

/** Coerces a text input into the property's value type. */
export function coerceRuleConditionValue(type: string | undefined, raw: string) {
  if (isNumericRuleType(type)) {
    const numeric = Number(raw);
    return Number.isFinite(numeric) ? numeric : raw;
  }
  if (type === "boolean" || type === "bool") {
    return raw === "true";
  }
  return raw;
}

/** Drops incomplete leaves so an in-progress row does not fail serialization. */
export function isEmptyRuleCondition(condition?: RuleCondition | null): boolean {
  if (!condition) {
    return true;
  }
  if (isRuleLogicalOperation(condition.operation)) {
    return (condition.sub_conditions ?? []).every(isEmptyRuleCondition);
  }
  return !condition.field || !condition.operation;
}

/** Renders a condition tree as a compact technical expression. */
export function ruleConditionToText(condition?: RuleCondition | null): string {
  if (!condition) {
    return "";
  }
  if (isRuleLogicalOperation(condition.operation)) {
    const parts = (condition.sub_conditions ?? []).map(ruleConditionToText).filter(Boolean);
    if (parts.length === 0) {
      return "";
    }
    if (parts.length === 1) {
      return parts[0];
    }
    return `(${parts.join(condition.operation === "or" ? " OR " : " AND ")})`;
  }
  const kind = ruleOperatorKind(condition.operation);
  const value =
    kind === "none"
      ? ""
      : Array.isArray(condition.value)
        ? `[${condition.value.map((item) => String(item)).join(", ")}]`
        : String(condition.value ?? "");
  return [condition.field, condition.operation, value].filter(Boolean).join(" ");
}

/** Removes incomplete leaves/groups; returns undefined when nothing remains. */
export function pruneRuleCondition(condition?: RuleCondition | null): RuleCondition | undefined {
  if (!condition) {
    return undefined;
  }
  if (isRuleLogicalOperation(condition.operation)) {
    const subConditions = (condition.sub_conditions ?? [])
      .map(pruneRuleCondition)
      .filter((item): item is RuleCondition => Boolean(item));
    if (subConditions.length === 0) {
      return undefined;
    }
    return {
      operation: condition.operation === "or" ? "or" : "and",
      sub_conditions: subConditions,
    };
  }
  if (!condition.field || !condition.operation) {
    return undefined;
  }
  const kind = ruleOperatorKind(condition.operation);
  if (kind !== "none") {
    const value = condition.value;
    if (value === undefined || value === null || value === "") {
      return undefined;
    }
    if ((kind === "list" || kind === "pair") && Array.isArray(value)) {
      if (value.length === 0 || value.some((item) => item === "" || item === null)) {
        return undefined;
      }
    }
  }
  return {
    field: condition.field,
    operation: condition.operation,
    value_from: "const",
    ...(kind === "none" ? {} : { value: condition.value }),
  };
}
