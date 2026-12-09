/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { buildEntityAttributeRows } from "@/modules/report-graph/scenes/entity-attributes";
import type { EvidenceView } from "@/modules/report-graph/types/report-graph";

const evidence: EvidenceView = {
  id: "evidence-1",
  report_id: "report-1",
  chunk_id: "chunk-1",
  page_number: 1,
  paragraph_number: 1,
  char_start: 10,
  char_end: 24,
  quote: "东岸演练保障队（虚构）",
  extraction_model: "model",
  extraction_version: "v1",
  prompt_version: "v1",
  lexicon_version: "v1",
  ontology_version: "v1",
};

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
        evidenceId: "",
        range: "",
      },
      {
        key: "time_reference:0",
        name: "time_reference",
        value: "12月4日18:20",
        evidence: "12月4日18:20前后",
        evidenceId: "",
        range: "20-35",
      },
      {
        key: "speed:0",
        name: "speed",
        value: "18节",
        evidence: "航速18节",
        evidenceId: "",
        range: "40-45",
      },
    ]);
  });

  it("links model-added entity attributes to their source evidence", () => {
    expect(
      buildEntityAttributeRows(
        {
          fictional: true,
          note: "虚构保障队",
        },
        {
          fictional: [evidence],
          note: [evidence],
        },
      ),
    ).toEqual([
      {
        key: "fictional",
        name: "fictional",
        value: "true",
        evidence: "东岸演练保障队（虚构）",
        evidenceId: "evidence-1",
        range: "10-24",
      },
      {
        key: "note",
        name: "note",
        value: "虚构保障队",
        evidence: "东岸演练保障队（虚构）",
        evidenceId: "evidence-1",
        range: "10-24",
      },
    ]);
  });
});
