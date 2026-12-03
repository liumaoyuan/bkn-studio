/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import type {
  KnowledgeNetworkRule,
  RuleBranch,
  RuleConclusionType,
  RuleCondition,
  RuleEnumOption,
  RuleLevel,
  RuleListQuery,
  RuleListResult,
  RuleMutationPayload,
  RuleStatus,
  RuleTestRequest,
  RuleTestResult,
} from "@/modules/knowledge-network/types/rule";
import {
  createMockRules,
  deleteMockRule,
  getMockRules,
  listMockRules,
  testMockRule,
  updateMockRule,
} from "@/modules/knowledge-network/services/mock/rules";
import { useMock, wait } from "@/modules/knowledge-network/services/shared/runtime";

type BackendRule = {
  id?: string;
  name?: string;
  tags?: string[];
  comment?: string;
  icon?: string;
  color?: string;
  kn_id?: string;
  branch?: string;
  object_type_id?: string;
  risk_type_id?: string;
  trigger_condition?: string;
  condition?: RuleCondition;
  conclusion_type?: RuleConclusionType;
  enum_options?: RuleEnumOption[];
  branches?: RuleBranch[];
  default_result?: string;
  title_template?: string;
  message_template?: string;
  level?: RuleLevel;
  status?: RuleStatus;
  rule_version?: number;
  creator?: { name?: string };
  update_time?: number;
};

type BackendListResponse<T> = {
  entries?: T[];
  total_count?: number;
};

type BackendTestTraceEntry = {
  instance_id?: string;
  instance_display?: string;
  matched?: boolean;
  result?: string;
  result_label?: string;
  branch_index?: number;
};

type BackendTestInstance = BackendTestTraceEntry & {
  primary_key_values?: Record<string, unknown>;
  source?: Record<string, unknown>;
};

type BackendTestResult = {
  mode?: RuleTestResult["mode"];
  rule_id?: string;
  rule_version?: number;
  object_type_id?: string;
  index_name?: string;
  default_result?: string;
  scanned?: number;
  matched?: number;
  result_counts?: Record<string, number>;
  branch_counts?: Record<string, number>;
  trace_total?: number;
  trace_truncated?: boolean;
  trace?: BackendTestTraceEntry[];
  instance?: BackendTestInstance;
};

function mapRule(record: BackendRule): KnowledgeNetworkRule {
  return {
    id: record.id ?? "",
    name: record.name ?? "",
    tags: record.tags ?? [],
    comment: record.comment ?? "",
    icon: record.icon ?? "",
    color: record.color ?? "",
    knId: record.kn_id ?? "",
    branch: record.branch ?? "main",
    objectTypeId: record.object_type_id ?? "",
    riskTypeId: record.risk_type_id ?? "",
    triggerCondition: record.trigger_condition ?? "",
    condition: record.condition,
    conclusionType: "enum",
    enumOptions: record.enum_options ?? [],
    branches: record.branches ?? [],
    defaultResult: record.default_result ?? "",
    titleTemplate: record.title_template ?? "",
    messageTemplate: record.message_template ?? "",
    level: record.level ?? "medium",
    status: record.status ?? "draft",
    ruleVersion: record.rule_version ?? 1,
    creatorName: record.creator?.name ?? "",
    updateTime: record.update_time ?? 0,
  };
}

function mapTestTraceEntry(entry: BackendTestTraceEntry) {
  return {
    instanceId: entry.instance_id ?? "",
    instanceDisplay: entry.instance_display ?? "",
    matched: Boolean(entry.matched),
    result: entry.result ?? "",
    resultLabel: entry.result_label ?? "",
    branchIndex: entry.branch_index ?? -1,
  };
}

function mapTestResult(response: BackendTestResult, fallbackRuleId: string): RuleTestResult {
  return {
    mode: response.mode ?? "batch",
    ruleId: response.rule_id ?? fallbackRuleId,
    ruleVersion: response.rule_version ?? 1,
    objectTypeId: response.object_type_id ?? "",
    indexName: response.index_name ?? "",
    defaultResult: response.default_result ?? "",
    scanned: response.scanned ?? 0,
    matched: response.matched ?? 0,
    resultCounts: response.result_counts ?? {},
    branchCounts: response.branch_counts ?? {},
    traceTotal: response.trace_total ?? 0,
    traceTruncated: Boolean(response.trace_truncated),
    trace: (response.trace ?? []).map(mapTestTraceEntry),
    instance: response.instance
      ? {
          ...mapTestTraceEntry(response.instance),
          primaryKeyValues: response.instance.primary_key_values,
          source: response.instance.source,
        }
      : undefined,
  };
}

type RuleServiceOptions = { skipErrorToast?: boolean };

function toBackendPayload(payload: RuleMutationPayload) {
  return {
    name: payload.name,
    tags: payload.tags,
    comment: payload.comment,
    object_type_id: payload.objectTypeId,
    risk_type_id: payload.riskTypeId,
    trigger_condition: payload.triggerCondition,
    condition: undefined,
    conclusion_type: "enum",
    enum_options: payload.enumOptions,
    branches: payload.branches,
    default_result: payload.defaultResult,
    title_template: payload.titleTemplate,
    message_template: payload.messageTemplate,
    level: payload.level,
    status: payload.status,
  };
}

export async function listKnowledgeNetworkRules(
  networkId: string,
  query: RuleListQuery = {},
  options: { skipErrorToast?: boolean } = {},
): Promise<RuleListResult> {
  if (useMock) {
    return wait(await listMockRules(networkId, query));
  }

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 10;
  const response = await http.get<BackendListResponse<BackendRule>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules`,
    {
      params: {
        direction: "desc",
        limit: pageSize,
        name_pattern: query.keyword?.trim() || undefined,
        object_type_id: query.objectTypeId || undefined,
        offset: (page - 1) * pageSize,
        sort: "update_time",
        status: query.status || undefined,
      },
      skipErrorToast: options.skipErrorToast,
    },
  );

  return {
    entries: (response.data.entries ?? []).map(mapRule),
    totalCount: response.data.total_count ?? 0,
  };
}

export async function getKnowledgeNetworkRules(networkId: string, ruleIds: string[]) {
  if (useMock) {
    return wait(await getMockRules(networkId, ruleIds));
  }

  if (ruleIds.length === 0) {
    return [] as KnowledgeNetworkRule[];
  }
  const response = await http.get<{ entries?: BackendRule[] }>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleIds.join(",")}`,
  );
  return (response.data.entries ?? []).map(mapRule);
}

export async function getKnowledgeNetworkRule(networkId: string, ruleId: string) {
  const entries = await getKnowledgeNetworkRules(networkId, [ruleId]);
  return entries[0] ?? null;
}

export async function createKnowledgeNetworkRules(
  networkId: string,
  payloads: RuleMutationPayload[],
  options: RuleServiceOptions = {},
) {
  if (useMock) {
    return wait(await createMockRules(networkId, payloads));
  }

  const response = await http.post<Array<{ id?: string }>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules`,
    { entries: payloads.map(toBackendPayload) },
    { skipErrorToast: options.skipErrorToast },
  );
  return response.data.map((entry) => entry.id ?? "").filter(Boolean);
}

export async function updateKnowledgeNetworkRule(
  networkId: string,
  ruleId: string,
  payload: RuleMutationPayload,
  options: RuleServiceOptions = {},
) {
  if (useMock) {
    return wait(await updateMockRule(networkId, ruleId, payload));
  }

  await http.put(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleId}`,
    toBackendPayload(payload),
    { skipErrorToast: options.skipErrorToast },
  );
  return null;
}

export async function deleteKnowledgeNetworkRules(
  networkId: string,
  ruleIds: string[],
  options: RuleServiceOptions = {},
) {
  if (useMock) {
    await Promise.all(ruleIds.map((ruleId) => deleteMockRule(networkId, ruleId)));
    return wait(undefined);
  }

  await http.delete(`/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleIds.join(",")}`, {
    skipErrorToast: options.skipErrorToast,
  });
}

export async function testKnowledgeNetworkRule(
  networkId: string,
  ruleId: string,
  payload: RuleTestRequest = {},
  options: RuleServiceOptions = {},
): Promise<RuleTestResult> {
  if (useMock) {
    return wait(testMockRule(networkId, ruleId, payload));
  }

  const response = await http.post<BackendTestResult>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleId}/test`,
    {
      branch: payload.branch || undefined,
      primary_key_values: payload.primaryKeyValues,
      filter: payload.filter,
      limit: payload.limit,
      trace_limit: payload.traceLimit,
      include_source: payload.includeSource || undefined,
    },
    { skipErrorToast: options.skipErrorToast },
  );
  return mapTestResult(response.data, ruleId);
}
