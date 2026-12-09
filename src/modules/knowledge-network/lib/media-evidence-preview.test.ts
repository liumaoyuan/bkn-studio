/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { DataIngestionInstanceMountPage } from "@/modules/data-ingestion/types/data-ingestion";
import {
  buildMediaEvidencePreview,
  isMediaEvidenceObjectType,
} from "@/modules/knowledge-network/lib/media-evidence-preview";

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
      source_count: 2,
      sources: [
        {
          asset_path: "artifacts/3.png",
          content_fingerprint: "content-1",
          content_preview: "现场照片",
          created_at: "2026-12-03T08:00:00Z",
          dataset_id: "dataset-1",
          dataset_name: "picture",
          file_size: 128,
          id: "source-1",
          last_seen_at: "2026-12-03T08:00:00Z",
          media_type: "image/png",
          record_id: "record-1",
          run_id: "run-1",
          source_kind: "image",
          source_locator: {},
          source_object: "3.png",
          source_space_id: "test",
          source_space_name: "测试空间",
          source_title: "3.png",
          stable_record_id: "stable-1",
          status: "active",
        },
        {
          asset_path: "artifacts/archive/3.png",
          content_fingerprint: "content-1",
          content_preview: "现场照片",
          created_at: "2026-12-03T09:00:00Z",
          dataset_id: "dataset-2",
          dataset_name: "archive_photo",
          file_size: 128,
          id: "source-2",
          last_seen_at: "2026-12-03T09:00:00Z",
          media_type: "image/png",
          record_id: "record-2",
          run_id: "run-2",
          source_kind: "image",
          source_locator: {},
          source_object: "3.png",
          source_space_id: "archive",
          source_space_name: "归档库",
          source_title: "3.png",
          stable_record_id: "stable-2",
          status: "active",
        },
      ],
      target_instance_display: "一号舰",
      target_instance_key: { hull_no: "101" },
      target_instance_uk: "target-1",
      target_kn_id: "generated_network",
      target_kn_name: "海军知识图谱",
      target_object_type_id: "warship",
      target_object_type_name: "军舰",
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

describe("media evidence preview", () => {
  it("identifies the built-in media evidence object type", () => {
    expect(isMediaEvidenceObjectType("media_evidence")).toBe(true);
    expect(isMediaEvidenceObjectType("warship")).toBe(false);
  });

  it("builds preview rows directly from failed or unsynced mount records", () => {
    const preview = buildMediaEvidencePreview(page, "媒体证据");

    expect(preview.rowTotalCount).toBe(1);
    expect(preview.rows[0]).toMatchObject({
      business_kn_name: "海军知识图谱",
      business_object_type_name: "军舰",
      business_instance_display: "一号舰",
      dataset_name: "picture",
      file_name: "3.png",
      mount_id: "mount-1",
      media_sync_status: "failed",
      source_count: 2,
      source_summary: "测试空间 / picture / record-1；归档库 / archive_photo / record-2",
    });
  });
});
