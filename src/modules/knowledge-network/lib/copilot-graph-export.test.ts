/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { findCopilotGraphSvg } from "./copilot-graph-export";

describe("findCopilotGraphSvg", () => {
  it("selects the graph canvas instead of a toolbar icon", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <button><svg data-testid="zoom-out-icon"><path /></svg></button>
      <svg data-testid="ontology-graph-editor"><circle data-testid="graph-node" /></svg>
    `;

    const graph = findCopilotGraphSvg(root);

    expect(graph).toBe(root.querySelector('[data-testid="ontology-graph-editor"]'));
    expect(graph?.querySelector('[data-testid="graph-node"]')).not.toBeNull();
  });
});
