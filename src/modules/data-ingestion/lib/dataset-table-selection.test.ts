/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { DataIngestionDatasetTable } from "@/modules/data-ingestion/types/data-ingestion";

import {
  resolveCurrentDatasetTable,
  resolveLoadedDatasetTableId,
  resolveSeededDatasetTableId,
} from "./dataset-table-selection";

function table(id: string, datasetId: string, isDefault = false): DataIngestionDatasetTable {
  return {
    current_run_id: "",
    current_version_number: 1,
    dataset_id: datasetId,
    display_name: id,
    field_schema: [],
    id,
    is_default: isDefault,
    partition_mode: "monthly",
    physical_table: id,
    publication_status: "not_published",
    quality_status: "not_checked",
    record_count: 0,
    schema_signature: "",
    slug: id,
    source_metadata: null,
    storage_mode: "dedicated",
    table_revision: 1,
    table_type: "tabular",
    upsert_keys: [],
    created_at: "",
    updated_at: "",
  };
}

describe("dataset detail table selection", () => {
  it("rejects a table id retained from a previously opened dataset", () => {
    const previousTable = table("order-table", "dataset-a");
    expect(resolveCurrentDatasetTable([previousTable], "dataset-b", previousTable.id)).toBeNull();
  });

  it("selects only a table belonging to the current dataset", () => {
    const docxTable = table("docx-table", "dataset-docx", true);
    expect(
      resolveSeededDatasetTableId(
        [table("order-table", "dataset-a"), docxTable],
        "dataset-docx",
        "order-table",
        "",
      ),
    ).toBe("docx-table");
  });

  it("falls back to the current dataset default after tables are refreshed", () => {
    const defaultTable = table("docx-table", "dataset-docx", true);
    expect(
      resolveLoadedDatasetTableId(
        [defaultTable],
        "dataset-docx",
        "order-table",
        "legacy-docx-table",
        "legacy-docx-table",
      ),
    ).toBe("docx-table");
  });
});
