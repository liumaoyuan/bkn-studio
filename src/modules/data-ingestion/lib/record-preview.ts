/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

const PREVIEW_STRING_PARTS = 28;

function compactString(value: string) {
  if (value.length <= PREVIEW_STRING_PARTS) {
    return value;
  }
  return `${value.slice(0, 18)}…${value.slice(-8)}`;
}

export function compactRecordPreview(payload: unknown) {
  try {
    return JSON.stringify(payload ?? {}, (_, value) =>
      typeof value === "string" ? compactString(value) : value,
    );
  } catch {
    return String(payload ?? "");
  }
}

export function fullRecordPreview(payload: unknown) {
  try {
    return JSON.stringify(payload ?? {}, null, 2);
  } catch {
    return String(payload ?? "");
  }
}
