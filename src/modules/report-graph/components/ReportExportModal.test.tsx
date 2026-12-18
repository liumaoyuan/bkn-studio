/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  ReportExportTask,
  ReportVersionSummary,
} from "@/modules/report-graph/types/report-graph";

import { ReportExportModal, type ReportExportSelection } from "./ReportExportModal";

const mocks = vi.hoisted(() => ({
  cancelReportExport: vi.fn(),
  createReportExport: vi.fn(),
  getReport: vi.fn(),
  getReportExport: vi.fn(),
  listReportExports: vi.fn(),
  retryReportExport: vi.fn(),
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: {
    cancelReportExport: mocks.cancelReportExport,
    createReportExport: mocks.createReportExport,
    getReport: mocks.getReport,
    getReportExport: mocks.getReportExport,
    listReportExports: mocks.listReportExports,
    retryReportExport: mocks.retryReportExport,
  },
}));

const versionOne = {
  id: "version-1",
  version_number: 1,
  original_name: "report-v1.pdf",
  file_fingerprint: "fingerprint-1",
  file_size: 100,
  status: "superseded",
  is_current: false,
  parser_version: "p1",
  pipeline_version: "pipe1",
  model_version: "m1",
  prompt_version: "prompt1",
  lexicon_version: "lex1",
  ontology_version: "onto1",
  parse_metadata: {},
  parse_warnings: [],
  created_at: "2026-12-17T00:00:00Z",
  activated_at: null,
  relation_count: 1,
  run_count: 1,
  latest_run_status: "success",
} as ReportVersionSummary;

const versionTwo = {
  ...versionOne,
  id: "version-2",
  version_number: 2,
  original_name: "report-v2.pdf",
  status: "active",
  is_current: true,
} as ReportVersionSummary;

const selection: ReportExportSelection = {
  id: "report-1",
  title: "Report One",
  versions: [versionOne, versionTwo],
};

const queuedTask = {
  id: "export-1",
  space_id: "space-1",
  graph_id: "graph-1",
  report_ids: ["report-1"],
  version_mode: "current",
  version_ids: [],
  format: "zip",
  options: {},
  filters: {},
  status: "queued",
  progress: 0,
  report_count: 1,
  exported_report_count: 0,
  file_name: "",
  file_size: 0,
  error_message: "",
  cancel_requested: false,
  retry_count: 0,
  created_at: null,
  started_at: null,
  finished_at: null,
  expires_at: null,
} as ReportExportTask;

describe("ReportExportModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
      writable: true,
    });
    mocks.listReportExports.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 10,
    });
    mocks.createReportExport.mockResolvedValue(queuedTask);
    mocks.cancelReportExport.mockResolvedValue({
      ...queuedTask,
      status: "cancelled",
    });
    mocks.getReportExport.mockResolvedValue(queuedTask);
  });

  it("submits explicitly selected report versions", async () => {
    render(
      <ReportExportModal
        graphId="graph-1"
        initialReportIds={["report-1"]}
        initialReports={[selection]}
        onClose={vi.fn()}
        open
      />,
    );

    const currentVersion = await screen.findByText("reportGraph.export.currentVersion");
    const versionModeSelect = currentVersion.closest(".ant-select");
    expect(versionModeSelect).not.toBeNull();
    const versionModeCombo = versionModeSelect?.querySelector("input[role='combobox']");
    expect(versionModeCombo).not.toBeNull();
    fireEvent.mouseDown(versionModeCombo!);
    fireEvent.click(await screen.findByText("reportGraph.export.selectedVersion"));

    const versionsLabel = await screen.findByText("reportGraph.export.versions");
    const versionsSelect = versionsLabel
      .closest(".ant-form-item")
      ?.querySelector("input[role='combobox']");
    expect(versionsSelect).not.toBeNull();
    fireEvent.mouseDown(versionsSelect!);
    fireEvent.click(
      await screen.findByText(/Report One · v2 · reportGraph.export.currentBadge · report-v2.pdf/),
    );
    fireEvent.click(screen.getByRole("button", { name: "reportGraph.export.start" }));

    await waitFor(() => {
      expect(mocks.createReportExport).toHaveBeenCalledWith(
        expect.objectContaining({
          report_ids: ["report-1"],
          version_mode: "selected",
          version_ids: ["version-2"],
        }),
      );
    });
    expect(mocks.getReport).not.toHaveBeenCalled();
  });

  it("cancels a queued export from the history table", async () => {
    mocks.listReportExports.mockResolvedValue({
      items: [queuedTask],
      total: 1,
      page: 1,
      page_size: 10,
    });
    render(
      <ReportExportModal
        graphId="graph-1"
        initialReportIds={["report-1"]}
        initialReports={[selection]}
        onClose={vi.fn()}
        open
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "reportGraph.actions.cancel" }));
    await waitFor(() => {
      expect(mocks.cancelReportExport).toHaveBeenCalledWith("export-1");
    });
  });
});
