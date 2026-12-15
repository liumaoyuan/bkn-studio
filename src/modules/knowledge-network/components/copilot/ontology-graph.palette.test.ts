/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { instancePaletteFor } from "./ontology-graph.palette";

describe("instance graph palette", () => {
  it("assigns distinct colors to ships, harbor areas and ports", () => {
    const colors = ["舰艇", "港区区域", "军港"].map((type) => instancePaletteFor(type).dot);

    expect(new Set(colors).size).toBe(3);
    expect(instancePaletteFor("舰艇").dot).toBe("#3b82f6");
    expect(instancePaletteFor("港区区域").dot).toBe("#f59e0b");
    expect(instancePaletteFor("军港").dot).toBe("#8b5cf6");
  });
});
