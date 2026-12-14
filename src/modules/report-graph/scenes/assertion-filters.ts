/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export interface AssertionFilters {
  predicate: string;
  status: string;
}

export function applyAssertionFilterChange(
  current: AssertionFilters,
  patch: Partial<AssertionFilters>,
  load: (page: number, filters: AssertionFilters) => Promise<void>,
  onError: (error: unknown) => void,
): AssertionFilters {
  const next = { ...current, ...patch };
  void Promise.resolve()
    .then(() => load(1, next))
    .catch(onError);
  return next;
}
