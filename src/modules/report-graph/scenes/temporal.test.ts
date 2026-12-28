/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  DEFAULT_TEMPORAL_CONTEXT,
  assertionInterval,
  assertionTemporalState,
  carryForwardStatefulEdges,
  contextForTimelineItem,
  createDefaultTemporalContext,
  filterAssertions,
  filterGraphEdges,
  filterTimelineItems,
  edgeInterval,
  graphHistoryQueryFromContext,
  groupAssertionsByPair,
  intervalsOverlap,
  isHistoricalGraphNode,
  itemInterval,
  requestErrorStatus,
  temporalQueryFromContext,
  temporalStateFor,
  timelineBounds,
  timelineItemIdentity,
} from "@/modules/report-graph/scenes/temporal";
import type {
  AssertionView,
  GraphEdge,
  TimelineItem,
} from "@/modules/report-graph/types/report-graph";

function timelineItem(overrides: Partial<TimelineItem>): TimelineItem {
  return {
    kind: "assertion",
    id: "assertion-1",
    title: "关系事实",
    start: null,
    end: null,
    granularity: "day",
    confidence: 0.9,
    status: "published",
    validity_state: "closed",
    time_precision: "exact",
    evidence_ids: [],
    revision_id: "",
    revision_no: 1,
    change_type: "",
    changed_fields: [],
    asserted_at: null,
    superseded_at: null,
    ...overrides,
  };
}

function assertion(overrides: Partial<AssertionView>): AssertionView {
  return {
    id: "assertion-1",
    graph_id: "graph-1",
    subject_entity_id: "entity-a",
    subject_name: "军舰A",
    predicate_id: "predicate-1",
    predicate: "停靠",
    object_entity_id: "entity-b",
    object_name: "港口X",
    event_id: null,
    event_title: "",
    valid_from: "2026-11-01T00:00:00.000Z",
    valid_to: "2026-11-03T00:00:00.000Z",
    occurred_at: null,
    observed_at: null,
    reported_at: null,
    processed_at: null,
    lower_bound: null,
    upper_bound: null,
    time_granularity: "day",
    time_raw_text: "11月1日至11月3日",
    timezone: "Asia/Shanghai",
    modality: "actual",
    source_stance: "own_assessment",
    reported_source: "",
    certainty: 1,
    confidence: 0.9,
    credibility: 0.9,
    status: "published",
    evidence_count: 1,
    support_count: 1,
    contradict_count: 0,
    version: 1,
    graph_sync_status: "synced",
    roles: [],
    evidence: [],
    ...overrides,
  };
}

function edge(overrides: Partial<GraphEdge>): GraphEdge {
  return {
    id: "edge-1",
    source: "entity-a",
    target: "entity-b",
    label: "停靠",
    predicate_id: "predicate-1",
    assertion_id: "assertion-1",
    event_id: null,
    kind: "direct",
    occurred_at: null,
    valid_from: null,
    valid_to: null,
    modality: "actual",
    confidence: 0.9,
    status: "published",
    ...overrides,
  };
}

describe("report graph temporal semantics", () => {
  it("builds point and historical queries from the shared context", () => {
    expect(
      temporalQueryFromContext({
        ...DEFAULT_TEMPORAL_CONTEXT,
        mode: "point",
        at: "2026-11-02T12:00:00.000Z",
      }),
    ).toMatchObject({
      at: "2026-11-02T12:00:00.000Z",
      includeHistory: false,
      includeSuperseded: false,
    });

    expect(
      temporalQueryFromContext({
        ...DEFAULT_TEMPORAL_CONTEXT,
        cognition: "history",
        asOfSystemTime: "2026-11-05T12:00:00.000Z",
        includeHistory: true,
        includeSuperseded: true,
      }),
    ).toMatchObject({
      asOfSystemTime: "2026-11-05T12:00:00.000Z",
      includeHistory: true,
      includeSuperseded: true,
    });
  });

  it("defaults to the latest snapshot and keeps an explicitly selected range for point fallback", () => {
    const defaultContext = createDefaultTemporalContext();
    expect(defaultContext.mode).toBe("point");
    expect(defaultContext.at).toBeNull();
    expect(defaultContext.startAt).toBeNull();
    expect(defaultContext.endAt).toBeNull();
    expect(temporalQueryFromContext(defaultContext)).toEqual({
      asOfSystemTime: undefined,
      includeHistory: false,
      includeSuperseded: false,
    });

    const context = {
      ...defaultContext,
      startAt: "2026-09-10T00:00:00.000Z",
      endAt: "2026-12-09T00:00:00.000Z",
    };
    expect(temporalQueryFromContext({ ...context, mode: "point" })).toEqual({
      startAt: context.startAt,
      endAt: context.endAt,
      asOfSystemTime: undefined,
      includeHistory: false,
      includeSuperseded: false,
    });
    expect(requestErrorStatus({ response: { status: 413 } })).toBe(413);
  });

  it("keeps the selected range when a change-time playhead is active", () => {
    const context = {
      ...createDefaultTemporalContext(),
      startAt: "2025-12-01T00:00:00.000Z",
      endAt: "2025-12-15T00:00:00.000Z",
      playheadAt: "2025-12-06T00:00:00.000Z",
    };
    expect(graphHistoryQueryFromContext(context)).toMatchObject({
      startAt: context.startAt,
      endAt: context.endAt,
    });
    expect(graphHistoryQueryFromContext(context)).not.toHaveProperty("at");
    expect(
      filterGraphEdges(
        [
          edge({
            id: "active-at-playhead",
            valid_from: "2025-12-01T00:00:00.000Z",
            valid_to: "2025-12-20T00:00:00.000Z",
          }),
          edge({
            id: "later-version",
            valid_from: "2025-12-10T00:00:00.000Z",
            valid_to: "2025-12-11T00:00:00.000Z",
          }),
        ],
        context,
      ).map((item) => item.id),
    ).toEqual(["active-at-playhead"]);
  });

  it("uses the selected range even if a stale point remains in state", () => {
    const context = {
      ...createDefaultTemporalContext(),
      mode: "range" as const,
      at: "2026-11-02T12:00:00.000Z",
      startAt: "2026-11-01T00:00:00.000Z",
      endAt: "2026-11-05T00:00:00.000Z",
    };
    expect(temporalQueryFromContext(context)).toMatchObject({
      startAt: context.startAt,
      endAt: context.endAt,
    });
    expect(temporalQueryFromContext(context)).not.toHaveProperty("at");
    expect(graphHistoryQueryFromContext(context)).toMatchObject({
      startAt: context.startAt,
      endAt: context.endAt,
    });
  });

  it("loads graph history before applying a point snapshot", () => {
    const context = {
      ...DEFAULT_TEMPORAL_CONTEXT,
      mode: "point" as const,
      at: "2026-11-04T12:00:00.000Z",
      startAt: "2026-09-01T00:00:00.000Z",
      endAt: "2026-11-04T12:00:00.000Z",
    };
    const query = graphHistoryQueryFromContext(context);
    expect(query).not.toHaveProperty("at");
    expect(query).toMatchObject({
      startAt: "2026-08-06T12:00:00.000Z",
      endAt: "2026-11-04T12:00:00.001Z",
    });
  });

  it("uses event time intervals and keeps revisions as distinct identities", () => {
    const item = timelineItem({
      start: "2026-11-01T00:00:00.000Z",
      occurred_at: "2026-11-01T00:00:00.000Z",
      observed_at: "2026-11-03T12:00:00.000Z",
      revision_id: "revision-2",
      revision_no: 2,
    });
    expect(itemInterval(item)).toMatchObject({
      start: new Date("2026-11-01T00:00:00.000Z"),
      end: null,
    });
    expect(timelineItemIdentity(item)).not.toBe(
      timelineItemIdentity({ ...item, revision_id: "revision-1", revision_no: 1 }),
    );
  });

  it("keeps a relation open-ended when only an occurrence or start time is known", () => {
    const occurredOnly = assertion({
      occurred_at: "2026-11-01T08:00:00.000Z",
      valid_from: null,
      valid_to: null,
    });
    const startedOnly = edge({
      occurred_at: null,
      valid_from: "2026-11-01T08:00:00.000Z",
      valid_to: null,
    });
    expect(assertionInterval(occurredOnly)).toEqual({
      start: new Date("2026-11-01T08:00:00.000Z"),
      end: null,
    });
    expect(edgeInterval(startedOnly)).toEqual({
      start: new Date("2026-11-01T08:00:00.000Z"),
      end: null,
    });
    expect(
      filterGraphEdges([startedOnly], {
        ...DEFAULT_TEMPORAL_CONTEXT,
        mode: "point",
        at: "2026-12-01T00:00:00.000Z",
      }),
    ).toHaveLength(1);
  });

  it("identifies historical graph nodes directly from revision metadata", () => {
    expect(
      isHistoricalGraphNode(
        {
          id: "assertion-1",
          kind: "assertion",
          label: "历史关系",
          entity_type: "Assertion",
          status: "published",
          confidence: 1,
          revision_id: "revision-2",
          revision_no: 2,
        },
        DEFAULT_TEMPORAL_CONTEXT,
      ),
    ).toBe(true);
    expect(
      isHistoricalGraphNode(
        {
          id: "event-1",
          kind: "event",
          label: "历史事件",
          entity_type: "Event",
          status: "superseded",
          confidence: 1,
          revision_id: "revision-3",
          revision_no: 3,
        },
        DEFAULT_TEMPORAL_CONTEXT,
      ),
    ).toBe(true);
  });

  it("distinguishes explicit open, unknown, and closed intervals", () => {
    const context = {
      ...DEFAULT_TEMPORAL_CONTEXT,
      mode: "point" as const,
      at: "2026-11-02T12:00:00.000Z",
    };
    expect(
      temporalStateFor(
        { start: new Date("2026-11-01T00:00:00.000Z"), end: null },
        "published",
        "open",
        context,
      ),
    ).toBe("open");
    expect(
      temporalStateFor(
        { start: new Date("2026-11-01T00:00:00.000Z"), end: null },
        "published",
        undefined,
        context,
      ),
    ).toBe("unknown");
    expect(
      assertionTemporalState(assertion({ valid_to: "2026-11-02T00:00:00.000Z" }), context),
    ).toBe("expired");
    expect(
      temporalStateFor(
        {
          start: new Date("2026-11-01T00:00:00.000Z"),
          end: new Date("2026-11-03T00:00:00.000Z"),
        },
        "published",
        "unknown",
        context,
      ),
    ).toBe("active");
    expect(
      temporalStateFor(
        {
          start: new Date("2026-11-01T00:00:00.000Z"),
          end: new Date("2026-11-02T00:00:00.000Z"),
        },
        "published",
        "unknown",
        context,
      ),
    ).toBe("expired");
  });

  it("renders bounded relations as active in the default latest view", () => {
    expect(
      temporalStateFor(
        {
          start: new Date("2026-11-01T00:00:00.000Z"),
          end: new Date("2026-11-03T00:00:00.000Z"),
        },
        "published",
        "closed",
        createDefaultTemporalContext(),
      ),
    ).toBe("active");
  });

  it("filters current and historical facts without dropping open intervals in a range", () => {
    const context = {
      ...DEFAULT_TEMPORAL_CONTEXT,
      startAt: "2026-11-02T00:00:00.000Z",
      endAt: "2026-11-05T00:00:00.000Z",
    };
    const items = [
      timelineItem({
        id: "inside",
        start: "2026-11-01T00:00:00.000Z",
        end: "2026-11-03T00:00:00.000Z",
      }),
      timelineItem({
        id: "open",
        start: "2026-11-04T00:00:00.000Z",
      }),
      timelineItem({
        id: "outside",
        start: "2026-11-10T00:00:00.000Z",
        end: "2026-11-12T00:00:00.000Z",
      }),
      timelineItem({
        id: "withdrawn",
        start: "2026-11-02T00:00:00.000Z",
        end: "2026-11-03T00:00:00.000Z",
        status: "withdrawn",
      }),
    ];

    expect(filterTimelineItems(items, context).map((item) => item.id)).toEqual(["inside", "open"]);
    expect(
      filterTimelineItems(items, {
        ...context,
        cognition: "history",
        includeSuperseded: true,
      }).map((item) => item.id),
    ).toContain("withdrawn");
  });

  it("uses a padded range when focusing an event and narrows an assertion to its interval", () => {
    const eventContext = contextForTimelineItem(
      timelineItem({
        kind: "event",
        id: "event-1",
        start: "2026-11-02T02:00:00.000Z",
        end: "2026-11-02T02:00:00.000Z",
      }),
      DEFAULT_TEMPORAL_CONTEXT,
    );
    expect(eventContext.mode).toBe("range");
    expect(eventContext.startAt).toBe("2026-11-02T01:30:00.000Z");
    expect(eventContext.endAt).toBe("2026-11-02T02:30:00.000Z");

    const assertionContext = contextForTimelineItem(
      timelineItem({
        start: "2026-11-01T00:00:00.000Z",
        end: "2026-11-03T00:00:00.000Z",
      }),
      DEFAULT_TEMPORAL_CONTEXT,
    );
    expect(assertionContext).toMatchObject({
      mode: "range",
      startAt: "2026-11-01T00:00:00.000Z",
      endAt: "2026-11-03T00:00:00.000Z",
    });

    const openContext = contextForTimelineItem(
      timelineItem({
        start: "2026-11-01T00:00:00.000Z",
        end: null,
      }),
      DEFAULT_TEMPORAL_CONTEXT,
    );
    expect(openContext.mode).toBe("range");
    expect(openContext.startAt).toBe("2026-11-01T00:00:00.000Z");
    expect(new Date(openContext.endAt ?? "").valueOf()).toBeGreaterThan(
      new Date("2026-11-01T00:00:00.000Z").valueOf(),
    );
  });

  it("groups relation intervals by entity pair and detects overlaps", () => {
    const groups = groupAssertionsByPair([
      assertion({ id: "one" }),
      assertion({
        id: "two",
        predicate: "离开",
        valid_from: "2026-11-02T12:00:00.000Z",
        valid_to: "2026-11-04T00:00:00.000Z",
      }),
      assertion({
        id: "three",
        subject_entity_id: "entity-c",
        subject_name: "军舰C",
      }),
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0].assertions.map((item) => item.id)).toEqual(["one", "two"]);
    expect(
      intervalsOverlap(
        { start: new Date("2026-11-01T00:00:00.000Z"), end: new Date("2026-11-03T00:00:00.000Z") },
        { start: new Date("2026-11-02T12:00:00.000Z"), end: null },
      ),
    ).toBe(true);
  });

  it("filters graph edges by point and range while retaining unknown-time edges", () => {
    const atContext = {
      ...DEFAULT_TEMPORAL_CONTEXT,
      mode: "point" as const,
      at: "2026-11-04T12:00:00.000Z",
    };
    const edges = [
      edge({
        id: "ended",
        valid_from: "2026-11-01T00:00:00.000Z",
        valid_to: "2026-11-03T00:00:00.000Z",
      }),
      edge({
        id: "active",
        valid_from: "2026-11-02T00:00:00.000Z",
        valid_to: "2026-11-05T00:00:00.000Z",
      }),
      edge({ id: "unknown" }),
      edge({ id: "withdrawn", status: "withdrawn", valid_from: "2026-11-02T00:00:00.000Z" }),
    ];

    expect(filterGraphEdges(edges, atContext).map((item) => item.id)).toEqual([
      "active",
      "unknown",
    ]);
    expect(
      filterGraphEdges(edges, {
        ...atContext,
        at: "2026-11-03T00:00:00.000Z",
      }).map((item) => item.id),
    ).toEqual(["ended", "active", "unknown"]);
    expect(
      filterAssertions([assertion({ id: "historical", status: "withdrawn" })], {
        ...DEFAULT_TEMPORAL_CONTEXT,
        cognition: "history",
        includeSuperseded: true,
        startAt: "2026-10-01T00:00:00.000Z",
        endAt: "2026-12-31T23:59:59.000Z",
      }),
    ).toHaveLength(1);
    expect(
      filterGraphEdges(edges, {
        ...atContext,
        includeHistory: true,
      }).map((item) => item.id),
    ).toEqual(["ended", "active", "unknown"]);
    expect(
      filterGraphEdges(edges, {
        ...atContext,
        includeHistory: true,
        includeSuperseded: true,
      }).map((item) => item.id),
    ).toEqual(["ended", "active", "unknown", "withdrawn"]);
  });

  it("carries stateful relations until the next change but keeps events point-in-time", () => {
    const context = {
      ...DEFAULT_TEMPORAL_CONTEXT,
      mode: "point" as const,
      at: "2026-11-02T12:00:00.000Z",
      startAt: "2026-11-01T00:00:00.000Z",
      endAt: "2026-11-05T00:00:00.000Z",
    };
    const stateful = [
      edge({
        id: "location-before",
        label: "位于",
        target: "port-a",
        valid_from: "2026-11-01T08:00:00.000Z",
        valid_to: "2026-11-01T08:01:00.000Z",
      }),
      edge({
        id: "location-after",
        label: "位于",
        target: "port-b",
        valid_from: "2026-11-03T08:00:00.000Z",
        valid_to: "2026-11-03T08:01:00.000Z",
      }),
      edge({
        id: "transit",
        label: "驶往",
        target: "port-a",
        valid_from: "2026-11-01T08:00:00.000Z",
        valid_to: "2026-11-01T08:01:00.000Z",
      }),
    ];
    const carried = carryForwardStatefulEdges(stateful);
    expect(filterGraphEdges(carried, context).map((item) => item.id)).toEqual(["location-before"]);
    expect(carried.find((item) => item.id === "location-before")?.valid_to).toBe(
      "2026-11-03T08:00:00.000Z",
    );
  });

  it("merges repeated non-continuous observations into one visible span", () => {
    const observations = [
      edge({
        id: "participate-1",
        source: "org-a",
        target: "event-a",
        label: "参与",
        assertion_id: "assertion-1",
        valid_from: "2026-11-01T00:00:00.000Z",
        valid_to: "2026-11-01T08:00:00.000Z",
        time_precision: "range",
      }),
      edge({
        id: "participate-2",
        source: "org-a",
        target: "event-a",
        label: "参与",
        assertion_id: "assertion-2",
        valid_from: "2026-11-03T00:00:00.000Z",
        valid_to: "2026-11-03T08:00:00.000Z",
        time_precision: "range",
      }),
    ];
    const merged = carryForwardStatefulEdges(observations);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      valid_from: "2026-11-01T00:00:00.000Z",
      valid_to: "2026-11-03T08:00:00.000Z",
      assertion_ids: ["assertion-1", "assertion-2"],
      support_count: 2,
    });
    expect(
      filterGraphEdges(merged, {
        ...DEFAULT_TEMPORAL_CONTEXT,
        mode: "point",
        at: "2026-11-02T00:00:00.000Z",
      }),
    ).toHaveLength(1);
  });

  it("merges repeated unchanged state observations into one edge", () => {
    const carried = carryForwardStatefulEdges([
      edge({
        id: "dock-1",
        label: "驻泊",
        target: "port-a",
        assertion_id: "assertion-a",
        valid_from: "2026-11-01T08:00:00.000Z",
        valid_to: "2026-11-01T08:01:00.000Z",
      }),
      edge({
        id: "dock-2",
        label: "驻泊",
        target: "port-a",
        assertion_id: "assertion-b",
        valid_from: "2026-11-02T08:00:00.000Z",
        valid_to: "2026-11-02T08:01:00.000Z",
      }),
      edge({
        id: "dock-3",
        label: "驻泊",
        target: "port-a",
        assertion_id: "assertion-c",
        valid_from: "2026-11-03T08:00:00.000Z",
        valid_to: "2026-11-03T08:01:00.000Z",
      }),
    ]);
    expect(carried).toHaveLength(1);
    expect(carried[0]).toMatchObject({
      id: "dock-3",
      assertion_id: "assertion-c",
      assertion_ids: ["assertion-a", "assertion-b", "assertion-c"],
      support_count: 3,
      valid_from: "2026-11-01T08:00:00.000Z",
      valid_to: null,
      validity_state: "open",
    });
  });

  it("computes timeline extents from intervals", () => {
    const bounds = timelineBounds([
      timelineItem({ id: "one", start: "2026-11-02T00:00:00.000Z" }),
      timelineItem({
        id: "two",
        start: "2026-11-01T00:00:00.000Z",
        end: "2026-11-05T00:00:00.000Z",
      }),
    ]);
    expect(bounds.start?.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(bounds.end?.toISOString()).toBe("2026-11-05T00:00:00.000Z");
  });
});
