/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataIngestionInstanceMountPage } from "@/modules/data-ingestion/types/data-ingestion";
import type {
  ObjectTypeDetail,
  ObjectTypeResourcePreview,
} from "@/modules/knowledge-network/types/object-type";

const { getKnowledgeNetworkObjectTypeDetail, getObjectTypeSampleData, listMediaEvidence } =
  vi.hoisted(() => ({
    getKnowledgeNetworkObjectTypeDetail: vi.fn(),
    getObjectTypeSampleData: vi.fn(),
    listMediaEvidence: vi.fn(),
  }));

vi.mock("@/modules/data-ingestion/services/instance-mount.service", () => ({
  instanceMountService: { listMediaEvidence },
}));

vi.mock("@/modules/knowledge-network/services/knowledge-network.service", () => ({
  getKnowledgeNetworkObjectTypeDetail,
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getObjectTypeSampleData,
}));

import { loadMediaEvidencePreview } from "@/modules/knowledge-network/services/media-evidence.service";

const page: DataIngestionInstanceMountPage = {
  items: [
    {
      asset_path: "artifacts/3.png",
      content_preview: "现场照片",
      created_at: "2026-12-03T08:00:00Z",
      created_by: "tester",
      dataset_id: "dataset-1",
      dataset_name: "picture",
      file_size: 128,
      id: "mount-1",
      media_instance_id: "",
      media_object_type_id: "",
      media_relation_type_id: "",
      media_sync_error: "HTTP 503",
      media_sync_status: "failed",
      media_synced_at: null,
      media_type: "image/png",
      mount_kind: "evidence",
      origin: "manual",
      reason: "证据照片",
      record_id: "record-1",
      run_id: "run-1",
      source_kind: "image",
      source_object: "3.png",
      source_space_id: "test",
      source_space_name: "测试空间",
      source_title: "3.png",
      stable_record_id: "stable-1",
      status: "active",
      target_instance_display: "id=auto_1",
      target_instance_key: { id: "auto_1" },
      target_instance_uk: "target-1",
      target_kn_id: "generated_network",
      target_kn_name: "海军知识图谱",
      target_object_type_id: "obj_10",
      target_object_type_name: "",
      target_scope: "instance",
      updated_at: "2026-12-03T08:00:00Z",
      verified_by: "",
      confidence: 1,
    },
  ],
  page: 1,
  page_size: 100,
  total: 1,
};

const detail = {
  displayKey: "name",
  id: "obj_10",
  name: "海军舰队指挥部指挥官",
  primaryKeys: ["id"],
} as ObjectTypeDetail;

const sample: ObjectTypeResourcePreview = {
  columns: [
    { dataIndex: "id", title: "ID" },
    { dataIndex: "name", title: "名称" },
  ],
  name: "海军舰队指挥部指挥官",
  rows: [{ id: "auto_1", name: "一号指挥官" }],
};

describe("loadMediaEvidencePreview", () => {
  beforeEach(() => {
    listMediaEvidence.mockReset().mockResolvedValue(page);
    getKnowledgeNetworkObjectTypeDetail.mockReset().mockResolvedValue(detail);
    getObjectTypeSampleData.mockReset().mockResolvedValue(sample);
  });

  it("resolves object type and instance names for records that only stored IDs", async () => {
    const preview = await loadMediaEvidencePreview({
      networkId: "generated_network",
      networkName: "海军知识图谱",
    });

    expect(preview.rows[0]).toMatchObject({
      business_instance_display: "一号指挥官",
      business_object_type_name: "海军舰队指挥部指挥官",
      file_name: "3.png",
    });
  });

  it("keeps mount data visible when name resolution fails", async () => {
    getKnowledgeNetworkObjectTypeDetail.mockRejectedValue(new Error("forbidden"));
    getObjectTypeSampleData.mockRejectedValue(new Error("forbidden"));

    const preview = await loadMediaEvidencePreview({
      networkId: "generated_network",
      networkName: "海军知识图谱",
    });

    expect(preview.rows[0]).toMatchObject({
      business_instance_display: "id=auto_1",
      business_object_type_name: "",
      file_name: "3.png",
    });
  });
});
