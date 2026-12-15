/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import { describe, expect, it } from "vitest";

import { graphChangeMoments } from "@/modules/report-graph/scenes/graph-changes";

describe("graph change moments", () => {
  it("groups relation starts and ends by exact timestamp", () => {
    expect(
      graphChangeMoments([
        {
          id: "edge-1",
          source: "entity-1",
          target: "entity-2",
          label: "指挥",
          predicate_id: "predicate-1",
          assertion_id: "assertion-1",
          event_id: null,
          kind: "direct",
          occurred_at: null,
          valid_from: "2026-11-01T08:00:00.000Z",
          valid_to: "2026-11-03T08:00:00.000Z",
          modality: "actual",
          confidence: 0.9,
          status: "published",
        },
        {
          id: "edge-2",
          source: "entity-2",
          target: "entity-3",
          label: "位于",
          predicate_id: "predicate-2",
          assertion_id: "assertion-2",
          event_id: null,
          kind: "direct",
          occurred_at: null,
          valid_from: "2026-11-01T08:00:00.000Z",
          valid_to: null,
          modality: "actual",
          confidence: 0.88,
          status: "published",
        },
      ]),
    ).toEqual([
      { at: "2026-11-01T08:00:00.000Z", starts: 2, ends: 0 },
      { at: "2026-11-03T08:00:00.000Z", starts: 0, ends: 1 },
    ]);
  });

  it("collapses repeated unchanged states into one version change", () => {
    const repeated = graphChangeMoments([
      {
        id: "dock-1",
        source: "ship-1",
        target: "port-1",
        label: "驻泊",
        predicate_id: "predicate-1",
        assertion_id: "assertion-1",
        event_id: "event-1",
        kind: "direct",
        occurred_at: null,
        valid_from: "2026-11-01T08:00:00.000Z",
        valid_to: "2026-11-01T08:01:00.000Z",
        modality: "actual",
        confidence: 0.9,
        status: "published",
      },
      {
        id: "dock-2",
        source: "ship-1",
        target: "port-1",
        label: "驻泊",
        predicate_id: "predicate-1",
        assertion_id: "assertion-2",
        event_id: "event-2",
        kind: "direct",
        occurred_at: null,
        valid_from: "2026-11-02T08:00:00.000Z",
        valid_to: "2026-11-02T08:01:00.000Z",
        modality: "actual",
        confidence: 0.9,
        status: "published",
      },
      {
        id: "dock-3",
        source: "ship-1",
        target: "port-1",
        label: "驻泊",
        predicate_id: "predicate-1",
        assertion_id: "assertion-3",
        event_id: "event-3",
        kind: "direct",
        occurred_at: null,
        valid_from: "2026-11-03T08:00:00.000Z",
        valid_to: "2026-11-03T08:01:00.000Z",
        modality: "actual",
        confidence: 0.9,
        status: "published",
      },
    ]);
    expect(repeated).toEqual([{ at: "2026-11-01T08:00:00.000Z", starts: 1, ends: 0 }]);
  });

  it("records a new version only when a state changes", () => {
    const changed = graphChangeMoments([
      {
        id: "dock-1",
        source: "ship-1",
        target: "port-1",
        label: "位于",
        predicate_id: "predicate-1",
        assertion_id: "assertion-1",
        event_id: null,
        kind: "direct",
        occurred_at: null,
        valid_from: "2026-11-01T08:00:00.000Z",
        valid_to: "2026-11-01T08:01:00.000Z",
        modality: "actual",
        confidence: 0.9,
        status: "published",
      },
      {
        id: "dock-2",
        source: "ship-1",
        target: "port-2",
        label: "位于",
        predicate_id: "predicate-1",
        assertion_id: "assertion-2",
        event_id: null,
        kind: "direct",
        occurred_at: null,
        valid_from: "2026-11-03T08:00:00.000Z",
        valid_to: "2026-11-03T08:01:00.000Z",
        modality: "actual",
        confidence: 0.9,
        status: "published",
      },
    ]);
    expect(changed).toEqual([
      { at: "2026-11-01T08:00:00.000Z", starts: 1, ends: 0 },
      { at: "2026-11-03T08:00:00.000Z", starts: 1, ends: 1 },
    ]);
  });
});
