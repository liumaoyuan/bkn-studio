/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type RuleConclusionType = "action";
export type RuleLevel = "low" | "medium" | "high" | "critical";
export type RuleStatus = "draft" | "enabled" | "disabled";
export type RuleRunMode = "single" | "list";

/**
 * Direction of a direct relation used by an associated condition. `forward` means the branch
 * subject is the relation source; `backward` means it is the relation target.
 */
export type RuleRelationDirection = "forward" | "backward";

export type RuleConditionValue =
  string | number | boolean | Array<string | number | boolean> | null;

export type RulePropertyOperand = {
  field: string;
  path?: RuleActionScope[];
  aggregate: "single" | "sum";
  group_by?: string[];
  latest_by?: string;
};

/**
 * One node of a rule condition tree; the shape mirrors the backend JSON. A group node carries only
 * `operation` (`and`/`or`) and `sub_conditions`; a leaf carries the object type that owns the field
 * and, for an associated leaf, the direct relation and direction that lead to it from the subject.
 */
export type RuleCondition = {
  object_type_id?: string;
  relation_type_id?: string;
  relation_direction?: RuleRelationDirection;
  field?: string;
  operation?: string;
  value?: RuleConditionValue;
  value_from?: "const" | "property";
  compare_property?: RulePropertyOperand;
  sub_conditions?: RuleCondition[];
};

export type RulePropertyOption = {
  name: string;
  displayName: string;
  type: string;
  primaryKey?: boolean;
};

/** The built-in action kinds a branch can produce. */
export type RuleActionKind = "text" | "create_object" | "execute_operation" | "update_property";

/** A missing scope refers to the branch subject. Related fields keep their exact path. */
export type RuleActionScope = {
  object_type_id: string;
  relation_type_id: string;
  relation_direction: RuleRelationDirection;
};

export type RuleInstanceScope =
  | RuleActionScope
  | {
      object_type_id: string;
      relation_type_id?: undefined;
      relation_direction?: undefined;
    };

export type RuleActionValueSource =
  | { kind: "auto_id" }
  | { kind: "branch_instance"; scope: RuleInstanceScope }
  | { kind: "const"; value: string | number | boolean | null }
  | { kind: "instance_property"; property: string; scope?: RuleActionScope }
  | { kind: "target_property"; property: string };

export type RuleActionPropertyValue = {
  property: string;
  value: RuleActionValueSource;
};

export type RuleActionParameterValue = {
  name: string;
  value: RuleActionValueSource;
};

export type RuleActionFunctionRef = {
  boxId: string;
  toolId: string;
  toolName?: string;
};

export type RuleAction =
  | { kind: "text"; template: string }
  | { kind: "create_object"; objectTypeId: string; properties: RuleActionPropertyValue[] }
  | {
      kind: "execute_operation";
      targetType: "action_type" | "function";
      actionTypeId?: string;
      function?: RuleActionFunctionRef;
      parameters: RuleActionParameterValue[];
    }
  | {
      kind: "update_property";
      /**
       * The object type whose instances are updated. It is either the branch subject (relation
       * fields empty) or an object type reached through a relation scope already used by the
       * branch condition.
       */
      updateTargetTypeId: string;
      updateTargetRelationTypeId?: string;
      updateTargetRelationDirection?: RuleRelationDirection;
      properties: RuleActionPropertyValue[];
    };

/** One ordered branch: which object type's instances it applies to, its condition, its action. */
export type RuleBranch = {
  triggerEvent?: "delete";
  onlyOnEnter?: boolean;
  objectTypeId: string;
  condition: RuleCondition;
  action: RuleAction;
  additionalActions?: RuleAction[];
};

/**
 * A branch being edited. The action starts absent so the user has to choose one; the editor only
 * turns a draft into a `RuleBranch` once validation has confirmed an action is configured.
 */
export type RuleBranchDraft = Omit<RuleBranch, "action"> & { action?: RuleAction };

export type KnowledgeNetworkRule = {
  id: string;
  name: string;
  tags: string[];
  comment: string;
  icon: string;
  color: string;
  knId: string;
  branch: string;
  riskTypeId: string;
  conclusionType: RuleConclusionType;
  branches: RuleBranch[];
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
  riskTypeId: string;
  branches: RuleBranch[];
  level: RuleLevel;
  status: RuleStatus;
};

export type RuleListQuery = {
  keyword?: string;
  status?: RuleStatus;
  page?: number;
  pageSize?: number;
};

/** Primary key property name → value for one instance. */
export type RuleInstanceIdentity = Record<string, string | number | boolean>;

/** A trial execution request. It is read-only: nothing is written or called. */
export type RuleRunRequest = {
  branch?: string;
  /** The object type whose instances are evaluated; must be used by at least one branch. */
  objectTypeId?: string;
  /** Instances to run the rule against; repeated identities are run once. */
  instanceIdentities: RuleInstanceIdentity[];
  traceLimit?: number;
  includeSource?: boolean;
};

/** One resolved property change of a previewed update target. */
export type RuleActionPreviewUpdateValue = {
  property: string;
  previous?: unknown;
  value?: unknown;
  sourceKind?: string;
  warning?: string;
};

/** One instance an `update_property` action would modify. Building it never writes the instance. */
export type RuleActionPreviewUpdate = {
  targetKind: string;
  objectTypeId: string;
  relationTypeId?: string;
  relationDirection?: string;
  instanceId: string;
  instanceDisplay: string;
  primaryKeyValues?: Record<string, unknown>;
  properties: RuleActionPreviewUpdateValue[];
};

/**
 * The preview of the action a matched branch produces. A trial execution never executes anything:
 * values are resolved (template rendered, constants/instance properties substituted) but nothing
 * is written or called.
 */
export type RuleActionPreview = {
  kind: RuleActionKind;
  text?: string;
  objectTypeId?: string;
  properties?: Array<{ property: string; value: unknown }>;
  targetType?: "action_type" | "function";
  actionTypeId?: string;
  function?: RuleActionFunctionRef;
  parameters?: Array<{ name: string; value: unknown }>;
  updates?: RuleActionPreviewUpdate[];
  updateTotal?: number;
  updatesTruncated?: boolean;
  warnings?: string[];
};

export type RuleRunTraceEntry = {
  instanceId: string;
  instanceDisplay: string;
  matched: boolean;
  objectTypeId: string;
  branchIndex: number;
  action?: RuleActionPreview;
  actions?: RuleActionPreview[];
};

export type RuleRunInstance = RuleRunTraceEntry & {
  primaryKeyValues?: Record<string, unknown>;
  source?: Record<string, unknown>;
};

export type RuleRunResult = {
  mode: RuleRunMode;
  ruleId: string;
  ruleVersion: number;
  objectTypeId: string;
  indexName: string;
  /** Counters satisfy `scanned = matched + unmatched`. */
  scanned: number;
  matched: number;
  unmatched: number;
  branchCounts: Record<string, number>;
  traceTotal: number;
  traceTruncated: boolean;
  trace: RuleRunTraceEntry[];
  instance?: RuleRunInstance;
};

/** Outcome of one action applied by a real execution. */
export type RuleExecuteStatus = "succeeded" | "partial" | "failed" | "skipped" | "accepted";

/** The real execution request: every matched instance runs its branch actions. */
export type RuleExecuteRequest = {
  branch?: string;
  /** The object type whose instances are evaluated; must be used by at least one branch. */
  objectTypeId?: string;
  instanceIdentities: RuleInstanceIdentity[];
};

/** The outcome of one update_property target change. */
export type RuleActionExecutionUpdate = RuleActionPreviewUpdate & {
  status: RuleExecuteStatus;
  error?: string;
};

/** The object instance created by a create_object action. */
export type RuleCreatedInstance = {
  objectTypeId: string;
  instanceId: string;
  primaryKeyValues?: Record<string, unknown>;
};

/** The real outcome of one action applied to one matched instance. */
export type RuleActionExecution = {
  actionTypeId?: string;
  kind: RuleActionKind;
  status: RuleExecuteStatus;
  updates?: RuleActionExecutionUpdate[];
  updateTotal?: number;
  created?: RuleCreatedInstance;
  /** ontology-query execution ID for an accepted asynchronous action type. */
  executionId?: string;
  warnings?: string[];
  error?: string;
};

export type RuleExecuteInstanceResult = {
  instanceId: string;
  instanceDisplay: string;
  matched: boolean;
  objectTypeId: string;
  branchIndex: number;
  action?: RuleActionExecution;
  actions?: RuleActionExecution[];
};

/**
 * The result of a real execution. Execution is not atomic: every instance and every write target
 * reports its own status, and a failure does not roll back writes that already succeeded.
 */
export type RuleExecuteResult = {
  mode: RuleRunMode;
  ruleId: string;
  ruleVersion: number;
  objectTypeId: string;
  indexName: string;
  /** Counters satisfy `scanned = matched + unmatched`. */
  scanned: number;
  matched: number;
  unmatched: number;
  succeeded: number;
  partial: number;
  failed: number;
  skipped: number;
  accepted: number;
  results: RuleExecuteInstanceResult[];
};

export type RuleListResult = {
  entries: KnowledgeNetworkRule[];
  totalCount: number;
};

/** The instance write or manual request that started the run. */
export type RuleRunLogTriggerEvent = "create" | "update" | "delete" | "manual" | "existing";

/**
 * A run log state. `running`, `unmatched` and `error` are not execution outcomes: the rule is
 * still evaluating, the written instance matched no branch, or the execution could not start.
 */
export type RuleRunLogStatus =
  "running" | "unmatched" | "succeeded" | "partial" | "failed" | "skipped" | "accepted" | "error";

/** A single rule evaluation in a manual or instance-triggered chain. */
export type RuleRunLog = {
  chainId?: string;
  parentRunId?: string;
  depth?: number;
  skipReason?: string;
  id: string;
  knId: string;
  branch: string;
  triggerId: string;
  ruleId: string;
  ruleName: string;
  ruleVersion: number;
  triggerSource: string;
  triggerEvent: RuleRunLogTriggerEvent;
  objectTypeId: string;
  instanceId: string;
  instanceDisplay: string;
  status: RuleRunLogStatus;
  matched: boolean;
  branchIndex: number;
  actionKind?: RuleActionKind;
  error?: string;
  /** The full backend execution result; its shape is versioned with the rule engine. */
  result?: unknown;
  actionResults?: RuleActionExecution[];
  accountId?: string;
  accountType?: string;
  createTime: number;
  updateTime: number;
};

export type RuleRunLogQuery = {
  chainId?: string;
  page?: number;
  pageSize?: number;
  triggerEvent?: RuleRunLogTriggerEvent;
  status?: RuleRunLogStatus;
};

export type RuleRunLogListResult = {
  entries: RuleRunLog[];
  totalCount: number;
};
