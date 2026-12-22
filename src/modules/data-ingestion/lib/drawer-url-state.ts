/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export function updateDrawerSearchParams(
  current: Pick<URLSearchParams, "forEach">,
  updates: Record<string, string | undefined>,
  removals: string[] = [],
) {
  const next = new URLSearchParams();
  current.forEach((value, key) => next.append(key, value));
  for (const key of removals) next.delete(key);
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined || value === "") {
      next.delete(key);
    } else {
      next.set(key, value);
    }
  }
  return next;
}

export function pathWithSearchParams(pathname: string, params: URLSearchParams) {
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
