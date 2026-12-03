/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type RuleConclusionType = "enum";
export type RuleLevel = "low" | "medium" | "high" | "critical";
export type RuleStatus = "draft" | "enabled" | "disabled";
export type RuleExecutionStatus = "running" | "succeeded" | "failed" | "skipped";
export type RuleTriggerSource = "manual" | "schedule";

export type RuleConditionValue =
  string | number | boolean | Array<string | number | boolean> | null;

/** Structured condition tree; the shape mirrors the backend CondCfg JSON. */
export type RuleCondition = {
  field?: string;
  operation?: string;
  value?: RuleConditionValue;
  value_from?: "const";
  sub_conditions?: RuleCondition[];
};

export type RulePropertyOption = {
  name: string;
  displayName: string;
  type: string;
};

export type RuleEnumOption = {
  value: string;
  label: string;
  color?: string;
};

export type RuleBranch = {
  condition: RuleCondition;
  result: string;
};

export type KnowledgeNetworkRule = {
  id: string;
  name: string;
  tags: string[];
  comment: string;
  icon: string;
  color: string;
  knId: string;
  branch: string;
  objectTypeId: string;
  riskTypeId: string;
  triggerCondition: string;
  condition?: RuleCondition;
  conclusionType: RuleConclusionType;
  enumOptions: RuleEnumOption[];
  branches: RuleBranch[];
  defaultResult: string;
  titleTemplate: string;
  messageTemplate: string;
  level: RuleLevel;
  status: RuleStatus;
  ruleVersion: number;
  creatorName: string;
  updateTime: number;
  operations?: string[];
};

export type RuleMutationPayload = {
  name: string;
  tags: string[];
  comment: string;
  objectTypeId: string;
  riskTypeId: string;
  triggerCondition: string;
  condition?: RuleCondition;
  conclusionType: RuleConclusionType;
  enumOptions: RuleEnumOption[];
  branches: RuleBranch[];
  defaultResult: string;
  titleTemplate: string;
  messageTemplate: string;
  level: RuleLevel;
  status: RuleStatus;
};

export type RuleListQuery = {
  keyword?: string;
  objectTypeId?: string;
  status?: RuleStatus;
  page?: number;
  pageSize?: number;
};

export type RuleExecutionRecord = {
  id: string;
  batchId: string;
  ruleId: string;
  ruleVersion: number;
  instanceId: string;
  evaluationTime: number;
  triggerSource: RuleTriggerSource;
  matched: boolean;
  result: string;
  resultLabel: string;
  branchIndex: number;
  status: RuleExecutionStatus;
  errorMessage?: string;
  createTime: number;
};

export type RuleEvaluateTraceEntry = {
  instanceId: string;
  instanceDisplay: string;
  matched: boolean;
  result: string;
  branchIndex: number;
  detail?: string;
};

export type RuleEvaluateResult = {
  ruleId: string;
  ruleVersion: number;
  objectTypeId: string;
  indexName: string;
  scanned: number;
  matched: number;
  trace: RuleEvaluateTraceEntry[];
};

export type RuleExecuteResult = {
  batchId: string;
  evaluationTime: number;
  scanned: number;
  matched: number;
  resultCounts: Record<string, number>;
  skipped: number;
  trace: RuleEvaluateTraceEntry[];
};

export type RuleListResult = {
  entries: KnowledgeNetworkRule[];
  totalCount: number;
};

export type RuleExecutionListResult = {
  entries: RuleExecutionRecord[];
  totalCount: number;
};
