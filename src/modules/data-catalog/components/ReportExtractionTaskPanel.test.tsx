/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    expect(screen.getAllByText("reportGraph.status.success").length).toBeGreaterThan(0);
    expect(screen.queryByText(task().created_at)).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.listDataAssetTasksForSpace).toHaveBeenCalled());
    const initialCalls = mocks.listDataAssetTasksForSpace.mock.calls.length;

    fireEvent.focus(window);

    await waitFor(() =>
      expect(mocks.listDataAssetTasksForSpace.mock.calls.length).toBeGreaterThan(initialCalls),
    );
  });

  it("opens warning details with cause, impact, and resolution guidance", async () => {
    mocks.listDataAssetTasksForSpace.mockResolvedValue({
      items: [
        {
          ...task(),
          status: "success_with_warnings",
          counts: { entities: 3, relations: 2, review_items: 1 },
          warnings: [
            {
              code: "facts_require_review",
              message: "待审核 1 项",
              severity: "info",
            },
          ],
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      queue: {
        ingestion_workers: 2,
        report_extraction_workers: 2,
        max_report_batch_files: 20,
      },
    });

    render(
      <MemoryRouter>
        <ReportExtractionTaskPanel />
      </MemoryRouter>,
    );

    fireEvent.click(
      await screen.findByRole(
        "button",
        {
          name: "reportGraph.warnings.openDetails",
        },
        { timeout: 5_000 },
      ),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText("reportGraph.warnings.factsRequireReview.title"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/reportGraph\.warnings\.reasonLabel/)).toBeInTheDocument();
    expect(within(dialog).getByText(/reportGraph\.warnings\.impactLabel/)).toBeInTheDocument();
    expect(within(dialog).getByText(/reportGraph\.warnings\.actionLabel/)).toBeInTheDocument();
  });

  it("keeps the selected page after pagination", async () => {
    const firstPage = Array.from({ length: 20 }, (_, index) => ({
      ...task(),
      task_key: `report_extraction:run-${index + 1}`,
      id: `run-${index + 1}`,
      filename: `R${index + 1}.txt`,
    }));
    mocks.listDataAssetTasksForSpace.mockImplementation(
      (_spaceId: string, params: { page?: number }) =>
        Promise.resolve({
          items:
            params.page === 2
              ? [{ ...task(), id: "run-21", task_key: "report_extraction:run-21" }]
              : firstPage,
          total: 21,
          page: params.page ?? 1,
          page_size: 20,
          queue: {
            ingestion_workers: 2,
            report_extraction_workers: 2,
            max_report_batch_files: 20,
          },
        }),
    );

    render(
      <MemoryRouter>
        <ReportExtractionTaskPanel />
      </MemoryRouter>,
    );

    await screen.findByText("R1.txt");
    fireEvent.click(screen.getByTitle("2"));

    await waitFor(() =>
      expect(mocks.listDataAssetTasksForSpace).toHaveBeenLastCalledWith(
        "space-1",
        expect.objectContaining({ page: 2 }),
      ),
    );
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    expect(mocks.listDataAssetTasksForSpace).toHaveBeenLastCalledWith(
      "space-1",
      expect.objectContaining({ page: 2 }),
    );
  });

  it("forces a fresh task refresh after cancel even while a poll is in flight", async () => {
    const runningTask = {
      ...task(),
      status: "running",
      current_stage: "extract_relations_events",
      progress: 40,
      can_cancel: true,
      can_requeue: false,
    };
    let resolvePoll: ((value: unknown) => void) | undefined;
    mocks.listDataAssetTasksForSpace.mockResolvedValue({
      items: [runningTask],
      total: 1,
      page: 1,
      page_size: 20,
      queue: {
        ingestion_workers: 2,
        report_extraction_workers: 2,
        max_report_batch_files: 20,
      },
    });
    mocks.cancelDataAssetTaskForSpace.mockResolvedValue({
      run_id: runningTask.id,
      status: "cancelling",
    });

    render(
      <MemoryRouter>
        <ReportExtractionTaskPanel />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("dataIngestion.reportExtractionModes.noAgent.title"),
    ).toBeTruthy();
    const initialCalls = mocks.listDataAssetTasksForSpace.mock.calls.length;
    mocks.listDataAssetTasksForSpace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePoll = resolve;
        }),
    );

    fireEvent.focus(window);
    await waitFor(() =>
      expect(mocks.listDataAssetTasksForSpace.mock.calls.length).toBe(initialCalls + 1),
    );

    fireEvent.click(screen.getByText("dataIngestion.assets.cancelTask"));
    await waitFor(() =>
      expect(mocks.cancelDataAssetTaskForSpace).toHaveBeenCalledWith("space-1", runningTask.id),
    );
    await waitFor(() =>
      expect(mocks.listDataAssetTasksForSpace.mock.calls.length).toBe(initialCalls + 2),
    );

    resolvePoll?.(
      Promise.resolve({
        items: [runningTask],
        total: 1,
        page: 1,
        page_size: 20,
        queue: {
          ingestion_workers: 2,
          report_extraction_workers: 2,
          max_report_batch_files: 20,
        },
      }),
    );
  });
});
