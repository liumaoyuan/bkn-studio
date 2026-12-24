/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";
import type { InstanceMount } from "@/modules/knowledge-network/types/instance-mount";

const mock = vi.hoisted(() => ({
  setDataIngestionSpace: vi.fn(),
  dataIngestionService: {
    listDataSpaces: vi.fn(),
    listDatasetsForSpace: vi.fn(),
    createDataset: vi.fn(),
    createRun: vi.fn(),
    getRunForSpace: vi.fn(),
    listRecordsForSpace: vi.fn(),
  },
  instanceMountService: {
    listByInstance: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: mock.dataIngestionService,
  setDataIngestionSpace: mock.setDataIngestionSpace,
}));

vi.mock("@/modules/knowledge-network/services/instance-mount.service", () => ({
  instanceMountService: mock.instanceMountService,
}));

import {
  isImageEvidenceMount,
  listInstanceEvidenceImages,
  uploadInstanceEvidenceImages,
} from "./instance-evidence.service";

const target = {
  networkId: "kn_demo",
  objectTypeId: "order",
  objectTypeName: "订单",
  instanceDisplay: "订单 NORD001",
  instanceIdentity: { id: "NORD001" },
};

function mount(overrides: Partial<InstanceMount> = {}): InstanceMount {
  return {
    id: "mount-1",
    asset_path: "raw/image.png",
    media_type: "image/png",
    source_title: "picked.png",
    ...overrides,
  } as InstanceMount;
}

describe("instance evidence service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists only image mounts for the selected instance", async () => {
    mock.instanceMountService.listByInstance.mockResolvedValue([
      mount(),
      mount({ id: "mount-2", media_type: "application/pdf", source_title: "doc.pdf" }),
      mount({ id: "mount-3", media_type: "", source_title: "face.JPG" }),
    ]);

    const result = await listInstanceEvidenceImages(target);

    expect(mock.instanceMountService.listByInstance).toHaveBeenCalledWith({
      targetKnId: "kn_demo",
      targetObjectTypeId: "order",
      targetInstanceKey: { id: "NORD001" },
    });
    expect(result.map((item) => item.id)).toEqual(["mount-1", "mount-3"]);
    expect(isImageEvidenceMount(mount())).toBe(true);
  });

  it("uploads a local image through data ingestion and mounts it without ontology sync", async () => {
    const file = new File(["image-bytes"], "picked.png", { type: "image/png" });
    const dataset = {
      id: "dataset-evidence",
      name: "实例图片证据-kn_demo",
      data_type: "media",
    };
    const record = {
      id: "record-1",
      dataset_id: dataset.id,
      run_id: "run-1",
      data_type: "image",
      stable_record_id: "stable-1",
      source_object: "picked.png",
      source_id: null,
      asset_path: "derived/image.png",
      created_at: "2026-12-21T10:00:00+08:00",
      payload: {
        filename: "picked.png",
        media_type: "image/png",
        size: file.size,
      },
    } as DataIngestionDatasetRecord;
    mock.dataIngestionService.listDataSpaces.mockResolvedValue([
      { id: "space-1", name: "默认空间", status: "ready", is_default: true },
    ]);
    mock.dataIngestionService.listDatasetsForSpace.mockResolvedValue([]);
    mock.dataIngestionService.createDataset.mockResolvedValue(dataset);
    mock.dataIngestionService.createRun.mockResolvedValue({
      id: "run-1",
      status: "queued",
      dataset_id: dataset.id,
    });
    mock.dataIngestionService.getRunForSpace.mockResolvedValue({
      id: "run-1",
      status: "success",
      dataset_id: dataset.id,
    });
    mock.dataIngestionService.listRecordsForSpace.mockResolvedValue({
      total: 1,
      page: 1,
      page_size: 50,
      items: [record],
    });
    mock.instanceMountService.create.mockResolvedValue(mount({ id: "mount-local" }));

    const result = await uploadInstanceEvidenceImages([file], target);

    expect(mock.setDataIngestionSpace).toHaveBeenCalledWith("space-1");
    expect(mock.dataIngestionService.createDataset).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "实例图片证据-kn_demo",
        data_type: "media",
      }),
    );
    expect(mock.dataIngestionService.createRun).toHaveBeenCalledWith(
      expect.objectContaining({
        datasetId: dataset.id,
        templateCode: "media_standard",
      }),
    );
    expect(mock.instanceMountService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        dataset_id: dataset.id,
        record_id: record.id,
        target_instance_key: { id: "NORD001" },
        mount_kind: "evidence",
        sync_media_evidence: false,
      }),
    );
    expect(result.map((item) => item.id)).toEqual(["mount-local"]);
  });
});
