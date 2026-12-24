/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { InstanceGraphEdge, InstanceGraphNode } from "./instance-graph.service";
import {
  advanceTimeline,
  buildNodeVisibility,
  edgeFirstVisibleTime,
  filterEdgesByTimeline,
  filterEdgesByTimelineAndVisibility,
  nextTimelineSnapshot,
  nodeVisibleAt,
  timelineBounds,
  timelinePlaybackSnapshots,
  timelineSnapshots,
} from "./instance-graph.timeline";

const edge = (
  id: string,
  validFrom?: string | null,
  validTo?: string | null,
): InstanceGraphEdge => ({
  id,
  name: id,
  relationTypeId: "dock",
  source: "ship",
  target: "port",
  validFrom,
  validTo,
});

const at = (date: string) => new Date(`${date}T00:00:00.000Z`).getTime();

describe("instance graph timeline", () => {
  it("keeps undated mapped edges visible and filters dated edges at a point", () => {
    const edges = [
      edge("mapped"),
      edge("early", "2024-01-01", "2024-12-31"),
      edge("late", "2025-01-01", "2025-12-31"),
    ];

    expect(
      filterEdgesByTimeline(edges, {
        enabled: true,
        mode: "point",
        at: at("2024-06-01"),
      }).map((item) => item.id),
    ).toEqual(["mapped", "early"]);
  });

  it("returns edges that overlap a selected date range", () => {
    const edges = [
      edge("before", "2023-01-01", "2023-12-31"),
      edge("overlap", "2024-01-01", "2024-12-31"),
      edge("inside", "2024-06-01", "2024-07-31"),
      edge("after", "2025-01-01", "2025-12-31"),
    ];

    expect(
      filterEdgesByTimeline(edges, {
        enabled: true,
        mode: "range",
        from: at("2024-05-01"),
        to: at("2024-08-31"),
      }).map((item) => item.id),
    ).toEqual(["overlap", "inside"]);
  });

  it("treats validTo as exclusive when one state hands off to the next", () => {
    const edges = [
      edge("old", "2026-06-01T02:00:00.000Z", "2026-06-02T01:20:00.000Z"),
      edge("new", "2026-06-02T01:20:00.000Z", "2026-06-03T06:40:00.000Z"),
    ];

    expect(
      filterEdgesByTimeline(edges, {
        enabled: true,
        mode: "point",
        at: new Date("2026-06-02T01:20:00.000Z").getTime(),
      }).map((item) => item.id),
    ).toEqual(["new"]);
  });

  it("derives ordered snapshots from validity changes", () => {
    const bounds = timelineBounds(
      [edge("one", "2024-01-01", "2024-12-31"), edge("two", "2025-02-01", null)],
      at("2026-01-01"),
    );
    const snapshots = timelineSnapshots(
      [edge("one", "2024-01-01", "2024-12-31"), edge("two", "2025-02-01", null)],
      bounds,
    );

    expect(snapshots).toEqual([
      at("2024-01-01"),
      at("2024-12-31"),
      at("2025-02-01"),
      at("2026-01-01"),
    ]);
  });

  it("advances playback by a bounded step and stops at the end", () => {
    const min = at("2024-01-01");
    const max = at("2024-04-01");
    const next = advanceTimeline(min, min, max);

    expect(next).toBeGreaterThan(min);
    expect(next).toBeLessThanOrEqual(max);
    expect(advanceTimeline(max, min, max)).toBe(max);
  });

  it("steps through actual observation starts instead of fixed calendar days", () => {
    const edges = [
      edge("first", "2024-01-01T10:00:00+08:00", "2024-01-02T09:20:00+08:00"),
      edge("second", "2024-01-02T09:20:00+08:00", "2024-01-03T14:40:00+08:00"),
      edge("third", "2024-01-03T14:40:00+08:00", "2024-01-04T10:00:00+08:00"),
    ];
    const bounds = timelineBounds(edges);
    const snapshots = timelinePlaybackSnapshots(edges, bounds);

    expect(snapshots).toEqual([
      new Date("2024-01-01T10:00:00+08:00").getTime(),
      new Date("2024-01-02T09:20:00+08:00").getTime(),
      new Date("2024-01-03T14:40:00+08:00").getTime(),
    ]);
    expect(nextTimelineSnapshot(snapshots[0], snapshots, bounds.max)).toBe(snapshots[1]);
    expect(nextTimelineSnapshot(snapshots[2], snapshots, bounds.max)).toBe(snapshots[2]);
  });

  it("keeps base data visible from the start and reveals transaction nodes progressively", () => {
    const nodes: Array<Pick<InstanceGraphNode, "id" | "row">> = [
      {
        id: "order-1",
        row: {
          created_at: "2026-12-11T10:50:00+08:00",
          recorded_at: "2026-12-11T10:50:05+08:00",
        },
      },
      {
        id: "order-line-1",
        row: {
          created_at: "2026-12-11T10:51:52+08:00",
          recorded_at: "2026-12-11T10:51:55+08:00",
        },
      },
      { id: "customer-1", row: { recorded_at: "2026-12-18T08:00:00+08:00" } },
      { id: "inventory-1", row: { snapshot_time: "2026-12-18T08:00:00+08:00" } },
      { id: "warehouse-1", row: { recorded_at: "2026-12-18T08:00:00+08:00" } },
    ];
    const edges: InstanceGraphEdge[] = [
      {
        id: "order-customer",
        name: "下单",
        relationTypeId: "rel_order_customer",
        source: "order-1",
        target: "customer-1",
        validFrom: "2026-12-11T10:50:05+08:00",
      },
      {
        id: "order-line-order",
        name: "属于",
        relationTypeId: "rel_order_line_order",
        source: "order-line-1",
        target: "order-1",
        validFrom: "2026-12-11T10:51:55+08:00",
      },
      {
        id: "inventory-warehouse",
        name: "存放于",
        relationTypeId: "rel_inventory_warehouse",
        source: "inventory-1",
        target: "warehouse-1",
      },
    ];
    const visibility = buildNodeVisibility(nodes, edges);
    const firstFrame = new Date("2026-12-11T10:50:05+08:00").getTime();
    const secondFrame = new Date("2026-12-11T10:51:55+08:00").getTime();

    expect(nodes.filter((node) => nodeVisibleAt(visibility, node.id, firstFrame))).toEqual([
      nodes[0],
      nodes[2],
      nodes[3],
      nodes[4],
    ]);
    expect(
      filterEdgesByTimelineAndVisibility(edges, visibility, {
        enabled: true,
        mode: "point",
        at: firstFrame,
      }).map((item) => item.id),
    ).toEqual(["order-customer", "inventory-warehouse"]);

    expect(nodes.filter((node) => nodeVisibleAt(visibility, node.id, secondFrame))).toHaveLength(5);
    expect(
      filterEdgesByTimelineAndVisibility(edges, visibility, {
        enabled: true,
        mode: "point",
        at: secondFrame,
      }).map((item) => item.id),
    ).toEqual(["order-customer", "order-line-order", "inventory-warehouse"]);
    expect(edgeFirstVisibleTime(edges[2], visibility)).toBeNull();
  });

  it("adds late node snapshot times to playback snapshots", () => {
    const edges = [edge("first", "2026-12-11T10:50:05+08:00")];
    const bounds = timelineBounds(edges);
    const snapshotTime = new Date("2026-12-18T08:00:00+08:00").getTime();
    const snapshots = timelinePlaybackSnapshots(edges, bounds, [snapshotTime]);

    expect(snapshots).toContain(snapshotTime);
    expect(snapshots[snapshots.length - 1]).toBe(snapshotTime);
  });

  it("recognizes creation timestamps across different field naming conventions", () => {
    const nodes: Array<Pick<InstanceGraphNode, "id" | "row">> = [
      { id: "zh-1", row: { 申请时间: "2025-03-01T08:00:00+08:00" } },
      {
        id: "camel-1",
        row: {
          createdAt: "2025-03-02T08:00:00+08:00",
          updatedAt: "2025-03-09T08:00:00+08:00",
        },
      },
      {
        id: "base-1",
        row: {
          snapshotTime: "2025-03-10T08:00:00+08:00",
          updatedAt: "2025-03-10T08:00:00+08:00",
        },
      },
      {
        id: "event-1",
        row: {
          eventTime: "2025-03-03T08:00:00+08:00",
          recorded_at: "2025-03-03T08:00:05+08:00",
        },
      },
    ];
    const visibility = buildNodeVisibility(nodes, []);
    const firstDay = new Date("2025-03-01T08:00:00+08:00").getTime();
    const secondDay = new Date("2025-03-02T08:00:00+08:00").getTime();
    const thirdDay = new Date("2025-03-03T08:00:00+08:00").getTime();

    expect(nodes.filter((node) => nodeVisibleAt(visibility, node.id, firstDay))).toEqual([
      nodes[0],
      nodes[2],
    ]);
    expect(nodes.filter((node) => nodeVisibleAt(visibility, node.id, secondDay))).toEqual([
      nodes[0],
      nodes[1],
      nodes[2],
    ]);
    expect(nodes.filter((node) => nodeVisibleAt(visibility, node.id, thirdDay))).toHaveLength(4);
  });

  it("recognizes daily observation dates as snapshot appearance times", () => {
    const nodes: Array<Pick<InstanceGraphNode, "id" | "row">> = [
      { id: "harbor-1", row: { id: "harbor-1", name: "左营军港" } },
      { id: "weather-1", row: { id: "weather-1", date: "2025-08-31T00:00:00.000Z" } },
      { id: "weather-2", row: { id: "weather-2", date: "2025-09-01T00:00:00.000Z" } },
    ];
    const visibility = buildNodeVisibility(nodes, []);

    expect(nodes.filter((node) => nodeVisibleAt(visibility, node.id, at("2025-08-31")))).toEqual([
      nodes[0],
      nodes[1],
    ]);
    expect(nodes.filter((node) => nodeVisibleAt(visibility, node.id, at("2025-09-01")))).toEqual([
      nodes[0],
      nodes[1],
      nodes[2],
    ]);
  });
});
