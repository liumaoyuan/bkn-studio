/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EntitlementContext } from "@/framework/entitlement/entitlement-context";
import { CAPABILITIES } from "@/framework/entitlement/capabilities";
import type { Entitlement } from "@/framework/entitlement/types";
import { KnowledgeNetworkWorkspaceScene } from "@/modules/knowledge-network/scenes/KnowledgeNetworkWorkspaceScene";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();

  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string) =>
        ({
          "common.entitlement.editions.professional": "专业版",
          "common.entitlement.editionsShort.professional": "专业版",
          "knowledgeNetwork.workspaceConceptGroups": "概念分组",
          "knowledgeNetwork.workspaceExperienceCypher": "数据查询",
          "knowledgeNetwork.workspaceMetrics": "对象指标",
        })[key] ?? key,
    }),
  };
});

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();

  return {
    ...actual,
    useLocation: () => ({ pathname: "/knowledge-network/workspace/network-1/overview" }),
    useNavigate: () => mocks.navigate,
    useParams: () => ({ networkId: "network-1" }),
  };
});

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: { success: vi.fn() } }),
}));

vi.mock("@/modules/knowledge-network/components/network/KnowledgeNetworkFormModal", () => ({
  KnowledgeNetworkFormModal: () => null,
}));

vi.mock("@/modules/knowledge-network/scenes/ExperienceScene", () => ({
  ExperienceScene: () => null,
}));

vi.mock("@/modules/knowledge-network/scenes/workspace/WorkspaceExtensionNavItems", () => ({
  WorkspaceExtensionNavItems: () => null,
}));

vi.mock("@/modules/knowledge-network/scenes/workspace/WorkspaceOverviewSection", () => ({
  WorkspaceOverviewSection: () => <div />,
}));

vi.mock("@/modules/knowledge-network/scenes/workspace/WorkspaceResourceSection", () => ({
  WorkspaceResourceSection: () => <div />,
}));

vi.mock("@/modules/knowledge-network/scenes/workspace/useWorkspaceData", () => ({
  useWorkspaceData: () => ({
    detail: null,
    detailError: null,
    detailLoading: false,
    loadRecentObjects: vi.fn(),
    loadWorkspaceData: vi.fn(),
    recentLoading: false,
    recentObjects: [],
    reloadRulesTotal: vi.fn(),
    rulesTotal: 3,
    sectionError: null,
  }),
}));

vi.mock("@/modules/knowledge-network/utils/record-operations", () => ({
  hasKnowledgeNetworkRecordOperation: () => false,
}));

function entitlement(overrides: Partial<Entitlement> = {}): Entitlement {
  return {
    capabilities: [],
    edition: "community",
    extensions: [],
    features: [],
    licensed: false,
    limits: {},
    state: "unlicensed",
    ...overrides,
  };
}

function renderScene(snapshot: Entitlement) {
  render(
    <EntitlementContext.Provider value={{ loading: false, refresh: async () => {}, snapshot }}>
      <KnowledgeNetworkWorkspaceScene networkId="network-1" section="overview" />
    </EntitlementContext.Provider>,
  );
}

describe("KnowledgeNetworkWorkspaceScene feature visibility", () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
  });

  it("hides data query, concept groups and object metrics from the sidebar", () => {
    renderScene(entitlement());

    expect(screen.queryByRole("button", { name: /数据查询/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /概念分组/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /对象指标/ })).toBeNull();
  });

  it("hides object metrics even when the capability is licensed", () => {
    renderScene(
      entitlement({
        capabilities: [CAPABILITIES.OBJECT_METRICS],
        edition: "professional",
        extensions: [CAPABILITIES.OBJECT_METRICS],
        licensed: true,
        state: "valid",
      }),
    );

    expect(screen.queryByRole("button", { name: /对象指标/ })).toBeNull();
  });

  it("lists rules above functions and hides the api, mcp and skill entries", () => {
    renderScene(entitlement());

    expect(
      screen.getByRole("button", { name: /knowledgeNetwork.workspaceObjectTypes/ }),
    ).toBeTruthy();

    const rules = screen.getByRole("button", { name: /knowledgeNetwork.workspaceRules/ });
    const functions = screen.getByRole("button", { name: /knowledgeNetwork.workspaceFunctions/ });
    expect(
      rules.compareDocumentPosition(functions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(rules.textContent).toContain("3");

    expect(screen.queryByRole("button", { name: /knowledgeNetwork.workspaceApis/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /knowledgeNetwork.workspaceMcpTools/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /knowledgeNetwork.workspaceSkills/ })).toBeNull();
  });
});
