/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { graphChangeMoments } from "@/modules/report-graph/scenes/graph-changes";
import type { GraphEdge } from "@/modules/report-graph/types/report-graph";

function edge(overrides: Partial<GraphEdge>): GraphEdge {
  return {
    id: "edge-1",
    source: "ship-1",
    target: "port-1",
    label: "位于",
    predicate_id: "predicate-1",
    assertion_id: "assertion-1",
    event_id: null,
    kind: "direct",
    occurred_at: null,
    valid_from: "2026-11-01T08:00:00.000Z",
    valid_to: null,
    modality: "actual",
    confidence: 0.9,
    status: "published",
    ...overrides,
  };
}

describe("graph change moments", () => {
  it("always keeps the initial relationship version", () => {
    expect(
      graphChangeMoments([
        edge({
          id: "edge-1",
          target: "entity-2",
          label: "指挥",
          valid_from: "2026-11-01T08:00:00.000Z",
          valid_to: null,
        }),
        edge({
          id: "edge-2",
          source: "entity-2",
          target: "entity-3",
          label: "位于",
          valid_from: "2026-11-01T08:00:00.000Z",
          valid_to: null,
        }),
      ]),
    ).toEqual([
      {
        at: "2026-11-01T08:00:00.000Z",
        active: 2,
        starts: 2,
        ends: 0,
        initial: true,
      },
    ]);
  });

  it("collapses the same relationship observed on many dates into one version", () => {
    const repeated = graphChangeMoments([
      edge({
        id: "dock-1",
        label: "位于",
        valid_from: "2026-11-01T08:00:00.000Z",
        valid_to: "2026-11-01T08:01:00.000Z",
        time_precision: "exact",
      }),
      edge({
        id: "dock-2",
        label: "位于",
        valid_from: "2026-11-02T08:00:00.000Z",
        valid_to: "2026-11-02T08:01:00.000Z",
        time_precision: "exact",
      }),
      edge({
        id: "dock-3",
        label: "位于",
        valid_from: "2026-11-03T08:00:00.000Z",
        valid_to: "2026-11-03T08:01:00.000Z",
        time_precision: "exact",
      }),
    ]);
    expect(repeated).toEqual([
      {
        at: "2026-11-01T08:00:00.000Z",
        active: 1,
        starts: 1,
        ends: 0,
        initial: true,
      },
    ]);
  });

  it("does not create a version for every repeated daily range observation", () => {
    const repeated = graphChangeMoments([
      edge({
        id: "fire-1",
        source: "exercise-1",
        target: "zone-18",
        label: "发生于",
        valid_from: "2026-11-01T00:00:00.000Z",
        valid_to: "2026-11-01T09:00:00.000Z",
        time_precision: "range",
      }),
      edge({
        id: "fire-2",
        source: "exercise-1",
        target: "zone-18",
        label: "发生于",
        valid_from: "2026-11-02T00:00:00.000Z",
        valid_to: "2026-11-02T09:00:00.000Z",
        time_precision: "range",
      }),
      edge({
        id: "fire-3",
        source: "exercise-1",
        target: "zone-18",
        label: "发生于",
        valid_from: "2026-11-03T00:00:00.000Z",
        valid_to: "2026-11-03T09:00:00.000Z",
        time_precision: "range",
      }),
    ]);
    expect(repeated).toEqual([
      {
        at: "2026-11-01T00:00:00.000Z",
        active: 1,
        starts: 1,
        ends: 0,
        initial: true,
      },
      {
        at: "2026-11-03T09:00:00.000Z",
        active: 0,
        starts: 0,
        ends: 1,
      },
    ]);
  });

  it("records a continuous relationship target switch as one version change", () => {
    const changed = graphChangeMoments([
      edge({
        id: "location-1",
        target: "port-1",
        label: "位于",
        valid_from: "2026-11-01T08:00:00.000Z",
        valid_to: "2026-11-01T08:01:00.000Z",
        time_precision: "exact",
      }),
      edge({
        id: "location-2",
        target: "port-2",
        label: "位于",
        valid_from: "2026-11-03T08:00:00.000Z",
        valid_to: "2026-11-03T08:01:00.000Z",
        time_precision: "exact",
      }),
    ]);
    expect(changed).toEqual([
      {
        at: "2026-11-01T08:00:00.000Z",
        active: 1,
        starts: 1,
        ends: 0,
        initial: true,
      },
      {
        at: "2026-11-03T08:00:00.000Z",
        active: 1,
        starts: 1,
        ends: 1,
      },
    ]);
  });

  it("does not turn a minute-precision observation into a separate end moment", () => {
    expect(
      graphChangeMoments([
        edge({
          id: "dock-observed",
          occurred_at: "2025-12-02T03:06:00.000+08:00",
          valid_from: "2025-12-02T03:06:00.000+08:00",
          valid_to: "2025-12-02T03:07:00.000+08:00",
          validity_state: "closed",
          time_precision: "exact",
        }),
      ]),
    ).toEqual([
      {
        at: "2025-12-01T19:06:00.000Z",
        active: 1,
        starts: 1,
        ends: 0,
        initial: true,
      },
    ]);
  });

  it("keeps the end moment of an explicit relation range", () => {
    expect(
      graphChangeMoments([
        edge({
          id: "dock-range",
          occurred_at: "2025-12-02T03:06:00.000+08:00",
          valid_from: "2025-12-02T03:06:00.000+08:00",
          valid_to: "2025-12-02T05:06:00.000+08:00",
          validity_state: "closed",
          time_precision: "range",
        }),
      ]),
    ).toEqual([
      {
        at: "2025-12-01T19:06:00.000Z",
        active: 1,
        starts: 1,
        ends: 0,
        initial: true,
      },
      {
        at: "2025-12-01T21:06:00.000Z",
        active: 0,
        starts: 0,
        ends: 1,
      },
    ]);
  });

  it("keeps an initial version inside a selected range with no changes", () => {
    const moments = graphChangeMoments(
      [
        edge({
          id: "dock-range",
          valid_from: "2025-12-01T00:00:00.000Z",
          valid_to: "2025-12-10T00:00:00.000Z",
          time_precision: "range",
        }),
      ],
      {
        rangeStart: "2025-12-02T00:00:00.000Z",
        rangeEnd: "2025-12-05T00:00:00.000Z",
      },
    );
    expect(moments).toEqual([
      {
        at: "2025-12-02T00:00:00.000Z",
        active: 1,
        starts: 1,
        ends: 0,
        initial: true,
      },
    ]);
  });

  it("counts an undated relationship as active at every later moment", () => {
    expect(
      graphChangeMoments([
        edge({
          id: "timeless",
          target: "port-1",
          label: "位于",
          occurred_at: null,
          valid_from: null,
          valid_to: null,
        }),
        edge({
          id: "timed",
          target: "zone-1",
          label: "发生于",
          occurred_at: "2026-11-02T00:00:00.000Z",
          valid_from: "2026-11-02T00:00:00.000Z",
          valid_to: "2026-11-02T09:00:00.000Z",
          time_precision: "range",
        }),
      ]),
    ).toEqual([
      {
        at: "2026-11-02T00:00:00.000Z",
        active: 2,
        starts: 2,
        ends: 0,
        initial: true,
      },
      {
        at: "2026-11-02T09:00:00.000Z",
        active: 1,
        starts: 0,
        ends: 1,
      },
    ]);
  });
});
