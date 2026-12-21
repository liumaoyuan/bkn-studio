/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export interface InstanceMount {
  id: string;
  source_space_id: string;
  source_space_name: string;
  dataset_id: string;
  dataset_name: string;
  record_id: string;
  stable_record_id: string;
  content_fingerprint?: string;
  run_id: string;
  source_kind: string;
  source_title: string;
  source_object: string;
  asset_path: string;
  media_type: string;
  file_size: number;
  content_preview: string;
  target_kn_id: string;
  target_kn_name: string;
  target_object_type_id: string;
  target_object_type_name: string;
  target_scope: "object_type" | "instance";
  target_instance_key: Record<string, string>;
  target_instance_uk: string;
  target_instance_display: string;
  mount_kind: string;
  origin: string;
  status: string;
  confidence: number;
  reason: string;
  media_instance_id: string;
  media_object_type_id: string;
  media_relation_type_id: string;
  media_sync_status:
    "synced" | "partial" | "failed" | "not_applicable" | "disabled" | "delete_failed";
  media_sync_error: string;
  media_synced_at: string | null;
  created_by: string;
  verified_by: string;
  created_at: string;
  updated_at: string;
  source_count?: number;
  sources?: InstanceMountSource[];
}

export interface InstanceMountSource {
  id: string;
  source_space_id: string;
  source_space_name: string;
  dataset_id: string;
  dataset_name: string;
  record_id: string;
  stable_record_id: string;
  content_fingerprint: string;
  run_id: string;
  source_kind: string;
  source_title: string;
  source_object: string;
  asset_path: string;
  media_type: string;
  file_size: number;
  content_preview: string;
  source_locator: Record<string, unknown>;
  status: string;
  created_at: string;
  last_seen_at: string;
}

export interface InstanceMountPage {
  items: InstanceMount[];
  total: number;
  page: number;
  page_size: number;
}

export type InstanceMountKind = "evidence" | "supporting_data" | "source_attachment" | "reference";

export interface InstanceMountCreate {
  source_space_id: string;
  source_space_name?: string;
  dataset_id: string;
  dataset_name?: string;
  record_id: string;
  stable_record_id: string;
  run_id?: string;
  source_kind?: string;
  source_title?: string;
  source_object?: string;
  asset_path?: string;
  media_type?: string;
  file_size?: number;
  content_preview?: string;
  target_kn_id: string;
  target_kn_name?: string;
  target_object_type_id: string;
  target_object_type_name?: string;
  target_scope?: "object_type" | "instance";
  target_instance_key: Record<string, string | number | boolean>;
  target_instance_display?: string;
  mount_kind?: InstanceMountKind;
  origin?: "manual" | "auto" | "ai";
  confidence?: number;
  reason?: string;
  /** false 时只保留实例挂载和图片预览，不在知识网络里创建 media_evidence 对象。 */
  sync_media_evidence?: boolean;
}

export interface InstanceMountBatchItem {
  index: number;
  mount: InstanceMount | null;
  error: string;
}

export interface InstanceMountBatchResult {
  items: InstanceMountBatchItem[];
  succeeded: number;
  failed: number;
}

export interface InstanceMountReconcileIssue {
  mount_id: string;
  status: string;
  message: string;
}

export interface InstanceMountReconcileResult {
  checked: number;
  active: number;
  stale: number;
  orphaned: number;
  missing_asset: number;
  skipped: number;
  issues: InstanceMountReconcileIssue[];
}

export interface InstanceDeleteResult {
  deleted: number;
  mounts_removed: number;
  media_cleanup_errors: string[];
}
