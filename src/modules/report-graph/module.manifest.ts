/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export const reportGraphModuleManifest = {
  id: "report-graph",
  name: "Report Graph",
  permissions: ["data_ingestion:view", "data_ingestion:agent_use"],
  requiresShell: true,
  supportsEmbedded: true,
  supportsReadOnly: false,
  services: ["data-ingestion/report-graph", "data-ingestion/agent"],
  scenes: [
    {
      id: "report-graph.workbench",
      exportName: "ReportGraphWorkbenchScene",
      description:
        "Report extraction tasks, entities, relation facts, timeline, evidence, review, lexicon, graph sync, and evaluation.",
      inputs: [],
    },
    {
      id: "report-graph.agent",
      exportName: "ReportGraphAgentPage",
      description: "Dedicated report ingestion agent with report-only tools and skill.",
      inputs: [],
    },
  ],
} as const;
