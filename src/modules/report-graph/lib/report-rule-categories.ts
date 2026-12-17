/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { ReportGraphRuleProfile } from "@/modules/report-graph/types/report-graph";

export type ReportRuleCategory =
  "document" | "annotated_image" | "shooting_bulletin" | "spreadsheet_table";

export type ReportRuleAssignment = {
  profileId: string;
  name: string;
  version: string;
  checksum: string;
};

export const REPORT_RULE_CATEGORIES: ReportRuleCategory[] = [
  "document",
  "annotated_image",
  "shooting_bulletin",
  "spreadsheet_table",
];

const CATEGORY_LABEL_KEYS: Record<ReportRuleCategory, string> = {
  document: "reportGraph.rules.categoryDocument",
  annotated_image: "reportGraph.rules.categoryImage",
  shooting_bulletin: "reportGraph.rules.categoryShooting",
  spreadsheet_table: "reportGraph.rules.categorySpreadsheet",
};

const CATEGORY_FILE_TYPES: Record<ReportRuleCategory, string[]> = {
  document: ["txt", "md", "docx", "pdf"],
  annotated_image: ["jpg", "jpeg", "png", "webp", "bmp", "tif", "tiff"],
  shooting_bulletin: ["csv", "xlsx", "xlsm"],
  spreadsheet_table: ["csv", "xlsx", "xlsm"],
};

export function isReportRuleCategory(value: unknown): value is ReportRuleCategory {
  return (
    value === "document" ||
    value === "annotated_image" ||
    value === "shooting_bulletin" ||
    value === "spreadsheet_table"
  );
}

export function reportRuleCategoryLabelKey(category: ReportRuleCategory): string {
  return CATEGORY_LABEL_KEYS[category];
}

export function reportRuleCategoryFileTypes(category: ReportRuleCategory): string[] {
  return CATEGORY_FILE_TYPES[category];
}

export function reportRuleCategory(profile: ReportGraphRuleProfile): ReportRuleCategory | "" {
  const metadata = profile.metadata ?? {};
  const targetCategory =
    typeof metadata.target_category === "string" ? metadata.target_category : "";
  if (isReportRuleCategory(targetCategory)) {
    return targetCategory;
  }
  const adapter = profile.adapter ?? (typeof metadata.adapter === "string" ? metadata.adapter : "");
  if (isReportRuleCategory(adapter)) {
    return adapter;
  }
  const tableType =
    profile.table_type ?? (typeof metadata.table_type === "string" ? metadata.table_type : "");
  if (isReportRuleCategory(tableType)) {
    return tableType;
  }
  if (profile.rule_format === "derivation-v1") {
    return "";
  }
  return "document";
}

export function reportRuleProfilesForCategory(
  profiles: ReportGraphRuleProfile[],
  category: ReportRuleCategory,
): ReportGraphRuleProfile[] {
  return profiles.filter((profile) => reportRuleCategory(profile) === category);
}
