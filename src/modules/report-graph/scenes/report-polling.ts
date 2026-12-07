/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { ReportSummary } from "@/modules/report-graph/types/report-graph";

const ACTIVE_REPORT_STATUSES = new Set([
  "parsing",
  "processing",
  "queued",
  "running",
]);

export const REPORT_POLL_INTERVAL_MS = 2500;

export function shouldPollReports(entries: ReportSummary[]): boolean {
  return entries.some(
    (entry) =>
      ACTIVE_REPORT_STATUSES.has(entry.parse_status) ||
      ACTIVE_REPORT_STATUSES.has(entry.latest_run?.status ?? ""),
  );
}
