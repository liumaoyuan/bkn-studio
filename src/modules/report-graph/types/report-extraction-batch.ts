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
};

export type ReportExtractionBatchResult = {
  batch_id: string;
  status: "accepted" | "partial";
  max_files: number;
  concurrency: number;
  rule?: {
    source: string;
    profile_id: string;
    version: string;
    checksum: string;
    rule_format: string;
    application_mode: string;
  };
  items: ReportExtractionBatchItem[];
};
