/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { InstanceGraphEdge } from "./instance-graph.service";
import {
  evidenceBoxPercent,
  evidenceCenterPercent,
  evidenceImageUrl,
  extractInstanceEvidence,
} from "./instance-evidence";

const edge: InstanceGraphEdge = {
  id: "navy_port_ship_current_at:EVENT-D203-12:ship-D203->dock",
  name: "当前位于",
  relationTypeId: "navy_port_ship_current_at",
  source: "ship-D203",
  target: "dock",
  validFrom: "2026-06-12T02:00:00.000Z",
  properties: {
    activity: "出航准备",
    annotation_height: "1760",
    annotation_width: "1852",
    confidence: "0.91",
    event_id: "EVENT-D203-12",
    event_name: "出航准备",
    event_type: "状态变更",
    evidence_bbox_json: "[742.9, 1284.6, 88.1, 69.2]",
    frame_id: "frame-12",
    from_location_id: "",
    image_height: "1760",
    image_file: "annotated/port_A_20260612_1000.jpg",
    image_width: "2572",
    movement_state: "靠泊",
    location_id: "LOC-SOUTH_QUAY",
    observed_at: "2026-06-12T10:00:00+08:00",
    sub_location: "南部主码头",
  },
};

describe("instance evidence", () => {
  it("extracts event evidence and bbox from an event-derived relation", () => {
    const evidence = extractInstanceEvidence(edge);

    expect(evidence).toMatchObject({
      activity: "出航准备",
      annotationHeight: 1760,
      annotationWidth: 1852,
      bbox: { height: 69.2, width: 88.1, x: 742.9, y: 1284.6 },
      confidence: 0.91,
      eventName: "出航准备",
      eventType: "状态变更",
      frameId: "frame-12",
      fromLocationId: "",
      imageHeight: 1760,
      imageUrl: "/studio/_demo_data/annotated/port_A_20260612_1000.jpg",
      imageWidth: 2572,
      movementState: "靠泊",
      subLocation: "南部主码头",
      toLocationId: "LOC-SOUTH_QUAY",
    });
  });

  it("maps bbox coordinates to the 1852x1760 annotation canvas", () => {
    const bbox = { height: 176, width: 185.2, x: 370.4, y: 880 };

    expect(evidenceCenterPercent(bbox)).toEqual({ left: "25%", top: "55%" });
    expect(evidenceBoxPercent(bbox)).toEqual({
      height: "10%",
      left: "25%",
      top: "55%",
      width: "10%",
    });
  });

  it("uses frame-specific annotation dimensions when provided", () => {
    expect(
      evidenceCenterPercent(
        { height: 200, width: 200, x: 400, y: 300 },
        { height: 2000, width: 1000 },
      ),
    ).toEqual({ left: "50%", top: "20%" });
    expect(
      evidenceBoxPercent(
        { height: 200, width: 200, x: 400, y: 300 },
        { height: 2000, width: 1000 },
      ),
    ).toEqual({ height: "10%", left: "50%", top: "20%", width: "20%" });
  });

  it("keeps absolute image URLs and prefixes bundled demo images", () => {
    expect(evidenceImageUrl("annotated/a.jpg")).toBe("/studio/_demo_data/annotated/a.jpg");
    expect(evidenceImageUrl("/assets/a.jpg")).toBe("/assets/a.jpg");
    expect(evidenceImageUrl("https://example.com/a.jpg")).toBe("https://example.com/a.jpg");
  });
});
