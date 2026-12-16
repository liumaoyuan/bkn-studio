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
  type TemporalInterval,
} from "@/modules/report-graph/scenes/temporal";

export type GraphChangeMoment = {
  at: string | null;
  starts: number;
  ends: number;
  initial?: boolean;
};

export type GraphChangeMomentOptions = {
  initialAt?: string | null;
  rangeStart?: string | null;
  rangeEnd?: string | null;
  limit?: number;
};

type RelationSpan = {
  key: string;
  start: Date | null;
  end: Date | null;
};

type RelationObservation = {
  edge: GraphEdge;
  key: string;
  target: string;
  start: Date | null;
  end: Date | null;
};

const MINUTE_PRECISION_BUCKET_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function normalized(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

function relationIdentityKey(edge: GraphEdge, target: string) {
  // Observation edges for the same relationship are repeated captures. Only
  // a change in the relationship endpoints or meaning creates a new state.
  return [
    edge.source,
    target,
    normalized(edge.label),
    normalized(edge.modality),
    normalized(edge.source_stance),
  ].join("\u0000");
}

function functionalRelationKey(edge: GraphEdge) {
  return [
    edge.source,
    normalized(edge.label),
    normalized(edge.modality),
    normalized(edge.source_stance),
  ].join("\u0000");
}

function hasMeaningfulLifecycleEnd(edge: GraphEdge, interval: TemporalInterval) {
  if (!interval.start || !interval.end || interval.end <= interval.start) {
    return false;
  }
  const duration = interval.end.valueOf() - interval.start.valueOf();
  if (edge.time_precision === "range") {
    return true;
  }
  if (edge.time_precision === "exact") {
    // Minute/second observations are stored as a short closed bucket for
    // snapshot matching. They are observations, not relation expiry events.
    return duration > MINUTE_PRECISION_BUCKET_MS;
  }
  if (edge.time_precision === "approximate" || edge.time_precision === "unknown") {
    return false;
  }
  // Retain compatibility with callers that supply an explicit multi-day
  // lifecycle without a precision hint.
  return duration > DAY_MS;
}

function observationForEdge(edge: GraphEdge): RelationObservation | null {
  // Event-context edges duplicate the entity relationship that produced them.
  if (edge.kind === "event" || !edge.target) {
    return null;
  }
  const interval = edgeInterval(edge);
  const start = interval.start ?? interval.end ?? null;
  const target = edge.target;
  return {
    edge,
    key: relationIdentityKey(edge, target),
    target,
    start,
    end: hasMeaningfulLifecycleEnd(edge, interval) ? interval.end : null,
  };
}

function earliestDate(values: Array<Date | null>) {
  return (
    values
      .filter((value): value is Date => Boolean(value))
      .sort((left, right) => left.valueOf() - right.valueOf())[0] ?? null
  );
}

function latestDate(values: Array<Date | null>) {
  return (
    values
      .filter((value): value is Date => Boolean(value))
      .sort((left, right) => right.valueOf() - left.valueOf())[0] ?? null
  );
}

function mergeRepeatedObservations(observations: RelationObservation[]): RelationSpan[] {
  const groups = new Map<string, RelationObservation[]>();
  for (const observation of observations) {
    const group = groups.get(observation.key) ?? [];
    group.push(observation);
    groups.set(observation.key, group);
  }
  return [...groups.entries()].map(([key, group]) => ({
    key,
    start: earliestDate(group.map((item) => item.start)),
    // Repeated observations of one relationship form one continuing version.
    // A single point/approximate observation must not manufacture an end.
    end: group.some((item) => item.end === null) ? null : latestDate(group.map((item) => item.end)),
  }));
}

function continuousRelationSpans(observations: RelationObservation[]): RelationSpan[] {
  const byFunction = new Map<string, RelationObservation[]>();
  for (const observation of observations) {
    const key = functionalRelationKey(observation.edge);
    const group = byFunction.get(key) ?? [];
    group.push(observation);
    byFunction.set(key, group);
  }

  const spans: RelationSpan[] = [];
  for (const group of byFunction.values()) {
    const untimed = group.filter((item) => item.start === null);
    const timed = group
      .filter((item): item is RelationObservation & { start: Date } => item.start !== null)
      .sort(
        (left, right) =>
          left.start.valueOf() - right.start.valueOf() || left.key.localeCompare(right.key),
      );
    const targetCount = new Set(group.map((item) => item.target)).size;
    if (targetCount <= 1 || untimed.length) {
      spans.push(...mergeRepeatedObservations(group));
      continue;
    }

    const batches = new Map<number, RelationObservation[]>();
    for (const item of timed) {
      const batch = batches.get(item.start.valueOf()) ?? [];
      batch.push(item);
      batches.set(item.start.valueOf(), batch);
    }
    const orderedBatches = [...batches.entries()]
      .sort(([left], [right]) => left - right)
      .map(([, batch]) => batch);
    if (orderedBatches.some((batch) => new Set(batch.map((item) => item.target)).size !== 1)) {
      // Concurrent targets for a normally functional predicate are not enough
      // evidence to infer which one replaced which. Keep each target as an
      // independent continuing relationship.
      spans.push(...mergeRepeatedObservations(group));
      continue;
    }

    let active: RelationSpan | null = null;
    for (const batch of orderedBatches) {
      const key = batch[0].key;
      const start = earliestDate(batch.map((item) => item.start));
      const end = batch.some((item) => item.end === null)
        ? null
        : latestDate(batch.map((item) => item.end));
      if (!start) {
        continue;
      }
      if (active && active.key === key) {
        active.end =
          active.end === null || end === null
            ? null
            : active.end.valueOf() >= end.valueOf()
              ? active.end
              : end;
        continue;
      }
      if (active) {
        if (active.end === null || active.end > start) {
          active.end = start;
        }
        spans.push(active);
      }
      active = { key, start, end };
    }
    if (active) {
      spans.push(active);
    }
  }
  return spans;
}

function clampSpansToRange(spans: RelationSpan[], rangeStart: Date | null, rangeEnd: Date | null) {
  const result: RelationSpan[] = [];
  for (const span of spans) {
    if (rangeEnd && span.start && span.start >= rangeEnd) {
      continue;
    }
    if (rangeStart && span.end && span.end <= rangeStart) {
      continue;
    }
    const start =
      span.start === null
        ? rangeStart
        : rangeStart && span.start < rangeStart
          ? rangeStart
          : span.start;
    // A relation still active at the selected range boundary was not ended by
    // the boundary itself. Keep it open and avoid a synthetic end moment.
    const end = span.end && rangeEnd && span.end >= rangeEnd ? null : span.end;
    if (start && end && end <= start) {
      continue;
    }
    result.push({ ...span, start, end });
  }
  return result;
}

function activeKeysAt(spans: RelationSpan[], at: Date | null) {
  const active = new Set<string>();
  for (const span of spans) {
    if (at && span.start && span.start > at) {
      continue;
    }
    if (at && span.end && span.end <= at) {
      continue;
    }
    active.add(span.key);
  }
  return active;
}

/**
 * Produce time versions from relationship-state snapshots.
 *
 * The first version is always present, and subsequent versions are emitted
 * only when the active relationship set actually changes. Repeated captures
 * of the same relationship never become separate versions.
 */
export function graphChangeMoments(
  edges: GraphEdge[],
  options: GraphChangeMomentOptions = {},
): GraphChangeMoment[] {
  const observations = edges
    .map(observationForEdge)
    .filter((item): item is RelationObservation => Boolean(item));
  if (!observations.length) {
    return [];
  }

  const continuous: RelationObservation[] = [];
  const nonContinuous: RelationObservation[] = [];
  for (const observation of observations) {
    if (isContinuousRelation(observation.edge)) {
      continuous.push(observation);
    } else {
      nonContinuous.push(observation);
    }
  }
  const rawSpans = [
    ...continuousRelationSpans(continuous),
    ...mergeRepeatedObservations(nonContinuous),
  ];

  const rangeStart = parseDate(options.rangeStart);
  const rangeEnd = parseDate(options.rangeEnd);
  const spans = clampSpansToRange(rawSpans, rangeStart, rangeEnd);
  if (!spans.length) {
    return [];
  }

  const starts = spans
    .map((span) => span.start)
    .filter((value): value is Date => Boolean(value))
    .sort((left, right) => left.valueOf() - right.valueOf());
  const baseline = starts[0] ?? parseDate(options.initialAt) ?? rangeStart ?? rangeEnd ?? null;
  const initialActive = activeKeysAt(spans, baseline);
  const moments: GraphChangeMoment[] = [];
  if (initialActive.size) {
    moments.push({
      at: baseline?.toISOString() ?? null,
      starts: initialActive.size,
      ends: 0,
      initial: true,
    });
  }

  const candidateTimes = new Map<number, Date>();
  for (const span of spans) {
    for (const value of [span.start, span.end]) {
      if (!value) {
        continue;
      }
      if (baseline && value <= baseline) {
        continue;
      }
      if (rangeEnd && value >= rangeEnd) {
        continue;
      }
      candidateTimes.set(value.valueOf(), value);
    }
  }
  const orderedCandidateTimes = [...candidateTimes.values()].sort(
    (left, right) => left.valueOf() - right.valueOf(),
  );

  let previousActive = initialActive;
  for (const at of orderedCandidateTimes) {
    const currentActive = activeKeysAt(spans, at);
    let started = 0;
    let ended = 0;
    for (const key of currentActive) {
      if (!previousActive.has(key)) {
        started += 1;
      }
    }
    for (const key of previousActive) {
      if (!currentActive.has(key)) {
        ended += 1;
      }
    }
    if (started || ended) {
      moments.push({
        at: at.toISOString(),
        starts: started,
        ends: ended,
      });
    }
    previousActive = currentActive;
  }

  return moments.slice(0, options.limit ?? Number.POSITIVE_INFINITY);
}
