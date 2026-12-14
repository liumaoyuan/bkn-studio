/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * Some spreadsheet parsers return a comma-separated header as one object key per
 * character. Only restore those keys when a comma is actually present; otherwise
 * valid one-character column names must be preserved.
 */
export function normalizeRowEditorFieldNames(rawNames: readonly string[]): string[] {
  const joined = rawNames.join("");
  const looksLikeSplitHeader =
    rawNames.length > 3 && rawNames.every((name) => name.length <= 1) && joined.includes(",");

  return looksLikeSplitHeader
    ? joined
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean)
    : [...rawNames];
}

export function editableRowEditorColumns(
  rows: readonly Record<string, unknown>[],
  preferredColumns: readonly string[] = [],
): string[] {
  const available = [
    ...new Set(rows.flatMap((row) => Object.keys(row).filter((key) => !key.startsWith("__")))),
  ];
  const availableSet = new Set(available);
  const preferred = preferredColumns.filter((key) => availableSet.has(key));
  return preferred.length > 0 ? preferred : available;
}

export function rowEditorScrollWidth(columns: readonly string[]): number {
  return Math.max(900, columns.length * 160);
}

export function rowEditorRowsWithData(
  rows: readonly Record<string, unknown>[],
  columns: readonly string[],
): Record<string, unknown>[] {
  if (columns.length === 0) return [...rows];
  return rows.filter((row) => columns.some((key) => rowEditorHasValue(row[key])));
}

export function rowEditorHasValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number" || typeof value === "boolean") return true;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return false;
}

export function rowEditorInputValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

export function rowEditorSourceIndex(row: Record<string, unknown>, fallback: number): number {
  const value = Number(row.__row_index);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export function rowEditorSourceSheet(row: Record<string, unknown>): string {
  const value = row.__sheet_name;
  return typeof value === "string" ? value.trim() : "";
}

export function rowEditorSheetNames(rows: readonly Record<string, unknown>[]): string[] {
  return Array.from(new Set(rows.map(rowEditorSourceSheet).filter(Boolean)));
}

export function rowEditorRowsForSheet(
  rows: readonly Record<string, unknown>[],
  sheetName: string,
): Record<string, unknown>[] {
  return sheetName ? rows.filter((row) => rowEditorSourceSheet(row) === sheetName) : [...rows];
}
