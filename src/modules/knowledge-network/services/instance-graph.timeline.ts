/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { InstanceGraphEdge } from "./instance-graph.service";

const DAY_MS = 24 * 3600 * 1000;

export type TimelineFilter =
  | { enabled: false }
  | { enabled: true; mode: "point"; at: number }
  | { enabled: true; mode: "range"; from: number; to: number };

function validTime(value?: string | null): number | null {
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

export function timelineBounds(
  edges: readonly InstanceGraphEdge[],
  now = Date.now(),
): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let hasOpenEndedRange = false;
  for (const edge of edges) {
    const start = validTime(edge.validFrom);
    const end = validTime(edge.validTo);
    if (start !== null) min = Math.min(min, start);
    if (end !== null) max = Math.max(max, end);
    if (start !== null && end === null) hasOpenEndedRange = true;
  }
  if (!Number.isFinite(min)) min = now - 5 * 365 * DAY_MS;
  if (hasOpenEndedRange) max = Math.max(max, now);
  if (!Number.isFinite(max)) max = now;
  if (max <= min) max = min + DAY_MS;
  return { min, max };
}

export function filterEdgesByTimeline(
  edges: readonly InstanceGraphEdge[],
  filter: TimelineFilter,
): InstanceGraphEdge[] {
  if (!filter.enabled) return [...edges];
  const from = filter.mode === "point" ? filter.at : Math.min(filter.from, filter.to);
  const to = filter.mode === "point" ? filter.at : Math.max(filter.from, filter.to);
  return edges.filter((edge) => {
    const start = validTime(edge.validFrom) ?? Number.NEGATIVE_INFINITY;
    const end = validTime(edge.validTo) ?? Number.POSITIVE_INFINITY;
    // Validity is half-open [validFrom, validTo): a relation that ends at the
    // exact moment a new observation starts must not overlap the new state.
    return start <= to && end > from;
  });
}

export function timelineSnapshots(
  edges: readonly InstanceGraphEdge[],
  bounds: { min: number; max: number },
): number[] {
  const values = new Set<number>([bounds.min, bounds.max]);
  for (const edge of edges) {
    const start = validTime(edge.validFrom);
    const end = validTime(edge.validTo);
    if (start !== null) values.add(start);
    if (end !== null) values.add(end);
  }
  return [...values].sort((left, right) => left - right);
}

export function timelinePlaybackSnapshots(
  edges: readonly InstanceGraphEdge[],
  bounds: { min: number; max: number },
): number[] {
  const values = new Set<number>([bounds.min]);
  for (const edge of edges) {
    const start = validTime(edge.validFrom);
    if (start !== null) values.add(start);
  }
  if (values.size === 0) values.add(bounds.max);
  return [...values].sort((left, right) => left - right);
}

export function nextTimelineSnapshot(
  value: number,
  snapshots: readonly number[],
  max: number,
): number {
  const next = snapshots.find((snapshot) => snapshot > value);
  return next === undefined ? Math.min(value, max) : Math.min(max, next);
}

export function advanceTimeline(value: number, min: number, max: number): number {
  if (value >= max) return max;
  const frameCount = 30;
  const stepDays = Math.max(1, Math.ceil((max - min) / DAY_MS / frameCount));
  return Math.min(max, value + stepDays * DAY_MS);
}
