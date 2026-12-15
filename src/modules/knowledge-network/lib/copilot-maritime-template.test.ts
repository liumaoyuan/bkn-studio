/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  buildMaritimeTimelineTemplate,
  isMaritimeTimelineTemplate,
  MARITIME_TIMELINE_TEMPLATE_ID,
} from "./copilot-maritime-template";

describe("maritime timeline copilot template", () => {
  it("defines the timeline object and relation schema", () => {
    const template = buildMaritimeTimelineTemplate();

    expect(template.networkId).toBe(MARITIME_TIMELINE_TEMPLATE_ID);
    expect(template.objectTypes.map((item) => item.name)).toEqual([
      "舰艇",
      "军港",
      "港区区域",
      "活动快照",
    ]);
    expect(template.relations.map((item) => item.name)).toEqual(["属于军港", "观测舰艇", "发生于"]);

    const snapshot = template.objectTypes.find((item) => item.id === "navy_port_activity_snapshot");
    expect(snapshot?.properties.map((item) => item.name)).toEqual(
      expect.arrayContaining([
        "valid_from",
        "valid_to",
        "image_file",
        "annotation_width",
        "annotation_height",
        "evidence_bbox_json",
      ]),
    );
    expect(template.relations[1]?.mapping).toEqual([
      { sourceProperty: "ship_id", targetProperty: "instance_id" },
    ]);
  });

  it("recognizes copied template network ids", () => {
    expect(
      isMaritimeTimelineTemplate({
        ...buildMaritimeTimelineTemplate(),
        networkId: `${MARITIME_TIMELINE_TEMPLATE_ID}_abc12`,
      }),
    ).toBe(true);
  });
});
