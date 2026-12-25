/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { App } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";

const mock = vi.hoisted(() => ({
  dataIngestionService: {
    getRunAssetPreviewForSpace: vi.fn(),
    listDataSpaces: vi.fn(),
    listDatasetsForSpace: vi.fn(),
    listRecordsForSpace: vi.fn(),
  },
  instanceMountService: {
    batchCreateAll: vi.fn(),
  },
  reportGraphSourceService: {
    listReportGraphSources: vi.fn(),
    listReportGraphSourceRecords: vi.fn(),
  },
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: mock.dataIngestionService,
}));

vi.mock("@/modules/knowledge-network/services/instance-mount.service", () => ({
  instanceMountService: mock.instanceMountService,
}));

vi.mock("@/modules/knowledge-network/services/report-graph-source.service", () => ({
  REPORT_GRAPH_RECORD_TYPES: ["entity", "assertion", "event"],
  REPORT_GRAPH_RECORD_TYPE_LABEL_KEYS: {
    assertion: "knowledgeNetwork.reportGraphRecordTypeAssertion",
    entity: "knowledgeNetwork.reportGraphRecordTypeEntity",
    event: "knowledgeNetwork.reportGraphRecordTypeEvent",
  },
  listReportGraphSources: mock.reportGraphSourceService.listReportGraphSources,
  listReportGraphSourceRecords: mock.reportGraphSourceService.listReportGraphSourceRecords,
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: {
      success: vi.fn(),
      warning: vi.fn(),
    },
  }),
}));

import { InstanceDataMountModal } from "./InstanceDataMountModal";

function record(
  id: string,
  filename: string,
  mediaType: string,
  dataType: string,
): DataIngestionDatasetRecord {
  return {
    id,
    dataset_id: "media-dataset",
    run_id: `run-${id}`,
    data_type: dataType,
    payload: {
      filename,
      media_type: mediaType,
      size: 100,
    },
    asset_path: `raw/${filename}`,
    source_id: null,
    source_object: filename,
    stable_record_id: `stable-${id}`,
    created_at: "2026-12-21T10:00:00+08:00",
  };
}

describe("InstanceDataMountModal media picker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.dataIngestionService.listDataSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", status: "ready", is_default: true },
    ]);
    mock.dataIngestionService.listDatasetsForSpace.mockResolvedValue([]);
    mock.reportGraphSourceService.listReportGraphSources.mockResolvedValue([]);
    mock.reportGraphSourceService.listReportGraphSourceRecords.mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
    });
    mock.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      items: [],
      page: 1,
      page_size: 100,
      total: 0,
    });
    mock.dataIngestionService.getRunAssetPreviewForSpace.mockResolvedValue(
      new Blob(["image"], { type: "image/png" }),
    );
    mock.instanceMountService.batchCreateAll.mockResolvedValue([]);
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        addEventListener: vi.fn(),
        addListener: vi.fn(),
        dispatchEvent: vi.fn(),
        matches: false,
        media: query,
        onchange: null,
        removeEventListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    });
    Object.defineProperty(window, "ResizeObserver", {
      configurable: true,
      value: class {
        disconnect() {}
        observe() {}
        unobserve() {}
      },
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:pickable-image"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("mounts a canonical report graph record by stable reference", async () => {
    mock.reportGraphSourceService.listReportGraphSources.mockResolvedValue([
      {
        id: "graph-taiwan",
        name: "台海态势",
        report_count: 2,
      },
    ]);
    mock.reportGraphSourceService.listReportGraphSourceRecords.mockResolvedValue({
      items: [
        {
          createdAt: "2026-12-22T10:00:00Z",
          graphId: "graph-taiwan",
          id: "entity-1",
          payload: {
            entity_type: "warship",
            name: "军舰甲",
            record_type: "entity",
          },
          preview: "warship · hull-001",
          recordType: "entity",
          runId: "",
          title: "军舰甲",
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    mock.instanceMountService.batchCreateAll.mockResolvedValue([
      {
        error: "",
        index: 0,
        mount: { id: "report-mount-1", media_sync_status: "not_applicable" },
      },
    ]);

    render(
      <App>
        <InstanceDataMountModal
          instanceDisplay="军舰 001"
          instanceIdentity={{ id: "001" }}
          networkId="kn_demo"
          objectTypeId="warship"
          objectTypeName="军舰"
          onCancel={vi.fn()}
          onMounted={vi.fn()}
          open
        />
      </App>,
    );

    const dialog = await screen.findByRole("dialog");
    fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "数据源类型" }));
    fireEvent.click(await screen.findByText("报文图谱库"));
    fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "选择报文图谱库" }));
    fireEvent.click(await screen.findByText("台海态势（2 份报文）"));
    await screen.findByText("军舰甲");
    expect(mock.reportGraphSourceService.listReportGraphSourceRecords).toHaveBeenCalledWith(
      "default",
      "graph-taiwan",
      "entity",
      {
        page: 1,
        pageSize: 20,
        query: "",
      },
    );

    const row = screen.getByText("军舰甲").closest("tr");
    fireEvent.click(row?.querySelector('input[type="checkbox"]') as HTMLInputElement);
    fireEvent.click(screen.getByRole("button", { name: /挂载所选/ }));

    await waitFor(() => expect(mock.instanceMountService.batchCreateAll).toHaveBeenCalledTimes(1));
    const payloads = mock.instanceMountService.batchCreateAll.mock.calls[0][0] as Array<
      Record<string, unknown>
    >;
    expect(payloads[0]).toMatchObject({
      dataset_id: "graph-taiwan",
      dataset_name: "台海态势",
      record_id: "entity-1",
      source_kind: "report_graph_entity",
      target_instance_key: { id: "001" },
    });
  });

  it("filters to image records and mounts them without creating ontology objects", async () => {
    mock.dataIngestionService.listDataSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", status: "ready", is_default: true },
    ]);
    mock.dataIngestionService.listDatasetsForSpace.mockResolvedValue([
      {
        id: "media-dataset",
        name: "实例图片证据-other-network",
        data_type: "media",
      },
      {
        id: "orders-dataset",
        name: "订单",
        data_type: "tabular",
      },
    ]);
    mock.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      total: 2,
      page: 1,
      page_size: 100,
      items: [
        record("image-1", "picked.png", "image/png", "image"),
        record("video-1", "loading.mp4", "video/mp4", "video"),
      ],
    });
    mock.dataIngestionService.getRunAssetPreviewForSpace.mockResolvedValue(
      new Blob(["image"], { type: "image/png" }),
    );
    mock.instanceMountService.batchCreateAll.mockResolvedValue([
      { index: 0, mount: { id: "mount-1" }, error: "" },
    ]);

    render(
      <App>
        <InstanceDataMountModal
          instanceDisplay="订单 NORD001"
          instanceIdentity={{ id: "NORD001" }}
          mediaOnly
          networkId="kn_demo"
          objectTypeId="order"
          objectTypeName="订单"
          onCancel={vi.fn()}
          onMounted={vi.fn()}
          open
          syncMediaEvidence={false}
        />
      </App>,
    );

    await screen.findByText("picked.png");
    expect(mock.dataIngestionService.listRecordsForSpace).toHaveBeenCalledWith(
      "default",
      "media-dataset",
      expect.any(Object),
    );
    expect(screen.queryByText("loading.mp4")).not.toBeInTheDocument();
    const row = screen.getByText("picked.png").closest("tr");
    fireEvent.click(row?.querySelector('input[type="checkbox"]') as HTMLInputElement);
    fireEvent.click(await screen.findByRole("button", { name: /挂载所选/ }));

    await waitFor(() => expect(mock.instanceMountService.batchCreateAll).toHaveBeenCalledTimes(1));
    const mounts = mock.instanceMountService.batchCreateAll.mock.calls[0][0] as Array<
      Record<string, unknown>
    >;
    expect(mounts).toHaveLength(1);
    expect(mounts[0]).toMatchObject({
      record_id: "image-1",
      target_instance_key: { id: "NORD001" },
      mount_kind: "evidence",
      sync_media_evidence: false,
    });
  }, 30_000);

  it("treats OCR datasets as an image source", async () => {
    mock.dataIngestionService.listDatasetsForSpace.mockResolvedValue([
      {
        id: "ocr-dataset",
        name: "扫描图片 OCR",
        data_type: "ocr",
      },
    ]);
    mock.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      total: 1,
      page: 1,
      page_size: 100,
      items: [record("ocr-record", "ocr-image.png", "image/png", "image")],
    });

    render(
      <App>
        <InstanceDataMountModal
          instanceDisplay="订单 NORD001"
          instanceIdentity={{ id: "NORD001" }}
          mediaOnly
          networkId="kn_demo"
          objectTypeId="order"
          objectTypeName="订单"
          onCancel={vi.fn()}
          onMounted={vi.fn()}
          open
          syncMediaEvidence={false}
        />
      </App>,
    );

    await waitFor(() =>
      expect(mock.dataIngestionService.listDatasetsForSpace).toHaveBeenCalledWith("default"),
    );
    expect(await screen.findByText("扫描图片 OCR")).toBeInTheDocument();
    await waitFor(() =>
      expect(mock.dataIngestionService.listRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "ocr-dataset",
        expect.objectContaining({ page: 1, pageSize: 100 }),
      ),
    );
    await screen.findByText("ocr-image.png");
    expect(mock.dataIngestionService.listRecordsForSpace).toHaveBeenCalledWith(
      "default",
      "ocr-dataset",
      expect.any(Object),
    );
  }, 30_000);

  it("finds images on later pages instead of treating the first page as the whole dataset", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) =>
      record(`video-${index}`, `video-${index}.mp4`, "video/mp4", "video"),
    );
    mock.dataIngestionService.listDatasetsForSpace.mockResolvedValue([
      {
        id: "media-dataset",
        name: "混合媒体",
        data_type: "media",
      },
    ]);
    mock.dataIngestionService.listRecordsForSpace.mockImplementation(
      (_spaceId: string, _datasetId: string, params: { page?: number }) =>
        Promise.resolve({
          items:
            (params.page ?? 1) === 1
              ? firstPage
              : [record("late-record", "late-image.png", "image/png", "image")],
          page: params.page ?? 1,
          page_size: 100,
          total: 101,
        }),
    );

    render(
      <App>
        <InstanceDataMountModal
          instanceDisplay="订单 NORD001"
          instanceIdentity={{ id: "NORD001" }}
          mediaOnly
          networkId="kn_demo"
          objectTypeId="order"
          objectTypeName="订单"
          onCancel={vi.fn()}
          onMounted={vi.fn()}
          open
          syncMediaEvidence={false}
        />
      </App>,
    );

    await waitFor(() =>
      expect(mock.dataIngestionService.listRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "media-dataset",
        expect.objectContaining({ page: 1, pageSize: 100 }),
      ),
    );
    await screen.findByText("late-image.png");
    expect(mock.dataIngestionService.listRecordsForSpace).toHaveBeenCalledWith(
      "default",
      "media-dataset",
      expect.objectContaining({ page: 2 }),
    );
  }, 30_000);
});
