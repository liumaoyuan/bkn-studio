/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  reportRuleCategory,
  reportRuleProfilesForCategory,
} from "@/modules/report-graph/lib/report-rule-categories";
import type { ReportGraphRuleProfile } from "@/modules/report-graph/types/report-graph";

function profile(overrides: Partial<ReportGraphRuleProfile>): ReportGraphRuleProfile {
  return {
    id: "rule-1",
    name: "rule",
    file_name: "rule.yaml",
    media_type: "application/yaml",
    checksum: "checksum",
    version: "v1",
    active: true,
    priority: 0,
    created_by: "analyst",
    created_at: "2026-12-17T00:00:00Z",
    updated_at: "2026-12-17T00:00:00Z",
    content: "",
    ...overrides,
  };
}

describe("report rule categories", () => {
  it("prefers an explicit Agent target category", () => {
    expect(
      reportRuleCategory(
        profile({
          adapter: "spreadsheet_table",
          metadata: { target_category: "annotated_image" },
        }),
      ),
    ).toBe("annotated_image");
  });

  it("uses the adapter for deterministic adapter rules", () => {
    expect(reportRuleCategory(profile({ adapter: "shooting_bulletin" }))).toBe("shooting_bulletin");
  });

  it("treats ordinary structured and legacy rules as document rules", () => {
    expect(reportRuleCategory(profile({ rule_format: "structured-v1" }))).toBe("document");
    expect(reportRuleCategory(profile({ rule_format: "natural_language" }))).toBe("document");
  });

  it("excludes derivation rules from upload template categories", () => {
    expect(reportRuleCategory(profile({ rule_format: "derivation-v1" }))).toBe("");
  });

  it("groups profiles by category without cross-category mixing", () => {
    const grouped = reportRuleProfilesForCategory(
      [
        profile({ id: "doc" }),
        profile({ id: "image", adapter: "annotated_image" }),
        profile({ id: "sheet", adapter: "spreadsheet_table" }),
      ],
      "annotated_image",
    );
    expect(grouped.map((item) => item.id)).toEqual(["image"]);
  });
});
