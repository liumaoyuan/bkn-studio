/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { InstanceGraphEdge } from "./instance-graph.service";
import {
  advanceTimeline,
  filterEdgesByTimeline,
  nextTimelineSnapshot,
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
});
