/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("@/framework/request/http", () => ({ http }));

import { instanceMountService } from "@/modules/knowledge-network/services/instance-mount.service";

describe("instance-mount service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    http.get.mockResolvedValue({ data: [] });
    http.post.mockResolvedValue({ data: { id: "mount-1" } });
    http.delete.mockResolvedValue({ data: { deleted: true } });
  });

  it("creates a record-to-instance mount through the dedicated endpoint", async () => {
    await instanceMountService.create({
      source_space_id: "default",
      dataset_id: "dataset-1",
      record_id: "record-1",
      stable_record_id: "stable-1",
      target_kn_id: "kn-1",
      target_object_type_id: "device",
      target_instance_key: { device_code: "EQ-001" },
    });

    expect(http.post).toHaveBeenCalledWith("/data-ingestion/instance-mounts", {
      source_space_id: "default",
      dataset_id: "dataset-1",
      record_id: "record-1",
      stable_record_id: "stable-1",
      target_kn_id: "kn-1",
      target_object_type_id: "device",
      target_instance_key: { device_code: "EQ-001" },
    });
  });

  it("creates multiple mounts through the batch endpoint", async () => {
    const mounts = [
      {
        source_space_id: "default",
        dataset_id: "dataset-1",
        record_id: "record-1",
        stable_record_id: "stable-1",
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: { device_code: "EQ-001" },
      },
      {
        source_space_id: "default",
        dataset_id: "dataset-1",
        record_id: "record-2",
        stable_record_id: "stable-2",
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: { device_code: "EQ-002" },
      },
    ];

    http.post.mockResolvedValue({
      data: { items: [], succeeded: 2, failed: 0 },
    });

    await expect(instanceMountService.batchCreate(mounts)).resolves.toEqual({
      items: [],
      succeeded: 2,
      failed: 0,
    });
    expect(http.post).toHaveBeenCalledWith("/data-ingestion/instance-mounts/batch", {
      mounts,
    });
  });

  it("deletes ontology instances and their mounts through one endpoint", async () => {
    http.post.mockResolvedValue({
      data: { deleted: 1, mounts_removed: 2, media_cleanup_errors: [] },
    });

    await expect(
      instanceMountService.deleteInstances({
        targetKnId: "kn-1",
        targetObjectTypeId: "device",
        resourceId: "resource-1",
        instanceIds: ["auto_1"],
        targetInstanceKeys: [{ id: "auto_1" }],
      }),
    ).resolves.toEqual({
      deleted: 1,
      mounts_removed: 2,
      media_cleanup_errors: [],
    });

    expect(http.post).toHaveBeenCalledWith("/data-ingestion/instance-mounts/instances/delete", {
      target_kn_id: "kn-1",
      target_object_type_id: "device",
      resource_id: "resource-1",
      instance_ids: ["auto_1"],
      target_instance_keys: [{ id: "auto_1" }],
    });
  });

  it("accounts for batch items omitted by the backend", async () => {
    http.post.mockResolvedValue({
      data: {
        items: [{ index: 0, mount: { id: "mount-1" }, error: "" }],
        succeeded: 1,
        failed: 0,
      },
    });

    const items = await instanceMountService.batchCreateAll([
      {
        source_space_id: "default",
        dataset_id: "dataset-1",
        record_id: "record-1",
        stable_record_id: "stable-1",
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: { device_code: "EQ-001" },
      },
      {
        source_space_id: "default",
        dataset_id: "dataset-1",
        record_id: "record-2",
        stable_record_id: "stable-2",
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: { device_code: "EQ-002" },
      },
    ]);

    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({
      error: "批量接口未返回该记录的挂载结果",
      index: 1,
      mount: null,
    });
  });

  it("returns retryable failures when a batch chunk request fails", async () => {
    http.post.mockRejectedValueOnce(new Error("gateway unavailable"));

    const items = await instanceMountService.batchCreateAll([
      {
        source_space_id: "default",
        dataset_id: "dataset-1",
        record_id: "record-1",
        stable_record_id: "stable-1",
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: { device_code: "EQ-001" },
      },
      {
        source_space_id: "default",
        dataset_id: "dataset-1",
        record_id: "record-2",
        stable_record_id: "stable-2",
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: { device_code: "EQ-002" },
      },
    ]);

    expect(items).toEqual([
      { error: "gateway unavailable", index: 0, mount: null },
      { error: "gateway unavailable", index: 1, mount: null },
    ]);
  });

  it("queries mounts by canonical instance identity", async () => {
    await instanceMountService.listByInstance({
      targetKnId: "kn-1",
      targetObjectTypeId: "device",
      targetInstanceKey: { device_code: "EQ-001" },
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/instance-mounts/by-instance", {
      params: {
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: '{"device_code":"EQ-001"}',
      },
    });
  });

  it("queries object-type-level mounts separately", async () => {
    await instanceMountService.listByObjectType({
      targetKnId: "kn-1",
      targetObjectTypeId: "device",
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/instance-mounts/by-object-type", {
      params: {
        target_kn_id: "kn-1",
        target_object_type_id: "device",
      },
    });
  });

  it("loads linked assets through the mount relationship", async () => {
    await instanceMountService.getAssetPreview("mount-1");

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/instance-mounts/mount-1/asset/preview", {
      responseType: "blob",
    });
  });

  it("requests unhealthy relationships when the caller asks for reconciliation state", async () => {
    await instanceMountService.listByInstance({
      targetKnId: "kn-1",
      targetObjectTypeId: "device",
      targetInstanceKey: { device_code: "EQ-001" },
      includeUnhealthy: true,
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/instance-mounts/by-instance", {
      params: {
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: '{"device_code":"EQ-001"}',
        include_unhealthy: true,
      },
    });
  });

  it("reconciles all supplied mount relationships", async () => {
    http.post.mockResolvedValue({
      data: {
        checked: 3,
        active: 1,
        stale: 1,
        orphaned: 1,
        missing_asset: 0,
        skipped: 0,
        issues: [],
      },
    });

    await expect(
      instanceMountService.reconcile(["mount-1", "mount-2", "mount-3"]),
    ).resolves.toMatchObject({
      checked: 3,
      stale: 1,
      orphaned: 1,
    });
    expect(http.post).toHaveBeenCalledWith("/data-ingestion/instance-mounts/reconcile", {
      mount_ids: ["mount-1", "mount-2", "mount-3"],
    });
  });

  it("pages source-record mounts with unhealthy relationships included", async () => {
    http.get.mockResolvedValue({
      data: { items: [], total: 0, page: 2, page_size: 10 },
    });

    await instanceMountService.listByRecordPage({
      sourceSpaceId: "default",
      datasetId: "dataset-1",
      recordId: "record-1",
      stableRecordId: "stable-1",
      includeUnhealthy: true,
      page: 2,
      pageSize: 10,
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/instance-mounts/by-record/page", {
      params: {
        source_space_id: "default",
        dataset_id: "dataset-1",
        record_id: "record-1",
        stable_record_id: "stable-1",
        include_unhealthy: true,
        page: 2,
        page_size: 10,
      },
    });
  });

  it("pages instance and object-type mounts through one target query", async () => {
    http.get.mockResolvedValue({
      data: { items: [], total: 0, page: 1, page_size: 10 },
    });

    await instanceMountService.listByTargetPage({
      targetKnId: "kn-1",
      targetObjectTypeId: "device",
      targetInstanceKey: { device_code: "EQ-001" },
      includeUnhealthy: true,
      page: 1,
      pageSize: 10,
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/instance-mounts/by-target/page", {
      params: {
        target_kn_id: "kn-1",
        target_object_type_id: "device",
        target_instance_key: '{"device_code":"EQ-001"}',
        include_unhealthy: true,
        page: 1,
        page_size: 10,
      },
    });
  });
});
