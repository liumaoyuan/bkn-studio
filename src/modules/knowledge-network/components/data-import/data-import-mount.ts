/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";

export type MappedImportMountCandidate = {
  identity: Record<string, string>;
  record: DataIngestionDatasetRecord;
};

export type MappedImportMountBuildResult = {
  candidates: MappedImportMountCandidate[];
  duplicateCount: number;
  missingPrimaryKeyCount: number;
  scannedCount: number;
  sheetMatchedCount: number;
};

export function buildMappedImportMountCandidates(
  records: DataIngestionDatasetRecord[],
  options: {
    allowedPrimaryKeyValues?: ReadonlySet<string>;
    primaryKeyColumn: string;
    primaryKeyProperty: string;
    sheetName?: string;
  },
): MappedImportMountBuildResult {
  const candidatesByKey = new Map<string, MappedImportMountCandidate>();
  let duplicateCount = 0;
  let missingPrimaryKeyCount = 0;
  let sheetMatchedCount = 0;

  for (const record of records) {
    if (options.sheetName) {
      const sheetName = record.payload.__sheet_name;
      if (typeof sheetName !== "string" || sheetName !== options.sheetName) {
        continue;
      }
    }
    sheetMatchedCount += 1;
    const rawIdentity = record.payload[options.primaryKeyColumn];
    if (rawIdentity === null || rawIdentity === undefined || typeof rawIdentity === "object") {
      missingPrimaryKeyCount += 1;
      continue;
    }
    const identityValue = String(rawIdentity).trim();
    if (!identityValue) {
      missingPrimaryKeyCount += 1;
      continue;
    }
    if (options.allowedPrimaryKeyValues && !options.allowedPrimaryKeyValues.has(identityValue)) {
      continue;
    }
    if (candidatesByKey.has(identityValue)) {
      duplicateCount += 1;
      continue;
    }
    candidatesByKey.set(identityValue, {
      identity: { [options.primaryKeyProperty]: identityValue },
      record,
    });
  }

  return {
    candidates: Array.from(candidatesByKey.values()),
    duplicateCount,
    missingPrimaryKeyCount,
    scannedCount: records.length,
    sheetMatchedCount,
  };
}
