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
  datasetSupportsType,
  requiredDatasetType,
  requiredDatasetTypeForInspections,
} from "./dataset-type-compatibility";

describe("dataset type compatibility", () => {
  it("maps ingestion file families to target dataset types", () => {
    expect(requiredDatasetType("csv")).toBe("tabular");
    expect(requiredDatasetType("excel")).toBe("tabular");
    expect(requiredDatasetType("pdf")).toBe("document");
    expect(requiredDatasetType("txt")).toBe("document");
    expect(requiredDatasetType("image")).toBe("media");
  });

  it("allows only the declared family or mixed", () => {
    expect(datasetSupportsType({ data_type: "tabular" } as never, "tabular")).toBe(true);
    expect(datasetSupportsType({ data_type: "media" } as never, "tabular")).toBe(false);
    expect(datasetSupportsType({ data_type: "mixed" } as never, "tabular")).toBe(true);
  });

  it("requires mixed when a batch spans file families", () => {
    expect(requiredDatasetTypeForInspections([{ file_type: "csv" }, { file_type: "image" }])).toBe(
      "mixed",
    );
  });
});
