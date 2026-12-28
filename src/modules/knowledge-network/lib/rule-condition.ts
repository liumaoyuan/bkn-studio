/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  RuleCondition,
  RulePropertyOperand,
  RuleRelationDirection,
} from "@/modules/knowledge-network/types/rule";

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

/** The evaluation scope of one condition leaf: the branch subject or one directly related type. */
export type RuleConditionScope = {
  /** Stable identity inside one branch: `subject` or `<relationTypeId>:<direction>`. */
  key: string;
  objectTypeId: string;
  relationTypeId?: string;
  relationDirection?: RuleRelationDirection;
  isSubject: boolean;
};

/** Stable identity of a relation scope; matches the backend `RuleScope.Key()` format. */
export function ruleScopeKey(
  relationTypeId?: string,
  relationDirection?: RuleRelationDirection,
): string {
  const relation = relationTypeId?.trim();
  return relation ? `${relation}:${relationDirection ?? ""}` : "subject";
}

/**
 * The scope addressed by one leaf. Groups and incomplete leaves have no scope; an associated leaf
 * without a concrete direction is treated as incomplete rather than guessed.
 */
export function ruleConditionScope(
  condition?: RuleCondition | null,
): RuleConditionScope | undefined {
  if (!condition || isRuleLogicalOperation(condition.operation)) {
    return undefined;
  }
  const objectTypeId = condition.object_type_id?.trim();
  if (!objectTypeId) {
    return undefined;
  }
  const relationTypeId = condition.relation_type_id?.trim();
  if (!relationTypeId) {
    return { key: "subject", objectTypeId, isSubject: true };
  }
  if (condition.relation_direction !== "forward" && condition.relation_direction !== "backward") {
    return undefined;
  }
  return {
    key: ruleScopeKey(relationTypeId, condition.relation_direction),
    objectTypeId,
    relationTypeId,
    relationDirection: condition.relation_direction,
    isSubject: false,
  };
}

/** Flattens a condition tree into its leaf nodes, in depth-first order. */
export function collectRuleConditionLeaves(condition?: RuleCondition | null): RuleCondition[] {
  if (!condition) {
    return [];
  }
  if (isRuleLogicalOperation(condition.operation)) {
    return (condition.sub_conditions ?? []).flatMap((sub) => collectRuleConditionLeaves(sub));
  }
  return [condition];
}

/**
 * The branch subject is defined by the first condition leaf and must be a subject leaf. Returns
 * undefined when the first leaf is missing or associated, so callers can block save instead of
 * silently picking another object type.
 */
export function deriveRuleSubjectObjectTypeId(
  condition?: RuleCondition | null,
): string | undefined {
  const first = collectRuleConditionLeaves(condition)[0];
  const objectTypeId = first?.object_type_id?.trim();
  if (!objectTypeId || first?.relation_type_id?.trim()) {
    return undefined;
  }
  return objectTypeId;
}

/**
 * Object type IDs of the subject-scoped leaves. Every one of them must equal the branch subject
 * anchor; an associated leaf may point at another type but a subject leaf may not.
 */
export function collectRuleSubjectLeafObjectTypeIds(condition?: RuleCondition | null): string[] {
  const ids: string[] = [];
  for (const leaf of collectRuleConditionLeaves(condition)) {
    if (leaf.relation_type_id?.trim()) {
      continue;
    }
    const objectTypeId = leaf.object_type_id?.trim();
    if (objectTypeId) {
      ids.push(objectTypeId);
    }
  }
  return ids;
}

/** Distinct non-empty scopes used by the tree, in first-appearance order. */
export function collectRuleConditionScopes(condition?: RuleCondition | null): RuleConditionScope[] {
  const scopes: RuleConditionScope[] = [];
  const seen = new Set<string>();
  for (const leaf of collectRuleConditionLeaves(condition)) {
    const scope = ruleConditionScope(leaf);
    if (scope && !seen.has(scope.key)) {
      seen.add(scope.key);
      scopes.push(scope);
    }
  }
  return scopes;
}

/** Distinct object type IDs referenced by the tree, in first-appearance order. */
export function collectRuleConditionObjectTypeIds(condition?: RuleCondition | null): string[] {
  const ids: string[] = [];
  for (const scope of collectRuleConditionScopes(condition)) {
    if (!ids.includes(scope.objectTypeId)) {
      ids.push(scope.objectTypeId);
    }
  }
  for (const leaf of collectRuleConditionLeaves(condition)) {
    for (const hop of leaf.compare_property?.path ?? []) {
      if (!ids.includes(hop.object_type_id)) ids.push(hop.object_type_id);
    }
  }
  return ids;
}

/**
 * A relation type as much as the rule editor needs it. `type` is the backend relation type; when a
 * record predates that field, `mappingMode` is used as a fallback so a resource-mapped
 * `filtered_cross_join` is never offered as a rule scope.
 */
export type RuleRelationScopeSource = {
  id: string;
  name?: string;
  sourceObjectTypeId: string;
  targetObjectTypeId: string;
  type?: string;
  mappingMode?: string;
};

export type RuleScopeOption = {
  key: string;
  objectTypeId: string;
  relationTypeId?: string;
  relationDirection?: RuleRelationDirection;
  relationName?: string;
};

/** Only direct relations may join a rule condition to a related object type. */
export function isDirectRuleRelation(
  relation: Pick<RuleRelationScopeSource, "type" | "mappingMode">,
): boolean {
  if (relation.type) {
    return relation.type === "direct";
  }
  return relation.mappingMode === "direct";
}

/**
 * Scope options for a branch whose subject is `subjectObjectTypeId`: the subject itself plus one
 * entry per direct relation endpoint. A self-relation yields both the forward and the backward
 * scope because they join different instances.
 */
export function buildRuleScopeOptions(
  subjectObjectTypeId: string,
  relations: RuleRelationScopeSource[],
): RuleScopeOption[] {
  const options: RuleScopeOption[] = [
    { key: "subject", objectTypeId: subjectObjectTypeId, relationName: undefined },
  ];
  if (!subjectObjectTypeId) {
    return options;
  }
  const seen = new Set<string>(["subject"]);
  const add = (
    relation: RuleRelationScopeSource,
    direction: RuleRelationDirection,
    objectTypeId: string,
  ) => {
    const key = ruleScopeKey(relation.id, direction);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    options.push({
      key,
      objectTypeId,
      relationDirection: direction,
      relationName: relation.name,
      relationTypeId: relation.id,
    });
  };
  for (const relation of relations) {
    if (!isDirectRuleRelation(relation)) {
      continue;
    }
    if (relation.sourceObjectTypeId === subjectObjectTypeId) {
      add(relation, "forward", relation.targetObjectTypeId);
    }
    if (relation.targetObjectTypeId === subjectObjectTypeId) {
      add(relation, "backward", relation.sourceObjectTypeId);
    }
  }
  return options;
}

/**
 * Renders a scope label from already-localized labels with the class first: `←` marks a forward
 * relation (the subject is the source) and `→` a backward relation (the subject is the target).
 * The subject scope is shown as the class name alone.
 */
export function ruleScopeOptionText(
  option: Pick<RuleScopeOption, "relationTypeId" | "relationDirection" | "relationName">,
  labels: { objectType: string },
): string {
  if (!option.relationTypeId) {
    return labels.objectType;
  }
  const arrow = option.relationDirection === "backward" ? "→" : "←";
  return `${labels.objectType} ${arrow} ${option.relationName ?? option.relationTypeId}`;
}

export function createRuleLeaf(objectTypeId?: string): RuleCondition {
  return {
    object_type_id: objectTypeId,
    field: undefined,
    operation: undefined,
    value: undefined,
    value_from: "const",
  };
}

export function createRuleGroup(
  operation: "and" | "or" = "and",
  objectTypeId?: string,
): RuleCondition {
  return { operation, sub_conditions: [createRuleLeaf(objectTypeId)] };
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
  return !condition.object_type_id?.trim() || !condition.field || !condition.operation;
}

export type RuleConditionTextOptions = {
  /** Resolves a relation type ID to a display label; the ID is used when it is unknown. */
  relationName?: (relationTypeId: string) => string | undefined;
  objectName?: (objectTypeId: string) => string;
};

export function comparisonText(p: RulePropertyOperand, options: RuleConditionTextOptions = {}) {
  const path = (p.path ?? []).map((hop) =>
    options.objectName?.(hop.object_type_id) ?? options.relationName?.(hop.relation_type_id) ?? hop.object_type_id,
  );
  const field = [...path, p.field].join(" → ");
  const selected = p.latest_by ? `LATEST(${field}, ${p.latest_by} BY ${p.group_by?.join(", ")})` : field;
  return p.aggregate === "sum" ? `SUM(${selected})` : selected;
}

/**
 * Renders a condition tree as a compact technical expression. Associated leaves are prefixed with
 * their relation; subject leaves need no prefix because the branch subject is shown separately.
 */
export function ruleConditionToText(
  condition?: RuleCondition | null,
  options: RuleConditionTextOptions = {},
): string {
  if (!condition) {
    return "";
  }
  if (isRuleLogicalOperation(condition.operation)) {
    const parts = (condition.sub_conditions ?? [])
      .map((sub) => ruleConditionToText(sub, options))
      .filter(Boolean);
    if (parts.length === 0) {
      return "";
    }
    if (parts.length === 1) {
      return parts[0];
    }
    return `(${parts.join(condition.operation === "or" ? " OR " : " AND ")})`;
  }
  const kind = ruleOperatorKind(condition.operation);
  if (condition.compare_property) {
    return [condition.field, condition.operation, comparisonText(condition.compare_property, options)].join(" ");
  }
  const value =
    kind === "none"
      ? ""
      : Array.isArray(condition.value)
        ? `[${condition.value.map((item) => String(item)).join(", ")}]`
        : String(condition.value ?? "");
  const relationTypeId = condition.relation_type_id?.trim();
  const fieldName = condition.field ?? "";
  const field =
    relationTypeId && fieldName
      ? `${options.relationName?.(relationTypeId) ?? relationTypeId}.${fieldName}`
      : fieldName;
  return [field, condition.operation, value].filter(Boolean).join(" ");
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
  const objectTypeId = condition.object_type_id?.trim();
  if (!objectTypeId || !condition.field || !condition.operation) {
    return undefined;
  }
  const kind = ruleOperatorKind(condition.operation);
  if (condition.value_from === "property") {
    return { ...condition, object_type_id: objectTypeId };
  }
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
  const relationTypeId = condition.relation_type_id?.trim();
  return {
    object_type_id: objectTypeId,
    ...(relationTypeId
      ? {
          relation_type_id: relationTypeId,
          relation_direction: condition.relation_direction,
        }
      : {}),
    field: condition.field,
    operation: condition.operation,
    value_from: "const",
    ...(kind === "none" ? {} : { value: condition.value }),
  };
}
