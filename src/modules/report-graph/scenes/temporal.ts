/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  AssertionView,
  GraphEdge,
  GraphNode,
  TimelineItem,
} from "@/modules/report-graph/types/report-graph";

export type TemporalCognition = "current" | "history";
export type TemporalSelectionMode = "point" | "range";
export type TemporalBasis = "occurred" | "observed" | "reported" | "processed";
export type TemporalValidityState =
  "active" | "open" | "upcoming" | "expired" | "unknown" | "withdrawn" | "superseded";

export type SharedTemporalContext = {
  cognition: TemporalCognition;
  mode: TemporalSelectionMode;
  at: string | null;
  startAt: string | null;
  endAt: string | null;
  asOfSystemTime: string | null;
  includeHistory: boolean;
  includeSuperseded: boolean;
  playheadAt: string | null;
  timeBasis: TemporalBasis;
};

export type TemporalQuery = {
  at?: string;
  startAt?: string;
  endAt?: string;
  asOfSystemTime?: string;
  includeHistory: boolean;
  includeSuperseded: boolean;
  timeBasis: TemporalBasis;
};

export type TemporalInterval = {
  start: Date | null;
  end: Date | null;
};

export type TemporalBounds = {
  start: Date | null;
  end: Date | null;
};

export const DEFAULT_TEMPORAL_WINDOW_DAYS = 90;

const CONTINUOUS_RELATION_LABELS = new Set([
  "位于",
  "隶属",
  "隶属国家",
  "驻泊",
  "驻扎",
  "指挥",
  "配属",
  "所属",
  "编成",
  "部署",
]);

export function createDefaultTemporalContext(reference = new Date()): SharedTemporalContext {
  const end = new Date(reference);
  const start = new Date(end.valueOf() - DEFAULT_TEMPORAL_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return {
    cognition: "current",
    mode: "range",
    at: null,
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    asOfSystemTime: null,
    includeHistory: false,
    includeSuperseded: false,
    playheadAt: null,
    timeBasis: "occurred",
  };
}

export const DEFAULT_TEMPORAL_CONTEXT = createDefaultTemporalContext();

const HISTORICAL_STATUSES = new Set([
  "withdrawn",
  "rejected",
  "superseded",
  "replaced",
  "corrected",
]);

function parseDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function normalizeStatus(status: string | null | undefined) {
  return (status ?? "").trim().toLowerCase();
}

export function isHistoricalStatus(status: string | null | undefined) {
  return HISTORICAL_STATUSES.has(normalizeStatus(status));
}

export function isHistoricalTimelineItem(item: TimelineItem, context: SharedTemporalContext) {
  return (
    context.cognition === "history" ||
    item.revision_no > 1 ||
    Boolean(item.superseded_at) ||
    Boolean(item.change_type) ||
    isHistoricalStatus(item.status)
  );
}

export function isHistoricalGraphNode(node: GraphNode, context: SharedTemporalContext) {
  return (
    context.cognition === "history" ||
    (node.revision_no ?? 1) > 1 ||
    Boolean(node.superseded_at) ||
    isHistoricalStatus(node.status) ||
    isHistoricalStatus(node.validity_state)
  );
}

export function temporalQueryFromContext(context: SharedTemporalContext): TemporalQuery {
  const includeHistory = context.includeHistory || context.cognition === "history";
  const includeSuperseded = context.includeSuperseded || context.cognition === "history";
  const playhead = context.playheadAt || context.at;
  if (playhead) {
    return {
      at: playhead,
      asOfSystemTime:
        context.cognition === "history" ? (context.asOfSystemTime ?? undefined) : undefined,
      includeHistory,
      includeSuperseded,
      timeBasis: context.timeBasis,
    };
  }
  if (context.mode === "point" && !context.startAt && !context.endAt) {
    const fallback = createDefaultTemporalContext();
    return {
      startAt: fallback.startAt ?? undefined,
      endAt: fallback.endAt ?? undefined,
      asOfSystemTime:
        context.cognition === "history" ? (context.asOfSystemTime ?? undefined) : undefined,
      includeHistory,
      includeSuperseded,
      timeBasis: context.timeBasis,
    };
  }
  return {
    startAt: context.startAt ?? undefined,
    endAt: context.endAt ?? undefined,
    asOfSystemTime:
      context.cognition === "history" ? (context.asOfSystemTime ?? undefined) : undefined,
    includeHistory,
    includeSuperseded,
    timeBasis: context.timeBasis,
  };
}

export function graphHistoryQueryFromContext(context: SharedTemporalContext): TemporalQuery {
  const query = temporalQueryFromContext(context);
  if (context.mode !== "point" && !context.playheadAt) {
    return query;
  }
  const point = parseDate(context.playheadAt) ?? parseDate(context.at);
  const pointLookback =
    context.mode === "point" && point
      ? new Date(point.valueOf() - DEFAULT_TEMPORAL_WINDOW_DAYS * 24 * 60 * 60 * 1000)
      : null;
  const start = pointLookback ?? parseDate(context.startAt);
  const end =
    context.mode === "point" && point
      ? new Date(point.valueOf() + 1)
      : (parseDate(context.endAt) ?? point);
  return {
    startAt: start?.toISOString(),
    endAt: end?.toISOString(),
    asOfSystemTime: query.asOfSystemTime,
    includeHistory: query.includeHistory,
    includeSuperseded: query.includeSuperseded,
    timeBasis: query.timeBasis,
  };
}

export function requestErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object" || !("response" in error)) {
    return null;
  }
  const response = (error as { response?: { status?: unknown } }).response;
  return typeof response?.status === "number" ? response.status : null;
}

function basisTime(
  source: {
    occurred_at?: string | null;
    observed_at?: string | null;
    reported_at?: string | null;
    processed_at?: string | null;
  },
  basis: TemporalBasis,
) {
  return parseDate(
    basis === "observed"
      ? source.observed_at
      : basis === "reported"
        ? source.reported_at
        : basis === "processed"
          ? source.processed_at
          : source.occurred_at,
  );
}

export function itemInterval(
  item: TimelineItem,
  basis: TemporalBasis = "occurred",
): TemporalInterval {
  const selectedTime = basisTime(item, basis);
  if (basis !== "occurred" && selectedTime) {
    return { start: selectedTime, end: selectedTime };
  }
  const start = selectedTime ?? parseDate(item.start);
  const explicitEnd = parseDate(item.end);
  if (explicitEnd) {
    return { start, end: explicitEnd };
  }
  if (item.kind === "event") {
    return { start, end: start };
  }
  return { start, end: null };
}

export function timelineItemIdentity(item: TimelineItem) {
  return [item.kind, item.id, item.revision_id || `r${item.revision_no}`].join(":");
}

export function assertionInterval(
  assertion: AssertionView,
  basis: TemporalBasis = "occurred",
): TemporalInterval {
  const selectedTime = basisTime(assertion, basis);
  if (basis !== "occurred" && selectedTime) {
    return { start: selectedTime, end: selectedTime };
  }
  const start = selectedTime ?? parseDate(assertion.valid_from ?? assertion.occurred_at);
  const end = parseDate(assertion.valid_to);
  if (end) {
    return { start, end };
  }
  if (!assertion.valid_from && start) {
    return { start, end: start };
  }
  return { start, end: null };
}

export function edgeInterval(edge: GraphEdge, basis: TemporalBasis = "occurred"): TemporalInterval {
  const selectedTime = basisTime(edge, basis);
  if (basis !== "occurred" && selectedTime) {
    return { start: selectedTime, end: selectedTime };
  }
  const start = selectedTime ?? parseDate(edge.valid_from ?? edge.occurred_at);
  const end = parseDate(edge.valid_to);
  if (end) {
    return { start, end };
  }
  if (!edge.valid_from && start) {
    return { start, end: start };
  }
  return { start, end: null };
}

function referenceDate(context: SharedTemporalContext, interval: TemporalInterval) {
  return parseDate(context.playheadAt) ?? parseDate(context.at) ?? interval.end ?? interval.start;
}

export function temporalStateFor(
  interval: TemporalInterval,
  status: string | null | undefined,
  explicitState: string | null | undefined,
  context: SharedTemporalContext,
): TemporalValidityState {
  const normalizedStatus = normalizeStatus(status);
  const normalizedState = normalizeStatus(explicitState);
  if (
    normalizedStatus === "withdrawn" ||
    normalizedStatus === "rejected" ||
    normalizedState === "withdrawn"
  ) {
    return "withdrawn";
  }
  if (
    ["superseded", "replaced", "corrected"].includes(normalizedStatus) ||
    normalizedState === "superseded"
  ) {
    return "superseded";
  }
  if (!interval.start && !interval.end) {
    return "unknown";
  }
  const hasBoundedInterval = Boolean(interval.start && interval.end);
  if (normalizedState === "unknown" && !hasBoundedInterval) {
    return "unknown";
  }
  const reference = referenceDate(context, interval);
  if (interval.start && reference && interval.start > reference) {
    return "upcoming";
  }
  if (interval.end && reference && interval.end <= reference) {
    return "expired";
  }
  if (!interval.end) {
    return normalizedState === "open" ? "open" : "unknown";
  }
  return normalizedState === "open" ? "open" : "active";
}

export function edgeTemporalState(
  edge: GraphEdge,
  context: SharedTemporalContext,
): TemporalValidityState {
  return temporalStateFor(
    edgeInterval(edge, context.timeBasis),
    edge.status,
    edge.validity_state,
    context,
  );
}

export function assertionTemporalState(
  assertion: AssertionView,
  context: SharedTemporalContext,
): TemporalValidityState {
  return temporalStateFor(
    assertionInterval(assertion, context.timeBasis),
    assertion.status,
    assertion.validity_state,
    context,
  );
}

export function temporalStateForItem(
  item: TimelineItem,
  context: SharedTemporalContext,
): TemporalValidityState {
  return temporalStateFor(
    itemInterval(item, context.timeBasis),
    item.status,
    item.validity_state,
    context,
  );
}

function pointWithinInterval(point: Date, interval: TemporalInterval) {
  if (!interval.start && !interval.end) {
    return true;
  }
  if (interval.start && point < interval.start) {
    return false;
  }
  if (interval.start && interval.end && interval.start.valueOf() === interval.end.valueOf()) {
    return point.valueOf() === interval.start.valueOf();
  }
  if (interval.end && point >= interval.end) {
    return false;
  }
  return true;
}

export function intervalsOverlap(left: TemporalInterval, right: TemporalInterval) {
  const leftEnd = left.end ?? new Date(8640000000000000);
  const rightEnd = right.end ?? new Date(8640000000000000);
  const leftStart = left.start ?? new Date(-8640000000000000);
  const rightStart = right.start ?? new Date(-8640000000000000);
  return leftStart < rightEnd && rightStart < leftEnd;
}

export function timelineItemMatchesContext(item: TimelineItem, context: SharedTemporalContext) {
  if (context.cognition === "current" && isHistoricalStatus(item.status)) {
    return false;
  }
  const interval = itemInterval(item, context.timeBasis);
  const point =
    parseDate(context.playheadAt) ?? (context.mode === "point" ? parseDate(context.at) : null);
  if (point) {
    return pointWithinInterval(point, interval);
  }
  const rangeStart = parseDate(context.startAt);
  const rangeEnd = parseDate(context.endAt);
  if (!rangeStart && !rangeEnd) {
    return true;
  }
  return intervalsOverlap(interval, { start: rangeStart, end: rangeEnd });
}

export function filterTimelineItems(items: TimelineItem[], context: SharedTemporalContext) {
  return items.filter((item) => timelineItemMatchesContext(item, context));
}

export function filterAssertions(assertions: AssertionView[], context: SharedTemporalContext) {
  return assertions.filter((assertion) => {
    if (context.cognition === "current" && isHistoricalStatus(assertion.status)) {
      return false;
    }
    const interval = assertionInterval(assertion, context.timeBasis);
    const point =
      parseDate(context.playheadAt) ?? (context.mode === "point" ? parseDate(context.at) : null);
    if (point) {
      return pointWithinInterval(point, interval);
    }
    const rangeStart = parseDate(context.startAt);
    const rangeEnd = parseDate(context.endAt);
    if (!rangeStart && !rangeEnd) {
      return true;
    }
    return intervalsOverlap(interval, { start: rangeStart, end: rangeEnd });
  });
}

export function filterGraphEdges(edges: GraphEdge[], context: SharedTemporalContext) {
  return edges.filter((edge) => {
    if (context.cognition === "current" && isHistoricalStatus(edge.status)) {
      return false;
    }
    const interval = edgeInterval(edge, context.timeBasis);
    if (!interval.start && !interval.end) {
      return true;
    }
    const point = parseDate(context.playheadAt) ?? parseDate(context.at);
    if (context.mode === "point" && point) {
      return pointWithinInterval(point, interval);
    }
    const rangeStart = parseDate(context.startAt);
    const rangeEnd = parseDate(context.endAt);
    if (!rangeStart && !rangeEnd) {
      return true;
    }
    return intervalsOverlap(interval, { start: rangeStart, end: rangeEnd });
  });
}

function isContinuousRelation(edge: GraphEdge) {
  return CONTINUOUS_RELATION_LABELS.has((edge.label ?? "").trim());
}

function isPointLikeStateInterval(interval: TemporalInterval) {
  if (!interval.start || !interval.end) {
    return false;
  }
  return interval.end.valueOf() - interval.start.valueOf() <= 24 * 60 * 60 * 1000;
}

export function carryForwardStatefulEdges(
  edges: GraphEdge[],
  context: SharedTemporalContext,
): GraphEdge[] {
  const rangeEnd = parseDate(context.endAt);
  const statefulGroups = new Map<string, GraphEdge[]>();
  for (const edge of edges) {
    if (!isContinuousRelation(edge)) {
      continue;
    }
    const key = `${edge.source}\u0000${(edge.label ?? "").trim()}`;
    const group = statefulGroups.get(key) ?? [];
    group.push(edge);
    statefulGroups.set(key, group);
  }
  for (const group of statefulGroups.values()) {
    group.sort((left, right) => {
      const leftStart = edgeInterval(left, context.timeBasis).start?.valueOf() ?? 0;
      const rightStart = edgeInterval(right, context.timeBasis).start?.valueOf() ?? 0;
      return leftStart - rightStart;
    });
  }

  return edges.map((edge) => {
    if (!isContinuousRelation(edge)) {
      return edge;
    }
    const interval = edgeInterval(edge, context.timeBasis);
    if (!interval.start || !isPointLikeStateInterval(interval)) {
      return edge;
    }
    const group = statefulGroups.get(`${edge.source}\u0000${(edge.label ?? "").trim()}`) ?? [];
    const nextStateChange = group.find((candidate) => {
      if (candidate.id === edge.id || candidate.target === edge.target) {
        return false;
      }
      const candidateStart = edgeInterval(candidate, context.timeBasis).start;
      return Boolean(candidateStart && candidateStart > interval.start!);
    });
    const effectiveEnd = nextStateChange
      ? edgeInterval(nextStateChange, context.timeBasis).start
      : rangeEnd;
    return {
      ...edge,
      valid_to: effectiveEnd?.toISOString() ?? null,
      validity_state: nextStateChange ? "closed" : "open",
    };
  });
}

export function timelineBounds(
  items: TimelineItem[],
  basis: TemporalBasis = "occurred",
): TemporalBounds {
  const starts: Date[] = [];
  const ends: Date[] = [];
  for (const item of items) {
    const interval = itemInterval(item, basis);
    if (interval.start) {
      starts.push(interval.start);
    }
    if (interval.end) {
      ends.push(interval.end);
    }
  }
  return {
    start: starts.sort((left, right) => left.valueOf() - right.valueOf())[0] ?? null,
    end: ends.sort((left, right) => right.valueOf() - left.valueOf())[0] ?? null,
  };
}

export function contextForInterval(
  interval: TemporalInterval,
  base: SharedTemporalContext,
  paddingMinutes = 0,
): SharedTemporalContext {
  const start = interval.start ? new Date(interval.start) : null;
  const end = interval.end ? new Date(interval.end) : null;
  if (!start && !end) {
    return { ...base, playheadAt: null };
  }
  if (interval.start && interval.end && interval.start.valueOf() === interval.end.valueOf()) {
    return {
      ...base,
      mode: "point",
      at: interval.start.toISOString(),
      playheadAt: null,
    };
  }
  const padding = Math.max(0, paddingMinutes) * 60 * 1000;
  const rangeStart = start ? new Date(start.valueOf() - padding) : null;
  let rangeEnd = end ? new Date(end.valueOf() + padding) : null;
  if (!rangeEnd && rangeStart) {
    const now = new Date();
    rangeEnd = now > rangeStart ? now : new Date(rangeStart.valueOf() + 60 * 60 * 1000);
  }
  if (!rangeStart || !rangeEnd) {
    const point = rangeStart ?? rangeEnd;
    return {
      ...base,
      mode: "point",
      at: point?.toISOString() ?? null,
      playheadAt: null,
    };
  }
  return {
    ...base,
    mode: "range",
    startAt: rangeStart.toISOString(),
    endAt: rangeEnd.toISOString(),
    playheadAt: null,
  };
}

export function contextForTimelineItem(item: TimelineItem, base: SharedTemporalContext) {
  const interval = itemInterval(item, base.timeBasis);
  if (item.kind === "event") {
    const start = interval.start ?? interval.end;
    const end = interval.end ?? interval.start;
    return contextForInterval(
      {
        start: start ? new Date(start.valueOf() - 30 * 60 * 1000) : null,
        end: end ? new Date(end.valueOf() + 30 * 60 * 1000) : null,
      },
      base,
    );
  }
  return contextForInterval(interval, base, 0);
}

export function groupAssertionsByPair(assertions: AssertionView[]) {
  const groups = new Map<
    string,
    {
      key: string;
      subject: string;
      object: string;
      assertions: AssertionView[];
    }
  >();
  for (const assertion of assertions) {
    const object =
      assertion.object_name || assertion.event_title || assertion.object_entity_id || "";
    const key = [
      assertion.subject_entity_id,
      assertion.object_entity_id ?? assertion.event_id ?? object,
    ].join("|");
    const current = groups.get(key) ?? {
      key,
      subject: assertion.subject_name,
      object,
      assertions: [],
    };
    current.assertions.push(assertion);
    groups.set(key, current);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      assertions: [...group.assertions].sort((left, right) => {
        const leftTime = assertionInterval(left).start?.valueOf() ?? 0;
        const rightTime = assertionInterval(right).start?.valueOf() ?? 0;
        return leftTime - rightTime;
      }),
    }))
    .sort((left, right) => {
      const leftTime = assertionInterval(left.assertions[0]).start?.valueOf() ?? 0;
      const rightTime = assertionInterval(right.assertions[0]).start?.valueOf() ?? 0;
      return leftTime - rightTime;
    });
}

export function intervalPosition(interval: TemporalInterval, bounds: TemporalBounds) {
  const start = interval.start ?? interval.end;
  const end = interval.end ?? interval.start;
  if (!start || !bounds.start || !bounds.end) {
    return { left: 0, width: 8, openEnded: !interval.end };
  }
  const span = Math.max(1, bounds.end.valueOf() - bounds.start.valueOf());
  const left = Math.max(
    0,
    Math.min(100, ((start.valueOf() - bounds.start.valueOf()) / span) * 100),
  );
  const right = Math.max(
    left + 1.5,
    Math.min(100, (((end ?? bounds.end).valueOf() - bounds.start.valueOf()) / span) * 100),
  );
  return {
    left,
    width: Math.max(1.5, right - left),
    openEnded: !interval.end,
  };
}
