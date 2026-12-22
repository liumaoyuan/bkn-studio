/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  datasetVersionRevisionKey,
  versionFileNames,
} from "@/modules/data-ingestion/lib/version-display";
import type { DataIngestionDataset } from "@/modules/data-ingestion/types/data-ingestion";

describe("versionFileNames", () => {
  it("uses the grouped file list for one batch version", () => {
    expect(
      versionFileNames({
        file_names: ["first.md", "second.md", "third.md"],
        original_name: "third.md",
      }),
    ).toEqual(["first.md", "second.md", "third.md"]);
  });

  it("falls back to the single source file for legacy version rows", () => {
    expect(versionFileNames({ original_name: "legacy.csv" })).toEqual(["legacy.csv"]);
    expect(versionFileNames({ source_object: "source.csv" })).toEqual(["source.csv"]);
    expect(versionFileNames({})).toEqual([]);
  });
});

describe("datasetVersionRevisionKey", () => {
  it("changes immediately when the current table run or version changes", () => {
    const dataset: DataIngestionDataset = {
      id: "dataset-1",
      name: "orders",
      slug: "orders",
      description: "",
      data_type: "tabular",
      target_table: "orders",
      record_count: 1,
      current_run_id: "run-1",
      current_version_number: 1,
      last_ingested_at: "2026-12-22T10:00:00Z",
      created_at: "2026-12-22T09:00:00Z",
      tables: [
        {
          id: "table-1",
          dataset_id: "dataset-1",
          display_name: "orders",
          slug: "orders",
          is_default: true,
          table_type: "tabular",
          schema_signature: "v1",
          field_schema: [],
          physical_table: "di_records_orders",
          storage_mode: "dedicated",
          partition_mode: "month",
          upsert_keys: [],
          record_count: 1,
          current_run_id: "run-1",
          current_version_number: 1,
          table_revision: 1,
          quality_status: "unchecked",
          publication_status: "pending",
          created_at: "2026-12-22T09:00:00Z",
          updated_at: "2026-12-22T10:00:00Z",
        },
      ],
    };
    const next = {
      ...dataset,
      record_count: 2,
      current_run_id: "run-2",
      current_version_number: 2,
      last_ingested_at: "2026-12-22T10:05:00Z",
      tables: [
        {
          ...dataset.tables![0],
          record_count: 2,
          current_run_id: "run-2",
          current_version_number: 2,
          table_revision: 2,
          updated_at: "2026-12-22T10:05:00Z",
        },
      ],
    };

    expect(datasetVersionRevisionKey(dataset)).not.toBe(datasetVersionRevisionKey(next));
  });
});
