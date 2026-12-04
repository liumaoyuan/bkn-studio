/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listSpaces: vi.fn(),
  setActiveSpace: vi.fn(),
  setDataIngestionSpace: vi.fn(),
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

vi.mock("@/modules/report-graph/components/ReportExtractionRulesPanel", () => ({
  ReportExtractionRulesPanel: () => <div data-testid="extraction-rules" />,
}));

import { ReportGraphAgentPage } from "@/modules/report-graph/pages/ReportGraphAgentPage";

describe("ReportGraphAgentPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
