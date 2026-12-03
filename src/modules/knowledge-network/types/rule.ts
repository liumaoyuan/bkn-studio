/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type RuleConclusionType = "enum";
export type RuleLevel = "low" | "medium" | "high" | "critical";
export type RuleStatus = "draft" | "enabled" | "disabled";
export type RuleRunMode = "single" | "list";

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

/** Primary key property name → value for one instance. */
export type RuleInstanceIdentity = Record<string, string | number | boolean>;

export type RuleRunRequest = {
  branch?: string;
  /** Instances to run the rule against; repeated identities are run once. */
  instanceIdentities: RuleInstanceIdentity[];
  traceLimit?: number;
  includeSource?: boolean;
};

export type RuleRunTraceEntry = {
  instanceId: string;
  instanceDisplay: string;
  matched: boolean;
  result: string;
  resultLabel: string;
  branchIndex: number;
};

export type RuleRunInstance = {
  instanceId: string;
  primaryKeyValues?: Record<string, unknown>;
  instanceDisplay: string;
  matched: boolean;
  result: string;
  resultLabel: string;
  branchIndex: number;
  source?: Record<string, unknown>;
};

export type RuleRunResult = {
  mode: RuleRunMode;
  ruleId: string;
  ruleVersion: number;
  objectTypeId: string;
  indexName: string;
  defaultResult: string;
  scanned: number;
  matched: number;
  resultCounts: Record<string, number>;
  branchCounts: Record<string, number>;
  traceTotal: number;
  traceTruncated: boolean;
  trace: RuleRunTraceEntry[];
  instance?: RuleRunInstance;
};

export type RuleListResult = {
  entries: KnowledgeNetworkRule[];
  totalCount: number;
};
