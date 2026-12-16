/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  MARITIME_TIMELINE_SCHEMA_VERSION,
  normalizeMaritimeTimelineDataset,
  type MaritimeTimelineDatasetInput,
} from "./maritime-timeline-dataset";

const input: MaritimeTimelineDatasetInput = {
  missingFrameMode: "carry-forward",
  schemaVersion: MARITIME_TIMELINE_SCHEMA_VERSION,
  frames: [
    {
      annotation_height: 1760,
      annotation_width: 1852,
      frame_id: "frame-01",
      image_height: 1760,
      image_width: 2572,
      observed_at: "2026-06-01T10:00:00+08:00",
    },
    {
      annotation_height: 1760,
      annotation_width: 1852,
      frame_id: "frame-02",
      image_height: 1760,
      image_width: 2572,
      observed_at: "2026-06-02T10:00:00+08:00",
    },
  ],
  ships: [
    {
      hull_number: "D-203",
      instance_id: "ship-D203",
      name: "D-203",
      ship_type: "驱逐舰",
    },
  ],
  ports: [{ facility_id: "port-A", facility_name: "军港 A" }],
  locations: [
    {
      facility_id: "port-A",
      location_id: "dock-1",
      location_name: "南部主码头",
    },
  ],
  events: [
    {
      activity: "靠泊补给",
      confidence: 0.93,
      event_id: "event-1",
      event_name: "初始进入南部主码头",
      event_type: "初始部署",
      evidence_bbox_json: "[100, 200, 30, 20]",
      from_location_id: "",
      frame_id: "frame-01",
      image_file: "annotated/frame1.jpg",
      location_id: "dock-1",
      occurred_at: "2026-06-01T10:00:00+08:00",
      ship_id: "ship-D203",
    },
  ],
};

describe("maritime timeline dataset normalization", () => {
  it("enriches frame dimensions and computes carried-forward validity", () => {
    const result = normalizeMaritimeTimelineDataset(input);

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.summary).toMatchObject({
      eventCount: 1,
      frameCount: 2,
      locationCount: 1,
      portCount: 1,
      shipCount: 1,
    });
    expect(result.tables.events[0]).toMatchObject({
      annotation_height: 1760,
      annotation_width: 1852,
      image_height: 1760,
      image_width: 2572,
      valid_from: "2026-06-01T02:00:00.000Z",
      valid_to: "2026-06-03T02:00:00.000Z",
    });
  });

  it("reports broken references and out-of-canvas bbox coordinates", () => {
    const broken = structuredClone(input);
    broken.ships[0].name = "";
    broken.locations[0].facility_id = "missing-port";
    broken.events[0].ship_id = "missing-ship";
    broken.events[0].location_id = "missing-location";
    broken.events[0].evidence_bbox_json = "[1800, 1700, 100, 100]";

    const result = normalizeMaritimeTimelineDataset(broken);

    expect(result.ok).toBe(false);
    expect(result.errors.map((item) => item.code)).toEqual(
      expect.arrayContaining([
        "MISSING_NAME",
        "BAD_PORT_REF",
        "BAD_SHIP_REF",
        "BAD_LOCATION_REF",
        "BBOX_OUT_OF_BOUNDS",
      ]),
    );
  });

  it("stops an observation at the next frame when missing frames mean unknown", () => {
    const result = normalizeMaritimeTimelineDataset({
      ...input,
      missingFrameMode: "unknown",
    });

    expect(result.ok).toBe(true);
    expect(result.tables.events[0]?.valid_to).toBe("2026-06-02T02:00:00.000Z");
  });
});
