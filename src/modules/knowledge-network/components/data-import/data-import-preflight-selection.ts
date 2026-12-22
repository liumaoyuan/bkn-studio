/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type ImportablePreflightRow = {
  id: string;
  rows: number;
  objects: string[];
  lastIngestedAt?: string;
};

export type PreflightSelectionMode = "all" | "none";

export function initialPreflightSelection(
  rows: readonly ImportablePreflightRow[],
  mode: PreflightSelectionMode,
): string[] {
  if (mode === "none") return [];
  const selected: string[] = [];
  const coveredObjects = new Set<string>();
  const candidates = rows
    .map((row, index) => ({
      index,
      row,
      timestamp: Date.parse(row.lastIngestedAt ?? ""),
    }))
    .filter(({ row }) => row.rows > 0 && row.objects.length > 0)
    .sort(
      (left, right) =>
        (Number.isFinite(right.timestamp) ? right.timestamp : Number.NEGATIVE_INFINITY) -
          (Number.isFinite(left.timestamp) ? left.timestamp : Number.NEGATIVE_INFINITY) ||
        left.index - right.index,
    );
  for (const { row } of candidates) {
    if (row.objects.every((objectType) => coveredObjects.has(objectType))) {
      continue;
    }
    selected.push(row.id);
    row.objects.forEach((objectType) => coveredObjects.add(objectType));
  }
  return selected;
}

export function duplicatePreflightObjectTypes(
  rows: readonly ImportablePreflightRow[],
): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.rows <= 0 || row.objects.length === 0) continue;
    for (const objectType of row.objects) {
      counts.set(objectType, (counts.get(objectType) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .map(([objectType]) => objectType);
}

export function chosenImportablePreflightRows<T extends ImportablePreflightRow>(
  rows: readonly T[],
  selectedIds: Iterable<string>,
): T[] {
  const selected = new Set(selectedIds);
  return rows.filter((row) => selected.has(row.id) && row.rows > 0 && row.objects.length > 0);
}

export function orderPreflightRowsForReview<T extends ImportablePreflightRow>(
  rows: readonly T[],
): T[] {
  const importable: T[] = [];
  const attention: T[] = [];
  for (const row of rows) {
    if (row.rows > 0 && row.objects.length > 0) importable.push(row);
    else attention.push(row);
  }
  return [...importable, ...attention];
}
