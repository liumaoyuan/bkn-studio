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
  return rows.filter((row) => row.rows > 0 && row.objects.length > 0).map((row) => row.id);
}

export function chosenImportablePreflightRows<T extends ImportablePreflightRow>(
  rows: readonly T[],
  selectedIds: Iterable<string>,
): T[] {
  const selected = new Set(selectedIds);
  return rows.filter((row) => selected.has(row.id) && row.rows > 0 && row.objects.length > 0);
}
