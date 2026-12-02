/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { buildMappedImportMountCandidates } from "@/modules/knowledge-network/components/data-import/data-import-mount";
import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";

function record(id: string, payload: Record<string, unknown>): DataIngestionDatasetRecord {
  return {
    asset_path: "",
    created_at: "2026-12-02T00:00:00Z",
    data_type: "tabular",
    dataset_id: "dataset-1",
    id,
    payload,
    run_id: "run-1",
    source_id: null,
    source_object: `${id}.csv`,
    stable_record_id: `stable-${id}`,
  };
}

describe("mapped import mount candidates", () => {
  it("maps the configured source column to the ontology primary-key property", () => {
    const result = buildMappedImportMountCandidates(
      [
        record("1", { device_no: "EQ-001", device_name: "一号设备" }),
        record("2", { device_no: "EQ-002", device_name: "二号设备" }),
      ],
      {
        primaryKeyColumn: "device_no",
        primaryKeyProperty: "device_code",
      },
    );

    expect(result.candidates).toMatchObject([
      { identity: { device_code: "EQ-001" }, record: { id: "1" } },
      { identity: { device_code: "EQ-002" }, record: { id: "2" } },
    ]);
  });

  it("filters a worksheet and deduplicates rows that map to the same instance", () => {
    const result = buildMappedImportMountCandidates(
      [
        record("1", { __sheet_name: "设备", device_no: "EQ-001" }),
        record("2", { __sheet_name: "设备", device_no: "EQ-001" }),
        record("3", { __sheet_name: "备件", device_no: "PART-001" }),
      ],
      {
        primaryKeyColumn: "device_no",
        primaryKeyProperty: "device_code",
        sheetName: "设备",
      },
    );

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.record.id).toBe("1");
    expect(result.duplicateCount).toBe(1);
    expect(result.sheetMatchedCount).toBe(2);
  });

  it("reports records with an empty mapped primary key", () => {
    const result = buildMappedImportMountCandidates(
      [
        record("1", { device_no: "" }),
        record("2", { device_no: { nested: true } }),
        record("3", { device_no: null }),
      ],
      {
        primaryKeyColumn: "device_no",
        primaryKeyProperty: "device_code",
      },
    );

    expect(result.candidates).toEqual([]);
    expect(result.missingPrimaryKeyCount).toBe(3);
  });

  it("only mounts records included in the completed import result", () => {
    const result = buildMappedImportMountCandidates(
      [record("1", { device_no: "EQ-001" }), record("2", { device_no: "EQ-002" })],
      {
        allowedPrimaryKeyValues: new Set(["EQ-002"]),
        primaryKeyColumn: "device_no",
        primaryKeyProperty: "device_code",
      },
    );

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.identity).toEqual({ device_code: "EQ-002" });
  });
});
