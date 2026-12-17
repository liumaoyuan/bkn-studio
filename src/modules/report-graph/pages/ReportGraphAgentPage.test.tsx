/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listSpaces: vi.fn(),
  listGraphCollections: vi.fn(),
  getRules: vi.fn(),
  rememberedGraphId: vi.fn(),
  setActiveSpace: vi.fn(),
  setActiveGraph: vi.fn(),
  setDataIngestionSpace: vi.fn(),
  setDataIngestionGraph: vi.fn(),
  rulesMounts: 0,
  rulesUnmounts: 0,
}));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT: "report-graph:collections-changed",
  reportGraphService: {
    listSpaces: mocks.listSpaces,
    listGraphCollections: mocks.listGraphCollections,
    getRules: mocks.getRules,
    rememberedGraphId: mocks.rememberedGraphId,
    setActiveSpace: mocks.setActiveSpace,
    setActiveGraph: mocks.setActiveGraph,
  },
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  setDataIngestionSpace: mocks.setDataIngestionSpace,
  setDataIngestionGraph: mocks.setDataIngestionGraph,
}));

vi.mock("@/modules/data-ingestion", () => ({
  AgentWorkbenchScene: ({
    acceptedFileTypes,
    interactionDisabled,
    messageContext,
    ruleAssignments,
    sessionScopeKey,
  }: {
    acceptedFileTypes?: string;
    interactionDisabled?: boolean;
    messageContext?: string;
    ruleAssignments?: Record<string, unknown>;
    sessionScopeKey?: string;
  }) => (
    <div
      data-accepted-file-types={acceptedFileTypes}
      data-interaction-disabled={interactionDisabled ? "true" : "false"}
      data-message-context={messageContext}
      data-rule-assignments={JSON.stringify(ruleAssignments)}
      data-session-scope={sessionScopeKey}
      data-testid="agent-workbench"
    />
  ),
}));

vi.mock("@/modules/report-graph/components/ReportExtractionRulesPanel", async () => {
  const { useEffect } = await import("react");
  return {
    ReportExtractionRulesPanel: ({ spaceId }: { spaceId?: string }) => {
      useEffect(() => {
        mocks.rulesMounts += 1;
        return () => {
          mocks.rulesUnmounts += 1;
        };
      }, []);
      return <div data-space-id={spaceId} data-testid="extraction-rules" />;
    },
  };
});

import { ReportGraphAgentPage } from "@/modules/report-graph/pages/ReportGraphAgentPage";
import { buildNoAgentImportPath } from "@/modules/report-graph/paths";
import { WorkspaceScopeProvider } from "@/modules/report-graph/context/WorkspaceScopeProvider";

function renderPage() {
  return render(
    <WorkspaceScopeProvider>
      <ReportGraphAgentPage />
    </WorkspaceScopeProvider>,
  );
}

function ruleCatalogFixture() {
  return {
    precedence: ["explicit_user", "default", "builtin_fallback"],
    effective: {},
    default: {
      source: "default",
      rule_profile_id: "",
      version: "report-graph-default-rules-v5",
      checksum: "abcdef1234567890",
      name: "平台默认抽取方案",
      content: "默认规则：保留原文证据并区分发生时间和观察时间。",
    },
    user_profiles: [
      {
        id: "rule-1",
        name: "舰船规则",
        file_name: "ships.md",
        rule_format: "adapter-v1",
        metadata: { confirmed_adapter_draft: true },
      },
      {
        id: "structured-rule-1",
        name: "无 Agent 结构化规则",
        file_name: "structured.yaml",
        rule_format: "structured-v1",
        rule_mode: "no_agent",
      },
      {
        id: "agent-yaml-1",
        name: "Agent 指令规则",
        file_name: "agent.yaml",
        rule_format: "agent-v1",
        rule_mode: "agent",
      },
      {
        id: "image-rule-1",
        name: "图片规则",
        file_name: "image.yaml",
        checksum: "image-checksum-1234",
        version: "user-rule-image-rule-1-v1",
        rule_format: "agent-v1",
        rule_mode: "agent",
        metadata: { target_category: "annotated_image" },
      },
      {
        id: "sheet-agent-rule-1",
        name: "通用表格映射规则",
        file_name: "sheet.yaml",
        checksum: "sheet-checksum-1234",
        version: "user-rule-sheet-agent-rule-1-v1",
        rule_format: "adapter-v1",
        adapter: "spreadsheet_table",
        rule_mode: "agent",
      },
    ],
  };
}

describe("ReportGraphAgentPage", () => {
  afterEach(() => {
    window.__BKN_STUDIO_RUNTIME__ = undefined;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rulesMounts = 0;
    mocks.rulesUnmounts = 0;
    window.localStorage.clear();
    mocks.getRules.mockResolvedValue(ruleCatalogFixture());
    mocks.listSpaces.mockResolvedValue([
      {
        id: "space-test",
        name: "test",
        slug: "test",
        database_label: "mysql://test",
        is_default: true,
        status: "ready",
        last_error: "",
        created_at: "2026-12-04T00:00:00Z",
      },
    ]);
    mocks.listGraphCollections.mockResolvedValue([
      {
        id: "graph-test",
        space_id: "space-test",
        name: "test graph",
        description: "",
        status: "active",
        is_default: true,
        report_count: 1,
        created_by: "admin",
        created_at: "2026-12-04T00:00:00Z",
        updated_at: "2026-12-04T00:00:00Z",
      },
    ]);
    mocks.rememberedGraphId.mockReturnValue("graph-test");
  });

  it("keeps the no-Agent entry under the deployment basename", () => {
    window.__BKN_STUDIO_RUNTIME__ = { router: { basename: "/studio" } };

    expect(buildNoAgentImportPath()).toBe(
      "/studio/data-ingestion/import?purpose=report_extraction&mode=no_agent",
    );
  });

  it("carries the selected space and graph into the no-Agent entry", () => {
    window.__BKN_STUDIO_RUNTIME__ = { router: { basename: "/studio" } };

    expect(buildNoAgentImportPath("space-test", "graph-test")).toBe(
      "/studio/data-ingestion/import?purpose=report_extraction&mode=no_agent&spaceId=space-test&graphId=graph-test",
    );
  });

  it("binds the selected space to both report graph and Agent services", async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.setActiveSpace).toHaveBeenCalledWith("space-test");
      expect(mocks.setDataIngestionSpace).toHaveBeenCalledWith("space-test");
      expect(mocks.setActiveGraph).toHaveBeenCalledWith("graph-test");
      expect(mocks.setDataIngestionGraph).toHaveBeenCalledWith("graph-test");
    });
    expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
      "data-interaction-disabled",
      "true",
    );
    expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
      "data-accepted-file-types",
      expect.stringContaining(".jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff"),
    );
    expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
      "data-accepted-file-types",
      expect.stringContaining(".csv,.xlsx,.xlsm,.zip"),
    );
    expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
      "data-session-scope",
      "space-test:graph-test",
    );
    expect(screen.queryByTestId("extraction-rules")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("confirm-storage-location"));
    expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
      "data-interaction-disabled",
      "false",
    );
    expect(screen.getByTestId("manage-agent-rules")).toBeInTheDocument();
    expect(await screen.findByText("reportGraph.rules.systemDefaultSummary")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("manage-agent-rules")).not.toHaveClass("ant-btn-loading"),
    );
    fireEvent.click(screen.getByTestId("manage-agent-rules"));
    expect(await screen.findByTestId("extraction-rules")).toBeInTheDocument();
  });

  it("configures Agent templates independently per file category", async () => {
    window.localStorage.setItem(
      "report-graph.storage-confirmation:space-test:graph-test",
      "confirmed",
    );

    renderPage();

    await screen.findByText("reportGraph.rules.systemDefaultSummary");
    const imageSelect = screen.getByTestId("agent-rule-select-annotated_image");
    fireEvent.mouseDown(imageSelect.querySelector(".ant-select-selector") ?? imageSelect);
    fireEvent.click(await screen.findByText("图片规则 · image.yaml"));

    await waitFor(() => {
      const context =
        screen.getByTestId("agent-workbench").getAttribute("data-message-context") || "";
      const assignments =
        screen.getByTestId("agent-workbench").getAttribute("data-rule-assignments") || "";
      expect(context).toContain("rule_profile_id=image-rule-1");
      expect(context).toContain("reportGraph.rules.categoryImage");
      expect(assignments).toContain('"annotated_image"');
      expect(assignments).not.toContain('"document"');
    });
  });

  it("reloads extraction rules when the data space changes", async () => {
    mocks.listSpaces.mockResolvedValue([
      {
        id: "space-a",
        name: "space-a",
        slug: "space-a",
        database_label: "mysql://a",
        is_default: true,
        status: "ready",
        last_error: "",
        created_at: "2026-12-04T00:00:00Z",
      },
      {
        id: "space-b",
        name: "space-b",
        slug: "space-b",
        database_label: "mysql://b",
        is_default: false,
        status: "ready",
        last_error: "",
        created_at: "2026-12-04T00:00:00Z",
      },
    ]);
    renderPage();

    const confirm = await screen.findByTestId("confirm-storage-location");
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalledWith("agent"));
    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    fireEvent.click((await screen.findAllByText("space-b")).at(-1)!);

    await waitFor(() => {
      expect(mocks.setActiveSpace).toHaveBeenLastCalledWith("space-b");
      expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
        "data-interaction-disabled",
        "true",
      );
    });
    const confirmNext = await screen.findByTestId("confirm-storage-location");
    await waitFor(() => expect(confirmNext).toBeEnabled());
    fireEvent.click(confirmNext);
    await waitFor(() => {
      expect(mocks.getRules).toHaveBeenCalledTimes(2);
      expect(mocks.getRules).toHaveBeenLastCalledWith("agent");
    });
    await waitFor(() =>
      expect(screen.getByTestId("manage-agent-rules")).not.toHaveClass("ant-btn-loading"),
    );
    fireEvent.click(await screen.findByTestId("manage-agent-rules"));
    await waitFor(() => {
      expect(screen.getByTestId("extraction-rules")).toHaveAttribute("data-space-id", "space-b");
    });
  });

  it("restores a previously confirmed storage location and opens history directly", async () => {
    window.localStorage.setItem(
      "report-graph.storage-confirmation:space-test:graph-test",
      "confirmed",
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
        "data-interaction-disabled",
        "false",
      );
    });
    expect(screen.getByTestId("manage-agent-rules")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("manage-agent-rules")).not.toHaveClass("ant-btn-loading"),
    );
    fireEvent.click(screen.getByTestId("manage-agent-rules"));
    expect(await screen.findByTestId("extraction-rules")).toBeInTheDocument();
  });

  it("shows a loading state instead of the empty-space notice while spaces load", () => {
    mocks.listSpaces.mockReturnValue(new Promise(() => undefined));

    renderPage();

    expect(screen.getByTestId("space-loading")).toBeInTheDocument();
    expect(screen.queryByText("请选择数据空间")).not.toBeInTheDocument();
  });

  it("restores the remembered space immediately when returning during extraction", async () => {
    window.localStorage.setItem("report-graph.active-space", "space-test");
    mocks.listSpaces.mockReturnValue(new Promise(() => undefined));

    renderPage();

    await waitFor(() => {
      expect(mocks.setActiveSpace).toHaveBeenCalledWith("space-test");
      expect(mocks.setDataIngestionSpace).toHaveBeenCalledWith("space-test");
    });
    expect(screen.getByTestId("storage-space-select")).toBeInTheDocument();
    expect(screen.queryByTestId("space-loading")).not.toBeInTheDocument();
  });

  it("keeps the shared ingestion context when navigating away", async () => {
    const view = renderPage();

    await waitFor(() => {
      expect(mocks.setDataIngestionSpace).toHaveBeenCalledWith("space-test");
      expect(mocks.setDataIngestionGraph).toHaveBeenCalledWith("graph-test");
    });
    view.unmount();

    expect(mocks.setDataIngestionSpace).not.toHaveBeenCalledWith("");
    expect(mocks.setDataIngestionGraph).not.toHaveBeenCalledWith("");
  });

  it("uses the unified storage selectors to change location and requires confirmation", async () => {
    mocks.listGraphCollections.mockResolvedValue([
      {
        id: "graph-test",
        space_id: "space-test",
        name: "test graph",
        description: "",
        status: "active",
        is_default: true,
        report_count: 1,
        created_by: "admin",
        created_at: "2026-12-04T00:00:00Z",
        updated_at: "2026-12-04T00:00:00Z",
      },
      {
        id: "graph-next",
        space_id: "space-test",
        name: "next graph",
        description: "",
        status: "active",
        is_default: false,
        report_count: 3,
        created_by: "admin",
        created_at: "2026-12-04T00:00:00Z",
        updated_at: "2026-12-04T00:00:00Z",
      },
    ]);
    window.localStorage.setItem(
      "report-graph.storage-confirmation:space-test:graph-test",
      "confirmed",
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
        "data-interaction-disabled",
        "false",
      );
    });
    const graphCombobox = screen
      .getByTestId("storage-graph-select")
      .querySelector("input[role='combobox']");
    expect(graphCombobox).not.toBeNull();
    fireEvent.mouseDown(graphCombobox!);
    fireEvent.click((await screen.findAllByText("next graph")).at(-1)!);

    await waitFor(() => {
      expect(mocks.setActiveGraph).toHaveBeenLastCalledWith("graph-next");
      expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
        "data-interaction-disabled",
        "true",
      );
      expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
        "data-session-scope",
        "space-test:graph-next",
      );
      expect(screen.getByTestId("confirm-storage-location")).toBeInTheDocument();
    });
  });

  it("reloads graph libraries when another page creates one", async () => {
    mocks.listGraphCollections
      .mockResolvedValueOnce([
        {
          id: "graph-test",
          space_id: "space-test",
          name: "test graph",
          description: "",
          status: "active",
          is_default: true,
          report_count: 0,
          created_by: "admin",
          created_at: "2026-12-04T00:00:00Z",
          updated_at: "2026-12-04T00:00:00Z",
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "graph-test",
          space_id: "space-test",
          name: "test graph",
          description: "",
          status: "active",
          is_default: true,
          report_count: 0,
          created_by: "admin",
          created_at: "2026-12-04T00:00:00Z",
          updated_at: "2026-12-04T00:00:00Z",
        },
        {
          id: "graph-new",
          space_id: "space-test",
          name: "new graph",
          description: "",
          status: "active",
          is_default: false,
          report_count: 0,
          created_by: "admin",
          created_at: "2026-12-04T01:00:00Z",
          updated_at: "2026-12-04T01:00:00Z",
        },
      ]);

    renderPage();
    await waitFor(() => {
      expect(mocks.listGraphCollections).toHaveBeenCalledTimes(1);
    });

    window.dispatchEvent(new Event("report-graph:collections-changed"));

    await waitFor(() => {
      expect(mocks.listGraphCollections).toHaveBeenCalledTimes(2);
    });
    const graphCombobox = screen
      .getByTestId("storage-graph-select")
      .querySelector("input[role='combobox']");
    fireEvent.mouseDown(graphCombobox!);
    expect(await screen.findByText("new graph")).toBeInTheDocument();
  });

  it("passes the selected user rule to the Agent request context", async () => {
    window.localStorage.setItem(
      "report-graph.storage-confirmation:space-test:graph-test",
      "confirmed",
    );
    renderPage();

    const ruleSelect = await screen.findByTestId("agent-rule-select");
    fireEvent.mouseDown(ruleSelect.querySelector(".ant-select-selector") ?? ruleSelect);
    expect(screen.queryByText("无 Agent 结构化规则 · structured.yaml")).not.toBeInTheDocument();
    expect(await screen.findByText("Agent 指令规则 · agent.yaml")).toBeInTheDocument();
    fireEvent.click(await screen.findByText("舰船规则 · ships.md"));

    await waitFor(() => {
      expect(screen.getByTestId("agent-workbench")).toHaveAttribute(
        "data-message-context",
        expect.stringContaining("rule_profile_id=rule-1"),
      );
    });
  });
});
