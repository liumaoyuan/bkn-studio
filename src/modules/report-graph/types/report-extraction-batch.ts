/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type ReportExtractionBatchItem = {
  index: number;
  filename: string;
  status: "accepted" | "rejected" | "failed";
  report_id: string;
  run_id: string;
  reused: boolean;
  error: string;
  rule?: ReportExtractionBatchRule | null;
};

export type ReportExtractionBatchRule = {
  source: string;
  profile_id: string;
  rule_mode?: string;
  table_type?: string;
  version: string;
  checksum: string;
  rule_format: string;
  adapter?: string;
  applicable_file_types?: string[];
  application_mode: string;
};

export type ReportExtractionBatchItemAssignment = {
  index: number;
  rule_profile_id?: string;
  table_type?: "shooting_bulletin" | "spreadsheet_table" | "";
};

export type ReportExtractionBatchResult = {
  batch_id: string;
  bulk_batch_id?: string;
  status: "accepted" | "partial";
  max_files: number;
  concurrency: number;
  rule?: ReportExtractionBatchRule;
  items: ReportExtractionBatchItem[];
};
