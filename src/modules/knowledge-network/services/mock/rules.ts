/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  KnowledgeNetworkRule,
  RuleInstanceIdentity,
  RuleListQuery,
  RuleMutationPayload,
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
    objectTypeId: payload.objectTypeId,
    riskTypeId: payload.riskTypeId ?? "",
    triggerCondition: payload.triggerCondition ?? "",
    condition: payload.condition,
    conclusionType: payload.conclusionType,
    enumOptions: payload.enumOptions ?? [],
    branches: payload.branches ?? [],
    defaultResult: payload.defaultResult ?? "",
    titleTemplate: payload.titleTemplate ?? "",
    messageTemplate: payload.messageTemplate ?? "",
    level: payload.level,
    status: payload.status,
    ruleVersion: base ? base.ruleVersion + 1 : 1,
    creatorName: base?.creatorName ?? "mock",
    updateTime: now,
  };
}

export async function listMockRules(networkId: string, query: RuleListQuery) {
  const state = stateFor(networkId);
  const keyword = query.keyword?.trim().toLowerCase() ?? "";
  const filtered = state.rules
    .filter((rule) => {
      const matchesKeyword =
        !keyword ||
        rule.id.toLowerCase().includes(keyword) ||
        rule.name.toLowerCase().includes(keyword);
      const matchesObjectType = !query.objectTypeId || rule.objectTypeId === query.objectTypeId;
      const matchesStatus = !query.status || rule.status === query.status;
      return matchesKeyword && matchesObjectType && matchesStatus;
    })
    .sort((left, right) => right.updateTime - left.updateTime);
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 10;
  return {
    entries: filtered.slice((page - 1) * pageSize, page * pageSize),
    totalCount: filtered.length,
  };
}

export async function getMockRules(networkId: string, ruleIds: string[]) {
  const state = stateFor(networkId);
  return state.rules.filter((rule) => ruleIds.includes(rule.id));
}

export async function createMockRules(networkId: string, payloads: RuleMutationPayload[]) {
  const state = stateFor(networkId);
  const created = payloads.map((payload) => toRule(networkId, payload));
  state.rules.push(...created);
  return created;
}

export async function updateMockRule(
  networkId: string,
  ruleId: string,
  payload: RuleMutationPayload,
) {
  const state = stateFor(networkId);
  const index = state.rules.findIndex((rule) => rule.id === ruleId);
  if (index < 0) {
    throw new Error("rule not found");
  }
  state.rules[index] = toRule(networkId, payload, state.rules[index]);
  return state.rules[index];
}

export async function deleteMockRule(networkId: string, ruleId: string) {
  const state = stateFor(networkId);
  state.rules = state.rules.filter((rule) => rule.id !== ruleId);
}

function identityKey(identity: RuleInstanceIdentity) {
  return Object.keys(identity)
    .sort()
    .map((key) => `${key}=${String(identity[key])}`)
    .join("|");
}

export function runMockRule(
  networkId: string,
  ruleId: string,
  request: RuleRunRequest,
): RuleRunResult {
  const rule = stateFor(networkId).rules.find((item) => item.id === ruleId);
  const defaultResult = rule?.defaultResult ?? "";
  const resultLabel =
    rule?.enumOptions.find((option) => option.value === defaultResult)?.label ?? defaultResult;
  const seen = new Set<string>();
  const identities: RuleInstanceIdentity[] = [];
  for (const identity of request.instanceIdentities) {
    const key = identityKey(identity);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    identities.push(identity);
  }
  const single = identities.length === 1;
  const trace = identities.map((identity) => {
    const display = Object.values(identity).map(String).join("|");
    return {
      instanceId: display,
      instanceDisplay: display,
      matched: false,
      result: defaultResult,
      resultLabel,
      branchIndex: -1,
    };
  });

  return {
    mode: single ? "single" : "list",
    ruleId,
    ruleVersion: rule?.ruleVersion ?? 1,
    objectTypeId: rule?.objectTypeId ?? "",
    indexName: "mock-index",
    defaultResult,
    scanned: identities.length,
    matched: 0,
    resultCounts: identities.length > 0 ? { [defaultResult]: identities.length } : {},
    branchCounts: identities.length > 0 ? { "-1": identities.length } : {},
    traceTotal: identities.length,
    traceTruncated: false,
    trace,
    instance: single ? trace[0] : undefined,
  };
}
