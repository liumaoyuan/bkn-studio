/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { InstanceGraphData } from "./instance-graph.service";
import { collapseTemporalBridgeSnapshots } from "./instance-graph.projection";

const graph: InstanceGraphData = {
  nodes: [
    {
      id: "ship-1",
      label: "D-203",
      objectTypeId: "ship",
      objectTypeName: "舰艇",
      row: {},
    },
    {
      id: "area-1",
      label: "南部主码头",
      objectTypeId: "area",
      objectTypeName: "港区区域",
      row: {},
    },
    {
      id: "snapshot-1",
      label: "出航准备",
      objectTypeId: "activity_snapshot",
      objectTypeName: "活动快照",
      row: {
        activity: "出航准备",
        movement_state: "靠泊",
        frame_id: "frame-12",
      },
    },
  ],
  edges: [
    {
      id: "observes:snapshot-1->ship-1",
      name: "观测舰艇",
      relationTypeId: "observes",
      source: "snapshot-1",
      target: "ship-1",
      validFrom: "2026-06-12T02:00:00.000Z",
      validTo: "2026-06-13T02:00:00.000Z",
    },
    {
      id: "located:snapshot-1->area-1",
      name: "发生于",
      relationTypeId: "located",
      source: "snapshot-1",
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
      id: "activity_snapshot",
      instanceCount: 1,
      loaded: true,
      name: "活动快照",
    },
  ],
  relations: [],
  stats: {
    boundObjectTypes: 3,
    connectableRelations: 2,
    droppedKeys: 0,
    edges: 2,
    emptyRelations: 0,
    instances: 3,
    objectTypes: 3,
    relations: 2,
    truncated: false,
    truncatedEdges: false,
    truncatedInstances: false,
  },
};

describe("instance graph temporal bridge projection", () => {
  it("folds a snapshot bridge into a direct ship-to-area relation", () => {
    const projection = collapseTemporalBridgeSnapshots(graph);

    expect(projection.collapsedCount).toBe(1);
    expect(projection.graph.nodes.map((node) => node.id)).toEqual(["ship-1", "area-1"]);
    expect(projection.graph.edges).toHaveLength(1);
    expect(projection.graph.edges[0]).toMatchObject({
      name: "出航准备",
      relationTypeId: "collapsed_temporal_bridge",
      source: "ship-1",
      target: "area-1",
      validFrom: "2026-06-12T02:00:00.000Z",
      validTo: "2026-06-13T02:00:00.000Z",
    });
    expect(projection.graph.edges[0]?.properties).toMatchObject({
      frame_id: "frame-12",
      snapshotInstanceId: "snapshot-1",
    });
    expect(projection.graph.objectTypes.map((item) => item.id)).toEqual(["ship", "area"]);
    expect(projection.graph.stats).toMatchObject({
      boundObjectTypes: 2,
      edges: 1,
      instances: 2,
      objectTypes: 2,
    });
  });

  it("keeps non-snapshot bridge nodes visible", () => {
    const projection = collapseTemporalBridgeSnapshots({
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "snapshot-1"
          ? { ...node, objectTypeId: "event", objectTypeName: "事件" }
          : node,
      ),
    });

    expect(projection.collapsedCount).toBe(0);
    expect(projection.graph.nodes.map((node) => node.id)).toEqual([
      "ship-1",
      "area-1",
      "snapshot-1",
    ]);
    expect(projection.graph.edges).toHaveLength(2);
  });
});
