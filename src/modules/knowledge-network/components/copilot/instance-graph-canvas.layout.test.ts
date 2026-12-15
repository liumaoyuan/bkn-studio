/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  fitPositionsToCanvas,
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
