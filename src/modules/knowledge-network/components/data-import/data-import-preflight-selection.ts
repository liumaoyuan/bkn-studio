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
};

export type PreflightSelectionMode = "all" | "none";

export function initialPreflightSelection(
  rows: readonly ImportablePreflightRow[],
  mode: PreflightSelectionMode,
): string[] {
  if (mode === "none") return [];
  const selected: string[] = [];
  const coveredObjects = new Set<string>();
  for (const row of rows) {
    if (row.rows <= 0 || row.objects.length === 0) continue;
    if (row.objects.every((objectType) => coveredObjects.has(objectType))) {
      continue;
    }
    selected.push(row.id);
    row.objects.forEach((objectType) => coveredObjects.add(objectType));
  }
  return selected;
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
