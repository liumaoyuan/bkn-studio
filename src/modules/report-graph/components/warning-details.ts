/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import type { ReportGraphWarning } from "@/modules/report-graph/types/report-graph";

export function mergeReportWarnings(
  ...groups: Array<ReportGraphWarning[] | null | undefined>
): ReportGraphWarning[] {
  const merged = new Map<string, ReportGraphWarning>();
  for (const warning of groups.flatMap((group) => group ?? [])) {
    const code = warning.code || "unknown";
    const message = warning.message || "";
    merged.set(`${code}\u0000${message}`, warning);
  }
  return [...merged.values()];
}
