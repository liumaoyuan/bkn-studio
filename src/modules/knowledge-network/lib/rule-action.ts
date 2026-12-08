/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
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
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

export const RULE_ACTION_KINDS: RuleActionKind[] = [
  "text",
  "create_object",
  "execute_operation",
  "update_property",
];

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
export function emptyRuleAction(kind: RuleActionKind = "text"): RuleAction {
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

/**
 * Distinct action kinds the rule's branches produce, in branch order. A draft branch has no
 * action yet, and the list API omits `branches` entirely for a rule without any, so both cases
 * are tolerated and simply contribute nothing.
 */
export function ruleBranchActionKinds(
  branches: ReadonlyArray<{ action?: RuleAction }> | null | undefined,
): RuleActionKind[] {
  const kinds: RuleActionKind[] = [];
  for (const branch of branches ?? []) {
    const kind = branch.action?.kind;
    if (kind && !kinds.includes(kind)) {
      kinds.push(kind);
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
    ...rule.branches.flatMap((branch) => collectRuleConditionObjectTypeIds(branch.condition)),
  ].filter(Boolean);
  return [...new Set(ids)];
}

type RuleSummaryTranslate = (key: string, options?: Record<string, unknown>) => string;

type RuleValidationTranslate = RuleSummaryTranslate;

export type RuleBranchValidationContext = {
  /** Data properties of the given object type; an empty list means they have not loaded yet. */
  propertiesOf: (objectTypeId: string) => RulePropertyOption[];
  t: RuleValidationTranslate;
};

function templateError(
  template: string,
  properties: RulePropertyOption[],
  context: RuleBranchValidationContext,
): string | null {
  // Skip the check while properties are still loading; a false "unknown property" would block save.
  if (properties.length === 0) {
    return null;
  }
  const known = new Set(properties.map((property) => property.name));
  const unknown = ruleTemplateProperties(template).filter((property) => !known.has(property));
  return unknown.length > 0
    ? context.t("knowledgeNetwork.ruleActionTemplatePropertyInvalid", {
        properties: unknown.join(", "),
      })
    : null;
}

type ValueSourceValidationOptions = {
  /** Object type of the branch subject; `instance_property` must belong to it. */
  subjectObjectTypeId?: string;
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
    return options.subjectObjectTypeId
      ? propertyExistsError(context.propertiesOf(options.subjectObjectTypeId), property, context)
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

function updateActionError(
  action: Extract<RuleAction, { kind: "update_property" }>,
  branch: RuleBranchDraft,
  context: RuleBranchValidationContext,
): string | null {
  const { t } = context;
  const targetTypeId = action.updateTargetTypeId.trim();
  if (!targetTypeId) {
    return t("knowledgeNetwork.ruleActionUpdateTargetRequired");
  }
  const relationTypeId = action.updateTargetRelationTypeId?.trim();
  const direction = action.updateTargetRelationDirection;
  if (!relationTypeId) {
    if (direction) {
      return t("knowledgeNetwork.ruleActionUpdateTargetInvalid");
    }
  } else if (direction !== "forward" && direction !== "backward") {
    return t("knowledgeNetwork.ruleActionUpdateTargetInvalid");
  }
  // The target may be any object type directly related to the subject; it does not need to appear
  // in the branch condition. The options themselves come from the network's direct relations.
  if (action.properties.length === 0) {
    return t("knowledgeNetwork.ruleActionUpdatePropertyRequired");
  }
  const targetProperties = context.propertiesOf(targetTypeId);
  const seen = new Set<string>();
  for (const entry of action.properties) {
    const property = entry.property.trim();
    if (!property) {
      return t("knowledgeNetwork.ruleActionUpdatePropertyRequired");
    }
    if (seen.has(property)) {
      return t("knowledgeNetwork.ruleActionUpdatePropertyDuplicated");
    }
    seen.add(property);
    const definition = targetProperties.find((item) => item.name === property);
    if (definition?.primaryKey) {
      return t("knowledgeNetwork.ruleActionUpdatePrimaryKeyForbidden");
    }
    if (targetProperties.length > 0 && !definition) {
      return t("knowledgeNetwork.ruleActionUpdatePropertyInvalid", { property });
    }
    const error = valueSourceError(entry.value, context, {
      allowTargetProperty: true,
      subjectObjectTypeId: branch.objectTypeId,
      targetObjectTypeId: targetTypeId,
    });
    if (error) {
      return error;
    }
  }
  return null;
}

function actionError(branch: RuleBranchDraft, context: RuleBranchValidationContext): string | null {
  const { t } = context;
  const action = branch.action;
  if (!action) {
    return t("knowledgeNetwork.ruleActionRequired");
  }
  const branchProperties = context.propertiesOf(branch.objectTypeId);
  switch (action.kind) {
    case "text": {
      if (!action.template.trim()) {
        return t("knowledgeNetwork.ruleActionTextRequired");
      }
      return templateError(action.template, branchProperties, context);
    }
    case "create_object": {
      if (!action.objectTypeId.trim()) {
        return t("knowledgeNetwork.ruleActionCreateObjectTypeRequired");
      }
      const seen = new Set<string>();
      for (const entry of action.properties) {
        if (!entry.property.trim()) {
          return t("knowledgeNetwork.ruleActionCreateObjectPropertyRequired");
        }
        if (seen.has(entry.property)) {
          return t("knowledgeNetwork.ruleActionCreateObjectPropertyDuplicated");
        }
        seen.add(entry.property);
        const error = valueSourceError(entry.value, context, {
          subjectObjectTypeId: branch.objectTypeId,
        });
        if (error) {
          return error;
        }
      }
      return null;
    }
    case "execute_operation": {
      if (action.targetType === "function") {
        if (!action.function?.boxId || !action.function.toolId) {
          return t("knowledgeNetwork.ruleActionExecuteFunctionRequired");
        }
      } else if (!action.actionTypeId?.trim()) {
        return t("knowledgeNetwork.ruleActionExecuteActionTypeRequired");
      }
      const seen = new Set<string>();
      for (const entry of action.parameters) {
        if (!entry.name.trim()) {
          return t("knowledgeNetwork.ruleActionParameterNameRequired");
        }
        if (seen.has(entry.name)) {
          return t("knowledgeNetwork.ruleActionParameterDuplicated");
        }
        seen.add(entry.name);
        const error = valueSourceError(entry.value, context, {
          subjectObjectTypeId: branch.objectTypeId,
        });
        if (error) {
          return error;
        }
      }
      return null;
    }
    case "update_property":
      return updateActionError(action, branch, context);
    default:
      return t("knowledgeNetwork.ruleActionRequired");
  }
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
    const error = actionError(branch, context);
    if (error) {
      return error;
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
        actionType: action.actionTypeId || "—",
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
