/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";

if (!window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }),
    writable: true,
  });
}

const mocks = vi.hoisted(() => ({
  setActiveSpace: vi.fn(),
  listGraphCollections: vi.fn(),
  submitBatch: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: {
      success: mocks.success,
      warning: mocks.warning,
      error: mocks.error,
    },
  }),
}));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: {
    setActiveSpace: mocks.setActiveSpace,
    listGraphCollections: mocks.listGraphCollections,
  },
}));

vi.mock("@/modules/report-graph/services/report-extraction-batch.service", () => ({
  reportExtractionBatchService: {
    submit: mocks.submitBatch,
  },
}));

import { ReportExtractionImportPanel } from "@/modules/report-graph/components/ReportExtractionImportPanel";

describe("ReportExtractionImportPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listGraphCollections.mockResolvedValue([
      {
        id: "graph-1",
        space_id: "space-1",
        name: "海空情报",
        description: "",
        status: "active",
        is_default: true,
        report_count: 2,
        created_by: "analyst",
        created_at: "2026-12-09T00:00:00Z",
        updated_at: "2026-12-09T00:00:00Z",
      },
    ]);
    mocks.submitBatch.mockResolvedValue({
      batch_id: "batch-1",
      status: "accepted",
      max_files: 20,
      concurrency: 2,
      items: [
        {
          index: 1,
          filename: "report.txt",
          status: "accepted",
          report_id: "report-1",
          run_id: "run-1",
          reused: false,
          error: "",
        },
      ],
    });
  });

  it("submits no-Agent report files as a bounded batch", async () => {
    const onOpenReportGraph = vi.fn();
    const { container } = render(
      <ReportExtractionImportPanel
        canUseAgent
        onOpenAgent={vi.fn()}
        onOpenReportGraph={onOpenReportGraph}
        spaceId="space-1"
        spaceName="测试空间"
      />,
    );

    await waitFor(() => {
      expect(mocks.listGraphCollections).toHaveBeenCalled();
    });
    const modeEntry = screen.getByTestId("report-extraction-mode-entry");
    fireEvent.click(within(modeEntry).getByText("无 Agent 基础抽取"));
    expect(await screen.findByText("当前内置规则详情")).toBeInTheDocument();
    expect(screen.getByText("report-graph-default-rules-v4")).toBeInTheDocument();
    expect(screen.getByText("rules-report-extractor-v3")).toBeInTheDocument();
    expect(screen.getByText(/扫描 PDF 需要部署 Tesseract/)).toBeInTheDocument();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    const file = new File(["报文正文"], "report.txt", { type: "text/plain" });
    fireEvent.change(input!, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "开始无 Agent 抽取" }));

    await waitFor(() => {
      expect(mocks.submitBatch).toHaveBeenCalledWith([file], "graph-1");
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: /打开报文图谱查看结果/,
      }),
    );
    expect(onOpenReportGraph).toHaveBeenCalledWith("graph-1", "report-1");
  });
});
