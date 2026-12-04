/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { isTemplateDataset } from "@/modules/data-ingestion/lib/dataset-role";

describe("isTemplateDataset", () => {
  it("recognizes template datasets but not sheet-derived datasets", () => {
    expect(isTemplateDataset({ source_metadata: { dataset_role: "template" } })).toBe(true);
    expect(
      isTemplateDataset({
        source_metadata: { dataset_role: "source_table", kind: "excel_sheet" },
      }),
    ).toBe(false);
  });
});
