/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  copilotObjectColorForIndex,
  normalizeCopilotObjectColors,
} from "@/modules/knowledge-network/lib/copilot-object-colors";
import type { CopilotIr } from "@/modules/knowledge-network/services/ontology-copilot.service";

function draftWith(colors: Array<string | undefined>): CopilotIr {
  return {
    networkId: "kn_demo",
    networkName: "演示网络",
    objectTypes: colors.map((color, index) => ({
      id: `object_${index + 1}`,
      name: `对象${index + 1}`,
      properties: [],
      ...(color ? { color } : {}),
    })),
    relations: [],
  };
}

describe("copilot object colors", () => {
  it("assigns a different stable color to every object", () => {
    const normalized = normalizeCopilotObjectColors(
      draftWith(Array<string | undefined>(16).fill(undefined)),
    );
    const colors = normalized.objectTypes.map((object) => object.color);

    expect(new Set(colors).size).toBe(colors.length);
    expect(colors).toEqual(
      Array.from({ length: 16 }, (_, index) => copilotObjectColorForIndex(index)),
    );
  });

  it("keeps valid unique colors and repairs duplicates or invalid values", () => {
    const normalized = normalizeCopilotObjectColors(
      draftWith(["#123456", "#123456", "blue", "#abcdef"]),
    );
    const colors = normalized.objectTypes.map((object) => object.color);

    expect(colors[0]).toBe("#123456");
    expect(colors[3]).toBe("#abcdef");
    expect(new Set(colors).size).toBe(4);
  });
});
