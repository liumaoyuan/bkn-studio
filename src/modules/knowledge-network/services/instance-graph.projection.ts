/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  InstanceGraphData,
  InstanceGraphEdge,
  InstanceGraphNode,
} from "./instance-graph.service";

export type TemporalBridgeProjection = {
  collapsedCount: number;
  graph: InstanceGraphData;
};

function textOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  return "";
}

function isSnapshotType(node: InstanceGraphNode): boolean {
  return /(快照|snapshot|observation)/i.test(`${node.objectTypeId} ${node.objectTypeName}`);
}

function hasTemporalValidity(edge: InstanceGraphEdge): boolean {
  return Boolean(edge.validFrom || edge.validTo);
}

function neighborOf(edge: InstanceGraphEdge, nodeId: string): string | null {
  if (edge.source === nodeId) return edge.target;
  if (edge.target === nodeId) return edge.source;
  return null;
}

function roleRank(node: InstanceGraphNode): number {
  const label = `${node.objectTypeId} ${node.objectTypeName}`;
  if (/舰艇|舰船|ship|vessel|equipment/i.test(label)) return 0;
  if (/港区|区域|location|area|port|facility/i.test(label)) return 2;
  return 1;
}

function dateValue(value?: string | null): number | null {
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function intersectValidity(edges: readonly InstanceGraphEdge[]): {
  validFrom: string | null;
  validTo: string | null;
} {
  const starts = edges
    .map((edge) => dateValue(edge.validFrom))
    .filter((value): value is number => value !== null);
  const ends = edges.map((edge) => dateValue(edge.validTo));
  const validFrom = starts.length > 0 ? new Date(Math.max(...starts)).toISOString() : null;
  const validTo =
    ends.length === edges.length && ends.every((value): value is number => value !== null)
      ? new Date(Math.min(...ends)).toISOString()
      : null;
  return { validFrom, validTo };
}

function visibleProperties(row: Record<string, string | number>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith("_")));
}

/**
 * Folds temporal snapshot bridge nodes into direct entity-to-entity edges.
 *
 * A bridge is collapsed only when it is snapshot-like, has exactly two
 * temporal relations, and connects two different object types. The original
 * snapshot row is retained on the synthetic edge properties so details remain
 * inspectable while the canvas shows the domain path directly.
 */
export function collapseTemporalBridgeSnapshots(
  graph: InstanceGraphData,
): TemporalBridgeProjection {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const incidentByNode = new Map<string, InstanceGraphEdge[]>();
  for (const edge of graph.edges) {
    for (const nodeId of [edge.source, edge.target]) {
      const list = incidentByNode.get(nodeId) ?? [];
      list.push(edge);
      incidentByNode.set(nodeId, list);
    }
  }

  const candidates = new Map<
    string,
    { edges: InstanceGraphEdge[]; neighbors: InstanceGraphNode[] }
  >();
  for (const node of graph.nodes) {
    if (!isSnapshotType(node)) continue;
    const incident = incidentByNode.get(node.id) ?? [];
    if (incident.length !== 2 || !incident.every(hasTemporalValidity)) continue;
    const neighbors = incident
      .map((edge) => {
        const otherId = neighborOf(edge, node.id);
        return otherId ? nodeById.get(otherId) : undefined;
      })
      .filter((item): item is InstanceGraphNode => Boolean(item));
    if (
      neighbors.length !== 2 ||
      neighbors[0].id === neighbors[1].id ||
      neighbors[0].objectTypeId === neighbors[1].objectTypeId
    ) {
      continue;
    }
    candidates.set(node.id, { edges: incident, neighbors });
  }

  if (candidates.size === 0) {
    return { collapsedCount: 0, graph };
  }

  const removedEdgeIds = new Set<string>();
  const syntheticEdges: InstanceGraphEdge[] = [];
  const collapsedTypeIds = new Set<string>();
  for (const [snapshotId, candidate] of candidates) {
    const snapshot = nodeById.get(snapshotId);
    if (!snapshot) continue;
    collapsedTypeIds.add(snapshot.objectTypeId);
    candidate.edges.forEach((edge) => removedEdgeIds.add(edge.id));
    const [source, target] = [...candidate.neighbors].sort(
      (left, right) => roleRank(left) - roleRank(right) || left.id.localeCompare(right.id),
    );
    const activity =
      textOf(snapshot.row.activity) ||
      textOf(snapshot.row.status) ||
      textOf(snapshot.row.movement_state);
    syntheticEdges.push({
      id: `collapsed:${snapshotId}:${source.id}->${target.id}`,
      name:
        activity ||
        candidate.edges.find((edge) => neighborOf(edge, snapshotId) === target.id)?.name ||
        snapshot.objectTypeName,
      relationTypeId: "collapsed_temporal_bridge",
      source: source.id,
      target: target.id,
      ...intersectValidity(candidate.edges),
      properties: {
        ...visibleProperties(snapshot.row),
        snapshotInstanceId: snapshotId,
        snapshotObjectTypeId: snapshot.objectTypeId,
        snapshotObjectTypeName: snapshot.objectTypeName,
      },
    });
  }

  const nodes = graph.nodes.filter((node) => !candidates.has(node.id));
  const remainingTypeIds = new Set(nodes.map((node) => node.objectTypeId));
  const objectTypes = graph.objectTypes.filter(
    (item) => !collapsedTypeIds.has(item.id) || remainingTypeIds.has(item.id),
  );
  const edges = [...graph.edges.filter((edge) => !removedEdgeIds.has(edge.id)), ...syntheticEdges];

  return {
    collapsedCount: candidates.size,
    graph: {
      ...graph,
      edges,
      nodes,
      objectTypes,
      stats: {
        ...graph.stats,
        boundObjectTypes: objectTypes.filter((item) => item.bound).length,
        edges: edges.length,
        instances: nodes.length,
        objectTypes: objectTypes.length,
      },
    },
  };
}
