/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  CREATE_RELATION_INSTANCE,
  fixedActionLabel,
  isFixedActionId,
  validFixedInput,
  type FixedActionOption,
} from "./fixed-action";
import {
  collectRuleConditionLeaves,
  ruleConditionScope,
  type RuleRelationScopeSource,
  collectRuleConditionObjectTypeIds,
  collectRuleSubjectLeafObjectTypeIds,
  deriveRuleSubjectObjectTypeId,
  isEmptyRuleCondition,
} from "@/modules/knowledge-network/lib/rule-condition";
import type {
  RuleAction,
  RuleActionKind,
  RuleActionValueSource,
  RuleBranch,
  RuleBranchDraft,
  RuleCondition,
  RuleInstanceScope,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

export const RULE_ACTION_KINDS: RuleActionKind[] = ["execute_operation"];

/** Locale key of each action kind's label, used wherever a kind is displayed. */
export const RULE_ACTION_KIND_LABEL_KEYS: Record<RuleActionKind, string> = {
  create_object: "knowledgeNetwork.ruleActionKindCreateObject",
  execute_operation: "knowledgeNetwork.ruleActionKindExecuteOperation",
  text: "knowledgeNetwork.ruleActionKindText",
  update_property: "knowledgeNetwork.ruleActionKindUpdateProperty",
};

/** Tag colour per action kind. Writing kinds are coloured, the read-only text kind stays neutral. */
export const RULE_ACTION_KIND_TAG_COLORS: Record<RuleActionKind, string> = {
  create_object: "green",
  execute_operation: "orange",
  text: "default",
  update_property: "blue",
};

/** Builds a blank action of the given kind, used when the user switches kinds or adds a branch. */
export function emptyRuleAction(kind: RuleActionKind = "execute_operation"): RuleAction {
  switch (kind) {
    case "create_object":
      return { kind: "create_object", objectTypeId: "", properties: [] };
    case "execute_operation":
      return { kind: "execute_operation", parameters: [], targetType: "action_type" };
    case "update_property":
      return { kind: "update_property", properties: [], updateTargetTypeId: "" };
    default:
      return { kind: "text", template: "" };
  }
}

/** A constant empty value source; action parameters and properties default to constants. */
export function emptyRuleActionValue(): RuleActionValueSource {
  return { kind: "const", value: "" };
}

/** True when a value source carries no usable value yet. */
export function isRuleActionValueEmpty(source: RuleActionValueSource | undefined): boolean {
  if (!source) {
    return true;
  }
  if (source.kind === "instance_property" || source.kind === "target_property") {
    return source.property.trim() === "";
  }
  if (source.kind === "branch_instance") return !source.scope.object_type_id;
  if (source.kind === "auto_id") return false;
  return source.value === null || String(source.value).trim() === "";
}

const RULE_TEMPLATE_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g;

/** Returns the distinct instance properties referenced by a `{{property}}` template. */
export function ruleTemplateProperties(template: string): string[] {
  const properties: string[] = [];
  const seen = new Set<string>();
  for (const match of template.matchAll(RULE_TEMPLATE_PATTERN)) {
    const property = match[1]?.trim();
    if (property && !seen.has(property)) {
      seen.add(property);
      properties.push(property);
    }
  }
  return properties;
}

/**
 * Renders a `{{property}}` template from one instance's resolved values. Unknown properties keep
 * their placeholder and are reported so callers can surface a warning instead of failing the run.
 */
export function renderRuleTemplate(
  template: string,
  resolve: (property: string) => unknown,
): { text: string; missing: string[] } {
  const missing: string[] = [];
  const text = template.replace(RULE_TEMPLATE_PATTERN, (placeholder, rawProperty: string) => {
    const property = rawProperty.trim();
    const value = resolve(property);
    if (value === undefined || value === null || value === "") {
      if (!missing.includes(property)) {
        missing.push(property);
      }
      return placeholder;
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    return JSON.stringify(value) ?? placeholder;
  });
  return { missing, text };
}

/** Distinct object type IDs referenced by the rule's branches, in first-appearance order. */
export function ruleBranchObjectTypeIds(branches: RuleBranch[]): string[] {
  const ids: string[] = [];
  for (const branch of branches) {
    const id = branch.objectTypeId?.trim();
    if (id && !ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}

export function ruleBranchActions(
  branch: Pick<RuleBranchDraft, "action" | "additionalActions">,
): RuleAction[] {
  return branch.action ? [branch.action, ...(branch.additionalActions ?? [])] : [];
}

/**
 * Distinct action kinds the rule's branches produce, in branch order. A draft branch has no
 * action yet, and the list API omits `branches` entirely for a rule without any, so both cases
 * are tolerated and simply contribute nothing.
 */
export function ruleBranchActionKinds(
  branches: ReadonlyArray<Pick<RuleBranchDraft, "action" | "additionalActions">> | null | undefined,
): RuleActionKind[] {
  const kinds: RuleActionKind[] = [];
  for (const branch of branches ?? []) {
    for (const { kind } of ruleBranchActions(branch)) {
      if (!kinds.includes(kind)) kinds.push(kind);
    }
  }
  return kinds;
}

/**
 * Distinct branch subjects in branch order. The first condition leaf is authoritative; the stored
 * anchor is only used while that condition is still empty.
 */
export function ruleBranchSubjects(branches: RuleBranch[]): string[] {
  const ids: string[] = [];
  for (const branch of branches) {
    const id = deriveRuleSubjectObjectTypeId(branch.condition) ?? branch.objectTypeId?.trim();
    if (id && !ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}

/**
 * Distinct object types a rule touches: branch subjects and every condition scope (including
 * related object types). Used to resolve display names for lists and detail pages.
 */
export function ruleInvolvedObjectTypeIds(rule: { branches: RuleBranch[] }): string[] {
  const ids = [
    ...ruleBranchSubjects(rule.branches),
    ...rule.branches
      .flatMap(ruleBranchActions)
      .map((action) =>
        action.kind === "execute_operation" ? action.actionTypeId?.split(":")[2] || "" : "",
      ),
    ...rule.branches.flatMap((branch) => collectRuleConditionObjectTypeIds(branch.condition)),
  ].filter(Boolean);
  return [...new Set(ids)];
}

type RuleSummaryTranslate = (key: string, options?: Record<string, unknown>) => string;

type RuleValidationTranslate = RuleSummaryTranslate;

export type RuleBranchValidationContext = {
  actionTypes?: FixedActionOption[];
  relations?: RuleRelationScopeSource[];
  /** Data properties of the given object type; an empty list means they have not loaded yet. */
  propertiesOf: (objectTypeId: string) => RulePropertyOption[];
  t: RuleValidationTranslate;
};

type ValueSourceValidationOptions = {
  /** Owner of the selected field in this branch. */
  fieldOwnerId?: string;
  /** Object type of the update target; `target_property` must belong to it. */
  targetObjectTypeId?: string;
  allowTargetProperty?: boolean;
};

function propertyExistsError(
  properties: RulePropertyOption[],
  property: string,
  context: RuleBranchValidationContext,
): string | null {
  // Skip while properties are still loading; a false "unknown property" would block save.
  if (properties.length === 0) {
    return null;
  }
  return properties.some((item) => item.name === property)
    ? null
    : context.t("knowledgeNetwork.ruleActionValuePropertyInvalid", { property });
}

function valueSourceError(
  source: RuleActionValueSource,
  context: RuleBranchValidationContext,
  options: ValueSourceValidationOptions = {},
): string | null {
  if (source.kind === "instance_property") {
    const property = source.property.trim();
    if (!property) {
      return context.t("knowledgeNetwork.ruleActionValuePropertyRequired");
    }
    return options.fieldOwnerId
      ? propertyExistsError(context.propertiesOf(options.fieldOwnerId), property, context)
      : null;
  }
  if (source.kind === "target_property") {
    if (!options.allowTargetProperty) {
      return context.t("knowledgeNetwork.ruleActionValueTargetPropertyForbidden");
    }
    const property = source.property.trim();
    if (!property) {
      return context.t("knowledgeNetwork.ruleActionValuePropertyRequired");
    }
    return options.targetObjectTypeId
      ? propertyExistsError(context.propertiesOf(options.targetObjectTypeId), property, context)
      : null;
  }
  return isRuleActionValueEmpty(source)
    ? context.t("knowledgeNetwork.ruleActionValueRequired")
    : null;
}

export type BranchProperty = Extract<RuleActionValueSource, { kind: "instance_property" }>;

export function branchPropertyKey({ property, scope }: BranchProperty) {
  return JSON.stringify([
    scope?.object_type_id,
    scope?.relation_type_id,
    scope?.relation_direction,
    property,
  ]);
}

export function branchPropertySources(condition: RuleCondition) {
  const fields = new Map<string, BranchProperty>();
  for (const leaf of collectRuleConditionLeaves(condition)) {
    const owner = ruleConditionScope(leaf);
    const property = leaf.field?.trim();
    if (!owner || !property) continue;
    const source: BranchProperty = { kind: "instance_property", property };
    if (owner.relationTypeId && owner.relationDirection) {
      source.scope = {
        object_type_id: owner.objectTypeId,
        relation_type_id: owner.relationTypeId,
        relation_direction: owner.relationDirection,
      };
    }
    fields.set(branchPropertyKey(source), source);
  }
  return fields;
}

export function canBindSubjectKey(
  schema: FixedActionOption | undefined,
  subjectId: string,
  key?: boolean,
) {
  return (
    !!key &&
    schema?.objectTypeId === subjectId &&
    (schema.value.startsWith("builtin:update_instance:") ||
      schema.value.startsWith("builtin:delete_instance:"))
  );
}

export function instanceScopeKey(scope: RuleInstanceScope) {
  return JSON.stringify([scope.object_type_id, scope.relation_type_id, scope.relation_direction]);
}

function relationActionError(
  action: Extract<RuleAction, { kind: "execute_operation" }>,
  branch: RuleBranchDraft,
  context: RuleBranchValidationContext,
) {
  const { t, relations } = context;
  const params = new Map(action.parameters.map((item) => [item.name, item.value]));
  const id = params.get("relation_type_id");
  const relation = relations?.find((item) => id?.kind === "const" && item.id === id.value);
  if (!relation || relation.type === "filtered_cross_join")
    return t("knowledgeNetwork.linkChooseRelation");
  const side = params.get("write_side");
  if (
    side &&
    (relation.type === "indirect" ||
      relation.mappingMode === "resource" ||
      side.kind !== "const" ||
      !["source", "target", "auto"].includes(String(side.value)))
  ) {
    return t("knowledgeNetwork.linkWriteSide");
  }
  const scopes = new Set([instanceScopeKey({ object_type_id: branch.objectTypeId })]);
  for (const field of branchPropertySources(branch.condition).values()) {
    if (field.scope) scopes.add(instanceScopeKey(field.scope));
  }
  const identities: string[] = [];
  for (const [name, type] of [
    ["source_instance", relation.sourceObjectTypeId],
    ["target_instance", relation.targetObjectTypeId],
  ]) {
    const v = params.get(name);
    if (
      v?.kind === "branch_instance" &&
      v.scope.object_type_id === type &&
      scopes.has(instanceScopeKey(v.scope))
    ) {
      identities.push(instanceScopeKey(v.scope));
    } else if (
      v?.kind === "const" &&
      typeof v.value === "string" &&
      validFixedInput("object", v.value)
    ) {
      const parsed: unknown = JSON.parse(v.value);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return t("knowledgeNetwork.linkChooseInstance");
      }
      const keys = parsed as Record<string, unknown>;
      const names = Object.keys(keys).sort();
      if (!names.length) return t("knowledgeNetwork.linkChooseInstance");
      identities.push(JSON.stringify(names.map((key) => [key, keys[key]])));
    } else {
      return t("knowledgeNetwork.linkChooseInstance");
    }
  }
  if (
    relation.sourceObjectTypeId === relation.targetObjectTypeId &&
    identities[0] === identities[1]
  ) {
    return t("knowledgeNetwork.linkSameInstance");
  }
  return null;
}

function actionError(branch: RuleBranchDraft, context: RuleBranchValidationContext): string | null {
  const { t, actionTypes } = context;
  const action = branch.action;
  if (
    !action ||
    (action.kind === "execute_operation" &&
      action.targetType === "action_type" &&
      !action.actionTypeId)
  ) {
    return t("knowledgeNetwork.ruleActionRequired");
  }
  if (
    action.kind !== "execute_operation" ||
    action.targetType !== "action_type" ||
    !isFixedActionId(action.actionTypeId) ||
    action.function
  ) {
    return t("knowledgeNetwork.fixedLegacy");
  }
  const schema = actionTypes?.find((item) => item.value === action.actionTypeId);
  if (actionTypes && !schema) return t("knowledgeNetwork.ruleActionExecuteActionTypeRequired");
  if (action.actionTypeId === CREATE_RELATION_INSTANCE) {
    const linkError = relationActionError(action, branch, context);
    if (linkError) return linkError;
  }
  const fields = branchPropertySources(branch.condition);
  const seen = new Set<string>();
  for (const entry of action.parameters) {
    if (!entry.name.trim()) return t("knowledgeNetwork.ruleActionParameterNameRequired");
    if (seen.has(entry.name)) return t("knowledgeNetwork.ruleActionParameterDuplicated");
    seen.add(entry.name);
    const input = schema?.inputs.find((p) => p.name === entry.name);
    if (schema && !input) return t("knowledgeNetwork.fixedLegacy");
    if (
      input &&
      !schema?.objectTypeId &&
      entry.value.kind === "const" &&
      !validFixedInput(input.type, entry.value.value)
    )
      return t("knowledgeNetwork.fixedInvalidJSON");
    const source = entry.value;
    if (source.kind === "auto_id" && (
      !schema?.value.startsWith("builtin:create_instance:") ||
      !input?.primary_key || input.type !== "string" ||
      schema.inputs.filter((item) => item.primary_key).length !== 1
    )) return t("knowledgeNetwork.ruleAutoIdInvalid");
    if (
      source.kind === "branch_instance" &&
      (action.actionTypeId !== CREATE_RELATION_INSTANCE ||
        !["source_instance", "target_instance"].includes(entry.name))
    )
      return t("knowledgeNetwork.linkChooseInstance");
    if (source.kind === "instance_property" && source.property) {
      const boundKey =
        !source.scope &&
        source.property === entry.name &&
        canBindSubjectKey(schema, branch.objectTypeId, input?.primary_key);
      if (!boundKey && !fields.has(branchPropertyKey(source))) {
        return t("knowledgeNetwork.fixedBranchFieldInvalid", { property: source.property });
      }
    }
    const error = valueSourceError(source, context, {
      fieldOwnerId:
        source.kind === "instance_property" && source.scope
          ? source.scope.object_type_id
          : branch.objectTypeId,
    });
    if (error) return error;
  }
  const missing = schema?.inputs.find((p) => p.required && !seen.has(p.name));
  if (missing)
    return t("knowledgeNetwork.fixedRequired", { name: missing.display_name || missing.name });
  if (
    schema?.value.startsWith("builtin:update_instance:") &&
    !schema.inputs.some((p) => !p.primary_key && seen.has(p.name))
  ) {
    return t("knowledgeNetwork.fixedUpdateRequired");
  }
  return null;
}

/** Returns the first user-facing problem with the branch list, or null when it can be saved. */
export function validateRuleBranches(
  branches: RuleBranchDraft[],
  context: RuleBranchValidationContext,
): string | null {
  const { t } = context;
  if (branches.length === 0) {
    return t("knowledgeNetwork.ruleBranchesRequired");
  }
  for (const branch of branches) {
    if (isEmptyRuleCondition(branch.condition)) {
      return t("knowledgeNetwork.ruleConditionRootRequired");
    }
    if (
      branch.triggerEvent !== branches[0]?.triggerEvent ||
      (branch.triggerEvent === "delete" && !supportsRuleSnapshot(branch.condition))
    ) {
      return t("knowledgeNetwork.ruleDeleteConditionInvalid");
    }
    if (
      branch.onlyOnEnter &&
      (branch.triggerEvent === "delete" || !supportsRuleTransition(branch.condition))
    ) {
      return t("knowledgeNetwork.ruleTransitionUnsupported");
    }
    const subjectObjectTypeId = deriveRuleSubjectObjectTypeId(branch.condition);
    if (!subjectObjectTypeId) {
      return t("knowledgeNetwork.ruleBranchFirstConditionMustBeSubject");
    }
    if (branch.objectTypeId.trim() !== subjectObjectTypeId) {
      return t("knowledgeNetwork.ruleBranchSubjectMismatch");
    }
    if (
      collectRuleSubjectLeafObjectTypeIds(branch.condition).some(
        (objectTypeId) => objectTypeId !== subjectObjectTypeId,
      )
    ) {
      return t("knowledgeNetwork.ruleBranchSubjectMismatch");
    }
    const actions = [branch.action, ...(branch.additionalActions ?? [])];
    for (const [index, action] of actions.entries()) {
      const error = actionError({ ...branch, action }, context);
      if (error) return actions.length === 1 ? error : `#${index + 1} · ${error}`;
    }
  }
  return null;
}

/** A one-line, locale-aware summary of an action for lists and detail pages. */
export function ruleActionSummary(
  action: RuleAction,
  t: RuleSummaryTranslate,
  options: { objectTypeName?: (objectTypeId: string) => string | undefined } = {},
): string {
  switch (action.kind) {
    case "text":
      return t("knowledgeNetwork.ruleActionSummaryText", {
        text: action.template.trim() || "—",
      });
    case "create_object":
      return t("knowledgeNetwork.ruleActionSummaryCreateObject", {
        objectType: options.objectTypeName?.(action.objectTypeId) || action.objectTypeId || "—",
      });
    case "execute_operation":
      if (action.targetType === "function") {
        return t("knowledgeNetwork.ruleActionSummaryExecuteFunction", {
          name: action.function?.toolName || action.function?.toolId || "—",
        });
      }
      return t("knowledgeNetwork.ruleActionSummaryExecuteActionType", {
        actionType: fixedActionLabel(
          action.actionTypeId,
          t,
          options.objectTypeName?.(action.actionTypeId?.split(":")[2] || ""),
        ),
      });
    case "update_property":
      return t("knowledgeNetwork.ruleActionSummaryUpdateProperty", {
        objectType:
          options.objectTypeName?.(action.updateTargetTypeId) || action.updateTargetTypeId || "—",
      });
    default:
      return "";
  }
}

/** Match the subject snapshot operations supported by the rule worker. */
export function supportsRuleTransition(condition: RuleCondition): boolean {
  const parts = condition.operation === "and" ? condition.sub_conditions ?? [] : [condition];
  const comparisons = parts.filter((leaf) => leaf.compare_property?.path?.length && !leaf.relation_type_id);
  if (comparisons.length === 1 && parts.every((leaf) =>
    leaf === comparisons[0] || (leaf.relation_type_id && leaf.operation === "exist")
  )) return true;
  return supportsRuleSnapshot(condition, true);
}

function supportsRuleSnapshot(condition: RuleCondition, transition = false): boolean {
  if (condition.relation_type_id || condition.compare_property) return false;
  const op = condition.operation ?? "";
  if (condition.sub_conditions?.length) {
    return (
      (op === "and" || op === "or") &&
      condition.sub_conditions.every((item) => supportsRuleSnapshot(item, transition))
    );
  }
  if (!condition.field) return false;
  if (["exist", "not_exist", "null", "not_null"].includes(op)) return true;
  if (op === "==" || op === "!=" || (!transition && [">", ">=", "<", "<="].includes(op))) {
    return ["string", "number", "boolean"].includes(typeof condition.value);
  }
  return [">", ">=", "<", "<="].includes(op) && typeof condition.value === "number";
}
