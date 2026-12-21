/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { DataIngestionDatasetTable } from "@/modules/data-ingestion/types/data-ingestion";

export function resolveCurrentDatasetTable(
  tables: ReadonlyArray<DataIngestionDatasetTable>,
  datasetId: string,
  selectedTableId: string,
): DataIngestionDatasetTable | null {
  if (!datasetId || !selectedTableId) {
    return null;
  }
  return (
    tables.find((table) => table.id === selectedTableId && table.dataset_id === datasetId) ?? null
  );
}

export function resolveSeededDatasetTableId(
  tables: ReadonlyArray<DataIngestionDatasetTable>,
  datasetId: string,
  initialTableId: string,
  defaultTableId: string,
): string {
  return resolveLoadedDatasetTableId(
    tables,
    datasetId,
    initialTableId,
    initialTableId,
    defaultTableId,
  );
}

export function resolveLoadedDatasetTableId(
  tables: ReadonlyArray<DataIngestionDatasetTable>,
  datasetId: string,
  currentTableId: string,
  initialTableId: string,
  defaultTableId: string,
): string {
  const candidates = tables.filter((table) => table.dataset_id === datasetId);
  return (
    candidates.find((table) => table.id === currentTableId)?.id ||
    candidates.find((table) => table.id === initialTableId)?.id ||
    candidates.find((table) => table.is_default)?.id ||
    candidates.find((table) => table.id === defaultTableId)?.id ||
    candidates[0]?.id ||
    ""
  );
}
