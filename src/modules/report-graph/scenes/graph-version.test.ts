/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import { describe, expect, it } from "vitest";

import {
  buildCanonicalGraphVersion,
  collapseOverviewGraph,
} from "@/modules/report-graph/scenes/graph-version";
import { createDefaultTemporalContext } from "@/modules/report-graph/scenes/temporal";
import type { GraphEdge, GraphNode } from "@/modules/report-graph/types/report-graph";

function node(id: string, kind: GraphNode["kind"], label: string): GraphNode {
  return {
    id,
    kind,
    label,
    entity_type: kind === "event" ? "Event" : "Equipment",
    status: "active",
    confidence: 0.95,
  };
}

function edge(overrides: Partial<GraphEdge>): GraphEdge {
  return {
    id: "edge-1",
    source: "ship-1",
    target: "port-1",
    label: "驻泊",
    predicate_id: "predicate-1",
    assertion_id: "assertion-1",
    event_id: null,
    kind: "direct",
    occurred_at: null,
    valid_from: "2025-12-01T03:04:00.000Z",
    valid_to: "2025-12-01T03:05:00.000Z",
    modality: "actual",
    confidence: 0.95,
    status: "published",
    ...overrides,
  };
}

describe("canonical graph versions", () => {
  it("collapses repeated observations and hides redundant event nodes", () => {
    const result = collapseOverviewGraph(
      [
        node("ship-1", "entity", "A-3101"),
        node("port-1", "entity", "左营港"),
        node("event-1", "event", "A-3101 待命驻泊"),
        node("event-2", "event", "A-3101 靠泊"),
        node("event-only", "event", "独立事件"),
        node("isolated", "entity", "孤立实体"),
      ],
      [
        edge({
          id: "dock-1",
          assertion_id: "a-1",
          event_id: "event-1",
          valid_from: "2025-12-01T03:04:00.000Z",
          valid_to: "2025-12-01T03:05:00.000Z",
        }),
        edge({
          id: "dock-2",
          assertion_id: "a-2",
          event_id: "event-2",
          valid_from: "2025-12-02T03:04:00.000Z",
          valid_to: "2025-12-02T03:05:00.000Z",
        }),
        edge({
          id: "context-1",
          target: "event-1",
          label: "关联事件",
          kind: "event",
          event_id: "event-1",
        }),
        edge({
          id: "context-only",
          target: "event-only",
          label: "参与事件",
          kind: "event",
          event_id: "event-only",
        }),
      ],
    );
    expect(result.nodes.map((item) => item.id)).toEqual(
      expect.arrayContaining(["ship-1", "port-1", "event-only"]),
    );
    expect(result.nodes.map((item) => item.id)).not.toContain("event-1");
    expect(result.nodes.map((item) => item.id)).not.toContain("event-2");
    expect(result.nodes.map((item) => item.id)).not.toContain("isolated");
    const dock = result.edges.find((item) => item.id !== "context-only");
    expect(dock).toMatchObject({
      source: "ship-1",
      target: "port-1",
      label: "驻泊",
      assertion_ids: ["a-1", "a-2"],
      support_count: 2,
    });
    expect(result.edges.some((item) => item.id === "context-1")).toBe(false);
    expect(result.edges.some((item) => item.id === "context-only")).toBe(true);
  });

  it("renders only the selected moment instead of mixing different versions", () => {
    const nodes = [
      node("ship-1", "entity", "A-3101"),
      node("port-1", "entity", "左营港"),
      node("port-2", "entity", "马公港"),
    ];
    const edges = [
      edge({
        id: "location-1",
        label: "位于",
        target: "port-1",
        assertion_id: "a-1",
        valid_from: "2025-12-01T03:04:00.000Z",
        valid_to: "2025-12-01T03:05:00.000Z",
      }),
      edge({
        id: "location-2",
        label: "位于",
        target: "port-2",
        assertion_id: "a-2",
        valid_from: "2025-12-03T03:04:00.000Z",
        valid_to: "2025-12-03T03:05:00.000Z",
      }),
    ];
    const before = buildCanonicalGraphVersion(nodes, edges, {
      ...createDefaultTemporalContext(),
      startAt: "2025-12-01T00:00:00.000Z",
      endAt: "2025-12-05T00:00:00.000Z",
      playheadAt: "2025-12-02T00:00:00.000Z",
    });
    expect(before.edges).toHaveLength(1);
    expect(before.edges[0].target).toBe("port-1");
    const after = buildCanonicalGraphVersion(nodes, edges, {
      ...createDefaultTemporalContext(),
      startAt: "2025-12-01T00:00:00.000Z",
      endAt: "2025-12-05T00:00:00.000Z",
      playheadAt: "2025-12-04T00:00:00.000Z",
    });
    expect(after.edges).toHaveLength(1);
    expect(after.edges[0].target).toBe("port-2");
  });

  it("keeps point-like facts in an unbounded range", () => {
    const nodes = [node("ship-1", "entity", "A-3101"), node("port-1", "entity", "左营港")];
    const version = buildCanonicalGraphVersion(
      nodes,
      [
        edge({
          id: "recon",
          label: "侦察",
          valid_from: "2025-12-01T03:04:00.000Z",
          valid_to: "2025-12-01T03:05:00.000Z",
        }),
      ],
      createDefaultTemporalContext(),
    );
    expect(version.edges).toHaveLength(1);
  });
});
