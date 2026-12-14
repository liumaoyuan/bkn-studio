/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  DATA_INGESTION_AGENT_ACCEPTED_FILE_TYPES,
  REPORT_EXTRACTION_ACCEPTED_FILE_TYPES,
} from "./report-input-types";

function acceptedTypes(value: string) {
  return new Set(value.split(","));
}

describe("report input file types", () => {
  it("keeps report extraction aligned with the report agent backend", () => {
    expect(acceptedTypes(REPORT_EXTRACTION_ACCEPTED_FILE_TYPES)).toEqual(
      new Set([
        ".txt",
        ".md",
        ".docx",
        ".pdf",
        ".csv",
        ".xlsx",
        ".xlsm",
        ".zip",
        ".jpg",
        ".jpeg",
        ".png",
        ".webp",
        ".bmp",
        ".tif",
        ".tiff",
      ]),
    );
  });

  it("offers report and media inputs for data ingestion without unsupported Excel or TSV", () => {
    const types = acceptedTypes(DATA_INGESTION_AGENT_ACCEPTED_FILE_TYPES);

    for (const type of acceptedTypes(REPORT_EXTRACTION_ACCEPTED_FILE_TYPES)) {
      expect(types).toContain(type);
    }
    for (const type of [".gif", ".mp4", ".mov", ".avi", ".mkv", ".webm"]) {
      expect(types).toContain(type);
    }
    expect(types).not.toContain(".xls");
    expect(types).not.toContain(".tsv");
  });
});
