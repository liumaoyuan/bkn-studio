/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { shouldPollReports } from "@/modules/report-graph/scenes/report-polling";
import type { ReportSummary } from "@/modules/report-graph/types/report-graph";

function report(
  parseStatus: string,
  runStatus: string | null,
): ReportSummary {
  return {
    id: "report-1",
    graph_id: "default",
    title: "test",
    report_type: "report",
    issuer: "",
    classification: "internal",
    security_scope: "default",
    parse_status: parseStatus,
    parse_error: "",
    issued_at: null,
    received_at: null,
    created_at: "2026-12-07T00:00:00Z",
    page_count: 1,
    current_version_id: "version-1",
    latest_run: runStatus
      ? {
          id: "run-1",
          status: runStatus,
          stage: "parse",
          stage_status: {},
          pipeline_version: "v1",
          model_version: "model",
          prompt_version: "v1",
          lexicon_version: "v1",
          ontology_version: "v1",
          counts: {},
          warnings: [],
          error_message: "",
          started_at: null,
          finished_at: null,
          created_at: "2026-12-07T00:00:00Z",
        }
      : null,
    entity_count: 0,
    relation_count: 0,
    event_count: 0,
    time_count: 0,
    pending_review_count: 0,
    graph_sync_status: "not_started",
  };
}

describe("shouldPollReports", () => {
  it("polls queued, parsing and running reports", () => {
    expect(shouldPollReports([report("queued", null)])).toBe(true);
    expect(shouldPollReports([report("parsing", null)])).toBe(true);
    expect(shouldPollReports([report("running", "running")])).toBe(true);
  });

  it("stops polling terminal reports", () => {
    expect(shouldPollReports([report("success", "success")])).toBe(false);
    expect(
      shouldPollReports([report("warning", "success_with_warnings")]),
    ).toBe(false);
    expect(shouldPollReports([report("failed", "failed")])).toBe(false);
  });
});
