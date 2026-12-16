/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { normalizeMaritimeTimelineDataset } from "./maritime-timeline-dataset";

const { listRecords, runDataFileImport } = vi.hoisted(() => ({
  listRecords: vi.fn(),
  runDataFileImport: vi.fn(),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    listDataSpaces: vi.fn(),
    listRecords,
  },
  setDataIngestionSpace: vi.fn(),
}));

vi.mock("./data-import.service", () => ({
  runDataFileImport,
}));

import {
  groupMaritimeTimelineRecords,
  importNormalizedMaritimeTimelineDataset,
} from "./maritime-timeline-platform.service";

const record = (payload: Record<string, unknown>) => ({
  payload: payload as never,
});

describe("platform maritime timeline dataset grouping", () => {
  beforeEach(() => {
    runDataFileImport.mockReset();
    runDataFileImport.mockResolvedValue({
      failed: 0,
      issues: [],
      objects: [{ failed: 0, written: 1 }],
      ok: true,
    });
  });

  it("groups manifest, ships, ports, locations, frames and activities", () => {
    const grouped = groupMaritimeTimelineRecords([
      record({
        frames: [{ frame_id: "frame-01", observed_at: "2026-06-01T10:00:00+08:00" }],
        missing_frame_mode: "carry-forward",
        record_type: "manifest",
        schema_version: "maritime-timeline-v1",
      }),
      record({ instance_id: "ship-1", record_type: "ship" }),
      record({ facility_id: "port-1", record_type: "port" }),
      record({ facility_id: "port-1", location_id: "loc-1", record_type: "location" }),
      record({ event_id: "event-1", record_type: "event" }),
    ]);

    expect(grouped.manifest).toMatchObject({
      missing_frame_mode: "carry-forward",
      schema_version: "maritime-timeline-v1",
    });
    expect(grouped.tables.ships).toHaveLength(1);
    expect(grouped.tables.ports).toHaveLength(1);
    expect(grouped.tables.locations).toHaveLength(1);
    expect(grouped.tables.events).toHaveLength(1);
    expect(grouped.tables.frames).toHaveLength(1);
  });

  it("rejects records without a recognizable record type", () => {
    expect(() => groupMaritimeTimelineRecords([record({ ship_id: "ship-1" })])).toThrow(
      /record_type/,
    );
  });

  it("imports normalized tables through the four object-type mappings", async () => {
    const normalized = normalizeMaritimeTimelineDataset({
      frames: [
        {
          annotation_height: 1760,
          annotation_width: 1852,
          frame_id: "frame-01",
          image_height: 1760,
          image_width: 2572,
          observed_at: "2026-06-01T10:00:00+08:00",
        },
      ],
      missingFrameMode: "carry-forward",
      ships: [{ instance_id: "ship-1", name: "D-203", ship_type: "驱逐舰" }],
      ports: [{ facility_id: "port-1", facility_name: "军港 A" }],
      locations: [{ facility_id: "port-1", location_id: "loc-1", location_name: "主码头" }],
      events: [
        {
          activity: "出航准备",
          annotation_height: 1760,
          annotation_width: 1852,
          event_id: "event-1",
          event_name: "出航准备",
          event_type: "状态变更",
          evidence_bbox_json: "[10, 20, 30, 40]",
          from_location_id: "",
          frame_id: "frame-01",
          image_file: "annotated/frame1.jpg",
          location_id: "loc-1",
          occurred_at: "2026-06-01T10:00:00+08:00",
          ship_id: "ship-1",
        },
      ],
    });

    const result = await importNormalizedMaritimeTimelineDataset("navy_port_timeline", normalized);

    expect(result.tables.map((item) => item.filename)).toEqual([
      "ships.csv",
      "ports.csv",
      "locations.csv",
      "events.csv",
    ]);
    expect(runDataFileImport).toHaveBeenCalledTimes(4);
    expect(runDataFileImport.mock.calls[3]?.[0]).toMatchObject({
      mapping: {
        objects: [
          {
            objectTypeId: "navy_port_event",
            primaryKeyColumn: "event_id",
          },
        ],
      },
      networkId: "navy_port_timeline",
      options: { writeMode: "replace" },
    });
  });
});
