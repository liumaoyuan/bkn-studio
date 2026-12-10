/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { formatDateTimeYmdHms } from "@/framework/i18n/format";

const mocks = vi.hoisted(() => ({
  getRunForSpace: vi.fn(),
  listScanRunsForSpace: vi.fn(),
  getScanRunForSpace: vi.fn(),
  listDataSpaces: vi.fn(),
  listDatasetsForSpacePage: vi.fn(),
  listPipelineExecutionsForSpacePage: vi.fn(),
  listRunsForSpacePage: vi.fn(),
  services: {
    message: {
      error: vi.fn(),
      success: vi.fn(),
    },
  },
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => mocks.services,
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    getRunForSpace: mocks.getRunForSpace,
    listScanRunsForSpace: mocks.listScanRunsForSpace,
    getScanRunForSpace: mocks.getScanRunForSpace,
    listDataSpaces: mocks.listDataSpaces,
    listDatasetsForSpacePage: mocks.listDatasetsForSpacePage,
    listPipelineExecutionsForSpacePage: mocks.listPipelineExecutionsForSpacePage,
    listRunsForSpacePage: mocks.listRunsForSpacePage,
  },
}));

import { IngestionRunTaskPanel } from "./IngestionRunTaskPanel";

function run(status: string) {
  return {
    id: "run-1",
    dataset_id: "dataset-1",
    source_id: null,
    template_code: "tabular_standard",
    status,
    original_name: "data.csv",
    file_type: "csv",
    file_size: 10,
    fetched_count: 1,
    inserted_count: status === "success" ? 1 : 0,
    updated_count: 0,
    duplicate_count: 0,
    error_count: 0,
    error_message: "",
    started_at: null,
    finished_at: status === "success" ? "2026-11-24T00:00:01Z" : null,
    created_at: "2026-11-24T00:00:00Z",
  };
}

describe("IngestionRunTaskPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    mocks.listDataSpaces.mockResolvedValue([
      {
        id: "space-1",
        name: "main",
        slug: "main",
        database_label: "MariaDB",
        is_default: true,
        status: "ready",
        last_error: "",
        created_at: "2026-11-24T00:00:00Z",
      },
    ]);
    mocks.listDatasetsForSpacePage.mockResolvedValue({
      items: [{ id: "dataset-1", name: "dataset" }],
      page: 1,
      page_size: 200,
      total: 1,
    });
    mocks.listScanRunsForSpace.mockResolvedValue([]);
    mocks.getScanRunForSpace.mockResolvedValue({ events: [] });
    mocks.listRunsForSpacePage.mockResolvedValue({
      items: [run("success")],
      page: 1,
      page_size: 200,
      total: 1,
    });
    mocks.listPipelineExecutionsForSpacePage.mockResolvedValue({
      items: [],
      page: 1,
      page_size: 200,
      total: 0,
    });
  });

  it("refreshes active runs and exposes their completed state", async () => {
    mocks.listRunsForSpacePage
      .mockResolvedValueOnce({
        items: [run("queued")],
        page: 1,
        page_size: 200,
        total: 1,
      })
      .mockResolvedValueOnce({
        items: [run("success")],
        page: 1,
        page_size: 200,
        total: 1,
      });

    render(<IngestionRunTaskPanel />);
    expect(await screen.findByText("dataIngestion.status.queued")).toBeInTheDocument();
    expect(screen.getByText("dataIngestion.runs.autoRefreshing")).toBeInTheDocument();

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 2_100));
    });

    expect(
      await screen.findByText("dataIngestion.status.success", {}, { timeout: 3_000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText("dataIngestion.runs.autoRefreshing")).not.toBeInTheDocument();
    expect(mocks.listRunsForSpacePage).toHaveBeenCalledWith(
      "space-1",
      expect.objectContaining({ page: 1, pageSize: 200 }),
    );
  });

  it("refreshes completed task history and shows local task timestamps", async () => {
    const completedRun = run("success");

    render(<IngestionRunTaskPanel />);
    expect(
      await screen.findByText(formatDateTimeYmdHms(completedRun.created_at)),
    ).toBeInTheDocument();
    expect(screen.queryByText(completedRun.created_at)).not.toBeInTheDocument();

    await waitFor(() => expect(mocks.listRunsForSpacePage).toHaveBeenCalled());
    const initialCalls = mocks.listRunsForSpacePage.mock.calls.length;
    fireEvent.focus(window);

    await waitFor(() =>
      expect(mocks.listRunsForSpacePage.mock.calls.length).toBeGreaterThan(initialCalls),
    );
    expect(mocks.listRunsForSpacePage).toHaveBeenLastCalledWith(
      "space-1",
      expect.objectContaining({ page: 1, pageSize: 200 }),
    );
  });

  it("shows scan executions with change counters in task management", async () => {
    mocks.listScanRunsForSpace.mockResolvedValue([
      {
        id: "scan-1",
        job_id: "job-1",
        source_id: "source-1",
        scope: "/data/reports",
        status: "success",
        discovered_count: 3,
        added_count: 1,
        modified_count: 1,
        deleted_count: 1,
        renamed_count: 0,
        schema_changed_count: 0,
        unchanged_count: 0,
        skipped_count: 0,
        failed_count: 0,
        remaining_count: 0,
        error_message: "",
        started_at: "2026-12-04T10:00:00Z",
        finished_at: "2026-12-04T10:00:02Z",
        created_at: "2026-12-04T10:00:00Z",
      },
    ]);

    render(<IngestionRunTaskPanel />);

    expect(await screen.findByText("/data/reports")).toBeInTheDocument();
    expect(screen.getByText("dataIngestion.scanRuns.added")).toBeInTheDocument();
    expect(mocks.listScanRunsForSpace).toHaveBeenCalledWith("space-1", {
      limit: 100,
    });
  });
});
