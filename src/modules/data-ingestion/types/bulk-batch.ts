/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type BulkBatchStatus =
  | "queued"
  | "running"
  | "waiting_capacity"
  | "waiting_approval"
  | "paused"
  | "completed"
  | "completed_with_errors"
  | "cancelled";

export type BulkBatchItemStatus =
  | "pending_upload"
  | "awaiting_approval"
  | "queued"
  | "waiting_capacity"
  | "running"
  | "succeeded"
  | "failed"
  | "skipped"
  | "cancelled";

export interface BulkBatchConfig {
  workers: number;
  request_file_limit: number;
  max_running_global: number;
  max_running_per_space: number;
  max_running_per_batch: number;
  max_running_per_dataset: number;
  max_running_per_source: number;
  large_file_threshold_bytes: number;
  large_file_concurrency: number;
  lease_seconds: number;
  heartbeat_seconds: number;
  poll_seconds: number;
  retry_base_seconds: number;
  retry_max_seconds: number;
  staging_global_bytes: number;
  staging_batch_bytes: number;
  staging_retention_hours: number;
  total_item_limit: null;
  database_pressure: Record<string, number>;
}

export interface BulkBatch {
  id: string;
  type: string;
  space_id: string;
  source_type: string;
  source_id: string;
  target_type: string;
  target_id: string;
  status: BulkBatchStatus;
  total: number;
  pending: number;
  waiting: number;
  running: number;
  succeeded: number;
  failed: number;
  skipped: number;
  cancelled: number;
  remaining: number;
  pause_requested: boolean;
  cancel_requested: boolean;
  config: Record<string, unknown>;
  summary: {
    status_reason?: string;
    counts?: Record<string, number>;
    [key: string]: unknown;
  };
  created_by: string;
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string | null;
}

export interface BulkBatchItem {
  id: string;
  batch_id: string;
  parent_item_id: string | null;
  position: number;
  kind: string;
  source_kind: string;
  source_id: string;
  source_object: string;
  filename: string;
  file_size: number;
  file_sha256: string;
  target_dataset_id: string | null;
  target_table_id: string | null;
  target_graph_id: string | null;
  template_code: string;
  rule_profile_id: string;
  structured_profile_id?: string;
  structured_profile_version?: number;
  schema_snapshot?: Record<string, unknown>;
  table_type: string;
  target_report_id: string;
  idempotency_key: string;
  status: BulkBatchItemStatus;
  upload_complete: boolean;
  approval_state: string;
  retry_count: number;
  max_retries: number;
  checkpoint: Record<string, unknown>;
  metadata: Record<string, unknown>;
  error_type: string;
  error: string;
  ingestion_run_id: string | null;
  extraction_run_id: string | null;
  export_task_id: string | null;
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string | null;
}

export interface BulkBatchPage<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
