/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { groupEntityMentions } from "@/modules/report-graph/scenes/entity-mentions";
import type {
  EntityMentionView,
  EvidenceView,
} from "@/modules/report-graph/types/report-graph";

function evidence(id: string, reportId: string): EvidenceView {
  return {
    id,
    report_id: reportId,
    chunk_id: "chunk",
    page_number: 1,
    paragraph_number: 1,
    char_start: 0,
    char_end: 4,
    quote: "原文证据",
    extraction_model: "model",
    extraction_version: "v1",
    prompt_version: "v1",
    lexicon_version: "v1",
    ontology_version: "v1",
  };
}

function mention(
  id: string,
  reportId: string,
  status: string,
): EntityMentionView {
  return {
    id,
    surface_form: "东岸演练保障队",
    candidate_types: ["Organization"],
    normalized_form: "东岸演练保障队",
    attributes: {},
    entity_id: "entity-1",
    entity_name: "东岸演练保障队",
    alignment_method: "canonical_exact",
    alignment_confidence: 1,
    confidence: 0.9,
    status,
    report_id: reportId,
    report_title: "报文 04",
    evidence: evidence(`evidence-${id}`, reportId),
  };
}

describe("groupEntityMentions", () => {
  it("groups repeated mentions from one report and keeps each evidence entry", () => {
    const groups = groupEntityMentions([
      mention("1", "report-1", "approved"),
      mention("2", "report-1", "approved"),
      mention("3", "report-2", "review"),
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({
      reportId: "report-1",
      mentionCount: 2,
      status: "approved",
    });
    expect(groups[0].evidence.map((item) => item.id)).toEqual([
      "evidence-1",
      "evidence-2",
    ]);
    expect(groups[1]).toMatchObject({
      reportId: "report-2",
      mentionCount: 1,
      status: "review",
    });
  });
});
