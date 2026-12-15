/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { GraphEdge } from "@/modules/report-graph/types/report-graph";
import {
  edgeInterval,
  isContinuousRelation,
  type SharedTemporalContext,
  type TemporalInterval,
} from "@/modules/report-graph/scenes/temporal";

export type GraphChangeMoment = {
  at: string;
  starts: number;
  ends: number;
};

const MINUTE_PRECISION_BUCKET_MS = 60_000;

function isPointObservationInterval(edge: GraphEdge, interval: TemporalInterval) {
  if (edge.time_precision !== "exact" || !interval.start || !interval.end) {
    return false;
  }
  // Minute/second timestamps are stored as a short closed bucket so snapshot
  // queries can match them. That bucket is one observation, not a lifecycle
  // start and end in the change-moment strip.
  return interval.end.valueOf() - interval.start.valueOf() <= MINUTE_PRECISION_BUCKET_MS;
}

export function graphChangeMoments(
  edges: GraphEdge[],
  context?: Pick<SharedTemporalContext, "timeBasis">,
  limit = Number.POSITIVE_INFINITY,
): GraphChangeMoment[] {
  const moments = new Map<string, GraphChangeMoment>();
  const basis = context?.timeBasis ?? "occurred";
  const add = (value: string | null | undefined, field: "starts" | "ends") => {
    if (!value) {
      return;
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.valueOf())) {
      return;
    }
    const key = parsed.toISOString();
    const moment = moments.get(key) ?? { at: key, starts: 0, ends: 0 };
    moment[field] += 1;
    moments.set(key, moment);
  };

  const continuousGroups = new Map<string, GraphEdge[]>();
  const transientEdges: GraphEdge[] = [];
  for (const edge of edges) {
    // Event-context edges duplicate the entity relation that produced them.
    // They are shown on the dedicated timeline, not counted again here.
    if (edge.kind === "event" || !edge.target) {
      continue;
    }
    if (!isContinuousRelation(edge)) {
      transientEdges.push(edge);
      continue;
    }
    const key = [
      edge.source,
      (edge.label ?? "").trim(),
      edge.kind,
      edge.modality,
      edge.source_stance ?? "",
      edge.status,
    ].join("\u0000");
    const group = continuousGroups.get(key) ?? [];
    group.push(edge);
    continuousGroups.set(key, group);
  }

  for (const group of continuousGroups.values()) {
    group.sort((left, right) => {
      const leftStart = edgeInterval(left, basis).start?.valueOf() ?? 0;
      const rightStart = edgeInterval(right, basis).start?.valueOf() ?? 0;
      return leftStart - rightStart || left.id.localeCompare(right.id);
    });
    let previousTarget: string | null = null;
    for (const edge of group) {
      const interval = edgeInterval(edge, basis);
      const start = (interval.start ?? interval.end)?.toISOString();
      const target = edge.target ?? "";
      if (previousTarget === null) {
        add(start, "starts");
      } else if (target !== previousTarget) {
        add(start, "ends");
        add(start, "starts");
      }
      previousTarget = target;
    }
    // A single explicitly-ended state is still an interval. Repeated
    // observations with the same target are one continuing version and do
    // not create a new start/end pair on every capture date.
    if (group.length === 1) {
      const only = group[0];
      const interval = edgeInterval(only, basis);
      if (!isPointObservationInterval(only, interval)) {
        add(interval.end?.toISOString(), "ends");
      }
    }
  }

  for (const edge of transientEdges) {
    const interval = edgeInterval(edge, basis);
    add((interval.start ?? interval.end)?.toISOString(), "starts");
    if (!isPointObservationInterval(edge, interval)) {
      add(interval.end?.toISOString(), "ends");
    }
  }
  return [...moments.values()]
    .sort((left, right) => new Date(left.at).valueOf() - new Date(right.at).valueOf())
    .slice(0, limit);
}
