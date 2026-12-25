/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type DataIngestionView =
  "overview" | "import" | "pipelines" | "sources" | "catalog" | "versions" | "auto-scan" | "agent";

export type JsonObject = Record<string, unknown>;

export interface DataIngestionControlDatabaseStatus {
  configured: boolean;
  initialized: boolean;
  source: string;
  database_label: string;
  error: string;
  bootstrap_enabled: boolean;
}

export interface DataIngestionControlDatabaseRequest {
  database_url: string;
  create_database: boolean;
  bootstrap_database_url?: string;
}

export interface DataIngestionControlDatabaseTestResult {
  connected: boolean;
  database_exists: boolean;
  database_name: string;
  database_label: string;
}

export interface DataIngestionSpace {
  id: string;
  name: string;
  slug: string;
  database_label: string;
  is_default: boolean;
  status: string;
  last_error: string;
  created_at: string;
}

export interface DataIngestionDataSource {
  id: string;
  name: string;
  source_type: string;
  config: JsonObject;
  status: string;
  last_checked_at: string | null;
  created_at: string;
}

export interface DataIngestionSourceRoute {
  id: string;
  source_id: string;
  match: JsonObject;
  target_dataset_id: string;
  target_dataset_name: string;
  target_dataset_type?: string;
  target_table_id?: string;
  target_table_name?: string;
  matching_strategy?: "fixed" | "schema_match";
  template_code: string;
  structured_profile_id?: string;
  structured_profile_version?: number;
  schema_snapshot?: JsonObject;
  template_name?: string;
  supported_types?: string[];
  compatibility_status?: "compatible" | "incompatible" | "missing" | "disabled" | "unknown";
  compatibility_message?: string;
  dataset_compatibility_status?: "compatible" | "mixed" | "warning" | "not_checked";
  dataset_compatibility_message?: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface DataIngestionSourceRouteSpec {
  match: JsonObject;
  target_dataset_id?: string;
  target_dataset_ref?: string;
  target_table_id?: string;
  matching_strategy?: "fixed" | "schema_match";
  template_code?: string;
  structured_profile_id?: string;
  structured_profile_version?: number;
  enabled?: boolean;
}

export interface DataIngestionSourceRoutePlan {
  source_id: string;
  routes: Array<{
    source_id: string;
    match: JsonObject;
    signature: string;
    target_dataset_id: string;
    target_dataset_name: string;
    target_dataset_type?: string;
    target_table_id?: string;
    target_table_name?: string;
    matching_strategy?: "fixed" | "schema_match";
    template_code: string;
    template_name?: string;
    supported_types?: string[];
    compatibility_status?: "compatible" | "incompatible" | "missing" | "disabled" | "unknown";
    compatibility_message?: string;
    dataset_compatibility_status?: "compatible" | "mixed" | "warning" | "not_checked";
    dataset_compatibility_message?: string;
    enabled: boolean;
  }>;
  warnings: string[];
}

export interface DataIngestionDatabaseTable {
  name: string;
  kind: "table" | "view";
}

export interface DataIngestionDatabaseColumn {
  name: string;
  type: string;
  nullable: boolean;
  primary_key: boolean;
}

export interface DataIngestionDatabaseCatalog {
  schema_name: string;
  tables: DataIngestionDatabaseTable[];
  table_name: string;
  columns: DataIngestionDatabaseColumn[];
  primary_keys: string[];
  recommended_watermark: string;
  recommended_sync_mode: "full" | "incremental";
  recommended_initial_cursor: string;
  recommendation_reason: string;
  generated_query: string;
}

export interface DataIngestionDataset {
  id: string;
  name: string;
  name_normalized?: string;
  slug: string;
  description: string;
  data_type: string;
  target_table: string;
  storage_mode?: "auto" | "shared" | "dedicated";
  upsert_keys?: string[];
  source_metadata?: JsonObject | null;
  physical_table?: string;
  partition_mode?: string;
  record_count: number;
  current_run_id?: string;
  current_version_number?: number;
  lifecycle_status?: string;
  table_count?: number;
  default_table_id?: string;
  tables?: DataIngestionDatasetTable[];
  publication_status?: string;
  last_ingested_at: string | null;
  created_at: string;
}

export interface DataIngestionDatasetTable {
  id: string;
  dataset_id: string;
  display_name: string;
  slug: string;
  is_default: boolean;
  table_type: string;
  schema_signature: string;
  field_schema: Array<Record<string, unknown>>;
  physical_table: string;
  storage_mode: string;
  partition_mode: string;
  upsert_keys: string[];
  record_count: number;
  current_run_id: string;
  current_version_number: number;
  table_revision: number;
  lifecycle_status?: string;
  deleted_at?: string | null;
  source_metadata?: JsonObject | null;
  quality_status: string;
  publication_status: string;
  legacy_dataset_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DataIngestionDatasetVersion {
  id: string;
  run_id: string;
  asset_type?: "dataset" | "report_graph_collection";
  graph_id?: string;
  dataset_id: string;
  table_id: string;
  table_name: string;
  status: string;
  version_number: number;
  dataset_version_number?: number;
  is_current: boolean;
  resource_key: string;
  member_key: string;
  template_code: string;
  pipeline_signature?: string;
  original_name: string;
  source_object: string;
  file_names?: string[];
  file_count?: number;
  run_ids?: string[];
  batch_id?: string;
  inserted_count: number;
  updated_count: number;
  duplicate_count: number;
  deleted_count?: number;
  error_count: number;
  operation_type?: string;
  change_reason?: string;
  snapshot?: Record<string, unknown>;
  snapshot_record_count?: number;
  can_restore?: boolean;
  restored_from_run_id?: string;
  restore_mode?: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  error_message: string;
  raw_snapshot_path?: string;
  raw_snapshot_status?: string;
  actor?: string;
  lifecycle_status?: string;
}

export interface DataIngestionAssetMetrics {
  records: number;
  reports: number;
  entities: number;
  relations: number;
  events: number;
}

export interface DataIngestionDataAsset {
  asset_key: string;
  id: string;
  asset_type: "dataset" | "report_graph_collection";
  name: string;
  description: string;
  status: string;
  space_id: string;
  space_name: string;
  storage_location: string;
  detail_path: string;
  can_delete?: boolean;
  can_restore?: boolean;
  current_version_number?: number;
  metrics: DataIngestionAssetMetrics;
  created_at: string | null;
  updated_at: string | null;
}

export interface DataIngestionUnifiedTask {
  task_key: string;
  id: string;
  task_type: "ingestion" | "report_extraction";
  status: string;
  current_stage: string;
  asset_key: string;
  asset_id: string;
  report_id?: string;
  asset_name: string;
  filename: string;
  source_object: string;
  owner_subject: string;
  counts: Record<string, number>;
  model_name: string;
  rule_source: string;
  rule_version: string;
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  error_message: string;
  warnings?: Array<{
    code?: string;
    message?: string;
    severity?: string;
  }>;
  progress: number;
  can_cancel: boolean;
  can_requeue: boolean;
  execution_mode?: "agent" | "no_agent";
  /** @deprecated Compatibility alias for older task responses. */
  can_resume?: boolean;
}

export interface DataIngestionDataTaskQueue {
  ingestion_workers: number;
  report_extraction_workers: number;
  max_report_batch_files: number;
}

export interface DataIngestionExcelSheetRunItem {
  dataset: DataIngestionDataset;
  run: DataIngestionRun;
  duplicate: boolean;
}

export interface DataIngestionStage {
  id: string;
  sequence: number;
  stage_key: string;
  name: string;
  status: string;
  input_count: number;
  output_count: number;
  changed_count?: number;
  warning_count?: number;
  rejected_count?: number;
  rule_version?: string;
  error_message?: string;
  duration_ms: number;
  summary: JsonObject;
  logs: string[];
  started_at: string | null;
  finished_at: string | null;
}

export interface DataIngestionPipelineTemplate {
  id: string;
  code: string;
  name: string;
  description: string;
  supported_types: string[];
  target_dataset_types?: string[];
  steps: Array<{
    key: string;
    name: string;
    kind: string;
    description: string;
    input: string;
    output: string;
    implementation: string;
    parameters: JsonObject;
    artifact: string;
    retryable: boolean;
    tool_name?: string;
  }>;
  enabled: boolean;
}

export interface DataIngestionCustomMcpTool {
  id: string;
  name: string;
  display_name: string;
  description: string;
  read_only: boolean;
  requires_approval: boolean;
  tool_type: string;
  config: JsonObject;
  enabled: boolean;
  built_in: boolean;
  created_at: string;
  updated_at: string;
}

export interface DataIngestionCustomSkill {
  id: string;
  name: string;
  display_name: string;
  description: string;
  content: string;
  enabled: boolean;
  built_in: boolean;
  created_at: string;
  updated_at: string;
}

export interface DataIngestionRun {
  id: string;
  duplicate?: boolean;
  dataset_id: string;
  table_id?: string;
  table_name?: string;
  batch_id?: string;
  source_id: string | null;
  template_code: string;
  structured_profile_id?: string;
  structured_profile_version?: number;
  schema_snapshot?: JsonObject | null;
  status: string;
  original_name: string;
  file_type: string;
  media_type: string;
  source_object: string;
  source_context?: JsonObject | null;
  file_size: number;
  fingerprint: string;
  resource_key?: string;
  member_key?: string;
  version_number?: number;
  is_current?: boolean;
  activated_at?: string | null;
  restored_from_run_id?: string;
  restore_mode?: string;
  pipeline_signature?: string;
  fetched_count: number;
  inserted_count: number;
  updated_count: number;
  duplicate_count: number;
  error_count: number;
  incremental_cursor_before: string;
  incremental_cursor_after: string;
  cancel_requested?: boolean;
  error_message: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  stages: DataIngestionStage[];
  extraction_status?: string;
  quality_metadata?: JsonObject | null;
  assets?: DataIngestionRunAsset[];
}

export interface DataIngestionTableMatchPreview {
  dataset_id: string;
  filename: string;
  sheet_name: string;
  table_id: string;
  display_name: string;
  table_action: "reuse" | "create" | "invalid";
  reason: string;
}

export interface DataIngestionExportTask {
  id: string;
  dataset_id: string;
  table_ids: string[];
  format: "csv" | "xlsx" | "json" | "jsonl" | "zip";
  profile?: "legacy" | "clean" | "clean_with_provenance" | "archive";
  business_field_count?: number;
  includes_metadata?: boolean;
  provenance_fields?: string[];
  files?: string[];
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | "expired";
  progress: number;
  total_records: number;
  exported_records: number;
  include_history: boolean;
  include_raw: boolean;
  filters: Record<string, unknown>;
  file_name: string;
  file_size: number;
  error_message: string;
  cancel_requested: boolean;
  retry_count: number;
  created_by: string;
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  expires_at: string | null;
}

export interface DataIngestionRunAsset {
  id: string;
  original_name: string;
  stored_path: string;
  media_type: string;
  size: number;
  sha256: string;
  kind: string;
  thumbnail_path: string | null;
  preview_path: string | null;
  asset_metadata?: JsonObject | null;
  created_at: string;
}

export type DataIngestionRunListItem = Omit<
  DataIngestionRun,
  "media_type" | "fingerprint" | "stages"
>;

export interface DataIngestionDatasetRecord {
  id: string;
  dataset_id: string;
  table_id?: string | null;
  table_name?: string;
  run_id: string;
  record_key?: string;
  data_type: string;
  payload: JsonObject;
  asset_path: string;
  source_id: string | null;
  source_object: string;
  source_locator?: JsonObject | null;
  raw_locator?: JsonObject | null;
  revisions?: Array<Record<string, unknown>>;
  run?: Record<string, unknown>;
  table?: DataIngestionDatasetTable;
  stable_record_id: string;
  created_at: string;
}

export interface DataIngestionReplacementPreview {
  ok: boolean;
  file_type: string;
  template_code?: string;
  filename: string;
  sheet_name?: string;
  warnings: string[];
  total_records: number;
  passed_records: number;
  changed_fields: number;
  duplicate_rows: number;
  rejected_count: number;
  rejected_preview: Array<Record<string, unknown>>;
  change_samples?: Array<Record<string, unknown>>;
  cleaning_rule_version?: string;
  field_diff?: {
    added: string[];
    removed: string[];
    type_changed: Array<{
      name: string;
      previous_type: string;
      current_type: string;
    }>;
    changed: boolean;
  };
}

export interface DataIngestionDatasetFieldSchema {
  name: string;
  data_type: string;
  nullable: boolean;
  present_count: number;
  completeness: number;
  sample_values: unknown[];
  primary_key: boolean;
}

export interface DataIngestionDatasetSchema {
  schema_version: string;
  sampled_records: number;
  total_records: number;
  primary_key_fields: string[];
  stable_key_strategy: "business_key" | "content_fingerprint";
  fields: DataIngestionDatasetFieldSchema[];
}

export interface DataIngestionQualityIssue {
  code: string;
  severity: "warning" | "error";
  field?: string;
  message: string;
}

export interface DataIngestionQualityReport {
  status: "passed" | "failed";
  score: number;
  scope: "sample";
  sampled_records: number;
  total_records: number;
  field_count: number;
  completeness: number;
  duplicate_count: number;
  error_count: number;
  primary_key_fields: string[];
  issues: DataIngestionQualityIssue[];
}

export interface DataIngestionQualityCheck {
  id: string;
  dataset_id: string;
  table_id?: string;
  status: "not_started" | "queued" | "running" | "completed" | "failed";
  scope: "full";
  total_records: number;
  report: DataIngestionQualityReport | Record<string, never>;
  error_message: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string | null;
}

export interface DataIngestionDatasetPublication {
  dataset_id: string;
  table_id?: string;
  table_name?: string;
  catalog_id: string;
  resource_id: string;
  status: string;
  discovery_started?: boolean;
  last_error: string;
  last_published_at: string | null;
}

export interface DataIngestionDatasetContract {
  dataset: DataIngestionDataset;
  table?: DataIngestionDatasetTable;
  schema: DataIngestionDatasetSchema;
  quality: DataIngestionQualityReport;
  publication: DataIngestionDatasetPublication;
}

export interface DataIngestionProvenanceBackfillResult {
  dataset_id: string;
  updated_records: number;
  status: "completed";
}

export interface DataIngestionSheetPreview {
  name: string;
  index: number;
  state: string;
  is_active: boolean;
  columns: string[];
  rows: JsonObject[];
  metadata: JsonObject;
  warnings: string[];
  header_mode: "auto" | "manual" | "none";
  header_row: number | null;
  data_start_row: number | null;
  sheet_title: string;
  preamble_text: string[];
  header_candidates: DataIngestionHeaderCandidate[];
  recommended_header_row: number | null;
  header_confidence: number;
  requires_header_confirmation: boolean;
  parse_plan: DataIngestionSheetParsePlan;
}

export interface DataIngestionHeaderCandidate {
  row_number: number;
  values: string[];
  column_count: number;
  nonempty_ratio: number;
  uniqueness: number;
  continuity: number;
  keyword_score: number;
  score: number;
}

export interface DataIngestionSheetParsePlan {
  sheet_name?: string;
  header_mode: "auto" | "manual" | "none";
  header_row?: number | null;
  data_start_row?: number | null;
  record_path?: string;
  structured_profile?: DataIngestionStructuredProfileConfig;
}

export type DataIngestionStructuredFormat = "auto" | "xml" | "json" | "jsonl" | "yaml" | "tsv";

export interface DataIngestionStructuredProfileConfig {
  format: DataIngestionStructuredFormat;
  record_path: string;
  context_fields: Record<string, string>;
  expand_paths: string[];
  object_paths: string[];
  collection_paths: string[];
  missing_collection_strategy: "array" | "null";
  namespace_strategy: "uri_prefix" | "local";
  type_rules: Record<string, string>;
  identifier_fields: string[];
  field_mappings: Record<string, string>;
  primary_key: string[];
  schema_evolution_strategy: "union" | "strict" | "new_table";
  table_match_strategy: "schema" | "explicit";
  target_table_id: string;
  encoding: string;
  header_mode: "auto" | "manual" | "none";
  header_row: number | null;
  data_start_row: number | null;
  timezone: string;
  document_indices: number[];
  cleaning_rules: Record<string, unknown>;
  fixed_schema: Array<Record<string, unknown>>;
  max_records: number;
  max_fields: number;
  max_depth: number;
  max_line_chars: number;
  max_staged_bytes: number;
  version?: number;
  checksum?: string;
}

export interface DataIngestionStructuredProfile {
  id: string;
  space_id: string;
  name: string;
  description: string;
  active_version: number;
  created_by: string;
  created_at: string | null;
  updated_at: string | null;
  version?: number;
  checksum?: string;
  config?: DataIngestionStructuredProfileConfig;
}

export interface DataIngestionInspection {
  filename: string;
  file_type: string;
  media_type: string;
  size: number;
  recommended_pipeline: string;
  preview_type: string;
  columns: string[];
  rows: JsonObject[];
  metadata: JsonObject;
  warnings: string[];
  sheets: DataIngestionSheetPreview[];
  header_mode: "auto" | "manual" | "none";
  header_row: number | null;
  data_start_row: number | null;
  sheet_title: string;
  preamble_text: string[];
  header_candidates: DataIngestionHeaderCandidate[];
  recommended_header_row: number | null;
  header_confidence: number;
  requires_header_confirmation: boolean;
  parse_plan: DataIngestionSheetParsePlan;
}

export interface DataIngestionOverview {
  datasets: number;
  records: number;
  runs: number;
  success_runs: number;
  active_runs: number;
  success_rate: number;
  recent_runs: DataIngestionRunListItem[];
}

export interface DataIngestionStorageInfo {
  backend: string;
  space_id?: string;
  space_name?: string;
  root?: string;
  endpoint?: string;
  bucket?: string;
  prefix?: string;
  database_backend: string;
  database_label?: string;
  raw_storage: string;
  artifact_storage: string;
}

export interface DataIngestionAutoScanJob {
  id: string;
  name: string;
  source_id: string;
  source_name: string;
  source_type: string;
  dataset_id: string | null;
  dataset_name: string;
  target_table_id?: string | null;
  target_table_name?: string;
  routing_mode: "single" | "routes";
  template_code: string;
  structured_profile_id?: string;
  structured_profile_version?: number;
  schema_snapshot?: JsonObject;
  scan_type: string;
  path: string;
  recursive: boolean;
  file_pattern: string;
  interval_seconds: number;
  schedule_type: string;
  schedule_time: string;
  weekdays: number[];
  cron_expression: string;
  timezone: string;
  enabled: boolean;
  status: string;
  last_scan_at: string | null;
  next_scan_at: string | null;
  last_error: string;
  last_run_id: string | null;
  last_scan_run_id: string | null;
  processed_count: number;
  pending_confirmation_count?: number;
  queue?: {
    discovered?: number;
    processed?: number;
    failed?: number;
    remaining?: number;
  };
  scan_state: JsonObject;
  created_at: string;
  updated_at: string;
}

export interface DataIngestionScanEvent {
  id: string;
  scan_run_id?: string;
  item_type: string;
  item_name: string;
  table_id?: string;
  table_name?: string;
  table_action?: string;
  source_identity: string;
  previous_source_identity: string;
  change_type:
    "added" | "modified" | "deleted" | "renamed" | "schema_changed" | "unchanged" | "failed";
  status: string;
  ingestion_run_id: string | null;
  message: string;
  details: JsonObject;
  created_at: string;
}

export interface DataIngestionScanRun {
  id: string;
  job_id: string;
  source_id: string;
  scope: string;
  status: string;
  discovered_count: number;
  added_count: number;
  modified_count: number;
  deleted_count: number;
  renamed_count: number;
  schema_changed_count: number;
  unchanged_count: number;
  skipped_count: number;
  failed_count: number;
  remaining_count: number;
  error_message: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  events?: DataIngestionScanEvent[];
}

export interface DataIngestionAgentStatus {
  configured: boolean;
  managed_by: string;
  default_model_id: string;
  default_model_name: string;
  error?: string;
}

export interface DataIngestionAgentManifest {
  id: string;
  agent_key?: string;
  agent_type?: string;
  tool_profile?: string;
  name: string;
  description: string;
  preset: JsonObject;
  mcp: JsonObject;
  skill: JsonObject;
  dsh: JsonObject;
  permissions: JsonObject;
  workflow: string[];
  tools: Array<{
    arguments?: Array<{
      name: string;
      type: string;
      required?: boolean;
    }>;
    built_in?: boolean;
    config?: JsonObject;
    id?: string;
    name: string;
    display_name: string;
    description: string;
    locked?: boolean;
    read_only: boolean;
    requires_approval: boolean;
    qualifiedName?: string;
    returns?: string;
  }>;
}

export interface DataIngestionAgentSkill {
  name: string;
  path: string;
  content: string;
  loaded: boolean;
  built_in?: boolean;
  locked?: boolean;
  custom?: DataIngestionCustomSkill[];
}

export interface DataIngestionAgentSession {
  id: string;
  agent_key?: string;
  agent_type?: string;
  tool_profile?: string;
  approval_profile?: string;
  title: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface DataIngestionAgentMessage {
  id: string;
  role: string;
  content: string;
  attachments: DataIngestionAgentAttachment[];
  tool_calls: JsonObject[];
  tool_call_id: string;
  name: string;
  created_at: string;
}

export interface DataIngestionScanSchedulerStatus {
  scheduler_enabled: boolean;
  running_job: boolean;
  has_enabled_jobs: boolean;
  max_concurrency: number;
  active_jobs: number;
}

export interface DataIngestionAgentAttachment {
  id: string;
  filename: string;
  file_type: string;
  media_type: string;
  recommended_pipeline: string;
  sha256: string;
  size: number;
  file_path: string;
  fingerprint?: string;
  sheet_names?: string[];
  warnings?: string[];
  status?: string;
}

export interface DataIngestionAgentApproval {
  id: string;
  session_id: string;
  message_id: string;
  tool_call_id: string;
  tool_name: string;
  arguments: JsonObject;
  status: string;
  reason: string;
  result: JsonObject;
  created_at: string;
  resolved_at: string | null;
}

export interface DataIngestionAgentMemory {
  id: string;
  memory_key: string;
  value: string;
  created_at: string;
  updated_at: string;
}

export interface DataIngestionAgentSessionDetail extends DataIngestionAgentSession {
  messages: DataIngestionAgentMessage[];
  approvals: DataIngestionAgentApproval[];
  memories: DataIngestionAgentMemory[];
}

export interface DataIngestionAgentApprovalBatchResult {
  items: Array<{
    approval_id: string;
    status: string;
    success: boolean;
    result: JsonObject;
    error: string;
  }>;
  succeeded: number;
  failed: number;
  session: DataIngestionAgentSessionDetail;
}

export type DataIngestionAgentStreamEvent =
  | {
      type: "assistant_delta" | "content_delta" | "reasoning_delta";
      content: string;
      round: number;
    }
  | { type: "assistant_start"; round: number }
  | {
      type: "assistant_message";
      round: number;
      message: {
        id: string;
        role: "assistant";
        content: string;
        tool_calls: JsonObject[];
      };
    }
  | {
      type: "approval_resolved";
      approval_id: string;
      status: string;
    }
  | {
      type: "approvals_created";
      approvals: Array<{
        id: string;
        tool_name: string;
        arguments: JsonObject;
      }>;
    }
  | {
      type: "done" | "error" | "status" | "tool_result" | "tool_start" | "user_message";
      [key: string]: unknown;
    }
  | {
      type: "session";
      session: DataIngestionAgentSessionDetail;
    };

export interface DataIngestionAgentStreamResult {
  error: string;
  session: DataIngestionAgentSessionDetail | null;
}

export interface DataIngestionBatchRun {
  id: string;
  run_id: string;
  dataset_id: string;
  table_id?: string;
  table_name?: string;
  sheet_name: string;
  status: string;
  inserted_count: number;
  updated_count: number;
  duplicate_count: number;
  error: string;
}

export interface DataIngestionBatchGroup {
  id: string;
  plan_id: string;
  data_type_group: string;
  file_types: string[];
  attachment_ids: string[];
  template_code: string;
  target_dataset_id: string | null;
  target_dataset_name: string;
  target_table_id?: string | null;
  target_table_name?: string;
  table_intent?: JsonObject | null;
  dataset_action: string;
  dataset_create_spec: JsonObject;
  dataset_confirmation?: {
    name: string;
    data_type: string;
    storage_mode: string;
    allow_mixed_data_types: boolean;
    physical_table: string;
    target_table: string;
  };
  status: string;
}

export interface DataIngestionBatchItem {
  id: string;
  plan_id: string;
  group_id: string;
  source_kind: string;
  attachment_id: string;
  file_path: string;
  filename: string;
  file_type: string;
  template_code: string;
  target_dataset_id: string | null;
  target_dataset_name: string;
  target_table_id?: string | null;
  target_table_name?: string;
  table_intent?: JsonObject | null;
  target_source: string;
  dataset_action: string;
  dataset_create_spec: JsonObject;
  sheet_names: string[];
  status: string;
  run_ids: string[];
  runs: DataIngestionBatchRun[];
  error: string;
}

export interface DataIngestionBatchSummary {
  total: number;
  completed: number;
  running: number;
  queued: number;
  failed: number;
  duplicate: number;
  skipped: number;
  cancelled: number;
  finished: number;
  active: number;
  remaining: number;
  progress: number;
  run_count: number;
  planned_run_count?: number;
  planned_dataset_creations?: number;
  excel_sheet_count?: number;
  inserted_count: number;
  updated_count: number;
  duplicate_count: number;
}

export interface DataIngestionBatchPlan {
  id: string;
  session_id: string;
  data_space_id: string;
  status: string;
  created_by: string;
  created_at: string;
  approved_at: string | null;
  summary: DataIngestionBatchSummary;
  warnings: string[];
  groups: DataIngestionBatchGroup[];
  items: DataIngestionBatchItem[];
}

export interface DataIngestionAttachmentInspection {
  items: Array<{
    attachment_id: string;
    filename: string;
    file_type: string;
    media_type: string;
    size: number;
    recommended_pipeline: string;
    data_type_group: string;
    fingerprint: string;
    duplicate: boolean;
    preview: JsonObject;
    warnings: string[];
    status: string;
  }>;
  missing_attachment_ids: string[];
  warnings: string[];
}
