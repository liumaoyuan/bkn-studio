/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { compactEvidenceGraph } from "@/modules/report-graph/scenes/evidence-graph";
import type { GraphEdge, GraphNode } from "@/modules/report-graph/types/report-graph";

const nodes: GraphNode[] = [
  {
    id: "entity-1",
    kind: "entity",
    label: "海锋一号",
    entity_type: "Equipment",
    status: "active",
    confidence: 0.95,
  },
  {
    id: "event-1",
    kind: "event",
    label: "前往台湾南部海域",
    entity_type: "Event",
    status: "approved",
    confidence: 0.9,
  },
  {
    id: "assertion-1",
    kind: "assertion",
    label: "关系事实",
    entity_type: "Assertion",
    status: "published",
    confidence: 0.9,
  },
  {
    id: "evidence-1",
    kind: "evidence",
    label: "原文证据",
    entity_type: "Evidence",
    status: "source",
    confidence: 1,
  },
];

const edge = (overrides: Partial<GraphEdge>): GraphEdge => ({
  id: "edge-1",
  source: "entity-1",
  target: "event-1",
  label: "前往",
  predicate_id: "predicate-1",
  assertion_id: "assertion-1",
  event_id: "event-1",
  kind: "event",
  occurred_at: null,
  valid_from: null,
  valid_to: null,
  modality: "actual",
  confidence: 0.9,
  status: "published",
  ...overrides,
});

describe("compactEvidenceGraph", () => {
  it("keeps semantic nodes and aggregates duplicate assertion paths", () => {
    const result = compactEvidenceGraph(nodes, [
      edge({ id: "semantic-1", assertion_id: "assertion-1" }),
      edge({ id: "semantic-2", assertion_id: "assertion-2" }),
      edge({
        id: "subject",
        source: "entity-1",
        target: "assertion-1",
        label: "SUBJECT",
      }),
    ]);

    expect(result.nodes.map((node) => node.id)).toEqual(["entity-1", "event-1"]);
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0]).toMatchObject({
      support_count: 2,
      assertion_ids: ["assertion-1", "assertion-2"],
    });
  });
});
