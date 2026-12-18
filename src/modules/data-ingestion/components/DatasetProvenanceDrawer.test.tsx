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
  DataIngestionDatasetRecord,
} from "@/modules/data-ingestion/types/data-ingestion";

import { DatasetProvenanceDrawer } from "./DatasetProvenanceDrawer";

const navigateMock = vi.hoisted(() => vi.fn());
const listRecordsMock = vi.hoisted(() => vi.fn());
const listTableRecordsMock = vi.hoisted(() => vi.fn());
const listByRecordPageMock = vi.hoisted(() => vi.fn());
const messageErrorMock = vi.hoisted(() => vi.fn());

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigateMock,
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: {
      error: messageErrorMock,
      success: vi.fn(),
    },
  }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    listRecords: listRecordsMock,
    listTableRecordsForSpace: listTableRecordsMock,
  },
}));

vi.mock("@/modules/data-ingestion/services/data-usage.service", () => ({
  dataUsageService: {
    listByRecordPage: listByRecordPageMock,
  },
}));

const record = {
  id: "record-1",
  stable_record_id: "stable-1",
  run_id: "",
  source_id: "",
  source_object: "",
  data_type: "tabular",
  payload: {},
  source_locator: {},
  record_key: "customer_id=CUST001",
  asset_path: "",
  created_at: "2026-12-17T08:00:00Z",
} as unknown as DataIngestionDatasetRecord;

const dataset = {
  id: "dataset-1",
  name: "客户数据",
  storage_mode: "dedicated",
  physical_table: "customer",
} as unknown as DataIngestionDataset;

describe("DatasetProvenanceDrawer data usage", () => {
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
    listRecordsMock.mockResolvedValue({
      items: [record],
      total: 1,
      page: 1,
      page_size: 10,
    });
    listTableRecordsMock.mockResolvedValue({
      items: [
        {
          ...record,
          table_id: "table-orders",
          table_name: "订单",
          source_locator: {
            kind: "file",
            file: "orders.xlsx",
            sheet_name: "订单",
            row_number: 3,
            raw_payload: { order_id: "001", amount: "12.5" },
          },
          payload: { order_id: 1, amount: 12.5 },
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
    });
    listByRecordPageMock.mockResolvedValue({
      items: [
        {
          id: "usage-1",
          target_kn_id: "kn order/1",
          target_kn_name: "订单履约知识网络",
          target_object_type_id: "object/order",
          target_object_type_name: "订单",
          target_scope: "instance",
          target_instance_key: { order_id: "SO001" },
          target_instance_uk: "SO001",
          target_instance_display: "订单 SO001",
          mount_kind: "supporting_data",
          origin: "manual",
          status: "active",
          created_at: "2026-12-17T09:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
    });
  });

  it("shows read-only usage and links to the owning knowledge network", async () => {
    render(
      <DatasetProvenanceDrawer
        dataset={dataset}
        initialRecord={record}
        onClose={vi.fn()}
        open
        sources={[]}
        spaceId="default"
        spaceName="默认数据空间"
      />,
    );

    expect(await screen.findByText("dataIngestion.dataUsage.title")).toBeVisible();
    expect(await screen.findByText("订单履约知识网络")).toBeVisible();
    expect(screen.getByText("订单 SO001")).toBeVisible();
    expect(screen.queryByText("dataIngestion.instanceMount.mountAction")).not.toBeInTheDocument();
    expect(screen.queryByText("dataIngestion.instanceMount.unmountAction")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(listByRecordPageMock).toHaveBeenCalledWith({
        sourceSpaceId: "default",
        datasetId: "dataset-1",
        recordId: "record-1",
        stableRecordId: "stable-1",
        includeUnhealthy: true,
        page: 1,
        pageSize: 10,
      });
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: /dataIngestion\.dataUsage\.openInKnowledgeNetwork/,
      }),
    );

    expect(navigateMock).toHaveBeenCalledWith(
      "/knowledge-network/workspace/kn%20order%2F1/object-types/object%2Forder/detail",
    );
  }, 30_000);

  it("shows a selected row as a record-level view with raw and cleaned data", async () => {
    render(
      <DatasetProvenanceDrawer
        dataset={{
          ...dataset,
          default_table_id: "table-orders",
          tables: [
            {
              dataset_id: "dataset-1",
              display_name: "订单",
              id: "table-orders",
              is_default: true,
            } as never,
          ],
        }}
        onClose={vi.fn()}
        open
        sources={[]}
        spaceId="default"
        spaceName="默认数据空间"
        tableId="table-orders"
        tableName="订单"
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "dataIngestion.provenance.viewDetail",
      }),
    );

    expect(await screen.findByText(/dataIngestion\.provenance\.recordDetail/)).toBeVisible();
    expect(screen.getByText("dataIngestion.provenance.rawData")).toBeVisible();
    expect(screen.getByText("dataIngestion.provenance.cleanedData")).toBeVisible();
    expect(screen.getByText(/"order_id": "001"/)).toBeVisible();
    expect(screen.getByText("dataIngestion.provenance.backToList")).toBeVisible();
  });
});
