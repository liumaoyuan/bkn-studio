/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type PageState = Record<string, number>;

export function applyPagedReload<T extends PageState>(
  current: T,
  patch: Partial<T>,
  load: (next: T) => Promise<void>,
  onError: (error: unknown) => void,
): T {
  const next = { ...current, ...patch };
  void Promise.resolve()
    .then(() => load(next))
    .catch(onError);
  return next;
}
