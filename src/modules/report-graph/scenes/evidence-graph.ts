/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { GraphEdge, GraphNode } from "@/modules/report-graph/types/report-graph";

const SUMMARY_NODE_KINDS = new Set<GraphNode["kind"]>(["entity", "event"]);

export function compactEvidenceGraph(nodes: GraphNode[], edges: GraphEdge[]) {
  const visibleNodes = nodes.filter((node) => SUMMARY_NODE_KINDS.has(node.kind));
  const visibleIds = new Set(visibleNodes.map((node) => node.id));
  const grouped = new Map<string, GraphEdge>();
  for (const edge of edges) {
    if (!visibleIds.has(edge.source) || !edge.target || !visibleIds.has(edge.target)) {
      continue;
    }
    const key = [
      edge.source,
      edge.target,
      edge.label,
      edge.kind,
      edge.event_id ?? "",
      edge.occurred_at ?? "",
      edge.valid_from ?? "",
      edge.valid_to ?? "",
      edge.modality,
    ].join("\u0000");
    const current = grouped.get(key);
    if (!current) {
      grouped.set(key, {
        ...edge,
        assertion_ids: edge.assertion_ids?.length
          ? [...new Set(edge.assertion_ids)]
          : edge.assertion_id
            ? [edge.assertion_id]
            : [],
        support_count: Math.max(1, edge.support_count ?? 1),
      });
      continue;
    }
    const assertionIds = new Set([
      ...(current.assertion_ids ?? []),
      ...(edge.assertion_ids ?? []),
      ...(edge.assertion_id ? [edge.assertion_id] : []),
    ]);
    grouped.set(key, {
      ...current,
      assertion_ids: [...assertionIds],
      support_count: (current.support_count ?? 1) + Math.max(1, edge.support_count ?? 1),
      confidence: Math.max(current.confidence, edge.confidence),
    });
  }
  return {
    nodes: visibleNodes,
    edges: [...grouped.values()],
  };
}
