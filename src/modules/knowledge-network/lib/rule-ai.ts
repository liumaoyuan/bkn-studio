/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { FixedParameter } from "./fixed-action";
import { renderRuleTemplate, ruleBranchActions, validateRuleBranches } from "./rule-action";
import {
  buildRuleScopeOptions,
  isNumericRuleType,
  isRuleLogicalOperation,
  ruleOperatorDefinition,
  type RuleRelationScopeSource,
  type RuleScopeOption,
} from "./rule-condition";
import type {
  RuleAction,
  RuleActionValueSource,
  RuleBranch,
  RuleBranchDraft,
  RuleCondition,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

export type RuleFormValues = {
  name: string;
  comment: string;
  branches: RuleBranchDraft[];
};

export type RuleAiDraft = Pick<RuleFormValues, "name" | "comment"> & { branches: RuleBranch[] };

export type RuleAiProposal =
  | { draft: RuleAiDraft; warnings: string[] }
  | { draft?: undefined; question: string; fields?: string[] };

type TemplateIssue = {
  branch: number;
  original: string;
  missing: string[];
  subject: string;
  properties: RulePropertyOption[];
};

type Option = { label: string; value: string; description?: string };
export type RuleAiCatalog = {
  objectTypes: Option[];
  relations: RuleRelationScopeSource[];
  actionTypes: (Option & { objectTypeId?: string; inputs?: FixedParameter[] })[];
  functions: {
    boxId: string;
    toolId: string;
    toolName: string;
    label: string;
    description?: string;
  }[];
};

export type RuleAiSchema = {
  objectTypes: (Option & { properties: RulePropertyOption[] })[];
  relations: RuleRelationScopeSource[];
  actionTypes: (Option & {
    parameters: string[];
    inputs?: FixedParameter[];
    objectTypeId?: string;
  })[];
  functions: (RuleAiCatalog["functions"][number] & { parameters: string[] })[];
};

export type RuleAiTranslate = (key: string, options?: Record<string, unknown>) => string;

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function formatUnknownValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

type PlannedAction = {
  objectTypeId: string;
  targetIds: string[];
  triggerEvent: "change" | "delete";
  onlyOnEnter?: boolean;
  keepActionFrom?: number;
};

function actionTarget(action: JsonObject): { targetId?: unknown; boxId?: unknown } {
  switch (action.kind) {
    case "create_object":
      return { targetId: action.objectTypeId };
    case "update_property":
      return { targetId: action.updateTargetTypeId };
    case "execute_operation":
      if (action.targetType === "function" && isObject(action.function)) {
        return { targetId: action.function.toolId, boxId: action.function.boxId };
      }
      return { targetId: action.actionTypeId };
    default:
      return {};
  }
}

/** Resolve each intended outcome against this network before loading its fields and parameters. */
export function planRuleActions(
  value: unknown,
  catalog: RuleAiCatalog,
  current: RuleFormValues,
  t: RuleAiTranslate,
): PlannedAction[] {
  if (!Array.isArray(value) || !value.length) throw new Error(t("knowledgeNetwork.ruleAiInvalid"));
  const hasObject = (id: unknown) => catalog.objectTypes.some((item) => item.value === id);
  const plan = value.map((row: unknown, index): PlannedAction => {
    const problem = () =>
      new Error(t("knowledgeNetwork.ruleAiActionMissing", { index: index + 1 }));
    if (!isObject(row) || typeof row.objectTypeId !== "string" || !hasObject(row.objectTypeId)) {
      throw new Error(t("knowledgeNetwork.ruleAiNoMatch"));
    }
    const { objectTypeId } = row;
    const keepActionFrom = typeof row.keepActionFrom === "number" ? row.keepActionFrom : undefined;
    const original =
      keepActionFrom !== undefined ? current.branches[keepActionFrom - 1] : undefined;
    if (
      keepActionFrom !== undefined &&
      (!original?.action || original.objectTypeId !== objectTypeId)
    ) {
      throw problem();
    }
    const targets: unknown = original
      ? ruleBranchActions(original).map((action) =>
          action.kind === "execute_operation" && action.targetType === "action_type"
            ? action.actionTypeId
            : undefined,
        )
      : (row.targetIds ?? (row.kind === "execute_operation" && !row.boxId ? [row.targetId] : []));
    if (!Array.isArray(targets) || !targets.length) throw problem();
    const targetIds = targets.map((id: unknown) => {
      if (
        typeof id !== "string" ||
        !id.startsWith("builtin:") ||
        !catalog.actionTypes.some((item) => item.value === id)
      )
        throw problem();
      return id;
    });
    const prior = original ?? current.branches[index];
    const triggerEvent = row.triggerEvent ?? current.branches[0]?.triggerEvent ?? "change";
    if (triggerEvent !== "delete" && triggerEvent !== "change") throw problem();
    const onlyOnEnter =
      row.onlyOnEnter ?? (prior?.objectTypeId === objectTypeId ? prior.onlyOnEnter : undefined);
    if (onlyOnEnter !== undefined && typeof onlyOnEnter !== "boolean") throw problem();
    if (triggerEvent === "delete" && onlyOnEnter) throw problem();
    return { objectTypeId, targetIds, keepActionFrom, triggerEvent, onlyOnEnter };
  });
  if (plan.some((row) => row.triggerEvent !== plan[0].triggerEvent)) {
    throw new Error(t("knowledgeNetwork.ruleDeleteConditionInvalid"));
  }
  return plan;
}

/** Do not let the drafting step silently replace a requested action with a message or a different target. */
export function applyRuleActionPlan(
  result: JsonObject,
  plan: PlannedAction[],
  current: RuleFormValues,
): JsonObject | undefined {
  if (!Array.isArray(result.branches) || result.branches.length !== plan.length) return undefined;
  const branches: JsonObject[] = [];
  for (const [index, expected] of plan.entries()) {
    const branch: unknown = result.branches[index];
    if (!isObject(branch) || branch.objectTypeId !== expected.objectTypeId) return undefined;
    const actions =
      expected.keepActionFrom !== undefined
        ? ruleBranchActions(current.branches[expected.keepActionFrom - 1])
        : (branch.actions ?? [branch.action]);
    if (!Array.isArray(actions) || actions.length !== expected.targetIds.length) return undefined;
    for (const [i, action] of actions.entries()) {
      if (
        !isObject(action) ||
        action.kind !== "execute_operation" ||
        action.targetType !== "action_type" ||
        actionTarget(action).targetId !== expected.targetIds[i]
      )
        return undefined;
    }
    branches.push({
      objectTypeId: branch.objectTypeId,
      condition: branch.condition,
      actions,
      triggerEvent: expected.triggerEvent,
      onlyOnEnter: expected.onlyOnEnter ?? branch.onlyOnEnter,
    });
  }
  return { ...result, branches };
}

/** Keep the model's diagnostic separate from its optional question for the user. */
export class RuleAiResponseError extends Error {
  readonly question?: string;

  constructor(reason: string, question: unknown) {
    super(reason);
    if (typeof question === "string") this.question = question.trim();
  }
}

export function readRuleAiResponse(text: string, t: RuleAiTranslate): JsonObject {
  const json = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let result: unknown;
  try {
    result = JSON.parse(json);
  } catch {
    throw new Error(t("knowledgeNetwork.ruleAiInvalid"));
  }
  if (!isObject(result)) throw new Error(t("knowledgeNetwork.ruleAiInvalid"));
  if (result.error || (!result.branches && result.question)) {
    const reason = formatUnknownValue(result.error).trim() || t("knowledgeNetwork.ruleAiInvalid");
    throw new RuleAiResponseError(reason, result.question);
  }
  return result;
}

function scalar(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "boolean" || Number.isFinite(value);
}

// A display label or spelling variant is usable only if it identifies a single data property.
// Never resolve a subject reference against the fields of a related type.
function resolveProperty(properties: RulePropertyOption[], key: unknown) {
  if (typeof key !== "string" || !key.trim()) return undefined;
  const exact = properties.find((field) => field.name === key);
  if (exact) return exact;
  const normalize = (value: string) => value.toLowerCase().replace(/[\s_-]/g, "");
  const normalized = normalize(key);
  if (!normalized) return undefined;
  const matches = properties.filter(
    (field) => normalize(field.name) === normalized || normalize(field.displayName) === normalized,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function resolveRuleAiTemplate(
  template: string,
  properties: RulePropertyOption[],
  t: RuleAiTranslate,
) {
  const missing = new Set<string>();
  const { text } = renderRuleTemplate(template, (key) => {
    const field = resolveProperty(properties, key);
    if (field) return `{{${field.name}}}`;
    missing.add(key);
    return t("knowledgeNetwork.ruleAiUnavailableValue");
  });
  return { text, missing: [...missing] };
}

// Rebuild only the fields supported by the form. Never pass a model response to setFieldsValue.
export function parseRuleAiDraft(result: JsonObject, schema: RuleAiSchema, t: RuleAiTranslate) {
  const issues: TemplateIssue[] = [];
  function invalid(): never {
    throw new Error(t("knowledgeNetwork.ruleAiInvalid"));
  }

  function unknownReference(value: unknown): never {
    throw new Error(t("knowledgeNetwork.ruleAiUnknown", { value: formatUnknownValue(value) }));
  }

  function rows(value: unknown): JsonObject[] {
    if (!Array.isArray(value) || !value.every(isObject)) invalid();
    return value;
  }

  function propertiesOf(id: string) {
    return schema.objectTypes.find((item) => item.value === id)?.properties ?? unknownReference(id);
  }

  function scopeOf(scopes: RuleScopeOption[], id: unknown, relation: unknown, direction: unknown) {
    return (
      scopes.find(
        (scope) =>
          scope.objectTypeId === id &&
          scope.relationTypeId === (relation || undefined) &&
          scope.relationDirection === (direction || undefined),
      ) ?? unknownReference(relation || id)
    );
  }

  function condition(node: JsonObject, scopes: RuleScopeOption[], depth = 0): RuleCondition {
    if (depth > 32) invalid();
    if (typeof node.operation !== "string") invalid();
    if (isRuleLogicalOperation(node.operation)) {
      const children = rows(node.sub_conditions);
      if (!children.length) invalid();
      return {
        operation: node.operation,
        sub_conditions: children.map((child) => condition(child, scopes, depth + 1)),
      };
    }
    const scope = scopeOf(
      scopes,
      node.object_type_id,
      node.relation_type_id,
      node.relation_direction,
    );
    const field = resolveProperty(propertiesOf(scope.objectTypeId), node.field);
    if (!field) unknownReference(node.field);
    const op = ruleOperatorDefinition(node.operation);
    if (!op || (node.sub_conditions != null && rows(node.sub_conditions).length)) invalid();
    const constantError = () =>
      new Error(
        t("knowledgeNetwork.ruleAiConstantRequired", { field: field.name, type: field.type }),
      );
    if (
      (node.value_from !== undefined && node.value_from !== "const") ||
      node.compare_property !== undefined ||
      node.aggregate !== undefined ||
      node.group_by !== undefined ||
      node.latest_by !== undefined
    ) {
      throw constantError();
    }

    const leaf: RuleCondition = {
      field: field.name,
      object_type_id: scope.objectTypeId,
      operation: op.value,
      relation_direction: scope.relationDirection,
      relation_type_id: scope.relationTypeId,
      value_from: "const",
    };
    const value = node.value;
    if (op.kind === "single") {
      if (!scalar(value)) invalid();
      leaf.value = value;
    } else if (op.kind !== "none") {
      if (!Array.isArray(value) || !value.length || !value.every(scalar)) invalid();
      if (op.kind === "pair" && value.length !== 2) invalid();
      leaf.value = value;
    }
    if (op.kind !== "none") {
      const values = Array.isArray(value) ? value : [value];
      if (
        values.some((entry) => typeof entry === "string" && /^\s*=?\s*(?:sum|latest)\s*\(/i.test(entry))
      )
        throw constantError();
      if (isNumericRuleType(field.type) && !values.every(Number.isFinite)) throw constantError();
      if (
        ["bool", "boolean"].includes(field.type) &&
        values.some((entry) => typeof entry !== "boolean")
      ) {
        throw constantError();
      }
    }
    return leaf;
  }

  function source(
    value: unknown,
    subjectId: string,
    targetId?: string,
    scopes: RuleScopeOption[] = [],
  ): RuleActionValueSource {
    if (!isObject(value)) invalid();
    if (value.kind === "branch_instance") {
      if (!isObject(value.scope)) invalid();
      const path = value.scope;
      const owner = scopeOf(
        scopes,
        path.object_type_id,
        path.relation_type_id,
        path.relation_direction,
      );
      return {
        kind: value.kind,
        scope:
          owner.relationTypeId && owner.relationDirection
            ? {
                object_type_id: owner.objectTypeId,
                relation_type_id: owner.relationTypeId,
                relation_direction: owner.relationDirection,
              }
            : { object_type_id: owner.objectTypeId },
      };
    }
    if (value.kind === "const" && scalar(value.value)) return { kind: "const", value: value.value };
    if (
      (value.kind === "instance_property" || value.kind === "target_property") &&
      typeof value.property === "string"
    ) {
      if (value.kind === "instance_property" && value.scope !== undefined) {
        if (!isObject(value.scope)) invalid();
        const path = value.scope;
        const owner = scopeOf(
          scopes,
          path.object_type_id,
          path.relation_type_id,
          path.relation_direction,
        );
        if (!owner.relationTypeId || !owner.relationDirection) invalid();
        const field = resolveProperty(propertiesOf(owner.objectTypeId), value.property);
        if (!field) unknownReference(value.property);
        return {
          kind: "instance_property",
          property: field.name,
          scope: {
            object_type_id: owner.objectTypeId,
            relation_type_id: owner.relationTypeId,
            relation_direction: owner.relationDirection,
          },
        };
      }
      const owner = value.kind === "instance_property" ? subjectId : targetId;
      if (!owner) throw new Error(t("knowledgeNetwork.ruleActionValueTargetPropertyForbidden"));
      const field = resolveProperty(propertiesOf(owner), value.property);
      if (!field) unknownReference(value.property);
      return { kind: value.kind, property: field.name };
    }
    return invalid();
  }

  function mappings(value: unknown, id: string, subjectId: string, updating = false) {
    const fields = propertiesOf(id);
    return rows(value).map((entry) => {
      const field = resolveProperty(fields, entry.property);
      if (!field) unknownReference(entry.property);
      return {
        property: field.name,
        value: source(entry.value, subjectId, updating ? id : undefined),
      };
    });
  }

  function action(
    item: JsonObject,
    scopes: RuleScopeOption[],
    subjectId: string,
    index: number,
  ): RuleAction {
    switch (item.kind) {
      case "text": {
        if (typeof item.template !== "string") invalid();
        const properties = propertiesOf(subjectId);
        const { text, missing } = resolveRuleAiTemplate(item.template, properties, t);
        if (missing.length) {
          issues.push({
            branch: index + 1,
            original: item.template,
            missing,
            subject:
              schema.objectTypes.find((item) => item.value === subjectId)?.label ?? subjectId,
            properties,
          });
        }
        return { kind: "text", template: text };
      }
      case "create_object": {
        if (typeof item.objectTypeId !== "string") invalid();
        const properties = mappings(item.properties, item.objectTypeId, subjectId);
        const missing = propertiesOf(item.objectTypeId).filter(
          (field) => field.primaryKey && !properties.some((entry) => entry.property === field.name),
        );
        if (missing.length) {
          throw new Error(
            t("knowledgeNetwork.ruleActionCreateObjectRequiredMissing", {
              properties: missing.map((field) => field.name).join(", "),
            }),
          );
        }
        return { kind: "create_object", objectTypeId: item.objectTypeId, properties };
      }
      case "update_property": {
        const scope = scopeOf(
          scopes,
          item.updateTargetTypeId,
          item.updateTargetRelationTypeId,
          item.updateTargetRelationDirection,
        );
        return {
          kind: "update_property",
          updateTargetTypeId: scope.objectTypeId,
          updateTargetRelationTypeId: scope.relationTypeId,
          updateTargetRelationDirection: scope.relationDirection,
          properties: mappings(item.properties, scope.objectTypeId, subjectId, true),
        };
      }
      case "execute_operation": {
        const parameters = (names: string[]) =>
          rows(item.parameters ?? (names.length === 0 ? [] : undefined)).map((entry) => {
            if (typeof entry.name !== "string" || !names.includes(entry.name))
              unknownReference(entry.name);
            return { name: entry.name, value: source(entry.value, subjectId, undefined, scopes) };
          });
        if (item.targetType === "action_type") {
          const target = schema.actionTypes.find((entry) => entry.value === item.actionTypeId);
          if (!target) unknownReference(item.actionTypeId);
          const keys = target.inputs?.filter((p) => p.primary_key) ?? [];
          const autoKey = target.value.startsWith("builtin:create_instance:") &&
            keys.length === 1 && keys[0].type === "string" ? keys[0].name : undefined;
          const values = rows(item.parameters ?? []).map((entry) => {
            if (typeof entry.name !== "string" || !target.parameters.includes(entry.name))
              unknownReference(entry.name);
            if (entry.name === autoKey && isObject(entry.value) && entry.value.kind === "auto_id")
              return { name: entry.name, value: { kind: "auto_id" as const } };
            return { name: entry.name, value: source(entry.value, subjectId, undefined, scopes) };
          });
          if (autoKey && !values.some((entry) => entry.name === autoKey))
            values.push({ name: autoKey, value: { kind: "auto_id" } });
          return {
            kind: "execute_operation",
            targetType: "action_type",
            actionTypeId: target.value,
            parameters: values,
          };
        }
        const ref = item.function;
        if (item.targetType !== "function" || !isObject(ref)) invalid();
        const target = schema.functions.find(
          (entry) => entry.boxId === ref.boxId && entry.toolId === ref.toolId,
        );
        if (!target) unknownReference(ref.toolId);
        const { boxId, toolId, toolName } = target;
        return {
          kind: "execute_operation",
          targetType: "function",
          function: { boxId, toolId, toolName },
          parameters: parameters(target.parameters),
        };
      }
      default:
        return invalid();
    }
  }

  if (
    typeof result.name !== "string" ||
    !result.name.trim() ||
    result.name.length > 40 ||
    typeof result.comment !== "string" ||
    result.comment.length > 1000
  )
    invalid();
  const branches = rows(result.branches).map((branch, index) => {
    const { objectTypeId } = branch;
    if (typeof objectTypeId !== "string" || !isObject(branch.condition)) invalid();
    if (branch.onlyOnEnter !== undefined && typeof branch.onlyOnEnter !== "boolean") invalid();
    if (
      branch.triggerEvent !== undefined &&
      (typeof branch.triggerEvent !== "string" ||
        !["change", "delete"].includes(branch.triggerEvent))
    )
      invalid();
    const scopes = buildRuleScopeOptions(objectTypeId, schema.relations);
    const steps = rows(branch.actions ?? [branch.action]);
    if (!steps.length || (branch.actions !== undefined && branch.action !== undefined)) invalid();
    const [first, ...rest] = steps.map((entry) => action(entry, scopes, objectTypeId, index));
    return {
      objectTypeId,
      condition: condition(branch.condition, scopes),
      action: first,
      ...(rest.length ? { additionalActions: rest } : {}),
      ...(branch.onlyOnEnter ? { onlyOnEnter: true } : {}),
      ...(branch.triggerEvent === "delete" ? { triggerEvent: "delete" as const } : {}),
    };
  });
  const error = validateRuleBranches(branches, {
    relations: schema.relations,
    propertiesOf,
    t,
    actionTypes: schema.actionTypes.map((item) => ({ ...item, inputs: item.inputs ?? [] })),
  });
  if (error) throw new Error(error);
  const draft: RuleAiDraft = { name: result.name, comment: result.comment, branches };
  return { draft, issues };
}
