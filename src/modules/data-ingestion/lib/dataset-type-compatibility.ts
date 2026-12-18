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

import type {
  DataIngestionDataset,
  DataIngestionInspection,
  DataIngestionPipelineTemplate,
} from "@/modules/data-ingestion/types/data-ingestion";

const DATASET_TYPE_BY_FILE_TYPE: Record<string, string> = {
  csv: "tabular",
  excel: "tabular",
  pdf: "document",
  document: "document",
  txt: "document",
  structured: "tabular",
  image: "media",
  video: "media",
};

export const DATASET_DATA_TYPES = ["tabular", "document", "media", "ocr", "mixed"] as const;

export function requiredDatasetType(fileType: string): string {
  return DATASET_TYPE_BY_FILE_TYPE[fileType] || "mixed";
}

export function requiredDatasetTypeForInspections(
  inspections: Array<Pick<DataIngestionInspection, "file_type"> | undefined>,
): string | null {
  const types = new Set(
    inspections
      .map((inspection) => (inspection ? requiredDatasetType(inspection.file_type) : ""))
      .filter(Boolean),
  );
  if (types.size === 1) {
    return [...types][0];
  }
  return types.size > 1 ? "mixed" : null;
}

export function datasetSupportsType(dataset: DataIngestionDataset, requiredType: string | null) {
  if (!requiredType || requiredType === "mixed" || dataset.data_type === "mixed") {
    return true;
  }
  if (dataset.data_type === "ocr") {
    return requiredType === "document" || requiredType === "media";
  }
  return dataset.data_type === requiredType;
}

export function isTemplateCompatibleWithInspections(
  template: DataIngestionPipelineTemplate | undefined,
  inspections: Array<Pick<DataIngestionInspection, "file_type"> | undefined>,
) {
  if (!template) {
    return false;
  }
  return inspections.every(
    (inspection) => inspection && template.supported_types.includes(inspection.file_type),
  );
}
