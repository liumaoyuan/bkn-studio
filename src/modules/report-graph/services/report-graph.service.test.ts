/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("@/framework/request/http", () => ({
  http: mocks,
}));

import {
  REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT,
  reportGraphService,
} from "@/modules/report-graph/services/report-graph.service";

describe("report graph service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    reportGraphService.setActiveGraph("");
    mocks.get.mockResolvedValue({ data: { entries: [], total: 0 } });
    mocks.post.mockResolvedValue({ data: {} });
    mocks.put.mockResolvedValue({ data: {} });
    mocks.delete.mockResolvedValue({ data: undefined });
  });

  it("scopes report graph calls to the active data space", async () => {
    reportGraphService.setActiveSpace("space-a");
    await reportGraphService.listReports({ page: 2, pageSize: 10, q: "东海" });

    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/reports", {
      headers: { "x-data-ingestion-space": "space-a" },
      params: {
        page: 2,
        page_size: 10,
        q: "东海",
        status: undefined,
      },
    });
  });

  it("scopes direct knowledge-network sampling without changing active graph state", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");

    await reportGraphService.listEntitiesForGraph("space-b", "graph-b", {
      page: 1,
      pageSize: 2,
      q: "舰艇",
    });
    expect(mocks.get).toHaveBeenLastCalledWith("/data-ingestion/report-graph/entities", {
      headers: {
        "x-data-ingestion-graph": "graph-b",
        "x-data-ingestion-space": "space-b",
      },
      params: {
        entity_type: undefined,
        exclude_aligned: undefined,
        page: 1,
        page_size: 2,
        q: "舰艇",
        report_id: undefined,
        status: undefined,
      },
    });

    await reportGraphService.listReports({ page: 1, pageSize: 10 });
    expect(mocks.get).toHaveBeenLastCalledWith("/data-ingestion/report-graph/reports", {
      headers: {
        "x-data-ingestion-graph": "graph-a",
        "x-data-ingestion-space": "space-a",
      },
      params: {
        page: 1,
        page_size: 10,
        q: undefined,
        status: undefined,
      },
    });
  });

  it("deletes a report through the scoped report endpoint", async () => {
    reportGraphService.setActiveSpace("space-a");
    mocks.delete.mockResolvedValueOnce({
      data: {
        deleted_report_id: "report-1",
        deleted_entity_ids: [],
        deleted_assertion_ids: [],
        retained_assertion_ids: [],
        deleted_event_ids: [],
        deleted_evidence_ids: [],
        deleted_chunk_ids: [],
        projection_deletes: 3,
        storage_errors: [],
      },
    });

    const result = await reportGraphService.deleteReport("report-1");

    expect(mocks.delete).toHaveBeenCalledWith("/data-ingestion/report-graph/reports/report-1", {
      headers: { "x-data-ingestion-space": "space-a" },
    });
    expect(result.projection_deletes).toBe(3);
  });

  it("uploads report metadata and the source file as multipart data", async () => {
    reportGraphService.setActiveSpace("space-a");
    const file = new File(["2026年12月3日，东海舰队驻泊宁波基地。"], "report.txt", {
      type: "text/plain",
    });
    await reportGraphService.ingestReport({
      file,
      title: "情况通报",
      issuer: "东海舰队",
      issuedAt: "2026-12-04T01:00:00.000Z",
      ruleProfileId: "rule-explicit",
    });

    const [path, body, config] = mocks.post.mock.calls[0] as [
      string,
      FormData,
      { headers: Record<string, string> },
    ];
    expect(path).toBe("/data-ingestion/report-graph/reports");
    expect(body.get("file")).toBe(file);
    expect(body.get("title")).toBe("情况通报");
    expect(body.get("issuer")).toBe("东海舰队");
    expect(body.get("issued_at")).toBe("2026-12-04T01:00:00.000Z");
    expect(body.get("extraction_mode")).toBe("auto");
    expect(body.get("rule_profile_id")).toBe("rule-explicit");
    expect(body.get("model_version")).toBe("rules-report-extractor-v7");
    expect(config.headers["x-data-ingestion-space"]).toBe("space-a");
  });

  it("loads, uploads and deletes user extraction rules without auto-applying them", async () => {
    reportGraphService.setActiveSpace("space-a");
    const file = new File(["# 用户规则\n优先提取 MMSI。"], "rules.md", {
      type: "text/markdown",
    });

    await reportGraphService.getRules();
    await reportGraphService.getRules("agent");
    await reportGraphService.getRuleTemplate("yaml");
    await reportGraphService.getRuleTemplate("md", "agent");
    await reportGraphService.uploadRule(file, "舰船规则", {
      ruleMode: "agent",
      targetCategory: "annotated_image",
    });
    const tableRuleFile = new File(["schema_version: '1'"], "table.yaml", {
      type: "application/yaml",
    });
    await reportGraphService.uploadRule(tableRuleFile, "表格规则", {
      ruleMode: "no_agent",
      tableType: "spreadsheet_table",
      headerFingerprint: "header-fingerprint",
    });
    await reportGraphService.deleteRule("rule-1");

    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/rules", {
      headers: { "x-data-ingestion-space": "space-a" },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/rules", {
      params: { mode: "agent" },
      headers: { "x-data-ingestion-space": "space-a" },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/rules/template", {
      params: { rule_format: "yaml" },
      headers: { "x-data-ingestion-space": "space-a" },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/rules/template", {
      params: { rule_format: "md", mode: "agent" },
      headers: { "x-data-ingestion-space": "space-a" },
    });
    const [, body, config] = mocks.post.mock.calls[0] as [
      string,
      FormData,
      { headers: Record<string, string> },
    ];
    expect(body.get("file")).toBe(file);
    expect(body.get("name")).toBe("舰船规则");
    expect(body.get("rule_mode")).toBe("agent");
    expect(body.get("target_category")).toBe("annotated_image");
    expect(body.has("activate")).toBe(false);
    expect(config.headers["x-data-ingestion-space"]).toBe("space-a");
    const [, tableBody] = mocks.post.mock.calls[1] as [string, FormData];
    expect(tableBody.get("rule_mode")).toBe("no_agent");
    expect(tableBody.get("table_type")).toBe("spreadsheet_table");
    expect(tableBody.get("header_fingerprint")).toBe("header-fingerprint");
    expect(mocks.delete).toHaveBeenCalledWith("/data-ingestion/report-graph/rules/rule-1", {
      headers: { "x-data-ingestion-space": "space-a" },
    });
  });

  it("loads evidence and submits review decisions through dedicated endpoints", async () => {
    reportGraphService.setActiveSpace("space-a");
    await reportGraphService.getEvidence("evidence-1");
    await reportGraphService.review({
      targetType: "assertion",
      targetId: "assertion-1",
      decision: "publish",
      reason: "evidence confirmed",
    });

    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/evidence/evidence-1", {
      headers: { "x-data-ingestion-space": "space-a" },
    });
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/reviews",
      {
        target_type: "assertion",
        target_id: "assertion-1",
        decision: "publish",
        reason: "evidence confirmed",
        correction: {},
      },
      { headers: { "x-data-ingestion-space": "space-a" } },
    );
  });

  it("submits mixed review selections through the batch endpoint", async () => {
    reportGraphService.setActiveSpace("space-a");
    await reportGraphService.batchReview({
      items: [
        { targetType: "entity", targetId: "entity-1" },
        { targetType: "assertion", targetId: "assertion-1" },
        {
          targetType: "entity_alignment",
          targetId: "entity-2",
          candidateId: "entity-3",
        },
      ],
      decision: "approve",
      reason: "reviewed together",
    });

    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/reviews/batch",
      {
        items: [
          {
            target_type: "entity",
            target_id: "entity-1",
            candidate_id: "",
          },
          {
            target_type: "assertion",
            target_id: "assertion-1",
            candidate_id: "",
          },
          {
            target_type: "entity_alignment",
            target_id: "entity-2",
            candidate_id: "entity-3",
          },
        ],
        decision: "approve",
        reason: "reviewed together",
      },
      { headers: { "x-data-ingestion-space": "space-a" } },
    );
  });

  it("splits large review batches into bounded requests", async () => {
    reportGraphService.setActiveSpace("space-a");
    mocks.post.mockImplementation(
      (
        _path: string,
        body: {
          items: Array<Record<string, string>>;
        },
      ) =>
        Promise.resolve({
          data: {
            processed: body.items.length,
            failed: 0,
            errors: [],
            results: [],
            sync: {
              processed: 0,
              succeeded: 0,
              skipped: 0,
              failed: 0,
              dead_lettered: 0,
            },
            saved: true,
          },
        }),
    );

    const result = await reportGraphService.batchReview({
      items: Array.from({ length: 501 }, (_, index) => ({
        targetType: "event" as const,
        targetId: `event-${index}`,
      })),
      decision: "approve",
      reason: "large batch",
    });

    expect(mocks.post).toHaveBeenCalledTimes(2);
    expect((mocks.post.mock.calls[0]?.[1] as { items: unknown[] }).items).toHaveLength(500);
    expect((mocks.post.mock.calls[1]?.[1] as { items: unknown[] }).items).toHaveLength(1);
    expect(result.processed).toBe(501);
  });

  it("scopes graph requests to the selected graph library", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");
    await reportGraphService.listReports({ page: 1 });
    await reportGraphService.getGraphOverview({
      maxNodes: 120,
      mode: "canonical",
      includeUnreviewed: true,
      relationTypes: ["located_at"],
    });
    await reportGraphService.getSubgraph("entity-1", {
      hops: 3,
      maxNodes: 75,
      mode: "evidence",
      includeUnreviewed: true,
      relationTypes: ["located_at"],
    });
    await reportGraphService.listGraphCollections();
    await reportGraphService.createGraphCollection({
      name: "Maritime",
      description: "Maritime reports",
    });

    const graphHeaders = {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
    };
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/reports", {
      ...graphHeaders,
      params: {
        page: 1,
        page_size: 20,
        q: undefined,
        status: undefined,
      },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/graph-overview", {
      ...graphHeaders,
      params: {
        page: 1,
        page_size: 100,
        max_nodes: 120,
        mode: "canonical",
        evidence_depth: "summary",
        include_unreviewed: true,
        relation_types: "located_at",
        at: undefined,
        start_at: undefined,
        end_at: undefined,
        as_of_system_time: undefined,
        include_history: undefined,
        include_superseded: undefined,
      },
    });
    expect(mocks.get).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/entities/entity-1/subgraph",
      {
        ...graphHeaders,
        params: {
          hops: 3,
          max_nodes: 75,
          page: 1,
          page_size: 100,
          mode: "evidence",
          evidence_depth: "summary",
          include_unreviewed: true,
          relation_types: "located_at",
          at: undefined,
          start_at: undefined,
          end_at: undefined,
          as_of_system_time: undefined,
          include_history: undefined,
          include_superseded: undefined,
        },
      },
    );
    expect(mocks.get).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/graph-collections",
      graphHeaders,
    );
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/graph-collections",
      {
        name: "Maritime",
        description: "Maritime reports",
      },
      graphHeaders,
    );
  });

  it("notifies every visible workspace when a graph library is created", async () => {
    reportGraphService.setActiveSpace("space-a");
    const listener = vi.fn();
    window.addEventListener(REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT, listener);

    await reportGraphService.createGraphCollection({
      name: "Maritime",
      description: "Maritime reports",
    });

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT, listener);
  });

  it("can exclude context event nodes from the canonical overview request", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");
    await reportGraphService.getGraphOverview({
      mode: "canonical",
      includeEvents: false,
    });

    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/graph-overview", {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
      params: expect.objectContaining({
        include_events: false,
      }) as Record<string, unknown>,
    });
  });

  it("passes shared temporal context to graph and timeline queries", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");
    await reportGraphService.getGraphOverview({
      at: "2026-11-02T12:00:00.000Z",
      asOfSystemTime: "2026-11-05T12:00:00.000Z",
      includeHistory: true,
      includeSuperseded: true,
    });
    await reportGraphService.timeline({
      startAt: "2026-11-01T00:00:00.000Z",
      endAt: "2026-11-05T00:00:00.000Z",
      includeHistory: true,
      page: 2,
      pageSize: 100,
      maxItems: 100,
    });

    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/graph-overview", {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
      params: expect.objectContaining({
        at: "2026-11-02T12:00:00.000Z",
        as_of_system_time: "2026-11-05T12:00:00.000Z",
        include_history: true,
        include_superseded: true,
      }) as Record<string, unknown>,
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/timeline", {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
      params: expect.objectContaining({
        start_at: "2026-11-01T00:00:00.000Z",
        end_at: "2026-11-05T00:00:00.000Z",
        include_history: true,
        page: 2,
        page_size: 100,
        limit: 100,
      }) as Record<string, unknown>,
    });
  });

  it("reads revision chains and replaces event identity through the backend APIs", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");
    await reportGraphService.getAssertionRevisions("assertion-1", {
      page: 2,
      pageSize: 20,
    });
    await reportGraphService.getEventRevisions("event-1", {
      page: 3,
      pageSize: 10,
    });
    await reportGraphService.replaceEvent({
      eventId: "event-1",
      replacementEventId: "event-2",
      reason: "原事件身份不成立",
      evidenceIds: ["evidence-1"],
    });

    const headers = {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
    };
    expect(mocks.get).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/assertions/assertion-1/revisions",
      {
        ...headers,
        params: { page: 2, page_size: 20, include_snapshots: true },
      },
    );
    expect(mocks.get).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/events/event-1/revisions",
      {
        ...headers,
        params: { page: 3, page_size: 10, include_snapshots: true },
      },
    );
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/events/event-1/replace",
      {
        replacement_event_id: "event-2",
        reason: "原事件身份不成立",
        evidence_ids: ["evidence-1"],
      },
      headers,
    );
  });

  it("finds an exact historical revision across server pages and requests cooperative cancellation", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");
    mocks.get
      .mockResolvedValueOnce({
        data: {
          target_type: "assertion",
          target_id: "assertion-1",
          revisions: [],
          total: 201,
          page: 1,
          page_size: 200,
          next_cursor: "next",
        },
      })
      .mockResolvedValueOnce({
        data: {
          target_type: "assertion",
          target_id: "assertion-1",
          revisions: [{ id: "revision-201", revision_no: 201 }],
          total: 201,
          page: 2,
          page_size: 200,
          next_cursor: null,
        },
      });

    const revision = await reportGraphService.getFactRevision(
      "assertion",
      "assertion-1",
      "revision-201",
    );
    expect(revision).toMatchObject({ id: "revision-201" });
    expect(mocks.get).toHaveBeenNthCalledWith(
      2,
      "/data-ingestion/report-graph/assertions/assertion-1/revisions",
      {
        headers: {
          "x-data-ingestion-space": "space-a",
          "x-data-ingestion-graph": "graph-a",
        },
        params: { page: 2, page_size: 200, include_snapshots: true },
      },
    );

    await reportGraphService.cancelRun("run-1", "user request");
    expect(mocks.post).toHaveBeenLastCalledWith(
      "/data-ingestion/report-graph/runs/run-1/cancel",
      { reason: "user request" },
      {
        headers: {
          "x-data-ingestion-space": "space-a",
          "x-data-ingestion-graph": "graph-a",
        },
      },
    );
  });

  it("searches replacement event candidates with server pagination", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");
    await reportGraphService.listEvents({
      q: "演习",
      page: 3,
      pageSize: 20,
    });

    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/events", {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
      params: {
        page: 3,
        page_size: 20,
        q: "演习",
        status: undefined,
        at: undefined,
        start_at: undefined,
        end_at: undefined,
        as_of_system_time: undefined,
        include_history: undefined,
        include_superseded: undefined,
      },
    });
  });

  it("defaults graph results to published-only and uses server pagination", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");
    await reportGraphService.getGraphOverview({});
    await reportGraphService.listEntityAlignments({ page: 2, pageSize: 10 });
    await reportGraphService.listEventAlignments({ page: 3, pageSize: 10 });
    await reportGraphService.listTerms({ page: 2, pageSize: 10 });
    await reportGraphService.listHardCases({ page: 2, pageSize: 10 });
    await reportGraphService.listDeadLetters({ page: 2, pageSize: 10 });
    await reportGraphService.getReportChunks("report-1", { page: 2, pageSize: 10 });
    await reportGraphService.getReportMentions("report-1", { page: 2, pageSize: 10 });
    await reportGraphService.getReportAssertions("report-1", {
      page: 2,
      pageSize: 10,
    });
    await reportGraphService.getReportEvents("report-1", { page: 2, pageSize: 10 });

    const config = {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
    };
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/graph-overview", {
      ...config,
      params: {
        page: 1,
        page_size: 100,
        max_nodes: undefined,
        mode: "canonical",
        evidence_depth: "summary",
        include_unreviewed: false,
        relation_types: undefined,
        at: undefined,
        start_at: undefined,
        end_at: undefined,
        as_of_system_time: undefined,
        include_history: undefined,
        include_superseded: undefined,
      },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/entity-alignments", {
      ...config,
      params: { page: 2, page_size: 10 },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/event-alignments", {
      ...config,
      params: { page: 3, page_size: 10 },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/terms", {
      ...config,
      params: { q: undefined, page: 2, page_size: 10 },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/hard-cases", {
      ...config,
      params: { status: undefined, page: 2, page_size: 10 },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/reports/report-1/chunks", {
      ...config,
      params: { page: 2, page_size: 10 },
    });
    expect(mocks.get).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/reports/report-1/assertions",
      { ...config, params: { page: 2, page_size: 10, status: undefined } },
    );
  });

  it("submits alignment reviews and reads evidence source entries", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");
    await reportGraphService.reviewEntityAlignment({
      sourceEntityId: "entity-1",
      candidateEntityId: "entity-2",
      decision: "approve",
    });
    await reportGraphService.reviewEventAlignment({
      alignmentId: "alignment-1",
      decision: "reject",
    });
    await reportGraphService.getReportText("report-1");
    await reportGraphService.getReportText("report-1", {
      chunkStart: 50,
      charOffset: 120,
      chunkLimit: 20,
      maxChars: 200_000,
    });
    await reportGraphService.getReportSourceBlob("report-1");
    await reportGraphService.rollbackProjectionVersion("projection-1");

    const config = {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
    };
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/entity-alignments/review",
      {
        source_entity_id: "entity-1",
        candidate_entity_id: "entity-2",
        decision: "approve",
        reason: "",
      },
      config,
    );
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/event-alignments/review",
      {
        alignment_id: "alignment-1",
        decision: "reject",
        reason: "",
      },
      config,
    );
    expect(mocks.get).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/reports/report-1/text",
      config,
    );
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/reports/report-1/text", {
      ...config,
      params: {
        chunk_start: 50,
        char_offset: 120,
        chunk_limit: 20,
        max_chars: 200_000,
      },
    });
    expect(mocks.get).toHaveBeenCalledWith("/data-ingestion/report-graph/reports/report-1/source", {
      ...config,
      responseType: "blob",
    });
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/sync/projection-versions/projection-1/rollback",
      undefined,
      config,
    );
  });

  it("creates, edits and deletes manual entities and assertions", async () => {
    reportGraphService.setActiveSpace("space-a");
    reportGraphService.setActiveGraph("graph-a");

    await reportGraphService.createEntity({
      entityType: "Organization",
      canonicalName: "人工节点",
      attributes: { code: "M-1" },
      reason: "新增",
    });
    await reportGraphService.updateEntity("entity/1", {
      canonicalName: "修订节点",
      attributes: { code: "M-2" },
      reason: "修改",
    });
    await reportGraphService.deleteEntity("entity/1", "删除");
    await reportGraphService.createAssertion({
      subjectEntityId: "entity-1",
      predicate: "位于",
      objectEntityId: "entity-2",
      confidence: 0.9,
      reason: "新增关系",
    });
    await reportGraphService.updateAssertion("assertion/1", {
      predicate: "驻泊于",
      reason: "修改关系",
    });
    await reportGraphService.deleteAssertion("assertion/1", "删除关系");
    await reportGraphService.deleteAssertions(["assertion/1", "assertion/2"], "删除聚合连线");

    const config = {
      headers: {
        "x-data-ingestion-space": "space-a",
        "x-data-ingestion-graph": "graph-a",
      },
    };
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/entities",
      {
        entity_type: "Organization",
        canonical_name: "人工节点",
        attributes: { code: "M-1" },
        reason: "新增",
      },
      config,
    );
    expect(mocks.put).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/entities/entity%2F1",
      {
        entity_type: undefined,
        canonical_name: "修订节点",
        attributes: { code: "M-2" },
        reason: "修改",
      },
      config,
    );
    expect(mocks.delete).toHaveBeenCalledWith("/data-ingestion/report-graph/entities/entity%2F1", {
      ...config,
      params: { reason: "删除" },
    });
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/assertions",
      {
        subject_entity_id: "entity-1",
        predicate: "位于",
        object_entity_id: "entity-2",
        occurred_at: null,
        valid_from: null,
        valid_to: null,
        modality: "actual",
        source_stance: "unconfirmed",
        confidence: 0.9,
        reason: "新增关系",
      },
      config,
    );
    expect(mocks.put).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/assertions/assertion%2F1",
      expect.objectContaining({ predicate: "驻泊于", reason: "修改关系" }),
      config,
    );
    expect(mocks.delete).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/assertions/assertion%2F1",
      { ...config, params: { reason: "删除关系" } },
    );
    expect(mocks.post).toHaveBeenCalledWith(
      "/data-ingestion/report-graph/assertions/batch-delete",
      {
        assertion_ids: ["assertion/1", "assertion/2"],
        reason: "删除聚合连线",
      },
      config,
    );
  });
});
