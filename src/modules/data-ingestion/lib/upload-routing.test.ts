/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  resolveUploadInspectionDefaults,
  uploadFileGroup,
  validateUploadRouting,
} from "./upload-routing";
import type {
  DataIngestionDataset,
  DataIngestionInspection,
  DataIngestionPipelineTemplate,
} from "@/modules/data-ingestion/types/data-ingestion";

const templates = [
  {
    code: "tabular_standard",
    supported_types: ["csv", "excel"],
  },
  {
    code: "document_standard",
    supported_types: ["pdf", "document", "txt"],
  },
  {
    code: "media_standard",
    supported_types: ["image", "video"],
  },
] as DataIngestionPipelineTemplate[];

const datasets = [
  { id: "tabular", data_type: "tabular" },
  { id: "document", data_type: "document" },
  { id: "media", data_type: "media" },
  { id: "mixed", data_type: "mixed" },
] as DataIngestionDataset[];

function inspection(fileType: string, recommendedPipeline: string) {
  return {
    file_type: fileType,
    recommended_pipeline: recommendedPipeline,
  } as DataIngestionInspection;
}

describe("upload routing", () => {
  it("groups file types into tabular, document, and media families", () => {
    expect(uploadFileGroup("csv")).toBe("tabular_group");
    expect(uploadFileGroup("excel")).toBe("tabular_group");
    expect(uploadFileGroup("pdf")).toBe("document_group");
    expect(uploadFileGroup("image")).toBe("media_group");
    expect(uploadFileGroup("unknown")).toBe("unknown_group");
  });

  it("resolves independent defaults for mixed document, image, and table uploads", () => {
    expect(
      resolveUploadInspectionDefaults(inspection("pdf", "document_standard"), datasets, templates),
    ).toMatchObject({
      datasetId: "document",
      group: "document_group",
      templateCode: "document_standard",
    });
    expect(
      resolveUploadInspectionDefaults(inspection("image", "media_standard"), datasets, templates),
    ).toMatchObject({
      datasetId: "media",
      group: "media_group",
      templateCode: "media_standard",
    });
    expect(
      resolveUploadInspectionDefaults(inspection("excel", "tabular_standard"), datasets, templates),
    ).toMatchObject({
      datasetId: "tabular",
      group: "tabular_group",
      templateCode: "tabular_standard",
    });
  });

  it("falls back to a compatible dataset and pipeline when recommendations are unavailable", () => {
    expect(
      resolveUploadInspectionDefaults(
        inspection("csv", "missing_pipeline"),
        [{ id: "mixed", data_type: "mixed" } as DataIngestionDataset],
        templates,
      ),
    ).toMatchObject({
      datasetId: "mixed",
      templateCode: "tabular_standard",
    });
  });

  it("accepts mixed batches when every item has its own compatible route", () => {
    expect(
      validateUploadRouting(
        [
          {
            datasetId: "document",
            fileType: "pdf",
            fileName: "manual.pdf",
            id: "doc",
            templateCode: "document_standard",
          },
          {
            datasetId: "media",
            fileType: "image",
            fileName: "view.png",
            id: "image",
            templateCode: "media_standard",
          },
          {
            datasetId: "tabular",
            fileType: "csv",
            fileName: "rows.csv",
            id: "table",
            templateCode: "tabular_standard",
          },
        ],
        datasets,
        templates,
      ),
    ).toEqual([]);
  });

  it("reports every incompatible or missing per-file route", () => {
    const issues = validateUploadRouting(
      [
        {
          datasetId: "tabular",
          fileType: "image",
          fileName: "wrong-image.png",
          id: "wrong-dataset",
          templateCode: "media_standard",
        },
        {
          datasetId: "media",
          fileType: "image",
          fileName: "wrong-pipeline.png",
          id: "wrong-pipeline",
          templateCode: "document_standard",
        },
        {
          fileType: "csv",
          fileName: "missing.csv",
          id: "missing",
        },
      ],
      datasets,
      templates,
    );
    expect(issues.map((issue) => [issue.itemId, issue.code])).toEqual([
      ["wrong-dataset", "datasetIncompatible"],
      ["wrong-pipeline", "pipelineIncompatible"],
      ["missing", "pipelineRequired"],
      ["missing", "datasetRequired"],
    ]);
  });
});
