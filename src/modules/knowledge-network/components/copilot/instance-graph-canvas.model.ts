/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  InstanceGraphEdge,
  InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";

export type InstanceCanvasNode = {
  color?: string;
  confidence: number;
  entity_type: string;
  id: string;
  kind: "entity";
  label: string;
  status: string;
};

export type InstanceCanvasEdge = {
  assertion_id: string;
  confidence: number;
  event_id: null;
  id: string;
  kind: "direct" | "inferred";
  label: string;
  modality: string;
  occurred_at: null;
  predicate_id: string;
  source: string;
  status: string;
  target: string;
  valid_from: string | null;
  valid_to: string | null;
};

export type InstanceCanvasGraph = {
  edges: InstanceCanvasEdge[];
  instanceEdgeById: Map<string, InstanceGraphEdge>;
  instanceNodeById: Map<string, InstanceGraphNode>;
  nodes: InstanceCanvasNode[];
};

/**
 * Keeps the report-graph canvas independent from instance services while
 * retaining the original instance objects for selection and editing.
 */
export function buildInstanceCanvasGraph(
  instanceNodes: readonly InstanceGraphNode[],
  instanceEdges: readonly InstanceGraphEdge[],
): InstanceCanvasGraph {
  const instanceNodeById = new Map(instanceNodes.map((node) => [node.id, node]));
  const instanceEdgeById = new Map(instanceEdges.map((edge) => [edge.id, edge]));

  return {
    instanceEdgeById,
    instanceNodeById,
    nodes: instanceNodes.map((node) => ({
      color: node.color || "",
      confidence: 1,
      entity_type: node.objectTypeName || node.objectTypeId || "对象",
      id: node.id,
      kind: "entity",
      label: node.label || node.id,
      status: "active",
    })),
    edges: instanceEdges.map((edge) => ({
      assertion_id: edge.id,
      confidence: edge.manual ? 0.8 : 1,
      event_id: null,
      id: edge.id,
      kind: edge.manual ? "inferred" : "direct",
      label: edge.name || edge.relationTypeId,
      modality: edge.manual ? "manual" : "actual",
      occurred_at: null,
      predicate_id: edge.relationTypeId,
      source: edge.source,
      status: edge.manual ? "manual" : "mapped",
      target: edge.target,
      valid_from: edge.validFrom ?? null,
      valid_to: edge.validTo ?? null,
    })),
  };
}
