/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("@/framework/request/http", () => ({ http }));

import {
  clearDataIngestionSpace,
  dataIngestionService,
  setDataIngestionGraph,
  setDataIngestionSpace,
} from "@/modules/data-ingestion/services/data-ingestion.service";

describe("data-ingestion service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setDataIngestionSpace("default");
    http.get.mockResolvedValue({ data: [] });
    http.post.mockResolvedValue({ data: {} });
    http.put.mockResolvedValue({ data: {} });
    http.delete.mockResolvedValue({ data: {} });
  });

  it("uses the dedicated gateway prefix", async () => {
    http.get.mockResolvedValue({
      data: { items: [], total: 0, page: 1, page_size: 500 },
    });
    await dataIngestionService.listDatasets("marine");

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/page", {
      headers: { "x-data-ingestion-space": "default" },
      params: { q: "marine", page: 1, page_size: 200 },
    });
  });

  it("loads unified data assets and tasks for the active space", async () => {
    http.get
      .mockResolvedValueOnce({
        data: { items: [], total: 0, page: 1, page_size: 100 },
      })
      .mockResolvedValueOnce({
        data: { items: [], total: 0, page: 1, page_size: 20 },
      });

    await dataIngestionService.listDataAssets({ q: "海空", page: 3 });
    await dataIngestionService.listDataAssetTasks({
      taskType: "report_extraction",
      page: 2,
    });

    expect(http.get).toHaveBeenNthCalledWith(1, "/data-ingestion/data-assets", {
      headers: { "x-data-ingestion-space": "default" },
      params: { q: "海空", page: 3, page_size: 100 },
    });
    expect(http.get).toHaveBeenNthCalledWith(2, "/data-ingestion/data-assets/tasks", {
      headers: { "x-data-ingestion-space": "default" },
      params: {
        task_type: "report_extraction",
        page: 2,
        page_size: 20,
      },
    });
  });

  it("deletes a report graph collection with explicit confirmation", async () => {
    http.delete.mockResolvedValueOnce({
      data: {
        deleted_graph_id: "graph-1",
        name: "待清理图谱库",
        mode: "soft",
        lifecycle_status: "deleted",
        current_version_number: 2,
        deleted_reports: 2,
        deleted_entities: 10,
        deleted_assertions: 8,
        deleted_events: 1,
      },
    });

    await expect(
      dataIngestionService.deleteReportGraphCollection("graph/1", {
        permanent: false,
        reason: "移入已删除",
      }),
    ).resolves.toMatchObject({
      deleted_graph_id: "graph-1",
      mode: "soft",
      current_version_number: 2,
    });

    expect(http.delete).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/graph-collections/graph%2F1",
      {
        headers: { "x-data-ingestion-space": "default" },
        params: { confirm: true, permanent: false, reason: "移入已删除" },
      },
    );
  });

  it("restores a deleted report graph collection and reads version history", async () => {
    http.post.mockResolvedValueOnce({
      data: {
        restored_graph_id: "graph-1",
        name: "待恢复图谱库",
        lifecycle_status: "active",
        current_version_number: 3,
      },
    });
    http.get.mockResolvedValueOnce({
      data: [
        {
          id: "version-3",
          graph_id: "graph-1",
          version_number: 3,
          operation_type: "restore_collection",
          lifecycle_status: "active",
          reason: "恢复",
          actor: "analyst",
          snapshot: {},
          created_at: "2026-12-23T00:00:00",
        },
      ],
    });

    await expect(
      dataIngestionService.restoreReportGraphCollection("graph/1", "恢复"),
    ).resolves.toMatchObject({
      restored_graph_id: "graph-1",
      current_version_number: 3,
    });
    await expect(
      dataIngestionService.listReportGraphCollectionVersions("graph/1"),
    ).resolves.toHaveLength(1);

    expect(http.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/graph-collections/graph%2F1/restore",
      undefined,
      {
        headers: { "x-data-ingestion-space": "default" },
        params: { confirm: true, reason: "恢复" },
      },
    );
    expect(http.get).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/graph-collections/graph%2F1/versions",
      { headers: { "x-data-ingestion-space": "default" } },
    );
  });

  it("respects backend authority for report extraction cancellation and requeue", async () => {
    http.get.mockResolvedValueOnce({
      data: {
        items: [
          {
            id: "run-running",
            task_type: "report_extraction",
            status: "running",
            can_cancel: false,
          },
          {
            id: "run-failed",
            task_type: "report_extraction",
            status: "failed",
            can_cancel: false,
            can_resume: true,
          },
          {
            id: "run-cancelled",
            task_type: "report_extraction",
            status: "cancelled",
            can_cancel: false,
            can_resume: false,
          },
        ],
        total: 3,
        page: 1,
        page_size: 20,
      },
    });

    const result = await dataIngestionService.listDataAssetTasks({
      taskType: "report_extraction",
    });

    expect(result.items[0].can_cancel).toBe(true);
    expect(result.items[1].can_requeue).toBe(true);
    expect(result.items[2].can_requeue).toBe(false);
  });

  it("queries and controls report extraction tasks for an explicit space", async () => {
    http.get.mockResolvedValueOnce({
      data: {
        items: [
          {
            id: "run-1",
            task_type: "report_extraction",
            status: "failed",
            can_cancel: false,
            can_requeue: true,
          },
        ],
        total: 1,
        page: 1,
        page_size: 20,
        queue: {
          ingestion_workers: 2,
          report_extraction_workers: 2,
          max_report_batch_files: 20,
        },
      },
    });

    await dataIngestionService.listDataAssetTasksForSpace("space-task", {
      taskType: "report_extraction",
      status: "failed",
    });
    await dataIngestionService.cancelDataAssetTaskForSpace("space-task", "run-1");
    await dataIngestionService.requeueDataAssetTaskForSpace("space-task", "run-1");
    await dataIngestionService.retryReportExtractionTaskForSpace("space-task", "graph-1", "run-1");
    await dataIngestionService.cancelReportExtractionTaskForSpace("space-task", "graph-1", "run-1");

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/data-assets/tasks", {
      headers: { "x-data-ingestion-space": "space-task" },
      params: {
        status: "failed",
        task_type: "report_extraction",
        page: 1,
        page_size: 20,
      },
    });
    expect(http.post).toHaveBeenNthCalledWith(
      1,
      "/data-ingestion/data-assets/tasks/report_extraction/run-1/cancel",
      undefined,
      { headers: { "x-data-ingestion-space": "space-task" } },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      2,
      "/data-ingestion/data-assets/tasks/report_extraction/run-1/requeue",
      undefined,
      { headers: { "x-data-ingestion-space": "space-task" } },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      3,
      "/data-ingestion/report-graph/runs/run-1/retry",
      undefined,
      {
        headers: {
          "x-data-ingestion-space": "space-task",
          "x-data-ingestion-graph": "graph-1",
        },
      },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      4,
      "/data-ingestion/report-graph/runs/run-1/cancel",
      { reason: "" },
      {
        headers: {
          "x-data-ingestion-space": "space-task",
          "x-data-ingestion-graph": "graph-1",
        },
      },
    );
  });

  it("preflights and deletes data spaces through control-level endpoints", async () => {
    http.post.mockResolvedValueOnce({
      data: {
        connected: true,
        schema_initialized: true,
        database_label: "mysql://db:3306/space",
      },
    });

    await dataIngestionService.testDataSpaceConnection("mysql+pymysql://user:secret@db:3306/space");
    await dataIngestionService.deleteDataSpace("space/1");

    expect(http.post).toHaveBeenCalledWith("/data-ingestion/spaces/test-connection", {
      database_url: "mysql+pymysql://user:secret@db:3306/space",
    });
    expect(http.delete).toHaveBeenCalledWith("/data-ingestion/spaces/space%2F1");
  });

  it("falls back to the persisted data space after an in-memory reset", async () => {
    http.get.mockResolvedValue({
      data: { items: [], total: 0, page: 1, page_size: 200 },
    });
    setDataIngestionSpace("persisted-space");
    setDataIngestionSpace("");

    await dataIngestionService.listDatasets();

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/page", {
      headers: { "x-data-ingestion-space": "persisted-space" },
      params: { page: 1, page_size: 200 },
    });

    clearDataIngestionSpace();
    await expect(dataIngestionService.listDatasets()).rejects.toThrow("请选择数据空间");
  });

  it("requests only targetable datasets for Agent batch planning", async () => {
    http.get.mockResolvedValue({
      data: { items: [], total: 0, page: 1, page_size: 500 },
    });
    await dataIngestionService.listDatasets("", { targetableOnly: true });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/page", {
      headers: { "x-data-ingestion-space": "default" },
      params: { targetable: true, page: 1, page_size: 200 },
    });
  });

  it("forwards the selected graph library to report-aware agent calls", async () => {
    http.get.mockResolvedValue({
      data: { items: [], total: 0, page: 1, page_size: 500 },
    });
    setDataIngestionGraph("graph-a");
    await dataIngestionService.listDatasets("marine");

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/page", {
      headers: {
        "x-data-ingestion-space": "default",
        "x-data-ingestion-graph": "graph-a",
      },
      params: { q: "marine", page: 1, page_size: 200 },
    });
  });

  it("falls back to the legacy dataset list when pagination is unavailable", async () => {
    http.get
      .mockRejectedValueOnce(Object.assign(new Error("not found"), { response: { status: 404 } }))
      .mockResolvedValueOnce({ data: [{ id: "legacy-1" }] });

    await expect(dataIngestionService.listDatasets("", { targetableOnly: true })).resolves.toEqual([
      { id: "legacy-1" },
    ]);
    expect(http.get).toHaveBeenLastCalledWith("/data-ingestion/datasets", {
      headers: { "x-data-ingestion-space": "default" },
      params: { targetable: true },
    });
  });

  it("collects every dataset page using the backend's 200 item limit", async () => {
    http.get
      .mockResolvedValueOnce({
        data: {
          items: [{ id: "dataset-1" }],
          total: 2,
          page: 1,
          page_size: 200,
        },
      })
      .mockResolvedValueOnce({
        data: {
          items: [{ id: "dataset-2" }],
          total: 2,
          page: 2,
          page_size: 200,
        },
      });

    await expect(dataIngestionService.listDatasets()).resolves.toEqual([
      { id: "dataset-1" },
      { id: "dataset-2" },
    ]);
    expect(http.get).toHaveBeenNthCalledWith(1, "/data-ingestion/datasets/page", {
      headers: { "x-data-ingestion-space": "default" },
      params: { page: 1, page_size: 200 },
    });
    expect(http.get).toHaveBeenNthCalledWith(2, "/data-ingestion/datasets/page", {
      headers: { "x-data-ingestion-space": "default" },
      params: { page: 2, page_size: 200 },
    });
  });

  it("requests a bounded dataset page for large dataset collections", async () => {
    http.get.mockResolvedValue({
      data: { items: [], total: 5000, page: 3, page_size: 20 },
    });

    await dataIngestionService.listDatasetsPage("fleet", {
      targetableOnly: true,
      page: 3,
      pageSize: 20,
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/page", {
      headers: { "x-data-ingestion-space": "default" },
      params: { q: "fleet", page: 3, page_size: 20, targetable: true },
    });
  });

  it("clamps oversized dataset page requests to the backend limit", async () => {
    http.get.mockResolvedValue({
      data: { items: [], total: 0, page: 1, page_size: 200 },
    });

    await dataIngestionService.listDatasetsPage("", { pageSize: 500 });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/page", {
      headers: { "x-data-ingestion-space": "default" },
      params: { page: 1, page_size: 200 },
    });
  });

  it("checks and initializes the control database without a data space", async () => {
    await dataIngestionService.getControlDatabaseStatus();
    await dataIngestionService.testControlDatabase({
      database_url: "mysql+pymysql://user:secret@db:3306/data_ingestion",
      create_database: true,
    });
    await dataIngestionService.configureControlDatabase({
      database_url: "mysql+pymysql://user:secret@db:3306/data_ingestion",
      create_database: true,
      bootstrap_database_url: "mysql+pymysql://admin:secret@db:3306/mysql",
    });

    expect(http.get).toHaveBeenNthCalledWith(1, "/data-ingestion/bootstrap/status");
    expect(http.post).toHaveBeenNthCalledWith(1, "/data-ingestion/bootstrap/test", {
      database_url: "mysql+pymysql://user:secret@db:3306/data_ingestion",
      create_database: true,
    });
    expect(http.post).toHaveBeenNthCalledWith(2, "/data-ingestion/bootstrap/control-database", {
      database_url: "mysql+pymysql://user:secret@db:3306/data_ingestion",
      create_database: true,
      bootstrap_database_url: "mysql+pymysql://admin:secret@db:3306/mysql",
    });
  });

  it("uploads files as multipart form data without overriding auth headers", async () => {
    const file = new File(["a,b\n1,2"], "sample.csv", { type: "text/csv" });

    await dataIngestionService.createRun({
      file,
      datasetId: "dataset-1",
      batchId: "batch-1",
      parsePlan: { header_mode: "manual", header_row: 3 },
      templateCode: "tabular_standard",
    });

    const [path, body] = http.post.mock.calls[0] as [string, FormData];
    expect(path).toBe("/data-ingestion/runs");
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("dataset_id")).toBe("dataset-1");
    expect(body.get("batch_id")).toBe("batch-1");
    expect(body.get("template_code")).toBe("tabular_standard");
    expect(body.get("parse_plan")).toBe(JSON.stringify({ header_mode: "manual", header_row: 3 }));
  });

  it("sends selected Excel worksheets through the sheet-split endpoint", async () => {
    const file = new File(["sheet"], "multi.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    http.post.mockResolvedValue({ data: { items: [] } });

    await dataIngestionService.createExcelSheetRuns({
      datasetId: "base-dataset",
      file,
      batchId: "batch-1",
      sheetNames: ["基础信息", "维修记录"],
      sheetPlans: [
        { header_mode: "manual", header_row: 2, sheet_name: "基础信息" },
        { header_mode: "none", sheet_name: "维修记录" },
      ],
      templateCode: "tabular_standard",
    });

    const [path, body] = http.post.mock.calls[0] as [string, FormData];
    expect(path).toBe("/data-ingestion/runs/excel-sheets");
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("dataset_id")).toBe("base-dataset");
    expect(body.get("batch_id")).toBe("batch-1");
    expect(body.get("sheet_names")).toBe(JSON.stringify(["基础信息", "维修记录"]));
    expect(body.get("sheet_plans")).toBe(
      JSON.stringify([
        { header_mode: "manual", header_row: 2, sheet_name: "基础信息" },
        { header_mode: "none", sheet_name: "维修记录" },
      ]),
    );
  });

  it("loads scan execution history and item-level events", async () => {
    http.get
      .mockResolvedValueOnce({ data: [{ id: "scan-1" }] })
      .mockResolvedValueOnce({ data: { id: "scan-1", events: [] } });

    await dataIngestionService.listScanRuns({ jobId: "job-1", limit: 25 });
    await dataIngestionService.getScanRun("scan-1");

    expect(http.get).toHaveBeenNthCalledWith(1, "/data-ingestion/auto-scan/runs", {
      headers: { "x-data-ingestion-space": "default" },
      params: { job_id: "job-1", status: undefined, limit: 25 },
    });
    expect(http.get).toHaveBeenNthCalledWith(2, "/data-ingestion/auto-scan/runs/scan-1", {
      headers: { "x-data-ingestion-space": "default" },
    });
  });

  it("supports queue pause, resume, concurrency, and item retry", async () => {
    http.get.mockResolvedValueOnce({
      data: { max_concurrency: 3, active_jobs: 1 },
    });
    http.post
      .mockResolvedValueOnce({ data: { id: "job-1", status: "paused" } })
      .mockResolvedValueOnce({ data: { id: "job-1", status: "ready" } })
      .mockResolvedValueOnce({
        data: { event: { id: "event-1", status: "succeeded" } },
      });
    http.put.mockResolvedValueOnce({
      data: { max_concurrency: 4, active_jobs: 1 },
    });

    await dataIngestionService.getScanStatus();
    await dataIngestionService.pauseScanJob("job-1");
    await dataIngestionService.resumeScanJob("job-1");
    await dataIngestionService.updateScanConcurrency(4);
    await dataIngestionService.retryScanEvent("scan-1", "event-1", {
      parse_plan: { header_mode: "manual", header_row: 2 },
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/auto-scan/status", {
      headers: { "x-data-ingestion-space": "default" },
    });
    expect(http.post).toHaveBeenNthCalledWith(
      1,
      "/data-ingestion/auto-scan/jobs/job-1/pause",
      undefined,
      { headers: { "x-data-ingestion-space": "default" } },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      2,
      "/data-ingestion/auto-scan/jobs/job-1/resume",
      undefined,
      { headers: { "x-data-ingestion-space": "default" } },
    );
    expect(http.put).toHaveBeenCalledWith(
      "/data-ingestion/auto-scan/concurrency",
      { max_concurrency: 4 },
      { headers: { "x-data-ingestion-space": "default" } },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      3,
      "/data-ingestion/auto-scan/runs/scan-1/events/event-1/retry",
      { parse_plan: { header_mode: "manual", header_row: 2 } },
      { headers: { "x-data-ingestion-space": "default" } },
    );
  });

  it("uses dedicated endpoints for cancellation and compatible video streams", async () => {
    http.post.mockResolvedValueOnce({
      data: { id: "run-1", status: "cancelled" },
    });
    http.get.mockResolvedValueOnce({ data: new Blob(["mp4"]) });

    await dataIngestionService.cancelRun("run-1");
    await dataIngestionService.getRunVideoPreview("run-1");

    expect(http.post).toHaveBeenCalledWith("/data-ingestion/runs/run-1/cancel", undefined, {
      headers: { "x-data-ingestion-space": "default" },
    });
    expect(http.get).toHaveBeenCalledWith("/data-ingestion/runs/run-1/asset/stream", {
      headers: { "x-data-ingestion-space": "default" },
      responseType: "blob",
    });
  });

  it("sends an Agent attachment together with the user message", async () => {
    const file = new File(["name,amount\nbooks,20"], "orders.csv", { type: "text/csv" });

    await dataIngestionService.sendAgentMessageWithAttachment(
      "session-1",
      "请入库到订单数据集",
      file,
    );

    const [path, body] = http.post.mock.calls[0] as [string, FormData];
    expect(path).toBe("/data-ingestion/agent/sessions/session-1/messages/attachment");
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("content")).toBe("请入库到订单数据集");
    expect(body.get("file")).toBe(file);
  });

  it("runs a configured data source once without leaving a scan plan behind", async () => {
    const completedJob = {
      id: "job-1",
      last_error: "",
      last_run_id: "run-1",
    };
    const run = { id: "run-1", status: "success" };
    http.post
      .mockResolvedValueOnce({ data: { id: "job-1" } })
      .mockResolvedValueOnce({ data: completedJob });
    http.get.mockResolvedValueOnce({ data: run });

    await expect(
      dataIngestionService.runSourceIngestion({
        datasetId: "dataset-1",
        name: "Manual ingestion",
        path: "/data/imports",
        scanType: "local",
        sourceId: "source-1",
        templateCode: "tabular_standard",
      }),
    ).resolves.toEqual({ job: completedJob, run, unchanged: false });

    expect(http.post).toHaveBeenNthCalledWith(
      1,
      "/data-ingestion/auto-scan/jobs",
      {
        dataset_id: "dataset-1",
        enabled: true,
        file_pattern: "*",
        interval_seconds: 86_400,
        name: "Manual ingestion",
        path: "/data/imports",
        recursive: true,
        scan_type: "local",
        source_id: "source-1",
        template_code: "tabular_standard",
      },
      { headers: { "x-data-ingestion-space": "default" } },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      2,
      "/data-ingestion/auto-scan/jobs/job-1/run?drain=true",
      undefined,
      { headers: { "x-data-ingestion-space": "default" } },
    );
    expect(http.get).toHaveBeenCalledWith("/data-ingestion/runs/run-1", {
      headers: { "x-data-ingestion-space": "default" },
    });
    expect(http.delete).toHaveBeenCalledWith("/data-ingestion/auto-scan/jobs/job-1", {
      headers: { "x-data-ingestion-space": "default" },
    });
  });

  it("reports an unchanged database table without creating another run", async () => {
    const completedJob = {
      id: "job-db",
      last_error: "",
      last_run_id: null,
      scan_state: { unchanged: true },
    };
    http.post
      .mockResolvedValueOnce({ data: { id: "job-db" } })
      .mockResolvedValueOnce({ data: completedJob });

    await expect(
      dataIngestionService.runSourceIngestion({
        datasetId: "dataset-1",
        name: "Database ingestion",
        scanType: "database",
        sourceId: "source-db",
        templateCode: "tabular_standard",
      }),
    ).resolves.toEqual({ job: completedJob, run: null, unchanged: true });

    expect(http.post).toHaveBeenNthCalledWith(
      2,
      "/data-ingestion/auto-scan/jobs/job-db/run?drain=false",
      undefined,
      { headers: { "x-data-ingestion-space": "default" } },
    );
    expect(http.get).not.toHaveBeenCalled();
  });

  it("starts an auto-scan without waiting for completion", async () => {
    http.post.mockResolvedValueOnce({
      data: { id: "job-1", status: "queued" },
    });

    await dataIngestionService.runScanJob("job-1");

    expect(http.post).toHaveBeenCalledWith(
      "/data-ingestion/auto-scan/jobs/job-1/run?wait=false",
      undefined,
      { headers: { "x-data-ingestion-space": "default" } },
    );
  });

  it("updates an existing data source in the selected space", async () => {
    await dataIngestionService.updateSource("source-1", {
      name: "Edited source",
      source_type: "api",
      config: { url: "https://api.example.test/data" },
    });

    expect(http.put).toHaveBeenCalledWith(
      "/data-ingestion/sources/source-1",
      {
        name: "Edited source",
        source_type: "api",
        config: { url: "https://api.example.test/data" },
      },
      {
        headers: { "x-data-ingestion-space": "default" },
      },
    );
  });

  it("reads database tables and columns for the simple source wizard", async () => {
    await dataIngestionService.inspectSourceDatabase({
      source_type: "mysql",
      table_name: "orders",
      config: { host: "db", database: "sales" },
    });

    expect(http.post).toHaveBeenCalledWith(
      "/data-ingestion/sources/database-catalog",
      {
        source_type: "mysql",
        table_name: "orders",
        config: { host: "db", database: "sales" },
      },
      {
        headers: { "x-data-ingestion-space": "default" },
      },
    );
  });

  it("reads and publishes the dataset delivery contract", async () => {
    await dataIngestionService.getDatasetContract("dataset-1", 100);
    await dataIngestionService.publishDataset("dataset-1");

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/dataset-1/contract", {
      headers: { "x-data-ingestion-space": "default" },
      params: { sample_size: 100 },
    });
    expect(http.post).toHaveBeenCalledWith(
      "/data-ingestion/datasets/dataset-1/publish",
      undefined,
      {
        headers: { "x-data-ingestion-space": "default" },
      },
    );
  });

  it("starts full quality checks and backfills provenance", async () => {
    await dataIngestionService.startFullDatasetQualityCheck("dataset-1");
    await dataIngestionService.getLatestFullDatasetQualityCheck("dataset-1");
    await dataIngestionService.backfillDatasetProvenance("dataset-1");

    expect(http.post).toHaveBeenNthCalledWith(
      1,
      "/data-ingestion/datasets/dataset-1/quality-checks",
      undefined,
      { headers: { "x-data-ingestion-space": "default" } },
    );
    expect(http.get).toHaveBeenCalledWith(
      "/data-ingestion/datasets/dataset-1/quality-checks/latest",
      { headers: { "x-data-ingestion-space": "default" } },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      2,
      "/data-ingestion/datasets/dataset-1/provenance/backfill",
      undefined,
      { headers: { "x-data-ingestion-space": "default" } },
    );
  });

  it("loads original assets and browser-safe image previews", async () => {
    const original = new Blob(["original"], { type: "application/pdf" });
    const preview = new Blob(["preview"], { type: "image/jpeg" });
    http.get.mockResolvedValueOnce({ data: original }).mockResolvedValueOnce({ data: preview });

    await expect(dataIngestionService.getRunAssetBlob("run-1")).resolves.toBe(original);
    await expect(dataIngestionService.getRunAssetPreview("run-1")).resolves.toBe(preview);
    http.get.mockResolvedValueOnce({ data: preview });
    await expect(dataIngestionService.getRunAssetPreviewForSpace("marine", "run-1")).resolves.toBe(
      preview,
    );

    expect(http.get).toHaveBeenNthCalledWith(1, "/data-ingestion/runs/run-1/asset", {
      headers: { "x-data-ingestion-space": "default" },
      responseType: "blob",
    });
    expect(http.get).toHaveBeenNthCalledWith(2, "/data-ingestion/runs/run-1/asset/preview", {
      headers: { "x-data-ingestion-space": "default" },
      responseType: "blob",
    });
    expect(http.get).toHaveBeenNthCalledWith(3, "/data-ingestion/runs/run-1/asset/preview", {
      headers: { "x-data-ingestion-space": "marine" },
      responseType: "blob",
    });
  });

  it("lists records with an explicit data space header", async () => {
    await dataIngestionService.listRecordsForSpace("marine", "dataset-1", {
      page: 2,
      pageSize: 20,
      query: "pump",
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/dataset-1/records", {
      headers: { "x-data-ingestion-space": "marine" },
      params: {
        page: 2,
        page_size: 20,
        q: "pump",
      },
    });
  });

  it("lists records from one ingestion run", async () => {
    await dataIngestionService.listRecordsForSpace("default", "dataset-1", {
      page: 1,
      pageSize: 20,
      runId: "run-1",
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/datasets/dataset-1/records", {
      headers: { "x-data-ingestion-space": "default" },
      params: {
        page: 1,
        page_size: 20,
        q: undefined,
        run_id: "run-1",
      },
    });
  });

  it("does not expose user pipeline management APIs", () => {
    expect(dataIngestionService).not.toHaveProperty("createPipeline");
    expect(dataIngestionService).not.toHaveProperty("updatePipeline");
    expect(dataIngestionService).not.toHaveProperty("deletePipeline");
    expect(dataIngestionService).not.toHaveProperty("runUserPipeline");
    expect(dataIngestionService).not.toHaveProperty("listPipelineExecutions");
    expect(dataIngestionService).not.toHaveProperty("deletePipelineExecution");
  });

  it("submits version-managed record updates and deletions", async () => {
    const updatePayload = {
      updates: [
        {
          record_id: "record-1",
          payload: { name: "updated" },
        },
      ],
      expected_current_run_id: "run-1",
      reason: "修正数据",
      confirm: true,
    };
    await dataIngestionService.updateTableRecordsForSpace(
      "marine",
      "dataset-1",
      "table-1",
      updatePayload,
    );
    expect(http.post).toHaveBeenCalledWith(
      "/data-ingestion/datasets/dataset-1/tables/table-1/records/update",
      updatePayload,
      { headers: { "x-data-ingestion-space": "marine" } },
    );

    const deletePayload = {
      record_ids: ["record-1"],
      expected_current_run_id: "run-1",
      reason: "删除错误数据",
      confirm: true,
      permanent: true,
    };
    await dataIngestionService.deleteTableRecordsForSpace(
      "marine",
      "dataset-1",
      "table-1",
      deletePayload,
    );
    expect(http.post).toHaveBeenCalledWith(
      "/data-ingestion/datasets/dataset-1/tables/table-1/records/delete",
      deletePayload,
      { headers: { "x-data-ingestion-space": "marine" } },
    );
  });

  it("sends explicit field contracts and previews replacements", async () => {
    const contractPayload = {
      updates: [
        {
          record_id: "record-1",
          stable_record_id: "stable-1",
          payload: { id: "1", title: "updated" },
        },
      ],
      expected_current_run_id: "run-1",
      reason: "修改字段契约",
      confirm: true,
      replace_editable_payload: true,
      action: "replace" as const,
      field_schema: [
        { name: "id", data_type: "string", nullable: false, primary_key: true },
        { name: "title", data_type: "string", nullable: true, primary_key: false },
      ],
      field_mappings: { name: "title" },
    };
    await dataIngestionService.updateTableRecordsForSpace(
      "marine",
      "dataset-1",
      "table-1",
      contractPayload,
    );
    expect(http.post).toHaveBeenCalledWith(
      "/data-ingestion/datasets/dataset-1/tables/table-1/records/update",
      contractPayload,
      { headers: { "x-data-ingestion-space": "marine" } },
    );

    const file = new File(["id,name\n1,alpha"], "orders.csv", { type: "text/csv" });
    await dataIngestionService.previewDatasetTableFileReplacementForSpace(
      "marine",
      "dataset-1",
      "table-1",
      { file, sheet_name: "Orders" },
    );
    expect(http.post).toHaveBeenCalledWith(
      "/data-ingestion/datasets/dataset-1/tables/table-1/replace-file/preview",
      expect.any(FormData),
      { headers: { "x-data-ingestion-space": "marine" } },
    );
  });

  it("passes versioned and permanent delete options", async () => {
    await dataIngestionService.deleteDataset("dataset-1", {
      reason: "删除数据集",
      permanent: false,
      confirm: true,
    });
    expect(http.delete).toHaveBeenCalledWith("/data-ingestion/datasets/dataset-1", {
      headers: { "x-data-ingestion-space": "default" },
      params: {
        permanent: false,
        reason: "删除数据集",
        confirm: true,
      },
    });

    await dataIngestionService.deleteDatasetTable("dataset-1", "table-1", {
      reason: "彻底删除表",
      expected_current_run_id: "run-1",
      permanent: true,
      confirm: true,
    });
    expect(http.delete).toHaveBeenCalledWith("/data-ingestion/datasets/dataset-1/tables/table-1", {
      headers: { "x-data-ingestion-space": "default" },
      params: {
        reason: "彻底删除表",
        expected_current_run_id: "run-1",
        permanent: true,
        confirm: true,
      },
    });
  });

  it("reads the Agent status from the platform model integration", async () => {
    await dataIngestionService.getAgentStatus();

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/agent/status", {
      headers: { "x-data-ingestion-space": "default" },
    });
  });

  it("routes scoped requests to the selected data space", async () => {
    setDataIngestionSpace("marine");

    await dataIngestionService.getAgentStatus();

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/agent/status", {
      headers: { "x-data-ingestion-space": "marine" },
    });
  });

  it("rejects scoped requests when no data space is selected", () => {
    clearDataIngestionSpace();

    expect(() => dataIngestionService.overview()).toThrow("请选择数据空间");
    expect(http.get).not.toHaveBeenCalled();
  });
});
