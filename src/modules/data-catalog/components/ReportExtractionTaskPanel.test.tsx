/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { formatDateTimeYmdHms } from "@/framework/i18n/format";

const mocks = vi.hoisted(() => ({
  cancelDataAssetTaskForSpace: vi.fn(),
  listDataAssetTasksForSpace: vi.fn(),
  listDataSpaces: vi.fn(),
  requeueDataAssetTaskForSpace: vi.fn(),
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
    cancelDataAssetTaskForSpace: mocks.cancelDataAssetTaskForSpace,
    listDataAssetTasksForSpace: mocks.listDataAssetTasksForSpace,
    listDataSpaces: mocks.listDataSpaces,
    requeueDataAssetTaskForSpace: mocks.requeueDataAssetTaskForSpace,
  },
}));

import { ReportExtractionTaskPanel } from "./ReportExtractionTaskPanel";

function task() {
  return {
    task_key: "report_extraction:run-1",
    id: "run-1",
    task_type: "report_extraction" as const,
    status: "success",
    current_stage: "verify",
    asset_key: "report_graph:graph-1",
    asset_id: "graph-1",
    asset_name: "默认图谱",
    filename: "R01.txt",
    source_object: "R01",
    owner_subject: "admin",
    counts: { entities: 3, relations: 2 },
    model_name: "",
    rule_source: "default",
    rule_version: "rules-report-extractor-v3",
    created_at: "2026-11-24T00:00:00Z",
    started_at: "2026-11-24T00:00:01Z",
    finished_at: "2026-11-24T00:00:02Z",
    error_message: "",
    progress: 100,
    can_cancel: false,
    can_requeue: true,
  };
}

describe("ReportExtractionTaskPanel", () => {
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
    mocks.listDataAssetTasksForSpace.mockResolvedValue({
      items: [task()],
      total: 1,
      page: 1,
      page_size: 20,
      queue: {
        ingestion_workers: 2,
        report_extraction_workers: 2,
        max_report_batch_files: 20,
      },
    });
  });

  it("shows local task timestamps and refreshes completed task lists", async () => {
    render(
      <MemoryRouter>
        <ReportExtractionTaskPanel />
      </MemoryRouter>,
    );

    expect(await screen.findByText("R01.txt")).toBeInTheDocument();
    expect(screen.getByText(formatDateTimeYmdHms(task().created_at))).toBeInTheDocument();
    expect(screen.queryByText(task().created_at)).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.listDataAssetTasksForSpace).toHaveBeenCalled());
    const initialCalls = mocks.listDataAssetTasksForSpace.mock.calls.length;

    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 2_100));
    });

    await waitFor(() =>
      expect(mocks.listDataAssetTasksForSpace.mock.calls.length).toBeGreaterThan(initialCalls),
    );
  });
});
