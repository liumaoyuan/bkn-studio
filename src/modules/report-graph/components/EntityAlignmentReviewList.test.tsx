/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        "reportGraph.review.entityAlignmentMergeInto": "合并到此实体",
        "reportGraph.review.entityAlignmentKeepSeparate": "都不合并，保留为独立实体",
      })[key] ?? key,
  }),
}));

import { EntityAlignmentReviewList } from "@/modules/report-graph/components/EntityAlignmentReviewList";
import type { EntityAlignmentView } from "@/modules/report-graph/types/report-graph";

const alignment: EntityAlignmentView = {
  source_entity: {
    id: "entity-1",
    name: "东岸甲训练港",
    entity_type: "Facility",
    status: "review",
    confidence: 0.8,
  },
  decision: null,
  candidates: ["entity-2", "entity-3"].map((candidateId, index) => ({
    id: `candidate-${index + 1}`,
    candidate_entity_id: candidateId,
    candidate_name: `候选实体 ${index + 1}`,
    candidate_type: "Facility",
    rank: index + 1,
    recall_source: "test",
    rule_score: 0,
    lexical_score: 0,
    bm25_score: 0,
    vector_score: 0,
    model_score: 0,
    total_score: 0.8 - index * 0.1,
    evidence: {},
  })),
};

describe("EntityAlignmentReviewList", () => {
  it("exposes one group-level reject action and per-candidate merge actions", () => {
    const onKeepSeparate = vi.fn();
    const onMerge = vi.fn();

    render(
      <EntityAlignmentReviewList
        entries={[alignment]}
        onKeepSeparate={onKeepSeparate}
        onMerge={onMerge}
        onOpenEntity={vi.fn()}
        submittingIds={new Set()}
      />,
    );

    expect(screen.getAllByRole("button", { name: "合并到此实体" })).toHaveLength(2);
    fireEvent.click(
      screen.getByRole("button", {
        name: "都不合并，保留为独立实体",
      }),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "合并到此实体" })[1]);

    expect(onKeepSeparate).toHaveBeenCalledWith(alignment);
    expect(onMerge).toHaveBeenCalledWith(alignment, "entity-3");
  });
});
