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

export function datasetSupportsType(
  dataset: Pick<DataIngestionDataset, "data_type">,
  requiredType: string | null,
) {
  if (!requiredType || requiredType === "mixed" || dataset.data_type === "mixed") {
    return true;
  }
  if (dataset.data_type === "ocr") {
    return requiredType === "document" || requiredType === "media";
  }
  return dataset.data_type === requiredType;
}

export function pipelineTargetDatasetTypes(
  template: DataIngestionPipelineTemplate | undefined,
): string[] {
  if (!template) {
    return [];
  }
  const declared = (template.target_dataset_types ?? []).filter(Boolean);
  if (declared.length) {
    return [...new Set(declared)];
  }

  // Compatibility fallback for an older backend that does not yet return
  // capability metadata. New backends supply target_dataset_types directly.
  const inferred = [...new Set(template.supported_types.map(requiredDatasetType))];
  return inferred.length > 1 ? ["mixed", ...inferred] : inferred;
}

export function datasetSupportsPipeline(
  dataset: Pick<DataIngestionDataset, "data_type"> | undefined,
  template: DataIngestionPipelineTemplate | undefined,
) {
  if (!dataset || !template) {
    return true;
  }
  if (!dataset.data_type || dataset.data_type === "mixed") {
    return true;
  }
  const targetTypes = pipelineTargetDatasetTypes(template);
  return !targetTypes.length || targetTypes.includes(dataset.data_type);
}

export function datasetSupportsInspection(
  dataset: Pick<DataIngestionDataset, "data_type">,
  inspection: Pick<DataIngestionInspection, "file_type">,
  template?: DataIngestionPipelineTemplate,
) {
  if (!datasetSupportsType(dataset, requiredDatasetType(inspection.file_type))) {
    return false;
  }
  if (!template) {
    return true;
  }
  return (
    template.supported_types.includes(inspection.file_type) &&
    datasetSupportsPipeline(dataset, template)
  );
}

export function datasetSupportsInspections(
  dataset: Pick<DataIngestionDataset, "data_type"> | undefined,
  inspections: Array<Pick<DataIngestionInspection, "file_type"> | undefined>,
  template?: DataIngestionPipelineTemplate,
) {
  const available = inspections.filter(
    (inspection): inspection is Pick<DataIngestionInspection, "file_type"> => Boolean(inspection),
  );
  if (!available.length) {
    return datasetSupportsPipeline(dataset, template);
  }
  return available.every((inspection) =>
    dataset ? datasetSupportsInspection(dataset, inspection, template) : false,
  );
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
