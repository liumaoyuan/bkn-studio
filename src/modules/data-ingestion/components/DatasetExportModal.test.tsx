/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DataIngestionDataset,
  DataIngestionDatasetTable,
} from "@/modules/data-ingestion/types/data-ingestion";

import { DatasetExportModal } from "./DatasetExportModal";

const listExportsMock = vi.hoisted(() => vi.fn());
const createExportMock = vi.hoisted(() => vi.fn());
const cancelExportMock = vi.hoisted(() => vi.fn());
const getExportMock = vi.hoisted(() => vi.fn());

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    cancelDatasetExport: cancelExportMock,
    listDatasetExports: listExportsMock,
    createDatasetExport: createExportMock,
    getDatasetExport: getExportMock,
  },
}));

const dataset = {
  id: "dataset-1",
  name: "订单数据集",
} as unknown as DataIngestionDataset;

const table = {
  id: "table-1",
  dataset_id: "dataset-1",
  display_name: "订单",
  record_count: 12,
} as unknown as DataIngestionDatasetTable;

describe("DatasetExportModal", () => {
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
    listExportsMock.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 });
    createExportMock.mockResolvedValue({
      id: "export-1",
      dataset_id: "dataset-1",
      table_ids: ["table-1"],
      format: "xlsx",
      status: "queued",
      progress: 0,
      total_records: 0,
      exported_records: 0,
      include_history: false,
      include_raw: false,
      filters: {},
      file_name: "",
      file_size: 0,
      error_message: "",
      cancel_requested: false,
      retry_count: 0,
      created_by: "tester",
      created_at: null,
      started_at: null,
      finished_at: null,
      expires_at: null,
    });
    cancelExportMock.mockResolvedValue({
      id: "export-1",
      dataset_id: "dataset-1",
      table_ids: ["table-1"],
      format: "xlsx",
      status: "cancelled",
      progress: 0,
      total_records: 0,
      exported_records: 0,
      include_history: false,
      include_raw: false,
      filters: {},
      file_name: "",
      file_size: 0,
      error_message: "",
      cancel_requested: false,
      retry_count: 0,
      created_by: "tester",
      created_at: null,
      started_at: null,
      finished_at: null,
      expires_at: null,
    });
    getExportMock.mockResolvedValue({
      id: "export-1",
      dataset_id: "dataset-1",
      table_ids: ["table-1"],
      format: "xlsx",
      status: "cancelled",
      progress: 0,
      total_records: 0,
      exported_records: 0,
      include_history: false,
      include_raw: false,
      filters: {},
      file_name: "",
      file_size: 0,
      error_message: "",
      cancel_requested: false,
      retry_count: 0,
      created_by: "tester",
      created_at: null,
      started_at: null,
      finished_at: null,
      expires_at: null,
    });
  });

  it("creates a unified dataset export for the selected table", async () => {
    render(
      <DatasetExportModal
        dataset={dataset}
        initialTableId="table-1"
        onClose={vi.fn()}
        open
        tables={[table]}
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "dataIngestion.export.start",
      }),
    );

    await waitFor(() => {
      expect(createExportMock).toHaveBeenCalledWith("dataset-1", {
        table_ids: ["table-1"],
        export_format: "xlsx",
        profile: "clean",
        include_history: false,
        include_raw: false,
      });
    });
  });

  it("cancels a running dataset export", async () => {
    listExportsMock.mockResolvedValue({
      items: [
        {
          id: "export-1",
          dataset_id: "dataset-1",
          table_ids: ["table-1"],
          format: "xlsx",
          status: "running",
          progress: 40,
          total_records: 10,
          exported_records: 4,
          include_history: false,
          include_raw: false,
          filters: {},
          file_name: "",
          file_size: 0,
          error_message: "",
          cancel_requested: false,
          retry_count: 0,
          created_by: "tester",
          created_at: null,
          started_at: null,
          finished_at: null,
          expires_at: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
    });
    render(
      <DatasetExportModal
        dataset={dataset}
        initialTableId="table-1"
        onClose={vi.fn()}
        open
        tables={[table]}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "dataIngestion.actions.cancel" }));
    await waitFor(() => {
      expect(cancelExportMock).toHaveBeenCalledWith("export-1");
    });
  });
});
