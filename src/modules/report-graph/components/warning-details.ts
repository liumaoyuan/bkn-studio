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

export function warningTitleKey(code?: string) {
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
