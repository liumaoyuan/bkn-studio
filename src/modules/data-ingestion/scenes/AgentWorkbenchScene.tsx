/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { IngestionAgentPanel } from "@/modules/data-ingestion/components/IngestionAgentPanel";
import type {
  ReportRuleAssignment,
  ReportRuleCategory,
} from "@/modules/report-graph/lib/report-rule-categories";

export type AgentWorkbenchSceneProps = {
  acceptedFileTypes?: string;
  agentKey?: string;
  canCreate?: boolean;
  canManage?: boolean;
  interactionDisabled?: boolean;
  messageContext?: string;
  ruleAssignments?: Partial<Record<ReportRuleCategory, ReportRuleAssignment>>;
  sessionScopeKey?: string;
  onDataChanged?: () => void | Promise<void>;
  showBatchPlans?: boolean;
  showCapabilityManagers?: boolean;
};

export function AgentWorkbenchScene(props: AgentWorkbenchSceneProps) {
  return <IngestionAgentPanel {...props} />;
}
