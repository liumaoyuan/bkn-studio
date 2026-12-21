/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import type { ReportGraphWarning } from "@/modules/report-graph/types/report-graph";

export type WarningAction = "review" | "retry" | "report" | "rules" | "evaluation";

export const WARNING_META: Record<
  string,
  { key: string; action?: WarningAction; informational?: boolean }
> = {
  document_empty: { key: "documentEmpty", action: "report" },
  ocr_required: { key: "ocrRequired", action: "report" },
  pdf_ocr: { key: "pdfOcr", action: "report" },
  pdf_table_warning: { key: "pdfTableWarning", action: "report" },
  pdf_table_redundant: { key: "pdfTableRedundant", informational: true },
  pdf_page_limit: { key: "pdfPageLimit", action: "report" },
  chunk_limit: { key: "chunkLimit", action: "report" },
  non_positive_duration: { key: "nonPositiveDuration", action: "report" },
  end_before_start: { key: "endBeforeStart", action: "report" },
  invalid_date: { key: "invalidDate", action: "report" },
  missing_start_time: { key: "missingStartTime", action: "report" },
  missing_end_time: { key: "missingEndTime", action: "report" },
  file_encoding_error: { key: "fileEncodingError", action: "report" },
  unknown_header: { key: "unknownHeader", action: "report" },
  tabular_row_limit: { key: "tabularRowLimit", action: "report" },
  unknown_area_format: { key: "unknownAreaFormat", action: "report" },
  deterministic_event_limit: {
    key: "deterministicEventLimit",
    action: "report",
  },
  duplicate_event: { key: "duplicateEvent", informational: true },
  sheet_hidden: { key: "sheetHidden", informational: true },
  sheet_header_missing: { key: "sheetHeaderMissing", action: "report" },
  sheet_row_limit: { key: "sheetRowLimit", action: "report" },
  zip_members_ignored: { key: "zipMembersIgnored", informational: true },
  docx_note_region_warning: {
    key: "docxNoteRegionWarning",
    action: "report",
  },
  pdf_ocr_review_required: {
    key: "pdfOcrReviewRequired",
    action: "review",
  },
  pdf_ocr_incomplete: { key: "pdfOcrIncomplete", action: "report" },
  image_targets_unresolved: {
    key: "imageTargetsUnresolved",
    action: "report",
  },
  image_annotations_not_found: {
    key: "imageAnnotationsNotFound",
    action: "report",
    informational: true,
  },
  image_no_extractable_data: {
    key: "imageNoExtractableData",
    action: "report",
    informational: true,
  },
  image_observed_at_missing: {
    key: "imageObservedAtMissing",
    action: "report",
  },
  rapidocr_unavailable: { key: "rapidOcrUnavailable", action: "report" },
  tesseract_unavailable: {
    key: "tesseractUnavailable",
    informational: true,
  },
  model_rule_fallback: { key: "modelRuleFallback", action: "retry" },
  model_extraction_fallback: {
    key: "modelExtractionFallback",
    action: "retry",
  },
  quality_gate_nonblocking: {
    key: "qualityGateNonblocking",
    action: "evaluation",
    informational: true,
  },
  non_canonical_entities_filtered: {
    key: "nonCanonicalEntitiesFiltered",
    informational: true,
  },
  entities_without_facts: { key: "entitiesWithoutFacts", action: "report" },
  facts_require_review: { key: "factsRequireReview", action: "review" },
  user_structured_rules_replaced_builtin: {
    key: "structuredRulesReplaced",
    action: "rules",
    informational: true,
  },
};

export function warningMeta(code?: string) {
  return WARNING_META[code || "unknown"];
}

export function warningTitleKey(code?: string, pendingReviewCount?: number) {
  if (code === "facts_require_review" && pendingReviewCount === 0) {
    return "reportGraph.warnings.factsRequireReview.resolvedTitle";
  }
  return `reportGraph.warnings.${warningMeta(code)?.key ?? "unknown"}.title`;
}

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
