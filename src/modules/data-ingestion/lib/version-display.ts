/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export function versionFileNames(version: {
  file_names?: string[];
  original_name?: string;
  source_object?: string;
}) {
  const names = (version.file_names ?? []).map((item) => item.trim()).filter(Boolean);
  if (names.length) {
    return names;
  }
  const fallback = (version.original_name || version.source_object || "").trim();
  return fallback ? [fallback] : [];
}
