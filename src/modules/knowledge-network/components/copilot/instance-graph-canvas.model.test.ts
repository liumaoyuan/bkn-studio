/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type {
  InstanceGraphEdge,
  InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";

import { buildInstanceCanvasGraph } from "./instance-graph-canvas.model";

const nodes: InstanceGraphNode[] = [
  {
    id: "ship-S01",
    label: "左营舰",
    objectTypeId: "ship",
    objectTypeName: "舰艇",
    color: "#3b82f6",
    row: { 舰艇ID: "S01" },
  },
  {
    id: "base-zuoying",
    label: "左营军港",
    objectTypeId: "naval_base",
    objectTypeName: "军港",
    color: "#8b5cf6",
    row: { 军港ID: "BASE_ZUOYING" },
  },
];

const edges: InstanceGraphEdge[] = [
  {
    id: "mapped-dock",
    name: "停靠",
    relationTypeId: "rel_ship_berths_base",
    source: "ship-S01",
    target: "base-zuoying",
  },
  {
    id: "manual-dock",
    name: "人工核对停靠",
    relationTypeId: "rel_ship_berths_base",
    source: "ship-S01",
    target: "base-zuoying",
    manual: true,
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
  },
];

describe("buildInstanceCanvasGraph", () => {
  it("preserves instance identity and object-type metadata for the report-style canvas", () => {
    const graph = buildInstanceCanvasGraph(nodes, edges);

    expect(graph.nodes[0]).toMatchObject({
      color: "#3b82f6",
      entity_type: "舰艇",
      id: "ship-S01",
      kind: "entity",
      label: "左营舰",
    });
    expect(graph.instanceNodeById.get("base-zuoying")).toBe(nodes[1]);
    expect(graph.edges[0]).toMatchObject({
      id: "mapped-dock",
      kind: "direct",
      label: "停靠",
      source: "ship-S01",
      target: "base-zuoying",
    });
  });

  it("keeps manual edges visually distinct and returns the original edge on selection", () => {
    const graph = buildInstanceCanvasGraph(nodes, edges);
    const manual = graph.edges.find((edge) => edge.id === "manual-dock");

    expect(manual).toMatchObject({
      kind: "inferred",
      valid_from: "2026-01-01",
      valid_to: "2026-12-31",
    });
    expect(graph.instanceEdgeById.get("manual-dock")).toBe(edges[1]);
  });
});
