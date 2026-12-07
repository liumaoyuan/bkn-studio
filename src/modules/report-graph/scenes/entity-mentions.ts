/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  EntityMentionView,
  EvidenceView,
} from "@/modules/report-graph/types/report-graph";

export type EntityMentionGroup = {
  key: string;
  surfaceForm: string;
  reportId: string;
  reportTitle: string;
  mentionCount: number;
  status: string;
  confidence: number;
  evidence: EvidenceView[];
};

export function groupEntityMentions(
  mentions: EntityMentionView[],
): EntityMentionGroup[] {
  const groups = new Map<string, EntityMentionGroup>();
  for (const mention of mentions) {
    const reportId = mention.report_id || mention.evidence?.report_id || "";
    const key = `${reportId}:${mention.surface_form}`;
    const evidence = mention.evidence;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {
        key,
        surfaceForm: mention.surface_form,
        reportId,
        reportTitle: mention.report_title || reportId || "—",
        mentionCount: 1,
        status: mention.status,
        confidence: mention.confidence,
        evidence: evidence ? [evidence] : [],
      });
      continue;
    }
    existing.mentionCount += 1;
    existing.confidence = Math.max(existing.confidence, mention.confidence);
    if (mention.status !== "approved") {
      existing.status = mention.status;
    }
    if (
      evidence &&
      !existing.evidence.some((item) => item.id === evidence.id)
    ) {
      existing.evidence.push(evidence);
    }
  }
  return [...groups.values()].sort(
    (left, right) =>
      left.reportTitle.localeCompare(right.reportTitle) ||
      left.surfaceForm.localeCompare(right.surfaceForm),
  );
}
