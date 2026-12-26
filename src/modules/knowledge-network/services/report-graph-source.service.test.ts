/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listAssertionsForGraph: vi.fn(),
  listEntitiesForGraph: vi.fn(),
  listEventsForGraph: vi.fn(),
  listGraphCollectionsForSpace: vi.fn(),
}));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: mocks,
}));

import {
  buildReportGraphCopilotSamples,
  listReportGraphSourceRecords,
  listReportGraphSources,
} from "./report-graph-source.service";

describe("report graph knowledge-network source", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listGraphCollectionsForSpace.mockResolvedValue([]);
    mocks.listEntitiesForGraph.mockResolvedValue({
      entries: [],
      page: 1,
      page_size: 200,
      total: 0,
    });
    mocks.listAssertionsForGraph.mockResolvedValue({
      entries: [],
      page: 1,
      page_size: 200,
      total: 0,
    });
    mocks.listEventsForGraph.mockResolvedValue({
      entries: [],
      page: 1,
      page_size: 200,
      total: 0,
    });
  });

  it("uses an explicit space to list graph libraries and excludes deleted entries", async () => {
    mocks.listGraphCollectionsForSpace.mockResolvedValue([
      {
        id: "graph-old",
        name: "旧图谱",
        updated_at: "2026-12-20T10:00:00Z",
        created_at: "2026-12-20T09:00:00Z",
      },
      {
        id: "graph-deleted",
        name: "已删除",
        deleted_at: "2026-12-21T10:00:00Z",
        lifecycle_status: "deleted",
      },
      {
        id: "graph-new",
        name: "最新图谱",
        updated_at: "2026-12-22T10:00:00Z",
        created_at: "2026-12-22T09:00:00Z",
      },
    ]);

    const result = await listReportGraphSources("space-a");

    expect(mocks.listGraphCollectionsForSpace).toHaveBeenCalledWith("space-a");
    expect(result.map((item) => item.id)).toEqual(["graph-new", "graph-old"]);
  });

  it("maps canonical entities, assertions and events into mountable records", async () => {
    mocks.listEntitiesForGraph.mockResolvedValue({
      entries: [
        {
          id: "entity-1",
          graph_id: "graph-a",
          entity_type: "warship",
          canonical_name: "军舰甲",
          canonical_key: "hull-001",
          attributes: { hull_number: "001" },
          status: "approved",
          review_status: "approved",
          confidence: 0.9,
          source_report_count: 2,
          relation_count: 3,
          graph_sync_status: "synced",
          version: 1,
          updated_at: "2026-12-22T10:00:00Z",
        },
      ],
      page: 1,
      page_size: 20,
      total: 1,
    });

    const result = await listReportGraphSourceRecords("space-a", "graph-a", "entity", {
      query: "军舰",
    });

    expect(mocks.listEntitiesForGraph).toHaveBeenCalledWith("space-a", "graph-a", {
      page: 1,
      pageSize: 20,
      q: "军舰",
      status: "all",
    });
    expect(result.items[0]).toMatchObject({
      graphId: "graph-a",
      id: "entity-1",
      recordType: "entity",
      title: "军舰甲",
    });
    expect(result.items[0].payload).toMatchObject({
      canonical_key: "hull-001",
      entity_type: "warship",
      name: "军舰甲",
      record_type: "entity",
    });
  });

  it("builds one CSV sample per selected record type", async () => {
    mocks.listEntitiesForGraph.mockResolvedValue({
      entries: [
        {
          id: "entity-1",
          graph_id: "graph-a",
          entity_type: "warship",
          canonical_name: "军舰甲",
          canonical_key: "hull-001",
          attributes: { hull_number: "001" },
          status: "approved",
          review_status: "approved",
          confidence: 0.9,
          source_report_count: 1,
          relation_count: 1,
          graph_sync_status: "synced",
          version: 1,
          updated_at: "2026-12-22T10:00:00Z",
        },
      ],
      page: 1,
      page_size: 200,
      total: 1,
    });
    mocks.listEventsForGraph.mockResolvedValue({
      entries: [
        {
          id: "event-1",
          graph_id: "graph-a",
          event_type: "movement",
          title: "军舰甲离港",
          time_start: "2026-12-22T03:00:00Z",
          time_end: null,
          time_granularity: "exact",
          location_entity_id: "port-1",
          location_name: "军港甲",
          participants: [],
          attributes: {},
          status: "approved",
          confidence: 0.8,
          review_status: "approved",
          version: 1,
        },
      ],
      page: 1,
      page_size: 200,
      total: 1,
    });

    const samples = await buildReportGraphCopilotSamples(
      "space-a",
      {
        id: "graph-a",
        name: "台海态势",
        report_count: 2,
        updated_at: "2026-12-22T10:00:00Z",
      } as never,
      ["entity", "event"],
    );

    expect(samples.map((sample) => sample.fileName)).toEqual([
      "台海态势_entities.csv",
      "台海态势_events.csv",
    ]);
    expect(samples[0].columns).toContain("canonical_key");
    expect(samples[1].columns).toContain("location_name");
    expect(samples.every((sample) => sample.rows === 1)).toBe(true);
    expect(mocks.listEntitiesForGraph).toHaveBeenCalledWith("space-a", "graph-a", {
      page: 1,
      pageSize: 200,
      status: "all",
    });
    expect(mocks.listEventsForGraph).toHaveBeenCalledWith("space-a", "graph-a", {
      page: 1,
      pageSize: 200,
      status: "all",
    });
  });

  it("skips selected record types that have no rows", async () => {
    mocks.listEntitiesForGraph.mockResolvedValue({
      entries: [
        {
          id: "entity-1",
          graph_id: "graph-a",
          entity_type: "warship",
          canonical_name: "军舰甲",
          canonical_key: "hull-001",
          attributes: {},
          status: "review",
          review_status: "pending",
          confidence: 0.8,
          source_report_count: 1,
          relation_count: 0,
          graph_sync_status: "pending",
          version: 1,
          updated_at: "2026-12-22T10:00:00Z",
        },
      ],
      page: 1,
      page_size: 200,
      total: 1,
    });

    const samples = await buildReportGraphCopilotSamples(
      "space-a",
      {
        id: "graph-a",
        name: "台海态势",
        report_count: 1,
        updated_at: "2026-12-22T10:00:00Z",
      } as never,
      ["entity", "assertion", "event"],
    );

    expect(samples.map((sample) => sample.recordType)).toEqual(["entity"]);
  });
});
