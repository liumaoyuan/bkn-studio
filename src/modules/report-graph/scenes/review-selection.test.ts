/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it, vi } from "vitest";

import {
  collectAllPages,
  entityAlignmentBatchSelection,
  entityAlignmentReviewSelection,
  loadReviewPage,
  pairBatchReviewFailures,
  type ReviewSelectionItem,
} from "@/modules/report-graph/scenes/review-selection";
import type { EntityAlignmentView, PageResult } from "@/modules/report-graph/types/report-graph";

function page<T>(entries: T[], total: number, pageNumber: number): PageResult<T> {
  return {
    entries,
    total,
    page: pageNumber,
    page_size: 200,
    next_cursor: null,
  };
}

describe("collectAllPages", () => {
  it("collects every review item across multiple pages", async () => {
    const first = Array.from({ length: 200 }, (_, index) => index);
    const second = Array.from({ length: 50 }, (_, index) => index + 200);
    const loadPage = vi
      .fn()
      .mockResolvedValueOnce(page(first, 250, 1))
      .mockResolvedValueOnce(page(second, 250, 2));

    await expect(collectAllPages(loadPage)).resolves.toEqual([...first, ...second]);
    expect(loadPage).toHaveBeenNthCalledWith(1, 1, 200);
    expect(loadPage).toHaveBeenNthCalledWith(2, 2, 200);
  });

  it("stops after a short page when the total is consistent", async () => {
    const loadPage = vi.fn().mockResolvedValue(page([1, 2, 3], 3, 1));

    await expect(collectAllPages(loadPage)).resolves.toEqual([1, 2, 3]);
    expect(loadPage).toHaveBeenCalledTimes(1);
  });
});

describe("loadReviewPage", () => {
  it("falls back to the last valid page after reviewed rows leave a page empty", async () => {
    const loadPage = vi
      .fn()
      .mockResolvedValueOnce(page([], 21, 3))
      .mockResolvedValueOnce(page([21], 21, 2));

    await expect(loadReviewPage(loadPage, 3)).resolves.toEqual(page([21], 21, 2));
    expect(loadPage).toHaveBeenNthCalledWith(1, 3, 20);
    expect(loadPage).toHaveBeenNthCalledWith(2, 2, 20);
  });
});

describe("pairBatchReviewFailures", () => {
  it("keeps failed items retryable with their candidate id", () => {
    const items: ReviewSelectionItem[] = [
      { targetType: "entity", targetId: "entity-1" },
      {
        targetType: "entity_alignment",
        targetId: "entity-2",
        candidateId: "candidate-2",
      },
    ];

    expect(
      pairBatchReviewFailures(items, [
        {
          target_type: "entity_alignment",
          target_id: "entity-2",
          candidate_id: "candidate-2",
          error: "merge failed",
        },
      ]),
    ).toEqual([
      {
        item: items[1],
        error: "merge failed",
      },
    ]);
  });
});

describe("entityAlignmentReviewSelection", () => {
  function alignment(
    overrides: {
      sourceStatus?: string;
      decision?: string;
      selectedEntityId?: string | null;
    } = {},
  ): EntityAlignmentView {
    return {
      source_entity: {
        id: "entity-1",
        name: "东岸甲训练港",
        entity_type: "Facility",
        status: overrides.sourceStatus ?? "review",
        confidence: 0.8,
      },
      decision: {
        id: "decision-1",
        selected_entity_id:
          overrides.selectedEntityId === undefined ? "entity-2" : overrides.selectedEntityId,
        decision: overrides.decision ?? "review",
        confidence: 0.8,
        rationale: "review",
        review_status: "pending",
      },
      candidates: ["entity-1", "entity-2"].map((candidateId, index) => ({
        id: `candidate-${index + 1}`,
        candidate_entity_id: candidateId,
        candidate_name: candidateId === "entity-1" ? "东岸甲训练港" : "东岸乙锚地",
        candidate_type: "Facility",
        rank: index + 1,
        recall_source: "test",
        rule_score: 0,
        lexical_score: 0,
        bm25_score: 0,
        vector_score: 0,
        model_score: 0,
        total_score: candidateId === "entity-1" ? 1 : 0.8,
        evidence: {},
      })),
    };
  }

  it("selects only the reviewed non-self target", () => {
    expect(entityAlignmentReviewSelection(alignment())).toEqual({
      targetType: "entity_alignment",
      targetId: "entity-1",
      candidateId: "entity-2",
    });
  });

  it("falls back to entity review for low-confidence candidates", () => {
    expect(
      entityAlignmentReviewSelection(
        alignment({
          sourceStatus: "candidate",
          decision: "auto_merge",
          selectedEntityId: "entity-1",
        }),
      ),
    ).toEqual({ targetType: "entity", targetId: "entity-1" });
  });

  it("never selects a self-match", () => {
    expect(
      entityAlignmentReviewSelection(
        alignment({
          decision: "auto_merge",
          selectedEntityId: "entity-1",
        }),
      ),
    ).toEqual({ targetType: "entity", targetId: "entity-1" });
  });
});

describe("entityAlignmentBatchSelection", () => {
  it("selects the recommended non-self candidate for one group", () => {
    const alignment: EntityAlignmentView = {
      source_entity: {
        id: "entity-1",
        name: "东岸甲训练港",
        entity_type: "Facility",
        status: "review",
        confidence: 0.8,
      },
      decision: {
        id: "decision-1",
        selected_entity_id: "entity-3",
        decision: "review",
        confidence: 0.8,
        rationale: "review",
        review_status: "pending",
      },
      candidates: ["entity-1", "entity-2", "entity-3"].map((candidateId, index) => ({
        id: `candidate-${index + 1}`,
        candidate_entity_id: candidateId,
        candidate_name: candidateId,
        candidate_type: "Facility",
        rank: index + 1,
        recall_source: "test",
        rule_score: 0,
        lexical_score: 0,
        bm25_score: 0,
        vector_score: 0,
        model_score: 0,
        total_score: 1 - index * 0.1,
        evidence: {},
      })),
    };

    expect(entityAlignmentBatchSelection(alignment)).toEqual({
      targetType: "entity_alignment",
      targetId: "entity-1",
      candidateId: "entity-3",
    });
  });

  it("falls back to the highest ranked non-self candidate", () => {
    const alignment: EntityAlignmentView = {
      source_entity: {
        id: "entity-1",
        name: "东岸甲训练港",
        entity_type: "Facility",
        status: "review",
        confidence: 0.8,
      },
      decision: null,
      candidates: [
        {
          id: "self",
          candidate_entity_id: "entity-1",
          candidate_name: "东岸甲训练港",
          candidate_type: "Facility",
          rank: 1,
          recall_source: "test",
          rule_score: 0,
          lexical_score: 0,
          bm25_score: 0,
          vector_score: 0,
          model_score: 0,
          total_score: 1,
          evidence: {},
        },
        {
          id: "candidate-2",
          candidate_entity_id: "entity-2",
          candidate_name: "东岸乙锚地",
          candidate_type: "Facility",
          rank: 2,
          recall_source: "test",
          rule_score: 0,
          lexical_score: 0,
          bm25_score: 0,
          vector_score: 0,
          model_score: 0,
          total_score: 0.8,
          evidence: {},
        },
      ],
    };

    expect(entityAlignmentBatchSelection(alignment)).toEqual({
      targetType: "entity_alignment",
      targetId: "entity-1",
      candidateId: "entity-2",
    });
  });

  it("does not batch-select a candidate with hard identity conflicts", () => {
    const alignment: EntityAlignmentView = {
      source_entity: {
        id: "entity-1",
        name: "海锋一号",
        entity_type: "Equipment",
        status: "review",
        confidence: 0.9,
      },
      decision: null,
      candidates: [
        {
          id: "candidate-1",
          candidate_entity_id: "entity-2",
          candidate_name: "海锋一号",
          candidate_type: "Equipment",
          rank: 1,
          recall_source: "test",
          rule_score: 1,
          lexical_score: 1,
          bm25_score: 1,
          vector_score: 1,
          model_score: 1,
          total_score: 0.99,
          evidence: {
            policy: {
              version: "test",
              thresholds: { auto: 0.95, review: 0.72, min_margin: 0.08 },
              candidate_blockers: ["装备实例编号明确不同，禁止自动合并"],
              checks: [],
            },
          },
        },
      ],
    };

    expect(entityAlignmentBatchSelection(alignment)).toBeNull();
  });
});
