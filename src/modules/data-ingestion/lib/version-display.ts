/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { DataIngestionDataset } from "@/modules/data-ingestion/types/data-ingestion";

export function versionFileNames(version: {
  file_names?: string[];
  original_name?: string;
  source_object?: string;
}) {
  const names = (version.file_names ?? []).map((item) => item.trim()).filter(Boolean);
  if (names.length) {
    return names;
  }
  const fallback = (version.original_name || version.source_object || "").trim();
  return fallback ? [fallback] : [];
}

export function datasetVersionRevisionKey(dataset: DataIngestionDataset) {
  return JSON.stringify({
    id: dataset.id,
    record_count: dataset.record_count,
    current_run_id: dataset.current_run_id ?? "",
    current_version_number: dataset.current_version_number ?? 0,
    last_ingested_at: dataset.last_ingested_at ?? "",
    publication_status: dataset.publication_status ?? "",
    tables: (dataset.tables ?? []).map((table) => ({
      id: table.id,
      record_count: table.record_count,
      current_run_id: table.current_run_id,
      current_version_number: table.current_version_number,
      table_revision: table.table_revision,
      quality_status: table.quality_status,
      publication_status: table.publication_status,
      updated_at: table.updated_at,
    })),
  });
}

export function datasetsVersionRevisionKey(datasets: DataIngestionDataset[]) {
  return datasets.map(datasetVersionRevisionKey).join("\n");
}
