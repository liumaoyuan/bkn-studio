/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import {
  carryForwardStatefulEdges,
  edgeInterval,
  filterGraphEdges,
  type SharedTemporalContext,
} from "@/modules/report-graph/scenes/temporal";
import type { GraphEdge, GraphNode } from "@/modules/report-graph/types/report-graph";

function parseDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function edgeTime(edge: GraphEdge, basis: SharedTemporalContext["timeBasis"]) {
  return edgeInterval(edge, basis);
}

function resolveSnapshotTime(edges: GraphEdge[], context: SharedTemporalContext): Date | null {
  const explicit =
    parseDate(context.playheadAt) ?? (context.mode === "point" ? parseDate(context.at) : null);
  if (explicit) {
    return explicit;
  }
  const rangeEnd = parseDate(context.endAt);
  if (rangeEnd) {
    return rangeEnd;
  }
  let latest: Date | null = null;
  for (const edge of edges) {
    const interval = edgeTime(edge, context.timeBasis);
    const candidate = interval.start ?? interval.end;
    if (candidate && (!latest || candidate.valueOf() > latest.valueOf())) {
      latest = candidate;
    }
  }
  return latest;
}

/**
 * Render one time version only:
 * - temporary playhead when a change node was clicked
 * - selected range end otherwise
 * - latest observed time for an unbounded range
 *
 * Continuous relations are carried forward before the point filter so an
 * unchanged relation keeps being visible at later dates.
 */
export function buildCanonicalGraphVersion(
  nodes: GraphNode[],
  edges: GraphEdge[],
  context: SharedTemporalContext,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const carried = carryForwardStatefulEdges(edges, context);
  const snapshotTime = resolveSnapshotTime(edges, context);
  if (!snapshotTime) {
    return { nodes, edges: carried };
  }
  const snapshotContext: SharedTemporalContext = {
    ...context,
    mode: "point",
    at: snapshotTime.toISOString(),
    playheadAt: null,
  };
  return {
    nodes,
    edges: filterGraphEdges(carried, snapshotContext),
  };
}

function uniqueValues(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function mergeSnapshotEdges(edges: GraphEdge[]): GraphEdge[] {
  const groups = new Map<string, GraphEdge[]>();
  const order: string[] = [];
  for (const edge of edges) {
    const key = [
      edge.source,
      edge.target ?? "",
      edge.label,
      edge.kind,
      edge.modality,
      edge.source_stance ?? "",
      edge.status,
    ].join("\u0000");
    if (!groups.has(key)) {
      groups.set(key, []);
      order.push(key);
    }
    groups.get(key)?.push(edge);
  }
  return order.map((key) => {
    const group = groups.get(key) ?? [];
    if (group.length === 1) {
      return group[0];
    }
    const representative = [...group].sort((left, right) => {
      const leftTime =
        parseDate(left.occurred_at)?.valueOf() ?? parseDate(left.valid_from)?.valueOf() ?? 0;
      const rightTime =
        parseDate(right.occurred_at)?.valueOf() ?? parseDate(right.valid_from)?.valueOf() ?? 0;
      return rightTime - leftTime || right.confidence - left.confidence;
    })[0];
    const assertionIds = uniqueValues(
      group.flatMap((edge) =>
        edge.assertion_ids?.length ? edge.assertion_ids : [edge.assertion_id],
      ),
    );
    const evidenceIds = uniqueValues(group.flatMap((edge) => edge.evidence_ids ?? []));
    const starts = group
      .map((edge) => parseDate(edge.valid_from) ?? parseDate(edge.occurred_at))
      .filter((value): value is Date => Boolean(value));
    const ends = group
      .map((edge) => parseDate(edge.valid_to))
      .filter((value): value is Date => Boolean(value));
    const openEnded = group.some((edge) => !edge.valid_to);
    const earliestStart = starts.sort((left, right) => left.valueOf() - right.valueOf())[0];
    const latestEnd = ends.sort((left, right) => right.valueOf() - left.valueOf())[0];
    return {
      ...representative,
      assertion_id: representative.assertion_id || assertionIds[0] || "",
      assertion_ids: assertionIds,
      evidence_ids: evidenceIds,
      support_count: group.reduce((total, edge) => total + Math.max(1, edge.support_count ?? 1), 0),
      valid_from: earliestStart?.toISOString() ?? representative.valid_from,
      valid_to: openEnded ? null : (latestEnd?.toISOString() ?? representative.valid_to),
      validity_state: openEnded ? "open" : representative.validity_state,
      confidence: Math.max(...group.map((edge) => edge.confidence)),
    };
  });
}

/**
 * Produce a compact canonical overview:
 * - event-context edges whose event already has an entity relation are hidden
 *   (they remain available in the dedicated timeline)
 * - repeated observations of one unchanged relation become one edge
 * - entities without a visible relation are removed from the overview
 */
export function collapseOverviewGraph(
  nodes: GraphNode[],
  edges: GraphEdge[],
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const kindById = new Map(nodes.map((node) => [node.id, node.kind]));
  const semanticEventIds = new Set(
    edges
      .filter(
        (edge) =>
          edge.event_id &&
          kindById.get(edge.source) !== "event" &&
          Boolean(edge.target) &&
          kindById.get(edge.target as string) !== "event",
      )
      .map((edge) => edge.event_id as string),
  );
  const visibleEdges = edges.filter((edge) => {
    const sourceKind = kindById.get(edge.source);
    const targetKind = edge.target ? kindById.get(edge.target) : undefined;
    const touchesEvent = sourceKind === "event" || targetKind === "event";
    if (!touchesEvent) {
      return true;
    }
    return !edge.event_id || !semanticEventIds.has(edge.event_id);
  });
  const mergedEdges = mergeSnapshotEdges(visibleEdges);
  const connectedNodeIds = new Set<string>();
  for (const edge of mergedEdges) {
    connectedNodeIds.add(edge.source);
    if (edge.target) {
      connectedNodeIds.add(edge.target);
    }
  }
  return {
    nodes: nodes.filter((node) => connectedNodeIds.has(node.id)),
    edges: mergedEdges,
  };
}
