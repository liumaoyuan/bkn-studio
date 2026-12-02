/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import type {
  KnowledgeNetworkRule,
  RuleAlertListResult,
  RuleAlertQuery,
  RuleAlertRecord,
  RuleAlertStatus,
  RuleBranch,
  RuleConclusionType,
  RuleCondition,
  RuleEnumOption,
  RuleEvaluateResult,
  RuleExecuteResult,
  RuleExecutionListResult,
  RuleExecutionRecord,
  RuleLevel,
  RuleListQuery,
  RuleListResult,
  RuleMutationPayload,
  RuleStatus,
} from "@/modules/knowledge-network/types/rule";
import {
  createMockRules,
  deleteMockRule,
  evaluateMockRule,
  executeMockRule,
  getMockRules,
  listMockRuleAlerts,
  listMockRuleExecutions,
  listMockRules,
  updateMockRule,
  updateMockRuleAlertStatus,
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

type BackendRuleExecution = {
  id?: string;
  batch_id?: string;
  rule_id?: string;
  rule_version?: number;
  instance_id?: string;
  evaluation_time?: number;
  trigger_source?: RuleExecutionRecord["triggerSource"];
  matched?: boolean;
  result?: string;
  result_label?: string;
  branch_index?: number;
  status?: RuleExecutionRecord["status"];
  error_message?: string;
  create_time?: number;
};

type BackendRuleAlert = {
  id?: string;
  rule_id?: string;
  rule_version?: number;
  execution_id?: string;
  object_type_id?: string;
  instance_id?: string;
  instance_display?: string;
  risk_type_id?: string;
  level?: RuleLevel;
  title?: string;
  message?: string;
  alert_time?: number;
  status?: RuleAlertStatus;
};

type BackendListResponse<T> = {
  entries?: T[];
  total_count?: number;
};

type BackendEvaluateTraceEntry = {
  instance_id?: string;
  instance_display?: string;
  matched?: boolean;
  result?: string;
  branch_index?: number;
  detail?: string;
};

type BackendEvaluateResult = {
  rule_id?: string;
  rule_version?: number;
  object_type_id?: string;
  index_name?: string;
  scanned?: number;
  matched?: number;
  trace?: BackendEvaluateTraceEntry[];
};

type BackendExecuteResult = BackendEvaluateResult & {
  batch_id?: string;
  evaluation_time?: number;
  alerts_created?: number;
  result_counts?: Record<string, number>;
  skipped?: number;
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
    conclusionType: record.conclusion_type ?? "alert",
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

function mapExecution(record: BackendRuleExecution): RuleExecutionRecord {
  return {
    id: record.id ?? "",
    batchId: record.batch_id ?? "",
    ruleId: record.rule_id ?? "",
    ruleVersion: record.rule_version ?? 0,
    instanceId: record.instance_id ?? "",
    evaluationTime: record.evaluation_time ?? 0,
    triggerSource: record.trigger_source ?? "manual",
    matched: Boolean(record.matched),
    result: record.result ?? "",
    resultLabel: record.result_label ?? "",
    branchIndex: record.branch_index ?? -1,
    status: record.status ?? "succeeded",
    errorMessage: record.error_message,
    createTime: record.create_time ?? 0,
  };
}

function mapAlert(record: BackendRuleAlert): RuleAlertRecord {
  return {
    id: record.id ?? "",
    ruleId: record.rule_id ?? "",
    ruleVersion: record.rule_version ?? 0,
    executionId: record.execution_id ?? "",
    objectTypeId: record.object_type_id ?? "",
    instanceId: record.instance_id ?? "",
    instanceDisplay: record.instance_display ?? "",
    riskTypeId: record.risk_type_id ?? "",
    level: record.level ?? "medium",
    title: record.title ?? "",
    message: record.message ?? "",
    alertTime: record.alert_time ?? 0,
    status: record.status ?? "new",
  };
}

function mapTrace(entries: BackendEvaluateTraceEntry[] | undefined) {
  return (entries ?? []).map((entry) => ({
    instanceId: entry.instance_id ?? "",
    instanceDisplay: entry.instance_display ?? "",
    matched: Boolean(entry.matched),
    result: entry.result ?? "",
    branchIndex: entry.branch_index ?? -1,
    detail: entry.detail,
  }));
}

function toBackendPayload(payload: RuleMutationPayload) {
  return {
    name: payload.name,
    tags: payload.tags,
    comment: payload.comment,
    object_type_id: payload.objectTypeId,
    risk_type_id: payload.riskTypeId,
    trigger_condition: payload.triggerCondition,
    condition: payload.conclusionType === "alert" ? payload.condition : undefined,
    conclusion_type: payload.conclusionType,
    enum_options: payload.conclusionType === "enum" ? payload.enumOptions : undefined,
    branches: payload.conclusionType === "enum" ? payload.branches : undefined,
    default_result: payload.conclusionType === "enum" ? payload.defaultResult : undefined,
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
) {
  if (useMock) {
    return wait(await createMockRules(networkId, payloads));
  }

  const response = await http.post<Array<{ id?: string }>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules`,
    { entries: payloads.map(toBackendPayload) },
  );
  return response.data.map((entry) => entry.id ?? "").filter(Boolean);
}

export async function updateKnowledgeNetworkRule(
  networkId: string,
  ruleId: string,
  payload: RuleMutationPayload,
) {
  if (useMock) {
    return wait(await updateMockRule(networkId, ruleId, payload));
  }

  await http.put(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleId}`,
    toBackendPayload(payload),
  );
  return null;
}

export async function deleteKnowledgeNetworkRules(networkId: string, ruleIds: string[]) {
  if (useMock) {
    await Promise.all(ruleIds.map((ruleId) => deleteMockRule(networkId, ruleId)));
    return wait(undefined);
  }

  await http.delete(`/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleIds.join(",")}`);
}

export async function evaluateKnowledgeNetworkRule(
  networkId: string,
  ruleId: string,
  limit?: number,
): Promise<RuleEvaluateResult> {
  if (useMock) {
    return wait(evaluateMockRule(networkId, ruleId));
  }

  const response = await http.post<BackendEvaluateResult>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleId}/evaluate`,
    { limit },
  );
  return {
    ruleId: response.data.rule_id ?? ruleId,
    ruleVersion: response.data.rule_version ?? 1,
    objectTypeId: response.data.object_type_id ?? "",
    indexName: response.data.index_name ?? "",
    scanned: response.data.scanned ?? 0,
    matched: response.data.matched ?? 0,
    trace: mapTrace(response.data.trace),
  };
}

export async function executeKnowledgeNetworkRule(
  networkId: string,
  ruleId: string,
  evaluationTime?: number,
): Promise<RuleExecuteResult> {
  if (useMock) {
    return wait(executeMockRule());
  }

  const response = await http.post<BackendExecuteResult>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleId}/execute`,
    { evaluation_time: evaluationTime },
  );
  return {
    batchId: response.data.batch_id ?? "",
    evaluationTime: response.data.evaluation_time ?? 0,
    scanned: response.data.scanned ?? 0,
    matched: response.data.matched ?? 0,
    alertsCreated: response.data.alerts_created ?? 0,
    resultCounts: response.data.result_counts ?? {},
    skipped: response.data.skipped ?? 0,
    trace: mapTrace(response.data.trace),
  };
}

export async function listKnowledgeNetworkRuleExecutions(
  networkId: string,
  ruleId: string,
  query: { page?: number; pageSize?: number } = {},
): Promise<RuleExecutionListResult> {
  if (useMock) {
    return wait(await listMockRuleExecutions(networkId, ruleId));
  }

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 10;
  const response = await http.get<BackendListResponse<BackendRuleExecution>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleId}/executions`,
    {
      params: {
        direction: "desc",
        limit: pageSize,
        offset: (page - 1) * pageSize,
        sort: "evaluation_time",
      },
    },
  );
  return {
    entries: (response.data.entries ?? []).map(mapExecution),
    totalCount: response.data.total_count ?? 0,
  };
}

export async function listKnowledgeNetworkRuleAlerts(
  networkId: string,
  query: RuleAlertQuery = {},
): Promise<RuleAlertListResult> {
  if (useMock) {
    return wait(await listMockRuleAlerts(networkId));
  }

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 10;
  const response = await http.get<BackendListResponse<BackendRuleAlert>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rule-alerts`,
    {
      params: {
        direction: "desc",
        level: query.level || undefined,
        limit: pageSize,
        object_type_id: query.objectTypeId || undefined,
        offset: (page - 1) * pageSize,
        rule_id: query.ruleId || undefined,
        sort: "alert_time",
        status: query.status || undefined,
      },
    },
  );
  return {
    entries: (response.data.entries ?? []).map(mapAlert),
    totalCount: response.data.total_count ?? 0,
  };
}

export async function updateKnowledgeNetworkRuleAlert(
  networkId: string,
  alertId: string,
  status: RuleAlertStatus,
) {
  if (useMock) {
    return wait(await updateMockRuleAlertStatus(networkId, alertId, status));
  }

  await http.put(`/bkn-backend/v1/knowledge-networks/${networkId}/rule-alerts/${alertId}`, {
    status,
  });
}
