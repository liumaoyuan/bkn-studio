/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { buildEntityAttributeRows } from "@/modules/report-graph/scenes/entity-attributes";

describe("buildEntityAttributeRows", () => {
  it("flattens extracted attributes with evidence spans", () => {
    expect(
      buildEntityAttributeRows({
        mmsi: "999000101",
        extracted_attributes: {
          time_reference: [
            {
              value: "12月4日18:20",
              quote: "12月4日18:20前后",
              char_start: 20,
              char_end: 35,
            },
          ],
          speed: [{ value: "18节", quote: "航速18节", char_start: 40, char_end: 45 }],
        },
      }),
    ).toEqual([
      {
        key: "mmsi",
        name: "mmsi",
        value: "999000101",
        evidence: "",
        range: "",
      },
      {
        key: "time_reference:0",
        name: "time_reference",
        value: "12月4日18:20",
        evidence: "12月4日18:20前后",
        range: "20-35",
      },
      {
        key: "speed:0",
        name: "speed",
        value: "18节",
        evidence: "航速18节",
        range: "40-45",
      },
    ]);
  });
});
