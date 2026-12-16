/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { InstanceGraphData } from "./instance-graph.service";
import {
  expandEventTimelineGraphForFrame,
  projectEventTimelineGraph,
} from "./instance-graph.projection";

const graph: InstanceGraphData = {
  nodes: [
    {
      id: "ship-1",
      label: "D-203",
      objectTypeId: "ship",
      objectTypeName: "舰艇",
      row: { instance_id: "D-203" },
    },
    {
      id: "area-1",
      label: "南部主码头",
      objectTypeId: "area",
      objectTypeName: "港区区域",
      row: { location_id: "LOC-SOUTH_QUAY" },
    },
    {
      id: "event-1",
      label: "出航准备",
      objectTypeId: "navy_port_event",
      objectTypeName: "事件",
      row: {
        description: "南部主码头 · 出航准备",
        event_id: "EVENT-1",
        event_name: "出航准备",
        event_type: "状态变更",
        location_id: "LOC-SOUTH_QUAY",
        occurred_at: "2026-06-12T02:00:00.000Z",
        ship_id: "D-203",
        valid_from: "2026-06-12T02:00:00.000Z",
        valid_to: "2026-06-13T02:00:00.000Z",
      },
    },
  ],
  edges: [
    {
      id: "involves:event-1->ship-1",
      name: "涉及舰艇",
      relationTypeId: "event_involves_ship",
      source: "event-1",
      target: "ship-1",
      validFrom: "2026-06-12T02:00:00.000Z",
      validTo: "2026-06-13T02:00:00.000Z",
    },
    {
      id: "occurred:event-1->area-1",
      name: "发生于",
      relationTypeId: "event_occurred_at",
      source: "event-1",
      target: "area-1",
      validFrom: "2026-06-12T02:00:00.000Z",
      validTo: "2026-06-13T02:00:00.000Z",
    },
  ],
  objectTypes: [
    { bound: true, id: "ship", instanceCount: 1, loaded: true, name: "舰艇" },
    { bound: true, id: "area", instanceCount: 1, loaded: true, name: "港区区域" },
    {
      bound: true,
      id: "navy_port_event",
      instanceCount: 1,
      loaded: true,
      name: "事件",
    },
  ],
  relations: [
    {
      droppedKeys: 0,
      edges: 1,
      id: "event_involves_ship",
      loaded: true,
      name: "涉及舰艇",
      sourceObjectTypeId: "navy_port_event",
      sourceObjectTypeName: "事件",
      targetObjectTypeId: "ship",
      targetObjectTypeName: "舰艇",
    },
    {
      droppedKeys: 0,
      edges: 1,
      id: "event_occurred_at",
      loaded: true,
      name: "发生于",
      sourceObjectTypeId: "navy_port_event",
      sourceObjectTypeName: "事件",
      targetObjectTypeId: "area",
      targetObjectTypeName: "港区区域",
    },
    {
      droppedKeys: 0,
      edges: 0,
      id: "navy_port_ship_current_at",
      loaded: true,
      name: "当前位于",
      sourceObjectTypeId: "ship",
      sourceObjectTypeName: "舰艇",
      targetObjectTypeId: "area",
      targetObjectTypeName: "港区区域",
    },
  ],
  stats: {
    boundObjectTypes: 3,
    connectableRelations: 1,
    droppedKeys: 0,
    edges: 2,
    emptyRelations: 1,
    instances: 3,
    objectTypes: 3,
    relations: 1,
    truncated: false,
    truncatedEdges: false,
    truncatedInstances: false,
  },
};

describe("event timeline graph projection", () => {
  it("derives only the ontology-declared current-position relation from events", () => {
    const projection = projectEventTimelineGraph(graph);

    expect(projection.eventCount).toBe(1);
    expect(projection.derivedCount).toBe(1);
    expect(projection.graph.nodes.map((node) => node.id)).toEqual(["ship-1", "area-1"]);
    expect(projection.graph.edges).toHaveLength(1);
    expect(projection.graph.edges[0]).toMatchObject({
      name: "当前位于",
      relationTypeId: "navy_port_ship_current_at",
      source: "ship-1",
      target: "area-1",
      validFrom: "2026-06-12T02:00:00.000Z",
      validTo: "2026-06-13T02:00:00.000Z",
    });
    expect(projection.graph.edges[0]?.properties).toMatchObject({
      eventId: "EVENT-1",
      eventName: "出航准备",
      eventType: "状态变更",
    });
    expect(projection.graph.objectTypes.map((item) => item.id)).toEqual(["ship", "area"]);
    expect(projection.graph.relations).toHaveLength(1);
    expect(projection.graph.relations[0]).toMatchObject({
      edges: 1,
      id: "navy_port_ship_current_at",
    });
    expect(projection.graph.stats).toMatchObject({
      connectableRelations: 1,
      edges: 1,
      emptyRelations: 0,
      instances: 2,
      objectTypes: 2,
      relations: 1,
    });
  });

  it("does not synthesize edges when the ontology has not declared the derived relation", () => {
    const noDerivedGraph = {
      ...graph,
      relations: [],
    };
    const projection = projectEventTimelineGraph(noDerivedGraph);

    expect(projection.derivedCount).toBe(0);
    expect(projection.graph).toBe(noDerivedGraph);
  });

  it("restores only the selected frame's raw event nodes and declared event relations", () => {
    const projection = projectEventTimelineGraph(graph);
    const expanded = expandEventTimelineGraphForFrame(
      projection.graph,
      graph,
      new Date("2026-06-12T02:00:00.000Z").getTime(),
    );

    expect(expanded.nodes.map((node) => node.id)).toEqual(["ship-1", "area-1", "event-1"]);
    expect(expanded.edges.map((edge) => edge.relationTypeId)).toEqual([
      "navy_port_ship_current_at",
      "event_involves_ship",
      "event_occurred_at",
    ]);
    expect(expanded.objectTypes).toContainEqual(
      expect.objectContaining({ id: "navy_port_event", instanceCount: 1, loaded: true }),
    );
    expect(expanded.relations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ edges: 1, id: "event_involves_ship" }),
        expect.objectContaining({ edges: 1, id: "event_occurred_at" }),
        expect.objectContaining({ edges: 1, id: "navy_port_ship_current_at" }),
      ]),
    );
    expect(expanded.stats).toMatchObject({
      connectableRelations: 3,
      edges: 3,
      emptyRelations: 0,
      instances: 3,
      objectTypes: 3,
      relations: 3,
    });
  });

  it("returns the compact projection when the selected frame has no event", () => {
    const projection = projectEventTimelineGraph(graph);
    const expanded = expandEventTimelineGraphForFrame(
      projection.graph,
      graph,
      new Date("2026-06-11T02:00:00.000Z").getTime(),
    );

    expect(expanded).toBe(projection.graph);
  });
});
