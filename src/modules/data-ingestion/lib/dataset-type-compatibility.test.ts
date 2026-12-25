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
  datasetSupportsInspection,
  datasetSupportsPipeline,
  datasetSupportsType,
  pipelineTargetDatasetTypes,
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

  it("uses pipeline capability metadata to restrict target datasets", () => {
    const template = {
      code: "media_standard",
      supported_types: ["image", "video"],
      target_dataset_types: ["media"],
    } as never;

    expect(pipelineTargetDatasetTypes(template)).toEqual(["media"]);
    expect(datasetSupportsPipeline({ data_type: "media" }, template)).toBe(true);
    expect(datasetSupportsPipeline({ data_type: "mixed" }, template)).toBe(true);
    expect(datasetSupportsPipeline({ data_type: "tabular" }, template)).toBe(false);
  });

  it("infers compatible target datasets when an older backend omits metadata", () => {
    expect(
      pipelineTargetDatasetTypes({
        code: "tabular_standard",
        supported_types: ["csv", "excel"],
      } as never),
    ).toEqual(["tabular"]);
    expect(
      pipelineTargetDatasetTypes({
        code: "ocr_standard",
        supported_types: ["image", "pdf"],
      } as never),
    ).toEqual(["mixed", "media", "document"]);
  });

  it("validates file and pipeline compatibility together", () => {
    const ocrTemplate = {
      code: "ocr_standard",
      supported_types: ["image", "pdf"],
      target_dataset_types: ["ocr", "media", "document"],
    } as never;
    const mediaTemplate = {
      code: "media_standard",
      supported_types: ["image", "video"],
      target_dataset_types: ["media"],
    } as never;

    expect(
      datasetSupportsInspection({ data_type: "ocr" } as never, { file_type: "image" }, ocrTemplate),
    ).toBe(true);
    expect(
      datasetSupportsInspection(
        { data_type: "ocr" } as never,
        { file_type: "image" },
        mediaTemplate,
      ),
    ).toBe(false);
    expect(
      datasetSupportsInspection(
        { data_type: "tabular" } as never,
        { file_type: "image" },
        mediaTemplate,
      ),
    ).toBe(false);
  });
});
