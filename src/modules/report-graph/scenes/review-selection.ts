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

export function reviewSelectionKey(
  targetType: ReviewTargetType,
  targetId: string,
) {
  return `${targetType}:${targetId}`;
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
