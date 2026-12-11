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
  timelineBounds,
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
});
