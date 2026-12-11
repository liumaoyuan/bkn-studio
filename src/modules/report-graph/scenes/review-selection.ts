/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { EntityAlignmentView, PageResult } from "@/modules/report-graph/types/report-graph";

export type ReviewTargetType =
  "entity" | "assertion" | "event" | "entity_alignment" | "event_alignment";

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

export function reviewSelectionKey(targetType: ReviewTargetType, targetId: string) {
  return `${targetType}:${targetId}`;
}

export function entityAlignmentReviewSelection(item: EntityAlignmentView): ReviewSelectionItem {
  const sourceId = item.source_entity.id;
  const selectedId = item.decision?.selected_entity_id;
  const selectedCandidate = item.candidates.find(
    (candidate) =>
      candidate.candidate_entity_id === selectedId && candidate.candidate_entity_id !== sourceId,
  );
  if (
    item.source_entity.status === "review" &&
    item.decision?.decision === "review" &&
    selectedCandidate
  ) {
    return {
      targetType: "entity_alignment",
      targetId: sourceId,
      candidateId: selectedCandidate.candidate_entity_id,
    };
  }
  return {
    targetType: "entity",
    targetId: sourceId,
  };
}

export function entityAlignmentBatchSelection(
  item: EntityAlignmentView,
): ReviewSelectionItem | null {
  const candidates = item.candidates
    .filter((candidate) => candidate.candidate_entity_id !== item.source_entity.id)
    .sort((left, right) => left.rank - right.rank || right.total_score - left.total_score);
  const selectedEntityId = item.decision?.selected_entity_id;
  const preferred =
    candidates.find((candidate) => candidate.candidate_entity_id === selectedEntityId) ??
    candidates[0];
  if (!preferred) {
    return null;
  }
  const policy = preferred.evidence.policy;
  const blockers =
    policy?.candidate_blockers ??
    policy?.blockers ??
    policy?.checks
      ?.filter((check) => check.status === "conflict" || !check.passed)
      .map((check) => check.message ?? check.label) ??
    [];
  if (blockers.length > 0) {
    return null;
  }
  return {
    targetType: "entity_alignment",
    targetId: item.source_entity.id,
    candidateId: preferred.candidate_entity_id,
  };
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
        (!failure.candidate_id || candidate.candidateId === failure.candidate_id),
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

export async function loadReviewPage<T>(
  loadPage: (page: number, pageSize: number) => Promise<PageResult<T>>,
  requestedPage: number,
  pageSize = 20,
) {
  let result = await loadPage(requestedPage, pageSize);
  if (requestedPage > 1 && result.entries.length === 0 && result.total > 0) {
    const lastPage = Math.max(1, Math.ceil(result.total / pageSize));
    if (lastPage !== requestedPage) {
      result = await loadPage(lastPage, pageSize);
    }
  }
  return result;
}
