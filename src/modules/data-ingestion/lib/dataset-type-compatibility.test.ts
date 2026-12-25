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

import type { DataIngestionPipelineTemplate } from "@/modules/data-ingestion/types/data-ingestion";

import {
  DATASET_DATA_TYPES,
  datasetSupportsInspection,
  datasetSupportsPipeline,
  datasetSupportsType,
  pipelineTargetDatasetTypes,
  requiredDatasetType,
  requiredDatasetTypeForInspections,
} from "./dataset-type-compatibility";

function pipelineTemplate(
  code: string,
  supportedTypes: string[],
  targetDatasetTypes?: string[],
): DataIngestionPipelineTemplate {
  const template: DataIngestionPipelineTemplate = {
    id: code,
    code,
    name: code,
    description: "",
    supported_types: supportedTypes,
    steps: [],
    enabled: true,
  };
  return targetDatasetTypes === undefined
    ? template
    : { ...template, target_dataset_types: targetDatasetTypes };
}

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
    expect(datasetSupportsType({ data_type: "tabular" }, "tabular")).toBe(true);
    expect(datasetSupportsType({ data_type: "media" }, "tabular")).toBe(false);
    expect(datasetSupportsType({ data_type: "mixed" }, "tabular")).toBe(true);
    expect(datasetSupportsType({ data_type: "ocr" }, "media")).toBe(true);
    expect(datasetSupportsType({ data_type: "ocr" }, "document")).toBe(true);
    expect(datasetSupportsType({ data_type: "ocr" }, "tabular")).toBe(false);
  });

  it("requires mixed when a batch spans file families", () => {
    expect(requiredDatasetTypeForInspections([{ file_type: "csv" }, { file_type: "image" }])).toBe(
      "mixed",
    );
  });

  it("uses pipeline capability metadata to restrict target datasets", () => {
    const template = pipelineTemplate("media_standard", ["image", "video"], ["media"]);

    expect(pipelineTargetDatasetTypes(template)).toEqual(["media"]);
    expect(datasetSupportsPipeline({ data_type: "media" }, template)).toBe(true);
    expect(datasetSupportsPipeline({ data_type: "mixed" }, template)).toBe(true);
    expect(datasetSupportsPipeline({ data_type: "tabular" }, template)).toBe(false);
  });

  it("infers compatible target datasets when an older backend omits metadata", () => {
    expect(
      pipelineTargetDatasetTypes(pipelineTemplate("tabular_standard", ["csv", "excel"])),
    ).toEqual(["tabular"]);
    expect(pipelineTargetDatasetTypes(pipelineTemplate("ocr_standard", ["image", "pdf"]))).toEqual([
      "mixed",
      "media",
      "document",
    ]);
  });

  it("validates file and pipeline compatibility together", () => {
    const ocrTemplate = pipelineTemplate(
      "ocr_standard",
      ["image", "pdf"],
      ["ocr", "media", "document"],
    );
    const mediaTemplate = pipelineTemplate("media_standard", ["image", "video"], ["media"]);

    expect(
      datasetSupportsInspection({ data_type: "ocr" }, { file_type: "image" }, ocrTemplate),
    ).toBe(true);
    expect(
      datasetSupportsInspection({ data_type: "ocr" }, { file_type: "image" }, mediaTemplate),
    ).toBe(false);
    expect(
      datasetSupportsInspection({ data_type: "tabular" }, { file_type: "image" }, mediaTemplate),
    ).toBe(false);
  });
});
