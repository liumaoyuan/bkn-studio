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
  cancelReportExtractionTaskForSpace: vi.fn(),
  listDataAssetTasksForSpace: vi.fn(),
  listDataSpaces: vi.fn(),
  requeueDataAssetTaskForSpace: vi.fn(),
  retryReportExtractionTaskForSpace: vi.fn(),
  reportGraph: {
    getReportSourceBlob: vi.fn(),
    setActiveGraph: vi.fn(),
    setActiveSpace: vi.fn(),
  },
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
    cancelReportExtractionTaskForSpace: mocks.cancelReportExtractionTaskForSpace,
    listDataAssetTasksForSpace: mocks.listDataAssetTasksForSpace,
    listDataSpaces: mocks.listDataSpaces,
    requeueDataAssetTaskForSpace: mocks.requeueDataAssetTaskForSpace,
    retryReportExtractionTaskForSpace: mocks.retryReportExtractionTaskForSpace,
  },
}));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: mocks.reportGraph,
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
    report_id: "report-1",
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
    execution_mode: "no_agent" as const,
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

  it("only shows retry on failed tasks and retries the selected task", async () => {
    mocks.listDataAssetTasksForSpace.mockResolvedValue({
      items: [
        { ...task(), status: "success", can_requeue: false },
        {
          ...task(),
          task_key: "report_extraction:agent-run-failed",
          id: "agent-run-failed",
          status: "failed",
          model_name: "qwen3.8-27b",
          execution_mode: "agent",
          can_requeue: true,
        },
      ],
      total: 2,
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

    await waitFor(() => expect(screen.getByText("agent-run-failed")).toBeInTheDocument(), {
      timeout: 5_000,
    });
    const retryButtons = screen.getAllByRole("button", {
      name: "dataIngestion.assets.retryFailedTask",
    });
    expect(retryButtons).toHaveLength(1);
    fireEvent.click(retryButtons[0]);

    await waitFor(() =>
      expect(mocks.retryReportExtractionTaskForSpace).toHaveBeenCalledWith(
        "space-1",
        "graph-1",
        "agent-run-failed",
      ),
    );
    expect(mocks.requeueDataAssetTaskForSpace).not.toHaveBeenCalled();
    expect(await screen.findByText("dataIngestion.assets.retrySubmittedHint")).toBeInTheDocument();
  });

  it("opens the original uploaded file for an extraction task", async () => {
    const sourceBlob = new Blob(["source"], { type: "image/jpeg" });
    mocks.reportGraph.getReportSourceBlob.mockResolvedValue(sourceBlob);
    const popup = {
      close: vi.fn(),
      location: { href: "" },
    };
    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:source");

    render(
      <MemoryRouter>
        <ReportExtractionTaskPanel />
      </MemoryRouter>,
    );

    fireEvent.click(
      await screen.findByRole(
        "button",
        {
          name: "dataIngestion.assets.viewSource",
        },
        { timeout: 5_000 },
      ),
    );

    await waitFor(() =>
      expect(mocks.reportGraph.getReportSourceBlob).toHaveBeenCalledWith("report-1"),
    );
    expect(popup.location.href).toBe("blob:source");
  });

  it("batch retries only the selected failed tasks", async () => {
    mocks.listDataAssetTasksForSpace.mockResolvedValue({
      items: [
        { ...task(), status: "success", can_requeue: false },
        {
          ...task(),
          task_key: "report_extraction:no-agent-failed",
          id: "no-agent-failed",
          status: "failed",
          execution_mode: "no_agent",
          can_requeue: true,
        },
        {
          ...task(),
          task_key: "report_extraction:agent-failed",
          id: "agent-failed",
          status: "failed",
          model_name: "qwen3.8-27b",
          execution_mode: "agent",
          can_requeue: true,
        },
      ],
      total: 3,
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

    const noAgentRow = (await screen.findByText("no-agent-failed")).closest("tr");
    const agentRow = (await screen.findByText("agent-failed")).closest("tr");
    expect(noAgentRow).not.toBeNull();
    expect(agentRow).not.toBeNull();
    fireEvent.click(within(noAgentRow!).getByRole("checkbox"));
    fireEvent.click(within(agentRow!).getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", {
        name: "dataIngestion.assets.retrySelectedTasks",
      }),
    );

    await waitFor(() => {
      expect(mocks.retryReportExtractionTaskForSpace).toHaveBeenCalledWith(
        "space-1",
        "graph-1",
        "no-agent-failed",
      );
      expect(mocks.retryReportExtractionTaskForSpace).toHaveBeenCalledWith(
        "space-1",
        "graph-1",
        "agent-failed",
      );
    });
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
    mocks.cancelReportExtractionTaskForSpace.mockResolvedValue({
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
      expect(mocks.cancelReportExtractionTaskForSpace).toHaveBeenCalledWith(
        "space-1",
        "graph-1",
        runningTask.id,
      ),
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
