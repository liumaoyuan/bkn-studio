/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
  DataIngestionDatasetTable,
} from "@/modules/data-ingestion/types/data-ingestion";

import { DatasetDetailDrawer } from "./DatasetDetailDrawer";

const listDatasetTablesForSpaceMock = vi.hoisted(() => vi.fn());
const listTableRecordsForSpaceMock = vi.hoisted(() => vi.fn());
const messageErrorMock = vi.hoisted(() => vi.fn());

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: {
      error: messageErrorMock,
      success: vi.fn(),
      warning: vi.fn(),
    },
  }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    listDatasetTablesForSpace: listDatasetTablesForSpaceMock,
    listTableRecordsForSpace: listTableRecordsForSpaceMock,
  },
}));

const table = {
  id: "table-weather",
  dataset_id: "dataset-weather",
  display_name: "台湾海军相关数据",
  record_count: 1,
  is_default: true,
} as unknown as DataIngestionDatasetTable;

const payload = Object.fromEntries(
  Array.from({ length: 27 }, (_, index) => [`字段${index + 1}`, index + 1]),
);

const record = {
  id: "record-1",
  dataset_id: "dataset-weather",
  table_id: table.id,
  table_name: table.display_name,
  run_id: "run-1",
  data_type: "tabular",
  payload,
  asset_path: "",
  source_id: null,
  source_object: "天气数据.xlsx",
  stable_record_id: "stable-1",
  created_at: "2026-12-24T08:00:00Z",
} as unknown as DataIngestionDatasetRecord;

const dataset = {
  id: "dataset-weather",
  name: "台湾海军相关数据",
  default_table_id: table.id,
  record_count: 1,
  tables: [table],
} as unknown as DataIngestionDataset;

describe("DatasetDetailDrawer records", () => {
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
    listDatasetTablesForSpaceMock.mockResolvedValue([table]);
    listTableRecordsForSpaceMock.mockResolvedValue({
      items: [record],
      total: 1,
      page: 1,
      page_size: 20,
      table_id: table.id,
      table_name: table.display_name,
    });
  });

  it("renders every payload field instead of limiting the record table to eight columns", async () => {
    render(
      <DatasetDetailDrawer
        dataset={dataset}
        onClose={vi.fn()}
        onOpenProvenance={vi.fn()}
        open
        spaceId="space-1"
        spaceName="默认数据空间"
      />,
    );

    await waitFor(() => {
      expect(listTableRecordsForSpaceMock).toHaveBeenCalled();
    });

    for (let index = 1; index <= 27; index += 1) {
      expect((await screen.findAllByText(`字段${index}`)).length).toBeGreaterThan(0);
    }
  });
});
