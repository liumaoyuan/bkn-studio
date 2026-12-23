/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  fitPositionsToCanvas,
  organicLargeGraphLayout,
  placeNodeLabels,
  selectVisibleEdgeLabelIds,
} from "./instance-graph-canvas.layout";

describe("fitPositionsToCanvas", () => {
  it("recenters a narrow layout and uses most of the available width", () => {
    const fitted = fitPositionsToCanvas(
      {
        left: { x: 300, y: 200 },
        middle: { x: 550, y: 280 },
        right: { x: 800, y: 360 },
      },
      1_300,
      560,
    );
    const xs = Object.values(fitted).map((position) => position.x);
    const ys = Object.values(fitted).map((position) => position.y);
    const width = Math.max(...xs) - Math.min(...xs);
    const centerX = (Math.max(...xs) + Math.min(...xs)) / 2;
    const centerY = (Math.max(...ys) + Math.min(...ys)) / 2;

    expect(width).toBeGreaterThanOrEqual(900);
    expect(centerX).toBeCloseTo(650, 0);
    expect(centerY).toBeCloseTo(280, 0);
  });
});

describe("organicLargeGraphLayout", () => {
  it("spreads a large connected graph across the canvas without dense overlap", () => {
    const counts = [30, 74, 12, 24, 3, 34, 15, 5];
    const nodes = counts.flatMap((count, typeIndex) =>
      Array.from({ length: count }, (_, index) => ({
        id: `node-${typeIndex}-${index}`,
      })),
    );
    const edges = [
      ...Array.from({ length: 74 }, (_, index) => ({
        source: `node-1-${index}`,
        target: `node-0-${index % 30}`,
      })),
      ...Array.from({ length: 74 }, (_, index) => ({
        source: `node-1-${index}`,
        target: `node-2-${index % 12}`,
      })),
      ...Array.from({ length: 34 }, (_, index) => ({
        source: `node-5-${index}`,
        target: `node-0-${index % 30}`,
      })),
      ...Array.from({ length: 15 }, (_, index) => ({
        source: `node-6-${index}`,
        target: `node-0-${index % 30}`,
      })),
      ...Array.from({ length: 24 }, (_, index) => ({
        source: `node-3-${index}`,
        target: `node-2-${index % 12}`,
      })),
      ...Array.from({ length: 24 }, (_, index) => ({
        source: `node-3-${index}`,
        target: `node-4-${index % 3}`,
      })),
      ...Array.from({ length: 30 }, (_, index) => ({
        source: `node-0-${index}`,
        target: `node-7-${index % 5}`,
      })),
    ];

    const fitted = fitPositionsToCanvas(
      organicLargeGraphLayout(nodes, edges, 1_386, 560),
      1_386,
      560,
      { paddingY: 44 },
    );
    const points = Object.values(fitted);
    let minimumDistance = Number.POSITIVE_INFINITY;
    for (let left = 0; left < points.length; left += 1) {
      for (let right = left + 1; right < points.length; right += 1) {
        minimumDistance = Math.min(
          minimumDistance,
          Math.hypot(points[left].x - points[right].x, points[left].y - points[right].y),
        );
      }
    }
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);

    expect(minimumDistance).toBeGreaterThan(36);
    expect((Math.max(...xs) - Math.min(...xs)) / 1_386).toBeGreaterThan(0.7);
    expect((Math.max(...ys) - Math.min(...ys)) / 560).toBeGreaterThan(0.65);
  });
});

describe("placeNodeLabels", () => {
  it("moves a nearby label away from an occupied position", () => {
    const placements = placeNodeLabels(
      [
        {
          id: "first",
          position: { x: 180, y: 180 },
          radius: 20,
          width: 110,
          height: 24,
          preferAbove: true,
        },
        {
          id: "second",
          position: { x: 190, y: 205 },
          radius: 20,
          width: 110,
          height: 24,
          preferAbove: true,
        },
      ],
      800,
      500,
    );

    expect(placements.first.above).toBe(true);
    expect(placements.second.above).toBe(false);
    expect(placements.first.y).not.toBe(placements.second.y);
  });
});

describe("selectVisibleEdgeLabelIds", () => {
  it("keeps one label for parallel edges with the same text and endpoints", () => {
    const visible = selectVisibleEdgeLabelIds([
      {
        id: "edge-a",
        label: "驻泊于",
        source: "ship-1",
        target: "base-1",
        visible: true,
      },
      {
        id: "edge-b",
        label: "驻泊于",
        source: "base-1",
        target: "ship-1",
        visible: true,
      },
    ]);

    expect(visible).toEqual(new Set(["edge-a"]));
  });

  it("prefers the selected parallel edge while keeping labels on other node pairs", () => {
    const visible = selectVisibleEdgeLabelIds([
      {
        id: "edge-a",
        label: "驻泊于",
        source: "ship-1",
        target: "base-1",
        visible: true,
      },
      {
        id: "edge-b",
        label: "驻泊于",
        source: "base-1",
        target: "ship-1",
        selected: true,
        visible: true,
      },
      {
        id: "edge-c",
        label: "驻泊于",
        source: "ship-2",
        target: "base-2",
        visible: true,
      },
      {
        id: "edge-d",
        label: "停靠",
        source: "ship-1",
        target: "base-1",
        visible: true,
      },
    ]);

    expect(visible).toEqual(new Set(["edge-b", "edge-c", "edge-d"]));
  });
});
