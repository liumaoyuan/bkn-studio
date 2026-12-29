/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import { isRequestNotFound } from "@/framework/request/error-message";
import type {
  KnowledgeNetworkRule,
  RuleAction,
  RuleActionExecution,
  RuleActionExecutionUpdate,
  RuleActionFunctionRef,
  RuleActionKind,
  RuleActionPreview,
  RuleInstanceScope,
  RuleActionValueSource,
  RuleBranch,
  RuleCondition,
  RuleExecuteRequest,
  RuleExecuteResult,
  RuleExecuteStatus,
  RuleLevel,
  RuleListQuery,
  RuleListResult,
  RuleMutationPayload,
  RuleRelationDirection,
  RuleRunLog,
  RuleRunLogListResult,
  RuleRunLogQuery,
  RuleRunLogStatus,
  RuleRunRequest,
  RuleRunResult,
  RuleStatus,
} from "@/modules/knowledge-network/types/rule";
import {
  createMockRules,
  deleteMockRule,
  executeMockRule,
  getMockRules,
  listMockRuleRunLogs,
  listMockRules,
  runMockRule,
  updateMockRule,
} from "@/modules/knowledge-network/services/mock/rules";
import { useMock, wait } from "@/modules/knowledge-network/services/shared/runtime";

type BackendActionValueSource = {
  scope?: RuleInstanceScope;
  kind?: string;
  value?: unknown;
  property?: string;
};

type BackendAction = {
  kind?: string;
  template?: string;
  object_type_id?: string;
  properties?: Array<{ property?: string; value?: BackendActionValueSource }>;
  target_type?: string;
  action_type_id?: string;
  function?: { box_id?: string; tool_id?: string; tool_name?: string };
  parameters?: Array<{ name?: string; value?: BackendActionValueSource }>;
  update_target_type_id?: string;
  update_target_relation_type_id?: string;
  update_target_relation_direction?: RuleRelationDirection;
};

type BackendBranch = {
  trigger_event?: "delete";
  only_on_enter?: boolean;
  object_type_id?: string;
  condition?: RuleCondition;
  action?: BackendAction;
  actions?: BackendAction[];
};

type BackendRule = {
  id?: string;
  name?: string;
  tags?: string[];
  comment?: string;
  icon?: string;
  color?: string;
  kn_id?: string;
  branch?: string;
  risk_type_id?: string;
  conclusion_type?: string;
  branches?: BackendBranch[];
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

type BackendActionPreviewUpdateValue = {
  property?: string;
  previous?: unknown;
  value?: unknown;
  source_kind?: string;
  warning?: string;
};

type BackendActionPreviewUpdate = {
  target_kind?: string;
  object_type_id?: string;
  relation_type_id?: string;
  relation_direction?: string;
  instance_id?: string;
  instance_display?: string;
  primary_key_values?: Record<string, unknown>;
  properties?: BackendActionPreviewUpdateValue[];
};

type BackendActionPreview = {
  kind?: string;
  text?: string;
  object_type_id?: string;
  properties?: Array<{ property?: string; value?: unknown }>;
  target_type?: string;
  action_type_id?: string;
  function?: { box_id?: string; tool_id?: string; tool_name?: string };
  parameters?: Array<{ name?: string; value?: unknown }>;
  updates?: BackendActionPreviewUpdate[];
  update_total?: number;
  updates_truncated?: boolean;
  warnings?: string[];
};

type BackendRunTraceEntry = {
  instance_id?: string;
  instance_display?: string;
  matched?: boolean;
  object_type_id?: string;
  branch_index?: number;
  action?: BackendActionPreview | null;
  actions?: BackendActionPreview[];
};

type BackendRunInstance = BackendRunTraceEntry & {
  primary_key_values?: Record<string, unknown>;
  source?: Record<string, unknown>;
};

type BackendRunResult = {
  mode?: RuleRunResult["mode"];
  rule_id?: string;
  rule_version?: number;
  object_type_id?: string;
  index_name?: string;
  scanned?: number;
  matched?: number;
  unmatched?: number;
  branch_counts?: Record<string, number>;
  trace_total?: number;
  trace_truncated?: boolean;
  trace?: BackendRunTraceEntry[];
  instance?: BackendRunInstance;
};

type BackendActionExecutionUpdate = BackendActionPreviewUpdate & {
  status?: string;
  error?: string;
};

type BackendActionExecution = {
  action_type_id?: string;
  kind?: string;
  status?: string;
  updates?: BackendActionExecutionUpdate[];
  update_total?: number;
  created?: {
    object_type_id?: string;
    instance_id?: string;
    primary_key_values?: Record<string, unknown>;
  };
  execution_id?: string;
  warnings?: string[];
  error?: string;
};

type BackendExecuteInstanceResult = {
  instance_id?: string;
  instance_display?: string;
  matched?: boolean;
  object_type_id?: string;
  branch_index?: number;
  action?: BackendActionExecution | null;
  actions?: BackendActionExecution[];
};

type BackendRuleRunLog = {
  chain_id?: string;
  parent_run_id?: string;
  depth?: number;
  skip_reason?: string;
  id?: string;
  kn_id?: string;
  branch?: string;
  trigger_id?: string;
  rule_id?: string;
  rule_name?: string;
  rule_version?: number;
  trigger_source?: string;
  trigger_event?: string;
  object_type_id?: string;
  instance_id?: string;
  instance_display?: string;
  status?: string;
  matched?: boolean;
  branch_index?: number;
  action_kind?: string;
  error?: string;
  result?: unknown;
  account_id?: string;
  account_type?: string;
  create_time?: number;
  update_time?: number;
};

type BackendExecuteResult = {
  mode?: RuleExecuteResult["mode"];
  rule_id?: string;
  rule_version?: number;
  object_type_id?: string;
  index_name?: string;
  scanned?: number;
  matched?: number;
  unmatched?: number;
  succeeded?: number;
  partial?: number;
  failed?: number;
  skipped?: number;
  accepted?: number;
  results?: BackendExecuteInstanceResult[];
};

function mapValueSource(source: BackendActionValueSource): RuleActionValueSource {
  if (source.kind === "auto_id") return { kind: "auto_id" };
  if (source.kind === "branch_instance" && source.scope) {
    return { kind: source.kind, scope: source.scope };
  }
  if (source.kind === "instance_property") {
    const scope = source.scope;
    if (scope?.relation_type_id && scope.relation_direction) {
      return {
        kind: source.kind,
        property: source.property ?? "",
        scope: {
          object_type_id: scope.object_type_id,
          relation_type_id: scope.relation_type_id,
          relation_direction: scope.relation_direction,
        },
      };
    }
    return { kind: source.kind, property: source.property ?? "" };
  }
  if (source.kind === "target_property") {
    return { kind: "target_property", property: source.property ?? "" };
  }
  return {
    kind: "const",
    value: (source.value ?? "") as string | number | boolean | null,
  };
}

function mapFunctionRef(reference: BackendAction["function"]): RuleActionFunctionRef | undefined {
  if (!reference?.box_id || !reference.tool_id) {
    return undefined;
  }
  return {
    boxId: reference.box_id,
    toolId: reference.tool_id,
    toolName: reference.tool_name,
  };
}

function mapAction(action: BackendAction | undefined): RuleAction {
  const kind = (action?.kind ?? "text") as RuleActionKind;
  switch (kind) {
    case "create_object":
      return {
        kind: "create_object",
        objectTypeId: action?.object_type_id ?? "",
        properties: (action?.properties ?? []).map((entry) => ({
          property: entry.property ?? "",
          value: mapValueSource(entry.value ?? {}),
        })),
      };
    case "execute_operation":
      return {
        actionTypeId: action?.action_type_id,
        function: mapFunctionRef(action?.function),
        kind: "execute_operation",
        parameters: (action?.parameters ?? []).map((entry) => ({
          name: entry.name ?? "",
          value: mapValueSource(entry.value ?? {}),
        })),
        targetType: action?.target_type === "function" ? "function" : "action_type",
      };
    case "update_property":
      return {
        kind: "update_property",
        properties: (action?.properties ?? []).map((entry) => ({
          property: entry.property ?? "",
          value: mapValueSource(entry.value ?? {}),
        })),
        updateTargetRelationDirection: action?.update_target_relation_direction,
        updateTargetRelationTypeId: action?.update_target_relation_type_id,
        updateTargetTypeId: action?.update_target_type_id ?? "",
      };
    default:
      return { kind: "text", template: action?.template ?? "" };
  }
}

function mapBranch(branch: BackendBranch): RuleBranch {
  return {
    ...(branch.only_on_enter ? { onlyOnEnter: true } : {}),
    ...(branch.trigger_event === "delete" ? { triggerEvent: "delete" as const } : {}),
    action: mapAction(branch.actions?.[0] ?? branch.action),
    ...(branch.actions && branch.actions.length > 1
      ? { additionalActions: branch.actions.slice(1).map(mapAction) }
      : {}),
    condition: branch.condition ?? {},
    objectTypeId: branch.object_type_id ?? "",
  };
}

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
    riskTypeId: record.risk_type_id ?? "",
    conclusionType: "action",
    branches: (record.branches ?? []).map(mapBranch),
    level: record.level ?? "medium",
    status: record.status ?? "draft",
    ruleVersion: record.rule_version ?? 1,
    creatorName: record.creator?.name ?? "",
    updateTime: record.update_time ?? 0,
  };
}

function mapActionPreview(action: BackendActionPreview | null | undefined) {
  if (!action) {
    return undefined;
  }
  return {
    kind: (action.kind ?? "text") as RuleActionKind,
    text: action.text,
    objectTypeId: action.object_type_id,
    properties: (action.properties ?? []).map((entry) => ({
      property: entry.property ?? "",
      value: entry.value,
    })),
    targetType:
      action.target_type === "function" || action.target_type === "action_type"
        ? action.target_type
        : undefined,
    actionTypeId: action.action_type_id,
    function: mapFunctionRef(action.function),
    parameters: (action.parameters ?? []).map((entry) => ({
      name: entry.name ?? "",
      value: entry.value,
    })),
    updates: (action.updates ?? []).map((update) => ({
      instanceDisplay: update.instance_display ?? "",
      instanceId: update.instance_id ?? "",
      objectTypeId: update.object_type_id ?? "",
      primaryKeyValues: update.primary_key_values,
      properties: (update.properties ?? []).map((entry) => ({
        previous: entry.previous,
        property: entry.property ?? "",
        sourceKind: entry.source_kind,
        value: entry.value,
        warning: entry.warning,
      })),
      relationDirection: update.relation_direction,
      relationTypeId: update.relation_type_id,
      targetKind: update.target_kind ?? "",
    })),
    updateTotal: action.update_total ?? action.updates?.length ?? 0,
    updatesTruncated: Boolean(action.updates_truncated),
    warnings: action.warnings ?? [],
  } satisfies RuleActionPreview;
}

function mapRunTraceEntry(entry: BackendRunTraceEntry) {
  return {
    instanceId: entry.instance_id ?? "",
    instanceDisplay: entry.instance_display ?? "",
    matched: Boolean(entry.matched),
    objectTypeId: entry.object_type_id ?? "",
    branchIndex: entry.branch_index ?? -1,
    action: mapActionPreview(entry.action),
    actions: entry.actions?.map(mapActionPreview).filter((action) => action !== undefined),
  };
}

function mapRunResult(response: BackendRunResult, fallbackRuleId: string): RuleRunResult {
  return {
    mode: response.mode ?? "list",
    ruleId: response.rule_id ?? fallbackRuleId,
    ruleVersion: response.rule_version ?? 1,
    objectTypeId: response.object_type_id ?? "",
    indexName: response.index_name ?? "",
    scanned: response.scanned ?? 0,
    matched: response.matched ?? 0,
    unmatched: response.unmatched ?? 0,
    branchCounts: response.branch_counts ?? {},
    traceTotal: response.trace_total ?? 0,
    traceTruncated: Boolean(response.trace_truncated),
    trace: (response.trace ?? []).map(mapRunTraceEntry),
    instance: response.instance
      ? {
          ...mapRunTraceEntry(response.instance),
          primaryKeyValues: response.instance.primary_key_values,
          source: response.instance.source,
        }
      : undefined,
  };
}

const RULE_EXECUTE_STATUSES: RuleExecuteStatus[] = [
  "succeeded",
  "partial",
  "failed",
  "skipped",
  "accepted",
];

/** Unknown statuses are reported as failures rather than as success. */
function mapExecuteStatus(status: string | undefined): RuleExecuteStatus {
  return RULE_EXECUTE_STATUSES.includes(status as RuleExecuteStatus)
    ? (status as RuleExecuteStatus)
    : "failed";
}

const RULE_RUN_LOG_STATUSES: RuleRunLogStatus[] = [
  "running",
  "unmatched",
  "succeeded",
  "partial",
  "failed",
  "skipped",
  "accepted",
  "error",
];

/** Unknown log states are reported as `error`: an unreadable outcome is not a success. */
function mapRunLogStatus(status: string | undefined): RuleRunLogStatus {
  return RULE_RUN_LOG_STATUSES.includes(status as RuleRunLogStatus)
    ? (status as RuleRunLogStatus)
    : "error";
}

const RULE_ACTION_KINDS: RuleActionKind[] = [
  "text",
  "create_object",
  "execute_operation",
  "update_property",
];

function mapActionKind(kind: string | undefined): RuleActionKind | undefined {
  return RULE_ACTION_KINDS.includes(kind as RuleActionKind) ? (kind as RuleActionKind) : undefined;
}

function mapRunLog(record: BackendRuleRunLog): RuleRunLog {
  const result = record.result as BackendExecuteResult | undefined;
  const instance = Array.isArray(result?.results) ? result.results[0] : undefined;
  const steps = Array.isArray(instance?.actions) ? instance.actions : [instance?.action];
  return {
    id: record.id ?? "",
    knId: record.kn_id ?? "",
    branch: record.branch ?? "main",
    chainId: record.chain_id || undefined,
    parentRunId: record.parent_run_id,
    depth: record.depth,
    skipReason: record.skip_reason,
    triggerId: record.trigger_id ?? "",
    ruleId: record.rule_id ?? "",
    ruleName: record.rule_name ?? "",
    ruleVersion: record.rule_version ?? 0,
    triggerSource: record.trigger_source ?? "",
    triggerEvent:
      record.trigger_event === "manual" ||
      record.trigger_event === "existing" ||
      record.trigger_event === "delete" ||
      record.trigger_event === "update"
        ? record.trigger_event
        : "create",
    objectTypeId: record.object_type_id ?? "",
    instanceId: record.instance_id ?? "",
    instanceDisplay: record.instance_display ?? "",
    status: mapRunLogStatus(record.status),
    matched: Boolean(record.matched),
    branchIndex: record.branch_index ?? -1,
    actionKind: mapActionKind(record.action_kind),
    error: record.error,
    result: record.result,
    actionResults: steps.map(mapActionExecution).filter((item) => item !== undefined),
    accountId: record.account_id,
    accountType: record.account_type,
    createTime: record.create_time ?? 0,
    updateTime: record.update_time ?? 0,
  };
}

function mapActionExecutionUpdate(update: BackendActionExecutionUpdate): RuleActionExecutionUpdate {
  return {
    instanceDisplay: update.instance_display ?? "",
    instanceId: update.instance_id ?? "",
    objectTypeId: update.object_type_id ?? "",
    primaryKeyValues: update.primary_key_values,
    properties: (update.properties ?? []).map((entry) => ({
      previous: entry.previous,
      property: entry.property ?? "",
      sourceKind: entry.source_kind,
      value: entry.value,
      warning: entry.warning,
    })),
    relationDirection: update.relation_direction,
    relationTypeId: update.relation_type_id,
    status: mapExecuteStatus(update.status),
    error: update.error,
    targetKind: update.target_kind ?? "",
  };
}

function mapActionExecution(action: BackendActionExecution | null | undefined) {
  if (!action) {
    return undefined;
  }
  return {
    kind: (action.kind ?? "text") as RuleActionKind,
    actionTypeId: action.action_type_id,
    status: mapExecuteStatus(action.status),
    updates: (action.updates ?? []).map(mapActionExecutionUpdate),
    updateTotal: action.update_total ?? action.updates?.length ?? 0,
    created: action.created
      ? {
          objectTypeId: action.created.object_type_id ?? "",
          instanceId: action.created.instance_id ?? "",
          primaryKeyValues: action.created.primary_key_values,
        }
      : undefined,
    executionId: action.execution_id,
    warnings: action.warnings ?? [],
    error: action.error,
  } satisfies RuleActionExecution;
}

function mapExecuteResult(
  response: BackendExecuteResult,
  fallbackRuleId: string,
): RuleExecuteResult {
  return {
    mode: response.mode ?? "list",
    ruleId: response.rule_id ?? fallbackRuleId,
    ruleVersion: response.rule_version ?? 1,
    objectTypeId: response.object_type_id ?? "",
    indexName: response.index_name ?? "",
    scanned: response.scanned ?? 0,
    matched: response.matched ?? 0,
    unmatched: response.unmatched ?? 0,
    succeeded: response.succeeded ?? 0,
    partial: response.partial ?? 0,
    failed: response.failed ?? 0,
    skipped: response.skipped ?? 0,
    accepted: response.accepted ?? 0,
    results: (response.results ?? []).map((entry) => ({
      instanceId: entry.instance_id ?? "",
      instanceDisplay: entry.instance_display ?? "",
      matched: Boolean(entry.matched),
      objectTypeId: entry.object_type_id ?? "",
      branchIndex: entry.branch_index ?? -1,
      action: mapActionExecution(entry.action),
      actions: entry.actions?.map(mapActionExecution).filter((action) => action !== undefined),
    })),
  };
}

type RuleServiceOptions = { skipErrorToast?: boolean };

function toBackendValueSource(source: RuleActionValueSource) {
  if (source.kind !== "const") {
    return source;
  }
  return { kind: "const", value: source.value };
}

function toBackendAction(action: RuleAction) {
  switch (action.kind) {
    case "create_object":
      return {
        kind: "create_object",
        object_type_id: action.objectTypeId,
        properties: action.properties.map((entry) => ({
          property: entry.property,
          value: toBackendValueSource(entry.value),
        })),
      };
    case "execute_operation":
      return {
        kind: "execute_operation",
        target_type: action.targetType,
        action_type_id: action.actionTypeId,
        function: action.function
          ? {
              box_id: action.function.boxId,
              tool_id: action.function.toolId,
              tool_name: action.function.toolName,
            }
          : undefined,
        parameters: action.parameters.map((entry) => ({
          name: entry.name,
          value: toBackendValueSource(entry.value),
        })),
      };
    case "update_property":
      return {
        kind: "update_property",
        update_target_type_id: action.updateTargetTypeId,
        update_target_relation_type_id: action.updateTargetRelationTypeId,
        update_target_relation_direction: action.updateTargetRelationDirection,
        properties: action.properties.map((entry) => ({
          property: entry.property,
          value: toBackendValueSource(entry.value),
        })),
      };
    default:
      return { kind: "text", template: action.template };
  }
}

function toBackendBranch(branch: RuleBranch) {
  return {
    ...(branch.onlyOnEnter ? { only_on_enter: true } : {}),
    ...(branch.triggerEvent ? { trigger_event: branch.triggerEvent } : {}),
    object_type_id: branch.objectTypeId,
    condition: branch.condition,
    ...(branch.additionalActions?.length
      ? { actions: [branch.action, ...branch.additionalActions].map(toBackendAction) }
      : { action: toBackendAction(branch.action) }),
  };
}

function toBackendPayload(payload: RuleMutationPayload) {
  return {
    name: payload.name,
    tags: payload.tags,
    comment: payload.comment,
    risk_type_id: payload.riskTypeId,
    conclusion_type: "action",
    branches: payload.branches.map(toBackendBranch),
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
    return wait(listMockRules(networkId, query));
  }

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 10;
  let responseData: BackendListResponse<BackendRule>;
  try {
    responseData = (
      await http.get<BackendListResponse<BackendRule>>(
        `/bkn-backend/v1/knowledge-networks/${networkId}/rules`,
        {
          params: {
            direction: "desc",
            limit: pageSize,
            name_pattern: query.keyword?.trim() || undefined,
            offset: (page - 1) * pageSize,
            sort: "update_time",
            status: query.status || undefined,
          },
          skipErrorToast: options.skipErrorToast,
        },
      )
    ).data;
  } catch (error) {
    if (options.skipErrorToast && isRequestNotFound(error)) {
      return { entries: [], totalCount: 0 };
    }
    throw error;
  }

  return {
    entries: (responseData.entries ?? []).map(mapRule),
    totalCount: responseData.total_count ?? 0,
  };
}

export async function getKnowledgeNetworkRules(networkId: string, ruleIds: string[]) {
  if (useMock) {
    return wait(getMockRules(networkId, ruleIds));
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
    return wait(createMockRules(networkId, payloads));
  }

  const entries = await postNewRules(networkId, payloads, options);
  return entries.map((entry) => entry.id ?? "").filter(Boolean);
}

async function postNewRules(
  networkId: string,
  payloads: RuleMutationPayload[],
  options: RuleServiceOptions & { triggerExisting?: boolean },
) {
  const response = await http.post<Array<{ id?: string; existing_queued?: number }>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules`,
    {
      entries: payloads.map(toBackendPayload),
      ...(options.triggerExisting ? { trigger_existing: true } : {}),
    },
    {
      skipErrorToast: options.skipErrorToast,
      ...(options.triggerExisting ? { timeout: 120_000 } : {}),
    },
  );
  return response.data;
}

// Older servers may create the rule without acknowledging the requested initial run.
export async function createRuleAndTriggerExisting(networkId: string, payload: RuleMutationPayload) {
  if (useMock) {
    await wait(createMockRules(networkId, [payload]));
    return undefined;
  }
  const [entry] = await postNewRules(networkId, [payload], {
    skipErrorToast: true,
    triggerExisting: true,
  });
  return entry?.existing_queued;
}

export async function updateKnowledgeNetworkRule(
  networkId: string,
  ruleId: string,
  payload: RuleMutationPayload,
  options: RuleServiceOptions = {},
) {
  if (useMock) {
    return wait(updateMockRule(networkId, ruleId, payload));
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
    for (const ruleId of ruleIds) {
      deleteMockRule(networkId, ruleId);
    }
    return wait(undefined);
  }

  await http.delete(`/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleIds.join(",")}`, {
    skipErrorToast: options.skipErrorToast,
  });
}

export async function runKnowledgeNetworkRule(
  networkId: string,
  ruleId: string,
  payload: RuleRunRequest,
  options: RuleServiceOptions = {},
): Promise<RuleRunResult> {
  if (useMock) {
    return wait(runMockRule(networkId, ruleId, payload));
  }

  const response = await http.post<BackendRunResult>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleId}/run`,
    {
      branch: payload.branch || undefined,
      object_type_id: payload.objectTypeId || undefined,
      instance_identities: payload.instanceIdentities,
      trace_limit: payload.traceLimit,
      include_source: payload.includeSource || undefined,
    },
    { skipErrorToast: options.skipErrorToast },
  );
  return mapRunResult(response.data, ruleId);
}

/**
 * Really executes the rule: every matched instance runs its branch action. Unlike
 * `runKnowledgeNetworkRule`, this writes object properties, creates objects and calls action
 * types/functions. Execution is not atomic, so the result reports every applied item.
 */
export async function executeKnowledgeNetworkRule(
  networkId: string,
  ruleId: string,
  payload: RuleExecuteRequest,
  options: RuleServiceOptions = {},
): Promise<RuleExecuteResult> {
  if (useMock) {
    return wait(executeMockRule(networkId, ruleId, payload));
  }

  const response = await http.post<BackendExecuteResult>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rules/${ruleId}/execute`,
    {
      branch: payload.branch || undefined,
      object_type_id: payload.objectTypeId || undefined,
      instance_identities: payload.instanceIdentities,
    },
    { skipErrorToast: options.skipErrorToast },
  );
  return mapExecuteResult(response.data, ruleId);
}

/**
 * Lists the runs an instance create or update triggered automatically. Unlike `execute`, these
 * runs happen in the background, so this is the only way to see their outcome.
 */
export async function listKnowledgeNetworkRuleRunLogs(
  networkId: string,
  ruleId: string,
  query: RuleRunLogQuery = {},
  options: RuleServiceOptions = {},
): Promise<RuleRunLogListResult> {
  if (useMock) {
    return wait(listMockRuleRunLogs(networkId, ruleId, query));
  }

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 10;
  const response = await http.get<BackendListResponse<BackendRuleRunLog>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/rule-run-logs`,
    {
      params: {
        direction: query.chainId ? "asc" : "desc",
        limit: pageSize,
        offset: (page - 1) * pageSize,
        ...(query.chainId ? { chain_id: query.chainId } : { rule_id: ruleId }),
        sort: "create_time",
        status: query.status || undefined,
        trigger_event: query.triggerEvent || undefined,
      },
      skipErrorToast: options.skipErrorToast,
    },
  );

  return {
    entries: (response.data.entries ?? []).map(mapRunLog),
    totalCount: response.data.total_count ?? 0,
  };
}
