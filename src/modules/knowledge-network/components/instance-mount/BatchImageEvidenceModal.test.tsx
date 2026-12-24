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

const mocks = vi.hoisted(() => ({
  dataIngestionService: {
    getRunAssetPreviewForSpace: vi.fn(),
    listDataSpaces: vi.fn(),
    listDatasetsForSpace: vi.fn(),
    listRecordsForSpace: vi.fn(),
  },
  getObjectTypeDetail: vi.fn(),
  instanceMountService: {
    batchCreateAll: vi.fn(),
    listByObjectType: vi.fn(),
    listMediaEvidence: vi.fn(),
  },
  listInstances: vi.fn(),
  listObjectTypes: vi.fn(),
  message: {
    success: vi.fn(),
  },
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: mocks.message }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: mocks.dataIngestionService,
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getKnowledgeNetworkObjectTypeDetail: mocks.getObjectTypeDetail,
  listKnowledgeNetworkObjectTypes: mocks.listObjectTypes,
  listObjectTypeInstancesForMount: mocks.listInstances,
}));

vi.mock("@/modules/knowledge-network/services/instance-mount.service", () => ({
  instanceMountService: mocks.instanceMountService,
}));

import { BatchImageEvidenceModal } from "./BatchImageEvidenceModal";

function imageRecord(filename: string, mediaType = "image/png"): DataIngestionDatasetRecord {
  return {
    asset_path: `raw/${filename}`,
    created_at: "2026-12-21T10:00:00+08:00",
    data_type: mediaType.startsWith("image/") ? "image" : "media",
    dataset_id: "media-dataset",
    id: `record-${filename}`,
    payload: {
      filename,
      media_type: mediaType,
      size: 100,
    },
    run_id: `run-${filename}`,
    source_id: null,
    source_object: filename,
    stable_record_id: `stable-${filename}`,
  };
}

describe("BatchImageEvidenceModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
      value: vi.fn(() => "blob:batch-image"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });

    mocks.getObjectTypeDetail.mockResolvedValue({
      dataProperties: [],
      displayKey: "product_name",
      id: "product",
      name: "商品",
      primaryKeys: ["product_id"],
    });
    mocks.instanceMountService.batchCreateAll.mockResolvedValue([
      { error: "", index: 0, mount: { id: "mount-1" } },
    ]);
    mocks.instanceMountService.listByObjectType.mockResolvedValue([]);
    mocks.instanceMountService.listMediaEvidence.mockResolvedValue({
      items: [],
      page: 1,
      page_size: 200,
      total: 0,
    });
    mocks.listInstances.mockResolvedValue({
      rows: [
        { product_id: "NP001", product_name: "星云手机 X1" },
        { product_id: "NP002", product_name: "降噪耳机 Air" },
      ],
      total: 2,
    });
    mocks.listObjectTypes.mockResolvedValue([
      { id: "product", name: "商品" },
      { id: "order", name: "订单" },
    ]);
    mocks.dataIngestionService.listDataSpaces.mockResolvedValue([
      { id: "default", is_default: true, name: "默认数据空间", status: "ready" },
    ]);
    mocks.dataIngestionService.listDatasetsForSpace.mockResolvedValue([
      {
        data_type: "media",
        id: "media-dataset",
        name: "实例图片证据-kn_demo",
      },
    ]);
    mocks.dataIngestionService.getRunAssetPreviewForSpace.mockResolvedValue(
      new Blob(["image"], { type: "image/png" }),
    );
  });

  it("auto-matches filenames and submits the selected rows as instance evidence", async () => {
    mocks.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      items: [
        imageRecord("NP001.png"),
        imageRecord("unknown.png"),
        imageRecord("demo.mp4", "video/mp4"),
      ],
      page: 1,
      page_size: 100,
      total: 3,
    });
    const onCompleted = vi.fn();

    render(
      <App>
        <BatchImageEvidenceModal
          initialObjectTypeId="product"
          networkId="kn_demo"
          onCancel={vi.fn()}
          onCompleted={onCompleted}
          open
        />
      </App>,
    );

    await screen.findByText("NP001.png");
    expect(screen.queryByText("demo.mp4")).not.toBeInTheDocument();
    expect(screen.getByText(/星云手机 X1/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /关联所选（1）/ }));

    await waitFor(() => expect(mocks.instanceMountService.batchCreateAll).toHaveBeenCalledTimes(1));
    const payloads = mocks.instanceMountService.batchCreateAll.mock.calls[0][0] as Array<
      Record<string, unknown>
    >;
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      record_id: "record-NP001.png",
      sync_media_evidence: false,
      target_instance_key: { product_id: "NP001" },
    });
    expect(onCompleted).toHaveBeenCalledWith(1);
  }, 30_000);

  it("lets the user choose a target for an unmatched image before submitting", async () => {
    mocks.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      items: [imageRecord("unknown.png")],
      page: 1,
      page_size: 100,
      total: 1,
    });

    render(
      <App>
        <BatchImageEvidenceModal
          initialObjectTypeId="product"
          networkId="kn_demo"
          onCancel={vi.fn()}
          onCompleted={vi.fn()}
          open
        />
      </App>,
    );

    const row = (await screen.findByText("unknown.png")).closest("tr");
    expect(row).not.toBeNull();
    const chooser = within(row as HTMLElement).getByRole("combobox");
    fireEvent.mouseDown(chooser);
    fireEvent.click(await screen.findByText("降噪耳机 Air · NP002"));
    fireEvent.click(await screen.findByRole("button", { name: /关联所选（1）/ }));

    await waitFor(() => expect(mocks.instanceMountService.batchCreateAll).toHaveBeenCalledTimes(1));
    const payloads = mocks.instanceMountService.batchCreateAll.mock.calls[0][0] as Array<
      Record<string, unknown>
    >;
    expect(payloads[0]).toMatchObject({
      target_instance_key: { product_id: "NP002" },
    });
  }, 30_000);

  it("uses an uploaded CSV mapping table to prefill the instance target", async () => {
    mocks.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      items: [imageRecord("unknown.png")],
      page: 1,
      page_size: 100,
      total: 1,
    });
    render(
      <App>
        <BatchImageEvidenceModal
          initialObjectTypeId="product"
          networkId="kn_demo"
          onCancel={vi.fn()}
          onCompleted={vi.fn()}
          open
        />
      </App>,
    );

    await screen.findByText("unknown.png");
    fireEvent.click(screen.getByText("使用映射表"));
    const csvFile = new File([""], "mapping.csv", { type: "text/csv" });
    Object.defineProperty(csvFile, "text", {
      configurable: true,
      value: vi.fn().mockResolvedValue("图片文件名,对象类型,实例主键\nunknown.png,商品,NP002\n"),
    });
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [csvFile] },
    });

    expect(await screen.findByText(/降噪耳机 Air · NP002/)).toBeInTheDocument();
    expect(screen.getByText(/已读取 mapping.csv · 1 行/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /关联所选（1）/ }));

    await waitFor(() => expect(mocks.instanceMountService.batchCreateAll).toHaveBeenCalledTimes(1));
    const payloads = mocks.instanceMountService.batchCreateAll.mock.calls[0][0] as Array<
      Record<string, unknown>
    >;
    expect(payloads[0]).toMatchObject({
      target_instance_key: { product_id: "NP002" },
    });
  }, 30_000);

  it("marks images already linked to an instance and excludes them from submission", async () => {
    mocks.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      items: [imageRecord("NP001.png")],
      page: 1,
      page_size: 100,
      total: 1,
    });
    mocks.instanceMountService.listMediaEvidence.mockResolvedValue({
      items: [
        {
          record_id: "record-NP001.png",
          sources: [],
          stable_record_id: "stable-NP001.png",
          target_instance_key: { product_id: "NP001" },
          target_object_type_id: "product",
        },
      ],
      page: 1,
      page_size: 200,
      total: 1,
    });

    render(
      <App>
        <BatchImageEvidenceModal
          initialObjectTypeId="product"
          networkId="kn_demo"
          onCancel={vi.fn()}
          onCompleted={vi.fn()}
          open
        />
      </App>,
    );

    await screen.findByText("NP001.png");
    expect(await screen.findByText("该图片已关联到此实例")).toBeInTheDocument();
    expect(mocks.instanceMountService.listMediaEvidence).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 100 }),
    );
    expect(screen.getByRole("button", { name: /关联所选（0）/ })).toBeDisabled();
  }, 30_000);

  it("offers mixed data-ingestion datasets that may contain images", async () => {
    mocks.dataIngestionService.listDatasetsForSpace.mockResolvedValue([
      {
        data_type: "mixed",
        id: "mixed-dataset",
        name: "混合资料",
      },
    ]);
    mocks.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      items: [imageRecord("mixed-image.png")],
      page: 1,
      page_size: 100,
      total: 1,
    });

    render(
      <App>
        <BatchImageEvidenceModal
          initialObjectTypeId="product"
          networkId="kn_demo"
          onCancel={vi.fn()}
          onCompleted={vi.fn()}
          open
        />
      </App>,
    );

    await screen.findByText("mixed-image.png");
    expect(mocks.dataIngestionService.listRecordsForSpace).toHaveBeenCalledWith(
      "default",
      "mixed-dataset",
      expect.any(Object),
    );
  }, 30_000);
});
