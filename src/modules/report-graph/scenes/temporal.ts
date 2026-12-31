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
};

export type TemporalQuery = {
  at?: string;
  startAt?: string;
  endAt?: string;
  asOfSystemTime?: string;
  includeHistory: boolean;
  includeSuperseded: boolean;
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
const MINUTE_PRECISION_BUCKET_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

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

export function createDefaultTemporalContext(): SharedTemporalContext {
  return {
    cognition: "current",
    mode: "point",
    at: null,
    startAt: null,
    endAt: null,
    asOfSystemTime: null,
    includeHistory: false,
    includeSuperseded: false,
    playheadAt: null,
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

function isHistoricalFact(status: string | null | undefined, validityState?: string | null) {
  return isHistoricalStatus(status) || isHistoricalStatus(validityState);
}

export function isHistoricalTimelineItem(item: TimelineItem, context: SharedTemporalContext) {
  return (
    context.cognition === "history" ||
    item.revision_no > 1 ||
    Boolean(item.superseded_at) ||
    Boolean(item.change_type) ||
    isHistoricalFact(item.status, item.validity_state)
  );
}

export function isHistoricalGraphNode(node: GraphNode, context: SharedTemporalContext) {
  return (
    context.cognition === "history" ||
    (node.revision_no ?? 1) > 1 ||
    Boolean(node.superseded_at) ||
    isHistoricalFact(node.status, node.validity_state)
  );
}

export function temporalQueryFromContext(context: SharedTemporalContext): TemporalQuery {
  const includeHistory = context.includeHistory;
  const includeSuperseded = context.includeSuperseded;
  const point =
    parseDate(context.playheadAt) ?? (context.mode === "point" ? parseDate(context.at) : null);
  if (point) {
    return {
      at: point.toISOString(),
      asOfSystemTime:
        context.cognition === "history" ? (context.asOfSystemTime ?? undefined) : undefined,
      includeHistory,
      includeSuperseded,
    };
  }
  if (context.mode === "point") {
    if (!context.startAt && !context.endAt) {
      return {
        asOfSystemTime:
          context.cognition === "history" ? (context.asOfSystemTime ?? undefined) : undefined,
        includeHistory,
        includeSuperseded,
      };
    }
    return {
      startAt: context.startAt ?? undefined,
      endAt: context.endAt ?? undefined,
      asOfSystemTime:
        context.cognition === "history" ? (context.asOfSystemTime ?? undefined) : undefined,
      includeHistory,
      includeSuperseded,
    };
  }
  return {
    startAt: context.startAt ?? undefined,
    endAt: context.endAt ?? undefined,
    asOfSystemTime:
      context.cognition === "history" ? (context.asOfSystemTime ?? undefined) : undefined,
    includeHistory,
    includeSuperseded,
  };
}

export function graphHistoryQueryFromContext(context: SharedTemporalContext): TemporalQuery {
  const query = temporalQueryFromContext(context);
  // A selected range always fetches the full range so the change-time list
  // remains complete. A temporary playhead is applied client-side to the
  // returned edges without discarding or narrowing the selected range.
  if (context.mode === "range" || (context.playheadAt && (context.startAt || context.endAt))) {
    return {
      startAt: context.startAt ?? undefined,
      endAt: context.endAt ?? undefined,
      asOfSystemTime: query.asOfSystemTime,
      includeHistory: query.includeHistory,
      includeSuperseded: query.includeSuperseded,
    };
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
  };
}

export function requestErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object" || !("response" in error)) {
    return null;
  }
  const response = (error as { response?: { status?: unknown } }).response;
  return typeof response?.status === "number" ? response.status : null;
}

export function itemInterval(item: TimelineItem): TemporalInterval {
  const selectedTime = parseDate(item.occurred_at);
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

export function assertionInterval(assertion: AssertionView): TemporalInterval {
  const selectedTime = parseDate(assertion.occurred_at);
  const start = selectedTime ?? parseDate(assertion.valid_from ?? assertion.occurred_at);
  const end = parseDate(assertion.valid_to);
  return { start, end };
}

export function edgeInterval(edge: GraphEdge): TemporalInterval {
  const selectedTime = parseDate(edge.occurred_at);
  const start = selectedTime ?? parseDate(edge.valid_from ?? edge.occurred_at);
  const end = parseDate(edge.valid_to);
  return { start, end };
}

export function hasMeaningfulLifecycleEnd(
  edge: GraphEdge,
  interval: TemporalInterval = edgeInterval(edge),
) {
  if (!interval.start || !interval.end || interval.end <= interval.start) {
    return false;
  }
  const duration = interval.end.valueOf() - interval.start.valueOf();
  if (edge.time_precision === "range") {
    return true;
  }
  if (edge.time_precision === "exact") {
    return duration > MINUTE_PRECISION_BUCKET_MS;
  }
  if (edge.time_precision === "approximate" || edge.time_precision === "unknown") {
    return false;
  }
  return duration > DAY_MS;
}

function referenceDate(context: SharedTemporalContext, interval: TemporalInterval) {
  const explicit = parseDate(context.playheadAt) ?? parseDate(context.at);
  if (explicit) {
    return explicit;
  }
  if (
    context.mode === "point" &&
    interval.start &&
    interval.end &&
    interval.end.valueOf() > interval.start.valueOf()
  ) {
    return new Date(interval.end.valueOf() - 1);
  }
  return interval.end ?? interval.start;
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
  return temporalStateFor(edgeInterval(edge), edge.status, edge.validity_state, context);
}

export function assertionTemporalState(
  assertion: AssertionView,
  context: SharedTemporalContext,
): TemporalValidityState {
  return temporalStateFor(
    assertionInterval(assertion),
    assertion.status,
    assertion.validity_state,
    context,
  );
}

export function temporalStateForItem(
  item: TimelineItem,
  context: SharedTemporalContext,
): TemporalValidityState {
  return temporalStateFor(itemInterval(item), item.status, item.validity_state, context);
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
  // Non-zero ranges are half-open [start, end): the end boundary belongs to
  // the next state, while point-like facts still match their single instant.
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
  if (isHistoricalFact(item.status, item.validity_state) && !context.includeSuperseded) {
    return false;
  }
  const interval = itemInterval(item);
  const point =
    parseDate(context.playheadAt) ?? (context.mode === "point" ? parseDate(context.at) : null);
  if (point) {
    if (context.includeHistory) {
      return !interval.start || interval.start <= point;
    }
    return pointWithinInterval(point, interval);
  }
  const rangeStart = parseDate(context.startAt);
  const rangeEnd = parseDate(context.endAt);
  if (!rangeStart && !rangeEnd) {
    return true;
  }
  if (context.includeHistory) {
    return !interval.start || !rangeEnd || interval.start < rangeEnd;
  }
  return intervalsOverlap(interval, { start: rangeStart, end: rangeEnd });
}

export function filterTimelineItems(items: TimelineItem[], context: SharedTemporalContext) {
  return items.filter((item) => timelineItemMatchesContext(item, context));
}

export function filterAssertions(assertions: AssertionView[], context: SharedTemporalContext) {
  return assertions.filter((assertion) => {
    if (
      isHistoricalFact(assertion.status, assertion.validity_state) &&
      !context.includeSuperseded
    ) {
      return false;
    }
    const interval = assertionInterval(assertion);
    const point =
      parseDate(context.playheadAt) ?? (context.mode === "point" ? parseDate(context.at) : null);
    if (point) {
      if (context.includeHistory) {
        return !interval.start || interval.start <= point;
      }
      return pointWithinInterval(point, interval);
    }
    const rangeStart = parseDate(context.startAt);
    const rangeEnd = parseDate(context.endAt);
    if (!rangeStart && !rangeEnd) {
      return true;
    }
    if (context.includeHistory) {
      return !interval.start || !rangeEnd || interval.start < rangeEnd;
    }
    return intervalsOverlap(interval, { start: rangeStart, end: rangeEnd });
  });
}

export function filterGraphEdges(edges: GraphEdge[], context: SharedTemporalContext) {
  return edges.filter((edge) => {
    if (isHistoricalFact(edge.status, edge.validity_state) && !context.includeSuperseded) {
      return false;
    }
    const interval = edgeInterval(edge);
    if (!interval.start && !interval.end) {
      return true;
    }
    const point =
      parseDate(context.playheadAt) ?? (context.mode === "point" ? parseDate(context.at) : null);
    if (point) {
      if (context.includeHistory) {
        return !interval.start || interval.start <= point;
      }
      return pointWithinInterval(point, interval);
    }
    const rangeStart = parseDate(context.startAt);
    const rangeEnd = parseDate(context.endAt);
    if (!rangeStart && !rangeEnd) {
      return true;
    }
    if (context.includeHistory) {
      return !interval.start || !rangeEnd || interval.start < rangeEnd;
    }
    return intervalsOverlap(interval, { start: rangeStart, end: rangeEnd });
  });
}

export function isContinuousRelation(edge: GraphEdge) {
  return CONTINUOUS_RELATION_LABELS.has((edge.label ?? "").trim());
}

function isPointLikeStateInterval(interval: TemporalInterval) {
  if (!interval.start || !interval.end) {
    return false;
  }
  return interval.end.valueOf() - interval.start.valueOf() <= 24 * 60 * 60 * 1000;
}

export function carryForwardStatefulEdges(edges: GraphEdge[]): GraphEdge[] {
  const result: GraphEdge[] = [];
  const statefulGroups = new Map<string, GraphEdge[]>();
  const repeatedGroups = new Map<string, GraphEdge[]>();
  for (const edge of edges) {
    if (!isContinuousRelation(edge)) {
      if (edge.kind === "event" || !edge.target) {
        result.push(edge);
        continue;
      }
      const key = [
        edge.source,
        edge.target,
        (edge.label ?? "").trim(),
        edge.kind,
        edge.modality,
        edge.source_stance ?? "",
        edge.status,
      ].join("\u0000");
      const group = repeatedGroups.get(key) ?? [];
      group.push(edge);
      repeatedGroups.set(key, group);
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
    const group = statefulGroups.get(key) ?? [];
    group.push(edge);
    statefulGroups.set(key, group);
  }
  for (const group of repeatedGroups.values()) {
    group.sort((left, right) => {
      const leftStart = edgeInterval(left).start?.valueOf() ?? 0;
      const rightStart = edgeInterval(right).start?.valueOf() ?? 0;
      return leftStart - rightStart || left.id.localeCompare(right.id);
    });
    if (group.length === 1) {
      result.push(group[0]);
      continue;
    }
    const representative = group[group.length - 1];
    const starts = group
      .map((edge) => edgeInterval(edge).start)
      .filter((value): value is Date => Boolean(value));
    const earliestStart = starts.sort((left, right) => left.valueOf() - right.valueOf())[0];
    const effectiveEnds = group.map((edge) => {
      const interval = edgeInterval(edge);
      return hasMeaningfulLifecycleEnd(edge, interval) ? interval.end : null;
    });
    const openEnded = effectiveEnds.some((value) => value === null);
    const latestEnd = openEnded
      ? null
      : (effectiveEnds
          .filter((value): value is Date => Boolean(value))
          .sort((left, right) => right.valueOf() - left.valueOf())[0] ?? null);
    const assertionIds = [
      ...new Set(
        group.flatMap((edge) =>
          edge.assertion_ids?.length
            ? edge.assertion_ids
            : edge.assertion_id
              ? [edge.assertion_id]
              : [],
        ),
      ),
    ];
    const evidenceIds = [...new Set(group.flatMap((edge) => edge.evidence_ids ?? []))];
    result.push({
      ...representative,
      assertion_id: representative.assertion_id || assertionIds[0] || "",
      assertion_ids: assertionIds,
      evidence_ids: evidenceIds,
      support_count: group.reduce((total, edge) => total + Math.max(1, edge.support_count ?? 1), 0),
      occurred_at: earliestStart?.toISOString() ?? representative.occurred_at,
      valid_from: earliestStart?.toISOString() ?? representative.valid_from,
      valid_to: openEnded ? null : (latestEnd?.toISOString() ?? representative.valid_to),
      validity_state: openEnded ? "open" : representative.validity_state,
      confidence: Math.max(...group.map((edge) => edge.confidence)),
    });
  }
  for (const group of statefulGroups.values()) {
    group.sort((left, right) => {
      const leftStart = edgeInterval(left).start?.valueOf() ?? 0;
      const rightStart = edgeInterval(right).start?.valueOf() ?? 0;
      return leftStart - rightStart || left.id.localeCompare(right.id);
    });
    if (group.length === 1) {
      const only = group[0];
      const interval = edgeInterval(only);
      if (!interval.start || !isPointLikeStateInterval(interval)) {
        result.push(only);
      } else {
        result.push({
          ...only,
          valid_to: null,
          validity_state: "open",
        });
      }
      continue;
    }

    let current: GraphEdge | null = null;
    let segmentStart: Date | null = null;
    for (const edge of group) {
      const interval = edgeInterval(edge);
      if (current === null) {
        current = {
          ...edge,
          occurred_at: interval.start?.toISOString() ?? edge.occurred_at,
          assertion_ids: edge.assertion_ids?.length
            ? [...new Set(edge.assertion_ids)]
            : edge.assertion_id
              ? [edge.assertion_id]
              : [],
          support_count: Math.max(1, edge.support_count ?? 1),
        };
        segmentStart = interval.start;
        continue;
      }
      if ((current.target ?? "") === (edge.target ?? "")) {
        const mergedAssertionIds: string[] = [
          ...new Set([
            ...(current.assertion_ids ?? []),
            ...(edge.assertion_ids?.length
              ? edge.assertion_ids
              : edge.assertion_id
                ? [edge.assertion_id]
                : []),
          ]),
        ];
        const mergedEvidenceIds: string[] = [
          ...new Set([...(current.evidence_ids ?? []), ...(edge.evidence_ids ?? [])]),
        ];
        const currentEnd = parseDate(current.valid_to);
        const edgeEnd = parseDate(edge.valid_to);
        const latestEnd =
          currentEnd && edgeEnd
            ? currentEnd.valueOf() >= edgeEnd.valueOf()
              ? currentEnd
              : edgeEnd
            : (currentEnd ?? edgeEnd);
        current = {
          ...edge,
          assertion_id: edge.assertion_id || current.assertion_id,
          occurred_at: segmentStart?.toISOString() ?? current.occurred_at ?? edge.occurred_at,
          valid_from: segmentStart?.toISOString() ?? current.valid_from ?? edge.valid_from,
          valid_to: latestEnd?.toISOString() ?? null,
          support_count:
            Math.max(1, current.support_count ?? 1) + Math.max(1, edge.support_count ?? 1),
          assertion_ids: mergedAssertionIds,
          evidence_ids: mergedEvidenceIds,
          confidence: Math.max(current.confidence, edge.confidence),
        };
        continue;
      }

      result.push({
        ...current,
        occurred_at: segmentStart?.toISOString() ?? current.occurred_at,
        valid_to: interval.start?.toISOString() ?? current.valid_to,
        validity_state: "closed",
      });
      current = {
        ...edge,
        occurred_at: interval.start?.toISOString() ?? edge.occurred_at,
        assertion_ids: edge.assertion_ids?.length
          ? [...new Set(edge.assertion_ids)]
          : edge.assertion_id
            ? [edge.assertion_id]
            : [],
        support_count: Math.max(1, edge.support_count ?? 1),
      };
      segmentStart = interval.start;
    }
    if (current) {
      result.push({
        ...current,
        occurred_at: segmentStart?.toISOString() ?? current.occurred_at,
        valid_from: segmentStart?.toISOString() ?? current.valid_from,
        valid_to: null,
        validity_state: "open",
      });
    }
  }
  return result;
}

export function timelineBounds(items: TimelineItem[]): TemporalBounds {
  const starts: Date[] = [];
  const ends: Date[] = [];
  for (const item of items) {
    const interval = itemInterval(item);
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
  const interval = itemInterval(item);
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
