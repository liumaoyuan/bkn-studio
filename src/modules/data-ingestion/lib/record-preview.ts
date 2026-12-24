/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

const PREVIEW_STRING_PARTS = 28;

export function recordValueText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

function compactString(value: string) {
  if (value.length <= PREVIEW_STRING_PARTS) {
    return value;
  }
  return `${value.slice(0, 18)}…${value.slice(-8)}`;
}

export function compactRecordPreview(payload: unknown) {
  try {
    return JSON.stringify(payload ?? {}, (_key: string, value: unknown) =>
      typeof value === "string" ? compactString(value) : value,
    );
  } catch {
    return payload && typeof payload === "object" && !Array.isArray(payload)
      ? "[object Object]"
      : recordValueText(payload);
  }
}

export function fullRecordPreview(payload: unknown) {
  try {
    return JSON.stringify(payload ?? {}, null, 2);
  } catch {
    return payload && typeof payload === "object" && !Array.isArray(payload)
      ? "[object Object]"
      : recordValueText(payload);
  }
}
