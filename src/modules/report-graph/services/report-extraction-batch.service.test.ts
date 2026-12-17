/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  post: vi.fn(),
}));

vi.mock("@/framework/request/http", () => ({ http }));

import { reportExtractionBatchService } from "@/modules/report-graph/services/report-extraction-batch.service";

describe("report extraction batch service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem("data-ingestion.active-space", "space-1");
    http.post.mockResolvedValue({
      data: {
        batch_id: "batch-1",
        status: "accepted",
        max_files: 20,
        concurrency: 2,
        items: [],
      },
    });
  });

  it("submits multiple files in one bounded batch request", async () => {
    const first = new File(["one"], "one.txt", { type: "text/plain" });
    const second = new File(["two"], "two.txt", { type: "text/plain" });

    await reportExtractionBatchService.submit(
      [first, second],
      "graph-1",
      "rule-1",
      "",
      "shooting_bulletin",
    );

    expect(http.post).toHaveBeenCalledTimes(1);
    const [path, body, config] = http.post.mock.calls[0] as [
      string,
      FormData,
      { headers: Record<string, string> },
    ];
    expect(path).toBe("/data-ingestion/data-assets/report-extraction-batches");
    expect(body).toBeInstanceOf(FormData);
    expect(body.getAll("files")).toEqual([first, second]);
    expect(body.get("graph_id")).toBe("graph-1");
    expect(body.get("rule_profile_id")).toBe("rule-1");
    expect(body.get("table_type")).toBe("shooting_bulletin");
    expect(config.headers).toEqual({ "x-data-ingestion-space": "space-1" });
  });

  it("sends per-item rules and table types when assignments are provided", async () => {
    const first = new File(["one"], "one.txt", { type: "text/plain" });
    const second = new File(["two"], "two.csv", { type: "text/csv" });
    const assignments = [
      { index: 1, rule_profile_id: "doc-rule", table_type: "" as const },
      {
        index: 2,
        rule_profile_id: "sheet-rule",
        table_type: "spreadsheet_table" as const,
      },
    ];

    await reportExtractionBatchService.submit([first, second], "graph-1", "", "", "", assignments);

    const [, body] = http.post.mock.calls[0] as [string, FormData];
    expect(body.get("item_assignments")).toBe(JSON.stringify(assignments));
  });

  it("uses dedicated cancel and resume endpoints", async () => {
    await reportExtractionBatchService.cancel("run/1");
    await reportExtractionBatchService.resume("run/1");

    expect(http.post).toHaveBeenNthCalledWith(
      1,
      "/data-ingestion/data-assets/tasks/report_extraction/run%2F1/cancel",
      undefined,
      { headers: { "x-data-ingestion-space": "space-1" } },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      2,
      "/data-ingestion/data-assets/tasks/report_extraction/run%2F1/resume",
      undefined,
      { headers: { "x-data-ingestion-space": "space-1" } },
    );
  });
});
