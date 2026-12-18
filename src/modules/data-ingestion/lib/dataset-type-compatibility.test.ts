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

import { describe, expect, it } from "vitest";

import {
  DATASET_DATA_TYPES,
  datasetSupportsType,
  requiredDatasetType,
  requiredDatasetTypeForInspections,
} from "./dataset-type-compatibility";

describe("dataset type compatibility", () => {
  it("offers an OCR dataset type alongside the existing dataset types", () => {
    expect(DATASET_DATA_TYPES).toEqual(["tabular", "document", "media", "ocr", "mixed"]);
  });

  it("maps ingestion file families to target dataset types", () => {
    expect(requiredDatasetType("csv")).toBe("tabular");
    expect(requiredDatasetType("excel")).toBe("tabular");
    expect(requiredDatasetType("pdf")).toBe("document");
    expect(requiredDatasetType("txt")).toBe("document");
    expect(requiredDatasetType("structured")).toBe("tabular");
    expect(requiredDatasetType("image")).toBe("media");
  });

  it("allows only the declared family or mixed", () => {
    expect(datasetSupportsType({ data_type: "tabular" } as never, "tabular")).toBe(true);
    expect(datasetSupportsType({ data_type: "media" } as never, "tabular")).toBe(false);
    expect(datasetSupportsType({ data_type: "mixed" } as never, "tabular")).toBe(true);
    expect(datasetSupportsType({ data_type: "ocr" } as never, "media")).toBe(true);
    expect(datasetSupportsType({ data_type: "ocr" } as never, "document")).toBe(true);
    expect(datasetSupportsType({ data_type: "ocr" } as never, "tabular")).toBe(false);
  });

  it("requires mixed when a batch spans file families", () => {
    expect(requiredDatasetTypeForInspections([{ file_type: "csv" }, { file_type: "image" }])).toBe(
      "mixed",
    );
  });
});
