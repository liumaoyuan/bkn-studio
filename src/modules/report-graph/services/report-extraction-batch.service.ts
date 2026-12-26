/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import type {
  ReportExtractionBatchItemAssignment,
  ReportExtractionBatchResult,
} from "@/modules/report-graph/types/report-extraction-batch";
import type { ReportExtractionTableType } from "@/modules/report-graph/types/report-graph";

const PREFIX = "/data-ingestion/data-assets";
const ACTIVE_SPACE_KEY = "data-ingestion.active-space";

function spaceHeaders() {
  const spaceId =
    typeof window === "undefined" ? "" : window.localStorage.getItem(ACTIVE_SPACE_KEY) || "";
  if (!spaceId) {
    throw new Error("请选择数据空间");
  }
  return { "x-data-ingestion-space": spaceId };
}

export const reportExtractionBatchService = {
  submit: (
    files: File[],
    graphId: string,
    ruleProfileId = "",
    targetReportId = "",
    tableType: ReportExtractionTableType | "" = "",
    itemAssignments: ReportExtractionBatchItemAssignment[] = [],
    bulkBatchId = "",
    bulkBatchOpen = false,
  ) => {
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    body.append("graph_id", graphId);
    body.append("rule_profile_id", ruleProfileId);
    body.append("target_report_id", targetReportId);
    if (tableType) {
      body.append("table_type", tableType);
    }
    if (itemAssignments.length) {
      body.append("item_assignments", JSON.stringify(itemAssignments));
    }
    if (bulkBatchId) {
      body.append("bulk_batch_id", bulkBatchId);
    }
    if (bulkBatchId || bulkBatchOpen) {
      body.append("bulk_batch_open", String(bulkBatchOpen));
    }
    return http
      .post<ReportExtractionBatchResult>(`${PREFIX}/report-extraction-batches`, body, {
        headers: spaceHeaders(),
        timeout: 180_000,
      })
      .then((response) => response.data);
  },

  cancel: (runId: string) =>
    http
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/tasks/report_extraction/${encodeURIComponent(runId)}/cancel`,
        undefined,
        { headers: spaceHeaders() },
      )
      .then((response) => response.data),

  resume: (runId: string) =>
    http
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/tasks/report_extraction/${encodeURIComponent(runId)}/resume`,
        undefined,
        { headers: spaceHeaders() },
      )
      .then((response) => response.data),
};
