/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  renderRuleTemplate,
  ruleBranchSubjects,
  ruleBranchActions,
} from "@/modules/knowledge-network/lib/rule-action";
import type {
  KnowledgeNetworkRule,
  RuleAction,
  RuleActionExecution,
  RuleActionPreview,
  RuleActionValueSource,
  RuleCondition,
  RuleExecuteInstanceResult,
  RuleExecuteRequest,
  RuleExecuteResult,
  RuleInstanceIdentity,
  RuleListQuery,
  RuleMutationPayload,
  RuleRunLogListResult,
  RuleRunLogQuery,
  RuleRunRequest,
  RuleRunResult,
} from "@/modules/knowledge-network/types/rule";

type MockRuleState = {
  rules: KnowledgeNetworkRule[];
};

const mockRuleState = new Map<string, MockRuleState>();
let mockRuleSequence = 0;

function stateFor(networkId: string): MockRuleState {
  const existing = mockRuleState.get(networkId);
  if (existing) {
    return existing;
  }
  const created: MockRuleState = { rules: [] };
  mockRuleState.set(networkId, created);
  return created;
}

function nextRuleId() {
  mockRuleSequence += 1;
  return `mock-rule-${mockRuleSequence}`;
}

function toRule(
  networkId: string,
  payload: RuleMutationPayload,
  base?: KnowledgeNetworkRule,
): KnowledgeNetworkRule {
  const now = Date.now();
  return {
    id: base?.id ?? nextRuleId(),
    name: payload.name,
    tags: payload.tags ?? [],
    comment: payload.comment ?? "",
    icon: base?.icon ?? "",
    color: base?.color ?? "",
    knId: networkId,
    branch: "main",
    riskTypeId: payload.riskTypeId ?? "",
    conclusionType: "action",
    branches: payload.branches ?? [],
    level: payload.level,
    status: payload.status,
    ruleVersion: base ? base.ruleVersion + 1 : 1,
    creatorName: base?.creatorName ?? "mock",
    updateTime: now,
  };
}

export function listMockRules(networkId: string, query: RuleListQuery) {
  const state = stateFor(networkId);
  const keyword = query.keyword?.trim().toLowerCase() ?? "";
  const filtered = state.rules
    .filter((rule) => {
      const matchesKeyword =
        !keyword ||
        rule.id.toLowerCase().includes(keyword) ||
        rule.name.toLowerCase().includes(keyword);
      const matchesStatus = !query.status || rule.status === query.status;
      return matchesKeyword && matchesStatus;
    })
    .sort((left, right) => right.updateTime - left.updateTime);
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 10;
  return {
    entries: filtered.slice((page - 1) * pageSize, page * pageSize),
    totalCount: filtered.length,
  };
}

export function getMockRules(networkId: string, ruleIds: string[]) {
  const state = stateFor(networkId);
  return state.rules.filter((rule) => ruleIds.includes(rule.id));
}

export function createMockRules(networkId: string, payloads: RuleMutationPayload[]) {
  const state = stateFor(networkId);
  const created = payloads.map((payload) => toRule(networkId, payload));
  state.rules.push(...created);
  return created;
}

export function updateMockRule(networkId: string, ruleId: string, payload: RuleMutationPayload) {
  const state = stateFor(networkId);
  const index = state.rules.findIndex((rule) => rule.id === ruleId);
  if (index < 0) {
    throw new Error("rule not found");
  }
  state.rules[index] = toRule(networkId, payload, state.rules[index]);
  return state.rules[index];
}

export function deleteMockRule(networkId: string, ruleId: string) {
  const state = stateFor(networkId);
  state.rules = state.rules.filter((rule) => rule.id !== ruleId);
}

function identityKey(identity: RuleInstanceIdentity) {
  return Object.keys(identity)
    .sort()
    .map((key) => `${key}=${String(identity[key])}`)
    .join("|");
}

function compareMockValues(left: unknown, right: unknown): number | undefined {
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  if (
    typeof left !== "boolean" &&
    typeof right !== "boolean" &&
    Number.isFinite(leftNumber) &&
    Number.isFinite(rightNumber)
  ) {
    return leftNumber - rightNumber;
  }
  return undefined;
}

/**
 * A deliberately small condition evaluator: only values present in the identity can match.
 * Associated leaves need a relation join that the mock does not model, so they never match.
 */
function matchesMockCondition(condition: RuleCondition, identity: RuleInstanceIdentity): boolean {
  const subConditions = condition.sub_conditions ?? [];
  if (subConditions.length > 0) {
    const operation = (condition.operation ?? "and").toLowerCase();
    return operation === "or"
      ? subConditions.some((sub) => matchesMockCondition(sub, identity))
      : subConditions.every((sub) => matchesMockCondition(sub, identity));
  }
  if (condition.relation_type_id) {
    return false;
  }
  if (!condition.field) {
    return true;
  }
  const actual = identity[condition.field];
  const expected = condition.value;
  switch (condition.operation) {
    case "==":
      return String(actual) === String(expected);
    case "!=":
      return String(actual) !== String(expected);
    case ">":
      return (compareMockValues(actual, expected) ?? 0) > 0;
    case ">=":
      return (compareMockValues(actual, expected) ?? 0) >= 0;
    case "<":
      return (compareMockValues(actual, expected) ?? 0) < 0;
    case "<=":
      return (compareMockValues(actual, expected) ?? 0) <= 0;
    case "in":
      return Array.isArray(expected) && expected.some((item) => String(item) === String(actual));
    case "not_in":
      return Array.isArray(expected) && !expected.some((item) => String(item) === String(actual));
    case "like":
      return String(actual).includes(String(expected));
    case "not_like":
      return !String(actual).includes(String(expected));
    case "exist":
      return actual !== undefined && actual !== null && actual !== "";
    case "not_exist":
      return actual === undefined || actual === null || actual === "";
    default:
      return false;
  }
}

/** `target_property` resolves against the update target; the mock only models subject targets. */
function resolveMockValue(source: RuleActionValueSource, identity: RuleInstanceIdentity) {
  if (source.kind === "branch_instance") return identity;
  if (source.kind === "auto_id") return "{{auto_id}}";
  return source.kind === "const" ? source.value : identity[source.property];
}

function previewMockAction(action: RuleAction, identity: RuleInstanceIdentity): RuleActionPreview {
  const resolve = (property: string) => identity[property];
  switch (action.kind) {
    case "text": {
      const { text, missing } = renderRuleTemplate(action.template, resolve);
      return { kind: "text", text, warnings: missing };
    }
    case "create_object":
      return {
        kind: "create_object",
        objectTypeId: action.objectTypeId,
        properties: action.properties.map((entry) => ({
          property: entry.property,
          value: resolveMockValue(entry.value, identity),
        })),
      };
    case "execute_operation":
      return {
        kind: "execute_operation",
        targetType: action.targetType,
        actionTypeId: action.actionTypeId,
        function: action.function,
        parameters: action.parameters.map((entry) => ({
          name: entry.name,
          value: resolveMockValue(entry.value, identity),
        })),
      };
    case "update_property": {
      const display = Object.values(identity).map(String).join("|");
      // Related targets require the relation join the mock does not model; report no target.
      const updates = action.updateTargetRelationTypeId
        ? []
        : [
            {
              targetKind: "subject",
              objectTypeId: action.updateTargetTypeId,
              instanceId: display,
              instanceDisplay: display,
              properties: action.properties.map((entry) => ({
                previous: identity[entry.property],
                property: entry.property,
                sourceKind: entry.value.kind,
                value: resolveMockValue(entry.value, identity),
              })),
            },
          ];
      return {
        kind: "update_property",
        updates,
        updateTotal: updates.length,
        updatesTruncated: false,
        warnings: updates.length === 0 ? ["update_target_empty"] : [],
      };
    }
    default:
      return { kind: "text", text: "" };
  }
}

type MockBranchHit = {
  branch: KnowledgeNetworkRule["branches"][number];
  index: number;
};

function uniqueMockIdentities(identities: RuleInstanceIdentity[]): RuleInstanceIdentity[] {
  const seen = new Set<string>();
  const unique: RuleInstanceIdentity[] = [];
  for (const identity of identities) {
    const key = identityKey(identity);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(identity);
  }
  return unique;
}

function mockObjectTypeId(rule: KnowledgeNetworkRule | undefined, requested?: string): string {
  const objectTypeIds = ruleBranchSubjects(rule?.branches ?? []);
  const objectTypeId = requested || (objectTypeIds.length === 1 ? objectTypeIds[0] : "");
  if (!objectTypeId) {
    throw new Error("object type is required when branches span several object types");
  }
  return objectTypeId;
}

function matchMockBranch(
  rule: KnowledgeNetworkRule | undefined,
  objectTypeId: string,
  identity: RuleInstanceIdentity,
): MockBranchHit | undefined {
  for (const [index, branch] of (rule?.branches ?? []).entries()) {
    if (branch.objectTypeId === objectTypeId && matchesMockCondition(branch.condition, identity)) {
      return { branch, index };
    }
  }
  return undefined;
}

function mockInstanceDisplay(identity: RuleInstanceIdentity): string {
  return Object.values(identity).map(String).join("|");
}

export function runMockRule(
  networkId: string,
  ruleId: string,
  request: RuleRunRequest,
): RuleRunResult {
  const rule = stateFor(networkId).rules.find((item) => item.id === ruleId);
  const objectTypeId = mockObjectTypeId(rule, request.objectTypeId);
  const identities = uniqueMockIdentities(request.instanceIdentities);

  const branchCounts: Record<string, number> = {};
  let matched = 0;
  const trace = identities.map((identity) => {
    const display = mockInstanceDisplay(identity);
    const hit = matchMockBranch(rule, objectTypeId, identity);
    if (!hit) {
      return {
        instanceId: display,
        instanceDisplay: display,
        matched: false,
        objectTypeId,
        branchIndex: -1,
        action: undefined,
      };
    }
    matched += 1;
    const actions = ruleBranchActions(hit.branch).map((step) => previewMockAction(step, identity));
    branchCounts[String(hit.index)] = (branchCounts[String(hit.index)] ?? 0) + 1;
    return {
      instanceId: display,
      instanceDisplay: display,
      matched: true,
      objectTypeId,
      branchIndex: hit.index,
      ...(actions.length === 1 ? { action: actions[0] } : { actions }),
    };
  });

  const single = trace.length === 1;
  return {
    mode: single ? "single" : "list",
    ruleId,
    ruleVersion: rule?.ruleVersion ?? 1,
    objectTypeId,
    indexName: "mock-index",
    scanned: trace.length,
    matched,
    unmatched: trace.length - matched,
    branchCounts,
    traceTotal: trace.length,
    traceTruncated: false,
    trace,
    instance: single ? trace[0] : undefined,
  };
}

let mockExecutionSequence = 0;

/** The mock has no datastore, so it only reports what a real execution would report. */
function executeMockAction(
  action: RuleAction,
  identity: RuleInstanceIdentity,
): RuleActionExecution {
  switch (action.kind) {
    case "text":
      return { kind: "text", status: "skipped" };
    case "create_object": {
      const properties = action.properties.map((entry) => ({
        property: entry.property,
        value: resolveMockValue(entry.value, identity),
      }));
      const unresolved = properties
        .filter((entry) => entry.value === undefined || entry.value === null)
        .map((entry) => entry.property);
      if (unresolved.length > 0) {
        return {
          kind: "create_object",
          status: "failed",
          error: `unresolved properties: ${unresolved.join(", ")}`,
          warnings: unresolved,
        };
      }
      mockExecutionSequence += 1;
      return {
        kind: "create_object",
        status: "succeeded",
        created: {
          objectTypeId: action.objectTypeId,
          instanceId: `mock-created-${mockExecutionSequence}`,
          primaryKeyValues: Object.fromEntries(
            properties.map((entry) => [entry.property, entry.value]),
          ),
        },
      };
    }
    case "execute_operation":
      mockExecutionSequence += 1;
      return {
        kind: "execute_operation",
        status: "accepted",
        executionId: `mock-execution-${mockExecutionSequence}`,
      };
    case "update_property": {
      if (action.updateTargetRelationTypeId) {
        return {
          kind: "update_property",
          status: "failed",
          updates: [],
          updateTotal: 0,
          warnings: ["update_target_empty"],
          error: "related update targets are not modeled by the mock",
        };
      }
      const display = mockInstanceDisplay(identity);
      const properties = action.properties.map((entry) => {
        const value = resolveMockValue(entry.value, identity);
        return {
          previous: identity[entry.property],
          property: entry.property,
          sourceKind: entry.value.kind,
          value,
          warning: value === undefined || value === null ? "value_unresolved" : undefined,
        };
      });
      const unresolved = properties.filter((entry) => entry.warning);
      const status =
        unresolved.length === 0
          ? "succeeded"
          : unresolved.length === properties.length
            ? "failed"
            : "partial";
      return {
        kind: "update_property",
        status,
        updates: [
          {
            targetKind: "subject",
            objectTypeId: action.updateTargetTypeId,
            instanceId: display,
            instanceDisplay: display,
            primaryKeyValues: { ...identity },
            properties,
            status,
          },
        ],
        updateTotal: 1,
        warnings: unresolved.map((entry) => entry.property),
      };
    }
    default:
      return { kind: "text", status: "skipped" };
  }
}

export function executeMockRule(
  networkId: string,
  ruleId: string,
  request: RuleExecuteRequest,
): RuleExecuteResult {
  const rule = stateFor(networkId).rules.find((item) => item.id === ruleId);
  const objectTypeId = mockObjectTypeId(rule, request.objectTypeId);
  const identities = uniqueMockIdentities(request.instanceIdentities);

  const counts = { accepted: 0, failed: 0, partial: 0, skipped: 0, succeeded: 0 };
  let matched = 0;
  const results: RuleExecuteInstanceResult[] = identities.map((identity) => {
    const display = mockInstanceDisplay(identity);
    const hit = matchMockBranch(rule, objectTypeId, identity);
    if (!hit) {
      return {
        instanceId: display,
        instanceDisplay: display,
        matched: false,
        objectTypeId,
        branchIndex: -1,
      };
    }
    matched += 1;
    const actions = ruleBranchActions(hit.branch).map((step) => executeMockAction(step, identity));
    const status = actions.find((action) => action.status !== "succeeded")?.status ?? "succeeded";
    counts[status] += 1;
    return {
      instanceId: display,
      instanceDisplay: display,
      matched: true,
      objectTypeId,
      branchIndex: hit.index,
      ...(actions.length === 1 ? { action: actions[0] } : { actions }),
    };
  });

  return {
    mode: results.length === 1 ? "single" : "list",
    ruleId,
    ruleVersion: rule?.ruleVersion ?? 1,
    objectTypeId,
    indexName: "mock-index",
    scanned: results.length,
    matched,
    unmatched: results.length - matched,
    ...counts,
    results,
  };
}

/**
 * The mock has no background worker, so there are no automatic runs to list. Returning an empty
 * page keeps the panel honest instead of showing fabricated history.
 */
export function listMockRuleRunLogs(
  _networkId: string,
  _ruleId: string,
  _query: RuleRunLogQuery,
): RuleRunLogListResult {
  void _networkId;
  void _ruleId;
  void _query;
  return { entries: [], totalCount: 0 };
}
