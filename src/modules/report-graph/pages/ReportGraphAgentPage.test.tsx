/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listSpaces: vi.fn(),
  setActiveSpace: vi.fn(),
  setDataIngestionSpace: vi.fn(),
  rulesMounts: 0,
  rulesUnmounts: 0,
}));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: {
    listSpaces: mocks.listSpaces,
    setActiveSpace: mocks.setActiveSpace,
  },
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  setDataIngestionSpace: mocks.setDataIngestionSpace,
}));

vi.mock("@/modules/data-ingestion", () => ({
  AgentWorkbenchScene: () => <div data-testid="agent-workbench" />,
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

describe("ReportGraphAgentPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rulesMounts = 0;
    mocks.rulesUnmounts = 0;
    window.localStorage.clear();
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
  });

  it("binds the selected space to both report graph and Agent services", async () => {
    render(<ReportGraphAgentPage />);

    await waitFor(() => {
      expect(mocks.setActiveSpace).toHaveBeenCalledWith("space-test");
      expect(mocks.setDataIngestionSpace).toHaveBeenCalledWith("space-test");
    });
    expect(screen.getByTestId("agent-workbench")).toBeInTheDocument();
    expect(screen.getByTestId("extraction-rules")).toBeInTheDocument();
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
    render(<ReportGraphAgentPage />);

    await waitFor(() => {
      expect(mocks.rulesMounts).toBe(1);
    });
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click((await screen.findAllByText("space-b")).at(-1)!);

    await waitFor(() => {
      expect(mocks.setActiveSpace).toHaveBeenLastCalledWith("space-b");
      expect(screen.getByTestId("extraction-rules")).toHaveAttribute("data-space-id", "space-b");
    });
  });
});
