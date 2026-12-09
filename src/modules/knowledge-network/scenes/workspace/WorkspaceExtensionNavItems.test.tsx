/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";

import { registerExtension, resetExtensionsForTesting } from "@/framework/extension/registry";
import { WorkspaceExtensionNavItems } from "@/modules/knowledge-network/scenes/workspace/WorkspaceExtensionNavItems";

afterEach(() => {
  resetExtensionsForTesting();
});

function registerGraphExplorer() {
  registerExtension({
    capability: "graph_explorer",
    id: "graph-explorer",
    workspaceNavItems: [
      {
        icon: <span data-testid="graph-explorer-icon" />,
        id: "graph-explorer",
        labelKey: "knowledgeNetwork.graphExplorer.openAction",
        path: (networkId) => `/knowledge-network/workspace/${networkId}/graph-explorer`,
      },
    ],
  });
}

function renderItems(collapsed = false) {
  render(
    <MemoryRouter basename="/studio" initialEntries={["/studio"]}>
      <WorkspaceExtensionNavItems collapsed={collapsed} networkId="network-1" />
    </MemoryRouter>,
  );
}

describe("WorkspaceExtensionNavItems", () => {
  it("hides the graph explorer upgrade entry", () => {
    renderItems();

    expect(screen.queryByTestId("workspace-nav-upgrade-graph_explorer")).toBeNull();
  });

  it("hides installed graph explorer navigation entries", () => {
    registerGraphExplorer();
    renderItems();

    expect(screen.queryByTestId("workspace-nav-graph-explorer")).toBeNull();
    expect(screen.queryByTestId(/^workspace-nav-/)).toBeNull();
  });

  it("keeps entries contributed by other capabilities", () => {
    registerExtension({
      capability: "demo_capability",
      id: "demo",
      workspaceNavItems: [
        {
          id: "demo-page",
          labelKey: "demo.page",
          path: (networkId) => `/knowledge-network/workspace/${networkId}/demo`,
        },
      ],
    });
    renderItems();

    expect(screen.getByTestId("workspace-nav-demo-page")).toBeTruthy();
  });
});
