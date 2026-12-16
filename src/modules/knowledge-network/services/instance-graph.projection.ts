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

export const SHIP_CURRENT_AT_RELATION_ID = "navy_port_ship_current_at";

export type EventTimelineProjection = {
  derivedCount: number;
  eventCount: number;
  graph: InstanceGraphData;
};

function textOf(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  return "";
}

function visibleProperties(row: Record<string, string | number>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith("_")));
}

function isEventNode(node: InstanceGraphNode): boolean {
  return (
    node.objectTypeId === "navy_port_event" ||
    (Boolean(textOf(node.row.event_id)) && /事件|event/i.test(node.objectTypeName))
  );
}

function businessKey(node: InstanceGraphNode, keys: readonly string[]): string {
  for (const key of keys) {
    const value = textOf(node.row[key]);
    if (value) return value;
  }
  return textOf(node.row._instance_id) || node.id;
}

/**
 * Event-driven timeline projection.
 *
 * Events remain the causal records in the ontology. The view keeps stable
 * entity nodes and projects each event to the explicitly declared
 * `舰艇 → 当前位于 → 港区区域` derived relation. No undeclared relation type is
 * synthesized: if the ontology does not declare that relation, the raw graph
 * is returned unchanged.
 */
export function projectEventTimelineGraph(graph: InstanceGraphData): EventTimelineProjection {
  const derivedRelation =
    graph.relations.find((item) => item.id === SHIP_CURRENT_AT_RELATION_ID) ??
    graph.relations.find((item) => /当前位于/.test(item.name));
  if (!derivedRelation) {
    return { derivedCount: 0, eventCount: 0, graph };
  }

  const eventNodes = graph.nodes.filter(isEventNode);
  if (eventNodes.length === 0) {
    return { derivedCount: 0, eventCount: 0, graph };
  }

  const eventIds = new Set(eventNodes.map((node) => node.id));
  const sourceNodes = graph.nodes.filter(
    (node) => node.objectTypeId === derivedRelation.sourceObjectTypeId && !eventIds.has(node.id),
  );
  const targetNodes = graph.nodes.filter(
    (node) => node.objectTypeId === derivedRelation.targetObjectTypeId && !eventIds.has(node.id),
  );
  const sourceByBusinessId = new Map<string, InstanceGraphNode>();
  for (const node of sourceNodes) {
    for (const key of ["instance_id", "ship_id", "id"]) {
      const value = businessKey(node, [key]);
      if (value) {
        sourceByBusinessId.set(value, node);
        break;
      }
    }
  }
  const targetByBusinessId = new Map<string, InstanceGraphNode>();
  for (const node of targetNodes) {
    const value = businessKey(node, ["location_id", "id"]);
    if (value) targetByBusinessId.set(value, node);
  }

  const incidentByEvent = new Map<string, InstanceGraphEdge[]>();
  for (const edge of graph.edges) {
    for (const eventId of eventIds) {
      if (edge.source === eventId || edge.target === eventId) {
        const list = incidentByEvent.get(eventId) ?? [];
        list.push(edge);
        incidentByEvent.set(eventId, list);
      }
    }
  }

  const derivedEdges: InstanceGraphEdge[] = [];
  for (const eventNode of eventNodes) {
    const row = eventNode.row;
    const incident = incidentByEvent.get(eventNode.id) ?? [];
    const shipId = textOf(row.ship_id);
    const locationId = textOf(row.location_id) || textOf(row.to_location_id);
    const ship =
      sourceByBusinessId.get(shipId) ??
      incident
        .map((edge) =>
          sourceNodes.find((node) => node.id === edge.target || node.id === edge.source),
        )
        .find(Boolean);
    const area = targetByBusinessId.get(locationId);
    if (!ship || !area) continue;

    const validityFrom = textOf(row.valid_from) || textOf(row.occurred_at);
    const validityTo = textOf(row.valid_to);
    const eventId = textOf(row.event_id) || eventNode.id;
    const eventName =
      textOf(row.event_name) || textOf(row.activity) || textOf(row.event_type) || eventNode.label;
    derivedEdges.push({
      id: `${derivedRelation.id}:${eventId}:${ship.id}->${area.id}`,
      name: derivedRelation.name,
      relationTypeId: derivedRelation.id,
      source: ship.id,
      target: area.id,
      validFrom: validityFrom || null,
      validTo: validityTo || null,
      properties: {
        ...visibleProperties(row),
        eventId,
        eventName,
        eventType: textOf(row.event_type),
        eventSourceNodeId: eventNode.id,
      },
    });
  }

  const removedEdgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (
      (eventIds.has(edge.source) || eventIds.has(edge.target)) &&
      edge.relationTypeId !== derivedRelation.id
    ) {
      removedEdgeIds.add(edge.id);
    }
  }
  const nodes = graph.nodes.filter((node) => !eventIds.has(node.id));
  const remainingTypeIds = new Set(nodes.map((node) => node.objectTypeId));
  const objectTypes = graph.objectTypes.filter(
    (item) => item.id !== "navy_port_event" && remainingTypeIds.has(item.id),
  );
  const edges = [...graph.edges.filter((edge) => !removedEdgeIds.has(edge.id)), ...derivedEdges];
  const edgeCountByRelation = new Map<string, number>();
  for (const edge of edges) {
    edgeCountByRelation.set(
      edge.relationTypeId,
      (edgeCountByRelation.get(edge.relationTypeId) ?? 0) + 1,
    );
  }
  const relations = graph.relations
    .filter(
      (relation) =>
        relation.id === derivedRelation.id || (edgeCountByRelation.get(relation.id) ?? 0) > 0,
    )
    .map((relation) => ({
      ...relation,
      edges: edgeCountByRelation.get(relation.id) ?? 0,
    }));
  const connectableRelations = relations.filter((relation) => relation.edges > 0).length;
  const emptyRelations = relations.filter((relation) => relation.edges === 0).length;

  return {
    derivedCount: derivedEdges.length,
    eventCount: eventNodes.length,
    graph: {
      ...graph,
      edges,
      nodes,
      objectTypes,
      relations,
      stats: {
        ...graph.stats,
        boundObjectTypes: objectTypes.filter((item) => item.bound).length,
        connectableRelations,
        droppedKeys: relations.reduce((total, relation) => total + relation.droppedKeys, 0),
        edges: edges.length,
        emptyRelations,
        instances: nodes.length,
        objectTypes: objectTypes.length,
        relations: relations.length,
      },
    },
  };
}

/**
 * Adds the raw event nodes and their ontology-declared relations for one frame.
 *
 * The default timeline projection deliberately hides event nodes so the main
 * graph stays focused on stable entities. When a user explicitly expands the
 * current frame, this overlay restores only the events that started in that
 * frame and the relations already present in the instance graph. It does not
 * synthesize new event edges.
 */
export function expandEventTimelineGraphForFrame(
  graph: InstanceGraphData,
  rawGraph: InstanceGraphData,
  frameTime: number | null,
): InstanceGraphData {
  if (frameTime === null) return graph;

  const frameEventNodes = rawGraph.nodes.filter((node) => {
    if (!isEventNode(node)) return false;
    const startedAt = new Date(
      textOf(node.row.valid_from) || textOf(node.row.occurred_at),
    ).getTime();
    return Number.isFinite(startedAt) && Math.abs(startedAt - frameTime) <= 1000;
  });
  if (frameEventNodes.length === 0) return graph;

  const eventIds = new Set(frameEventNodes.map((node) => node.id));
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  for (const eventNode of frameEventNodes) {
    if (!nodesById.has(eventNode.id)) nodesById.set(eventNode.id, eventNode);
  }

  const existingEdgeIds = new Set(graph.edges.map((edge) => edge.id));
  const eventEdges = rawGraph.edges.filter(
    (edge) =>
      !existingEdgeIds.has(edge.id) &&
      (eventIds.has(edge.source) || eventIds.has(edge.target)) &&
      nodesById.has(edge.source) &&
      nodesById.has(edge.target),
  );
  const edges = [...graph.edges, ...eventEdges];
  const nodes = [...nodesById.values()];

  const objectTypesById = new Map(graph.objectTypes.map((item) => [item.id, item]));
  const eventTypeIds = new Set(frameEventNodes.map((node) => node.objectTypeId));
  for (const eventType of rawGraph.objectTypes) {
    if (eventTypeIds.has(eventType.id)) {
      objectTypesById.set(eventType.id, {
        ...eventType,
        instanceCount: frameEventNodes.filter((node) => node.objectTypeId === eventType.id).length,
        loaded: true,
      });
    }
  }
  const objectTypes = [...objectTypesById.values()];

  const edgeCountByRelation = new Map<string, number>();
  for (const edge of edges) {
    edgeCountByRelation.set(
      edge.relationTypeId,
      (edgeCountByRelation.get(edge.relationTypeId) ?? 0) + 1,
    );
  }
  const relationsById = new Map(graph.relations.map((relation) => [relation.id, relation]));
  const eventRelationIds = new Set(eventEdges.map((edge) => edge.relationTypeId));
  for (const relationId of eventRelationIds) {
    if (relationsById.has(relationId)) continue;
    const rawRelation = rawGraph.relations.find((relation) => relation.id === relationId);
    if (rawRelation) relationsById.set(relationId, rawRelation);
  }
  const relations = [...relationsById.values()].map((relation) => ({
    ...relation,
    edges: edgeCountByRelation.get(relation.id) ?? 0,
  }));

  return {
    ...graph,
    edges,
    nodes,
    objectTypes,
    relations,
    stats: {
      ...graph.stats,
      boundObjectTypes: objectTypes.filter((item) => item.bound).length,
      connectableRelations: relations.filter((relation) => relation.edges > 0).length,
      droppedKeys: relations.reduce((total, relation) => total + relation.droppedKeys, 0),
      edges: edges.length,
      emptyRelations: relations.filter((relation) => relation.edges === 0).length,
      instances: nodes.length,
      objectTypes: objectTypes.length,
      relations: relations.length,
    },
  };
}
