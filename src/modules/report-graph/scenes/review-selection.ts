/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { PageResult } from "@/modules/report-graph/types/report-graph";

export type ReviewTargetType =
  | "entity"
  | "assertion"
  | "event"
  | "entity_alignment"
  | "event_alignment";

export type ReviewSelectionItem = {
  targetType: ReviewTargetType;
  targetId: string;
  candidateId?: string;
};

export type ReviewBatchError = {
  target_type: string;
  target_id: string;
  candidate_id?: string;
  error: string;
};

export type FailedReviewSelection = {
  item: ReviewSelectionItem;
  error: string;
};

export function reviewSelectionKey(
  targetType: ReviewTargetType,
  targetId: string,
) {
  return `${targetType}:${targetId}`;
}

export function pairBatchReviewFailures(
  items: ReviewSelectionItem[],
  errors: ReviewBatchError[],
): FailedReviewSelection[] {
  const failures: FailedReviewSelection[] = [];
  for (const failure of errors) {
    const item = items.find(
      (candidate) =>
        candidate.targetType === failure.target_type &&
        candidate.targetId === failure.target_id &&
        (!failure.candidate_id ||
          candidate.candidateId === failure.candidate_id),
    );
    if (item) {
      failures.push({ item, error: failure.error });
    }
  }
  return failures;
}

export async function collectAllPages<T>(
  loadPage: (page: number, pageSize: number) => Promise<PageResult<T>>,
): Promise<T[]> {
  const pageSize = 200;
  const entries: T[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const result = await loadPage(page, pageSize);
    entries.push(...result.entries);
    if (
      result.entries.length === 0 ||
      entries.length >= result.total ||
      result.entries.length < pageSize
    ) {
      break;
    }
  }
  return entries;
}
