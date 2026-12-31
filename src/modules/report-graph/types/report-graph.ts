/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type PageResult<T> = {
  entries: T[];
  total: number;
  page: number;
  page_size: number;
  next_cursor: string | null;
};

export type ReportExtractionRuleMode = "agent" | "no_agent";
export type ReportExtractionTableType = "shooting_bulletin" | "spreadsheet_table";

export type ReportGraphSpace = {
  id: string;
  name: string;
  slug: string;
  database_label: string;
  is_default: boolean;
  status: string;
};

export type ReportGraphCollection = {
  id: string;
  space_id: string;
  name: string;
  description: string;
  status: string;
  lifecycle_status?: string;
  current_version_number?: number;
  is_default: boolean;
  report_count: number;
  created_by: string;
  deleted_at?: string | null;
  deleted_by?: string;
  delete_reason?: string;
  created_at: string;
  updated_at: string;
};

export type ReportGraphRuleSelection = {
  source: string;
  rule_profile_id: string;
  version: string;
  checksum: string;
  name: string;
  content: string;
  rule_format?: string;
  rule_mode?: ReportExtractionRuleMode;
  metadata?: Record<string, unknown>;
};

export type ReportGraphRuleProfile = {
  id: string;
  name: string;
  file_name: string;
  media_type: string;
  checksum: string;
  version: string;
  active: boolean;
  priority: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  content: string;
  rule_format?: string;
  schema_version?: string;
  application_mode?: string;
  rule_mode?: ReportExtractionRuleMode;
  rule_modes?: ReportExtractionRuleMode[];
  table_type?: string;
  header_fingerprint?: string;
  adapter?: string;
  applicable_file_types?: string[];
  builtin?: boolean;
  preview_supported?: boolean;
  referenced_run_count?: number;
  no_agent_compatible?: boolean;
  agent_compatible?: boolean;
  metadata?: Record<string, unknown>;
};

export type ReportGraphRuleTemplate = {
  key:
    "document_text" | "shooting_bulletin" | "annotated_image" | "spreadsheet_table" | "derivation";
  category:
    "document" | "shooting_bulletin" | "annotated_image" | "spreadsheet_table" | "derivation";
  mode?: ReportExtractionRuleMode;
  rule_mode?: ReportExtractionRuleMode;
  adapter: string;
  name: string;
  description: string;
  rule_format: string;
  primary_format?: "md" | "yaml" | "json";
  file_types: string[];
  builtin: boolean;
};

export type ReportGraphRulePackage = ReportGraphRuleTemplate & {
  filename: string;
  content: string;
  guide_filename: string;
  guide: string;
  schema_filename: string;
  json_schema: Record<string, unknown>;
  recommended_name?: string;
  file_name_example?: string;
  fill_steps?: string[];
  expected_result?: string;
  download_formats?: Array<"md" | "yaml" | "json">;
  sample: {
    filename: string;
    media_type: string;
    encoding: "utf-8" | "base64";
    content: string;
  };
};

export type ReportGraphRuleCatalog = {
  mode?: ReportExtractionRuleMode | "";
  rule_modes?: ReportExtractionRuleMode[];
  precedence: string[];
  effective: ReportGraphRuleSelection;
  default: ReportGraphRuleSelection;
  defaults?: Record<ReportExtractionRuleMode, ReportGraphRuleSelection>;
  user_profiles: ReportGraphRuleProfile[];
  templates?: ReportGraphRuleTemplate[];
};

export type ReportGraphStatus = {
  space_id: string;
  graph_id: string;
  active_runs: number;
  queued_runs: number;
  pending_outbox: number;
  syncing: boolean;
  graph_version: string;
  latest_completed_at: string;
  latest_failed_at: string;
  updated_at: string;
};

export type ReportDerivedState = {
  id: string;
  space_id: string;
  graph_id: string;
  subject_entity_id: string;
  subject_name: string;
  state_type: string;
  title: string;
  status: string;
  review_status: string;
  confidence: number;
  valid_from: string;
  valid_to: string;
  expires_at: string;
  rule_profile_id: string;
  rule_version: string;
  rule_checksum: string;
  input_fact_ids: string[];
  input_fact_versions?: Record<string, number>;
  evidence_ids: string[];
  explanation: string;
  calculated_at: string;
};

export type ReportRulePreview = {
  filename: string;
  rule: {
    profile_id: string;
    version: string;
    checksum: string;
    adapter: string;
    application_mode: string;
    rule_mode?: ReportExtractionRuleMode;
    applicable_file_types?: string[];
  };
  metadata: Record<string, unknown>;
  warnings: ReportGraphWarning[];
  counts: {
    records: number;
    mentions: number;
    entities?: number;
    relations: number;
    events: number;
    dedup?: number;
    skipped_rows?: number;
  };
  samples: Array<{
    record_id: string;
    title: string;
    location_key: string | null;
    mentions: Array<{
      surface: string;
      entity_type: string;
      attributes: Record<string, unknown>;
    }>;
    relations: Array<{
      predicate: string;
      subject_key: string;
      object_key: string;
    }>;
  }>;
};

export type ReportAdapterRuleDraft = {
  adapter: "shooting_bulletin" | "annotated_image" | "spreadsheet_table";
  application_mode: string;
  document: Record<string, unknown>;
  content: string;
  checksum: string;
  warnings: string[];
  requires_confirmation: boolean;
  recognized_items: number;
  source_rule: {
    profile_id: string;
    version: string;
    checksum: string;
    name: string;
  };
};

export type ReportGraphWarning = {
  code?: string;
  message?: string;
  severity?: string;
};

export type ExtractionRun = {
  id: string;
  status: string;
  stage: string;
  stage_status: Record<string, { status?: string; error?: string }>;
  pipeline_version: string;
  model_version: string;
  prompt_version: string;
  lexicon_version: string;
  ontology_version: string;
  counts: Record<string, number>;
  warnings: ReportGraphWarning[];
  error_message: string;
  retry_count?: number;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
};

export type ReportSummary = {
  id: string;
  graph_id: string;
  title: string;
  report_type: string;
  issuer: string;
  issuer_or_owner?: string;
  owner_subject?: string;
  classification: string;
  security_scope: string;
  parse_status: string;
  parse_error: string;
  issued_at: string | null;
  received_at: string | null;
  created_at: string;
  page_count: number;
  current_version_id: string;
  latest_run: ExtractionRun | null;
  entity_count: number;
  relation_count: number;
  event_count: number;
  time_count: number;
  pending_review_count: number;
  graph_sync_status: string;
};

export type EvidenceView = {
  id: string;
  report_id: string;
  chunk_id: string;
  page_number: number | null;
  paragraph_number: number | null;
  char_start: number;
  char_end: number;
  quote: string;
  extraction_model: string;
  extraction_version: string;
  prompt_version: string;
  lexicon_version: string;
  ontology_version: string;
};

export type EntityMentionView = {
  id: string;
  surface_form: string;
  candidate_types: string[];
  normalized_form: string;
  attributes: Record<string, unknown>;
  entity_id: string | null;
  entity_name: string | null;
  alignment_method: string;
  alignment_confidence: number;
  confidence: number;
  status: string;
  report_id?: string;
  report_title?: string;
  report_version_id?: string;
  extraction_run_id?: string;
  evidence: EvidenceView | null;
};

export type ReviewPolicyCheck = {
  code: string;
  label: string;
  passed: boolean;
  status?: string;
  message?: string;
  incoming?: string[];
  existing?: string[];
};

export type AlignmentReviewPolicy = {
  version: string;
  mode?: string;
  decision?: string;
  primary_reason?: string;
  thresholds: Record<string, number | string>;
  candidate_margin?: number;
  candidate_blockers?: string[];
  checks?: ReviewPolicyCheck[];
  score_breakdown?: Record<string, number>;
  blockers?: string[];
};

export type AssertionView = {
  id: string;
  graph_id: string;
  subject_entity_id: string;
  subject_name: string;
  predicate_id: string;
  predicate: string;
  object_entity_id: string | null;
  object_name: string;
  event_id: string | null;
  event_title: string;
  valid_from: string | null;
  valid_to: string | null;
  occurred_at: string | null;
  observed_at: string | null;
  reported_at: string | null;
  processed_at: string | null;
  lower_bound: string | null;
  upper_bound: string | null;
  time_granularity: string;
  time_raw_text: string;
  timezone: string;
  modality: string;
  source_stance: string;
  reported_source: string;
  certainty: number;
  confidence: number;
  credibility: number;
  status: string;
  evidence_count: number;
  support_count: number;
  contradict_count: number;
  version: number;
  revision_id?: string;
  replacement_target_id?: string;
  is_current?: boolean;
  extraction_run_id?: string;
  validity_state?: "open" | "closed" | "unknown" | "withdrawn" | "superseded";
  time_precision?: "exact" | "range" | "approximate" | "unknown";
  revision_no?: number;
  supersedes_revision_id?: string | null;
  change_type?: string;
  changed_fields?: string[];
  asserted_at?: string | null;
  superseded_at?: string | null;
  changed_at?: string | null;
  changed_by?: string;
  change_reason?: string;
  report_version_id?: string | null;
  evidence_ids?: string[];
  graph_sync_status: string;
  review_policy?: AlignmentReviewPolicy;
  roles: Array<{
    role_name: string;
    entity_id: string | null;
    entity_name: string;
    value: Record<string, unknown>;
  }>;
  evidence: Array<EvidenceView | null>;
};

export type EventView = {
  id: string;
  graph_id: string;
  event_type: string;
  title: string;
  time_start: string | null;
  time_end: string | null;
  time_granularity: string;
  location_entity_id: string | null;
  location_name: string;
  participants: Array<{
    id: string;
    name: string;
    entity_type: string;
  }>;
  attributes: Record<string, unknown>;
  status: string;
  confidence: number;
  review_status: string;
  version: number;
  revision_id?: string;
  replacement_target_id?: string;
  extraction_run_id?: string;
  validity_state?: "open" | "closed" | "unknown" | "withdrawn" | "superseded";
  time_precision?: "exact" | "range" | "approximate" | "unknown";
  revision_no?: number;
  supersedes_revision_id?: string | null;
  change_type?: string;
  changed_fields?: string[];
  asserted_at?: string | null;
  superseded_at?: string | null;
  changed_at?: string | null;
  changed_by?: string;
  change_reason?: string;
  report_version_id?: string | null;
  evidence_ids?: string[];
};

export type ReportDetail = ReportSummary & {
  document_key: string;
  receiver: string;
  source_uri: string;
  file_fingerprint: string;
  media_type: string;
  version: {
    id: string;
    version_number: number;
    original_name: string;
    file_fingerprint: string;
    file_size: number;
    status: string;
    parser_version: string;
    pipeline_version: string;
    model_version: string;
    prompt_version: string;
    lexicon_version: string;
    ontology_version: string;
    parse_metadata: Record<string, unknown>;
    parse_warnings: ReportGraphWarning[];
    created_at: string;
    activated_at: string | null;
  } | null;
  versions: ReportVersionSummary[];
  version_changes: ReportVersionChanges;
  runs: ExtractionRun[];
  chunks: Array<{
    id: string;
    chunk_index: number;
    page_start: number | null;
    page_end: number | null;
    paragraph_start: number | null;
    paragraph_end: number | null;
    char_start: number;
    char_end: number;
    text: string;
    metadata: Record<string, unknown>;
  }>;
  mentions: EntityMentionView[];
  assertions: AssertionView[];
  events: EventView[];
  section_totals: {
    chunks: number;
    mentions: number;
    assertions: number;
    events: number;
    review_items: number;
  };
  section_page_size: number;
  review_items: Array<{
    id: string;
    target_type: string;
    target_id: string;
    decision: string;
    previous_status: string;
    new_status: string;
    reason: string;
    reviewer: string;
    reviewed_at: string;
  }>;
};

export type ReportVersionSummary = {
  id: string;
  version_number: number;
  original_name: string;
  file_fingerprint: string;
  file_size: number;
  status: string;
  is_current: boolean;
  parser_version: string;
  pipeline_version: string;
  model_version: string;
  prompt_version: string;
  lexicon_version: string;
  ontology_version: string;
  parse_metadata: Record<string, unknown>;
  parse_warnings: ReportGraphWarning[];
  created_at: string;
  activated_at: string | null;
  relation_count: number;
  run_count: number;
  latest_run_status: string;
};

export type ReportVersionRelationChange = {
  key: string;
  subject: string;
  predicate: string;
  object: string;
  occurred_at: string | null;
  valid_from: string | null;
  valid_to: string | null;
  modality: string;
  status: string;
  confidence: number;
};

export type ReportVersionChanges = {
  from_version_id: string;
  from_version_number?: number;
  to_version_id: string;
  to_version_number?: number;
  added: ReportVersionRelationChange[];
  removed: ReportVersionRelationChange[];
  unchanged_count: number;
  truncated?: boolean;
};

export type ReportSourceText = {
  report_id: string;
  title: string;
  source_uri: string;
  media_type: string;
  original_name: string;
  text: string;
  total_chunks?: number;
  chunk_start?: number;
  chunk_limit?: number;
  returned_chunks?: number;
  next_chunk_start?: number | null;
  next_char_offset?: number | null;
  consumed_chars?: number;
  max_chars?: number;
  truncated?: boolean;
  char_truncated?: boolean;
  page_count: number;
  ocr_used: boolean;
  ocr: Record<string, unknown>;
};

export type EntityView = {
  id: string;
  graph_id: string;
  entity_type: string;
  canonical_name: string;
  canonical_key: string;
  aliases: string[];
  attributes?: Record<string, unknown>;
  status: string;
  review_status: string;
  confidence: number;
  source_report_count: number;
  relation_count: number;
  graph_sync_status: string;
  version: number;
  updated_at: string;
};

export type EntityDetail = EntityView & {
  attribute_evidence?: Record<string, EvidenceView[]>;
  alias_records?: Array<{
    id: string;
    alias: string;
    alias_type: string;
    scope: string;
    valid_from: string | null;
    valid_to: string | null;
    confidence: number;
    review_status: string;
  }>;
  mentions: EntityMentionView[];
  assertions: AssertionView[];
  resolution_candidates: EntityResolutionCandidateView[];
  resolution_decisions: Array<{
    id: string;
    selected_entity_id: string | null;
    decision: string;
    confidence: number;
    automatic: boolean;
    rationale: string;
    review_status: string;
    created_at: string;
  }>;
};

export type EntityResolutionCandidateView = {
  id: string;
  candidate_entity_id: string;
  candidate_name: string;
  candidate_type: string;
  rank: number;
  recall_source: string;
  rule_score: number;
  lexical_score: number;
  bm25_score: number;
  vector_score: number;
  model_score: number;
  total_score: number;
  evidence: Record<string, unknown> & {
    policy?: AlignmentReviewPolicy;
  };
};

export type EntityAlignmentView = {
  source_entity: {
    id: string;
    name: string;
    entity_type: string;
    status: string;
    confidence: number;
  };
  decision: {
    id: string;
    selected_entity_id: string | null;
    decision: string;
    confidence: number;
    rationale: string;
    review_status: string;
  } | null;
  candidates: EntityResolutionCandidateView[];
};

export type EventAlignmentView = {
  id: string;
  graph_id: string;
  source_event: EventView | null;
  target_event: EventView | null;
  same_event: boolean;
  method: string;
  score: number;
  rationale: string;
  model_reason: string;
  review_status: string;
  created_at: string;
};

export type TimelineItem = {
  kind: "event" | "assertion";
  id: string;
  title: string;
  temporal_kind?: "relation_interval" | "event_point" | "event_interval";
  start: string | null;
  end: string | null;
  occurred_at?: string | null;
  observed_at?: string | null;
  reported_at?: string | null;
  processed_at?: string | null;
  lower_bound?: string | null;
  upper_bound?: string | null;
  granularity: string;
  time_raw_text?: string;
  modality?: string;
  source_stance?: string;
  confidence: number;
  status: string;
  validity_state: string;
  time_precision: string;
  evidence_ids: string[];
  report_version_id?: string;
  revision_id: string;
  revision_no: number;
  change_type: string;
  changed_fields: string[];
  asserted_at: string | null;
  superseded_at: string | null;
  replacement_target_id?: string;
  event_type?: string;
  location_name?: string;
  participants?: string[];
};

export type TimelineResult = {
  entries: TimelineItem[];
  total: number;
  next_cursor?: string | null;
  page?: number;
  page_size?: number;
  limit?: number;
  truncated?: boolean;
  window_truncated?: boolean;
};

export type FactRevisionView = {
  id: string;
  space_id: string;
  graph_id: string;
  target_type: "assertion" | "event";
  target_id: string;
  revision_no: number;
  supersedes_revision_id: string;
  replacement_target_id: string;
  status: string;
  change_type: string;
  changed_fields: string[];
  valid_from: string | null;
  valid_to: string | null;
  occurred_at: string | null;
  event_id: string | null;
  asserted_at: string;
  superseded_at: string | null;
  changed_at: string;
  changed_by: string;
  change_reason: string;
  evidence_ids: string[];
  report_version_id: string;
  before_snapshot: Record<string, unknown>;
  after_snapshot: Record<string, unknown>;
};

export type FactRevisionPage = {
  target_type: "assertion" | "event";
  target_id: string;
  revisions: FactRevisionView[];
  total: number;
  page: number;
  page_size: number;
  next_cursor: string | null;
};

export type GraphNode = {
  id: string;
  kind:
    "entity" | "event" | "evidence" | "report" | "report_chunk" | "assertion" | "alias" | "time";
  label: string;
  entity_type: string;
  status: string;
  confidence: number;
  is_manual?: boolean;
  revision_id?: string;
  revision_no?: number;
  validity_state?: string;
  superseded_at?: string | null;
};

export type GraphEdge = {
  id: string;
  source: string;
  target: string | null;
  label: string;
  predicate_id: string;
  assertion_id: string;
  event_id: string | null;
  kind: "direct" | "event" | "inferred";
  occurred_at: string | null;
  observed_at?: string | null;
  reported_at?: string | null;
  processed_at?: string | null;
  valid_from: string | null;
  valid_to: string | null;
  modality: string;
  source_stance?: string;
  confidence: number;
  status: string;
  support_count?: number;
  assertion_ids?: string[];
  validity_state?: "open" | "closed" | "unknown" | "withdrawn" | "superseded";
  time_precision?: "exact" | "range" | "approximate" | "unknown";
  evidence_ids?: string[];
  revision_id?: string;
  revision_no?: number;
  change_type?: string;
  changed_fields?: string[];
  asserted_at?: string | null;
  superseded_at?: string | null;
};

export type SubgraphView = {
  root_entity_id: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  derived_states?: ReportDerivedState[];
  truncated: boolean;
  page?: number;
  page_size?: number;
  total_nodes?: number;
  total_pages?: number;
  has_previous?: boolean;
  has_next?: boolean;
  seed_node_ids?: string[];
  context_node_ids?: string[];
  seed_node_count?: number;
  rendered_node_count?: number;
  scan_limit_hit?: boolean;
  evidence_depth?: "summary" | "assertion" | "evidence";
  mode: string;
  projection: {
    lag_seconds: number;
    failed: number;
    degraded: boolean;
  };
};

export type LexiconTermView = {
  id: string;
  surface_form: string;
  canonical_meaning: string;
  entity_type: string;
  aliases: string[];
  abbreviations: string[];
  phonetic_keys: string[];
  scope: string;
  valid_from: string | null;
  valid_to: string | null;
  confidence: number;
  examples: string[];
  negative_examples: string[];
  review_status: string;
  version: number;
  updated_at: string;
};

export type SyncOverview = {
  pending: number;
  processing: number;
  failed: number;
  dead_letter: number;
  synced: number;
  lag_seconds: number;
  dead_letter_count: number;
  failure_details?: Array<{
    error: string;
    aggregate_type: string;
    operation: string;
    count: number;
    oldest_at: string | null;
    latest_at: string | null;
  }>;
  active_projection_version: string;
  projection_versions: Array<{
    id: string;
    graph_id: string;
    version: string;
    storage_version: string;
    resource_id: string;
    status: string;
    summary: Record<string, string | number>;
    error: string;
    started_at: string;
    activated_at: string | null;
    finished_at: string | null;
  }>;
  projection_history?: ProjectionHistoryItem[];
};

export type ProjectionHistoryItem = {
  kind: "sync" | "rebuild";
  id: string;
  graph_id: string;
  projection_version: string;
  trigger: string;
  batch_key: string;
  run_ids: string[];
  status: string;
  processed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  dead_lettered: number;
  deferred: number;
  reason: string;
  error: string;
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  can_activate: boolean;
  can_rollback: boolean;
};

export type ReportExportTask = {
  id: string;
  space_id: string;
  graph_id: string;
  report_ids: string[];
  version_mode: "current" | "selected" | "all";
  version_ids: string[];
  format: "json" | "jsonl" | "xlsx" | "csv_zip" | "zip";
  options: Record<string, boolean>;
  filters: Record<string, unknown>;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | "expired";
  progress: number;
  report_count: number;
  exported_report_count: number;
  file_name: string;
  file_size: number;
  error_message: string;
  cancel_requested: boolean;
  retry_count: number;
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  expires_at: string | null;
};

export type DeadLetterView = {
  id: string;
  projection_version: string;
  outbox_id: string;
  aggregate_type: string;
  aggregate_id: string;
  version: number;
  error: string;
  retry_count: number;
  created_at: string;
};

export type HardCaseView = {
  id: string;
  report_id: string | null;
  target_type: string;
  target_id: string;
  reason: string;
  notes: string;
  tags: string[];
  status: string;
  created_by: string;
  created_at: string;
  resolved_at: string | null;
};

export type ReportGraphCapabilities = {
  pipeline: {
    code: string;
    name: string;
    description: string;
    supported_types: string[];
    steps: Array<{
      key: string;
      name: string;
      kind: string;
      description: string;
    }>;
  };
  entity_types: string[];
  graph_entity_types?: string[];
  predicates: Array<{
    id: string;
    name: string;
    source_types: string[];
    target_types: string[];
    review_status: string;
  }>;
  rule_priority?: string[];
  rule_modes?: ReportExtractionRuleMode[];
  table_types?: ReportExtractionTableType[];
};
