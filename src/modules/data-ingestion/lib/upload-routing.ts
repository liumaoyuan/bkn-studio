/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  datasetSupportsType,
  requiredDatasetType as requiredDatasetTypeForFileType,
} from "@/modules/data-ingestion/lib/dataset-type-compatibility";
import type {
  DataIngestionDataset,
  DataIngestionInspection,
  DataIngestionPipelineTemplate,
} from "@/modules/data-ingestion/types/data-ingestion";

export const UPLOAD_FILE_GROUPS = [
  "tabular_group",
  "document_group",
  "media_group",
  "unknown_group",
] as const;

export type UploadFileGroup = (typeof UPLOAD_FILE_GROUPS)[number];

export type UploadRoutingIssueCode =
  | "notInspected"
  | "pipelineRequired"
  | "pipelineIncompatible"
  | "datasetRequired"
  | "datasetIncompatible";

export type UploadRoutingIssue = {
  itemId: string;
  fileName: string;
  code: UploadRoutingIssueCode;
  requiredDatasetType?: string;
  fileType?: string;
};

export type UploadRoutingCandidate = {
  id: string;
  fileName: string;
  fileType?: string;
  templateCode?: string;
  datasetId?: string;
};

export type UploadInspectionDefaults = {
  group: UploadFileGroup;
  recommendedPipeline: string;
  templateCode: string;
  datasetId: string;
  requiredDatasetType: string;
};

const FILE_GROUP_BY_TYPE: Record<string, UploadFileGroup> = {
  csv: "tabular_group",
  excel: "tabular_group",
  pdf: "document_group",
  document: "document_group",
  txt: "document_group",
  image: "media_group",
  video: "media_group",
};

export function uploadFileGroup(fileType?: string): UploadFileGroup {
  return FILE_GROUP_BY_TYPE[(fileType || "").toLowerCase()] || "unknown_group";
}

export function uploadGroupLabelKey(group: UploadFileGroup) {
  return `dataIngestion.import.fileGroups.${group}`;
}

export function isUploadPipelineCompatible(
  template: Pick<DataIngestionPipelineTemplate, "supported_types"> | undefined,
  fileType?: string,
) {
  return Boolean(fileType && template?.supported_types.includes(fileType));
}

export function compatibleUploadDatasets(
  datasets: ReadonlyArray<DataIngestionDataset>,
  fileType?: string,
) {
  const requiredType = fileType ? requiredDatasetTypeForFileType(fileType) : null;
  return datasets.filter((dataset) => datasetSupportsType(dataset, requiredType));
}

export function compatibleUploadPipelines(
  templates: ReadonlyArray<DataIngestionPipelineTemplate>,
  fileType?: string,
) {
  if (!fileType) {
    return [];
  }
  return templates.filter((template) => template.supported_types.includes(fileType));
}

export function resolveUploadInspectionDefaults(
  inspection: DataIngestionInspection,
  datasets: ReadonlyArray<DataIngestionDataset>,
  templates: ReadonlyArray<DataIngestionPipelineTemplate>,
): UploadInspectionDefaults {
  const group = uploadFileGroup(inspection.file_type);
  const requiredType = requiredDatasetTypeForFileType(inspection.file_type);
  const compatibleTemplates = compatibleUploadPipelines(templates, inspection.file_type);
  const recommendedPipeline = inspection.recommended_pipeline || "";
  const templateCode =
    compatibleTemplates.find((template) => template.code === recommendedPipeline)?.code ||
    compatibleTemplates[0]?.code ||
    "";
  const compatibleDatasets = compatibleUploadDatasets(datasets, inspection.file_type);
  const datasetId =
    compatibleDatasets.find((dataset) => dataset.data_type === requiredType)?.id ||
    compatibleDatasets[0]?.id ||
    "";
  return {
    datasetId,
    group,
    recommendedPipeline,
    requiredDatasetType: requiredType,
    templateCode,
  };
}

export function validateUploadRouting(
  items: ReadonlyArray<UploadRoutingCandidate>,
  datasets: ReadonlyArray<DataIngestionDataset>,
  templates: ReadonlyArray<DataIngestionPipelineTemplate>,
): UploadRoutingIssue[] {
  const issues: UploadRoutingIssue[] = [];
  for (const item of items) {
    if (!item.fileType) {
      issues.push({
        code: "notInspected",
        fileName: item.fileName,
        itemId: item.id,
      });
      continue;
    }
    const requiredType = requiredDatasetTypeForFileType(item.fileType);
    if (!item.templateCode) {
      issues.push({
        code: "pipelineRequired",
        fileName: item.fileName,
        fileType: item.fileType,
        itemId: item.id,
      });
    } else {
      const template = templates.find((candidate) => candidate.code === item.templateCode);
      if (!template || !template.supported_types.includes(item.fileType)) {
        issues.push({
          code: "pipelineIncompatible",
          fileName: item.fileName,
          fileType: item.fileType,
          itemId: item.id,
        });
      }
    }
    if (!item.datasetId) {
      issues.push({
        code: "datasetRequired",
        fileName: item.fileName,
        fileType: item.fileType,
        itemId: item.id,
        requiredDatasetType: requiredType,
      });
    } else {
      const dataset = datasets.find((candidate) => candidate.id === item.datasetId);
      if (!dataset || !datasetSupportsType(dataset, requiredType)) {
        issues.push({
          code: "datasetIncompatible",
          fileName: item.fileName,
          fileType: item.fileType,
          itemId: item.id,
          requiredDatasetType: requiredType,
        });
      }
    }
  }
  return issues;
}
