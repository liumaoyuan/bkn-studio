/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it, vi } from "vitest";

import {
  collectAllPages,
  pairBatchReviewFailures,
  type ReviewSelectionItem,
} from "@/modules/report-graph/scenes/review-selection";
import type { PageResult } from "@/modules/report-graph/types/report-graph";

function page<T>(
  entries: T[],
  total: number,
  pageNumber: number,
): PageResult<T> {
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

    await expect(collectAllPages(loadPage)).resolves.toEqual([
      ...first,
      ...second,
    ]);
    expect(loadPage).toHaveBeenNthCalledWith(1, 1, 200);
    expect(loadPage).toHaveBeenNthCalledWith(2, 2, 200);
  });

  it("stops after a short page when the total is consistent", async () => {
    const loadPage = vi.fn().mockResolvedValue(page([1, 2, 3], 3, 1));

    await expect(collectAllPages(loadPage)).resolves.toEqual([1, 2, 3]);
    expect(loadPage).toHaveBeenCalledTimes(1);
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
