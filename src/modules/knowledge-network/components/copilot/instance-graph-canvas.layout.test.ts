/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { fitPositionsToCanvas } from "./instance-graph-canvas.layout";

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
