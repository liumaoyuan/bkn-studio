/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type ImportablePreflightRow = {
  id: string;
  rows: number;
  objects: string[];
  lastIngestedAt?: string;
};

export type PreflightSelectionMode = "all" | "none";

/** 同一批入库的多个数据集，入库时间通常只相差几分钟。 */
const INGESTION_BATCH_GAP_MS = 10 * 60 * 1000;

type PreflightSheetLinkLike = {
  leftDatasetId: string;
  rightDatasetId: string;
  leftColumn?: string;
  rightColumn?: string;
  column: string;
  matchRate: number;
};

const NON_BUSINESS_JOIN_COLUMN =
  /(^|_)(batch|batch_id|batch_no|ingest_batch|etl_batch|load_batch|created_at|updated_at|recorded_at|inserted_at|ingested_at|collected_at|modified_at|changed_at|timestamp|ts|date|time|source_system|source|status|state|level)(_|$)/i;

export function isNormalBatchImportable(row: ImportablePreflightRow): boolean {
  return row.rows > 0 && row.objects.length === 1;
}

export function fullPreflightRowCount(...counts: Array<number | undefined>): number {
  return Math.max(
    0,
    ...counts
      .filter((count): count is number => typeof count === "number" && Number.isFinite(count))
      .map((count) => Math.max(0, count)),
  );
}

export function isWideMappingUnderrouted(
  mappingObjectCount: number,
  routedObjectCount: number,
): boolean {
  return mappingObjectCount > 1 && routedObjectCount < 2;
}

export function initialPreflightSelection(
  rows: readonly ImportablePreflightRow[],
  mode: PreflightSelectionMode,
): string[] {
  if (mode === "none") return [];
  const candidates = rows
    .map((row, index) => ({
      index,
      row,
      timestamp: Date.parse(row.lastIngestedAt ?? ""),
    }))
    .filter(({ row }) => isNormalBatchImportable(row));
  if (candidates.length === 0) return [];

  // 先把“同一批入库”的数据集归为一组：按入库时间倒序，每批最多跨固定时间窗口。
  // 不能用“相邻间隔”切组，否则数据持续入库时会被一路串成同一批。
  // 没有入库时间的记录归到“未知时间”组，保持原有按顺序贪心的行为。
  const ordered = candidates.slice().sort((left, right) => {
    const leftValid = Number.isFinite(left.timestamp);
    const rightValid = Number.isFinite(right.timestamp);
    if (leftValid !== rightValid) return leftValid ? -1 : 1;
    if (leftValid && rightValid && left.timestamp !== right.timestamp) {
      return right.timestamp - left.timestamp;
    }
    return left.index - right.index;
  });
  const batches: Array<typeof ordered> = [];
  let currentBatch: typeof ordered = [];
  let batchStartTimestamp: number | undefined;
  for (const candidate of ordered) {
    const timestamp = Number.isFinite(candidate.timestamp) ? candidate.timestamp : undefined;
    const sameBatch =
      currentBatch.length === 0 ||
      (timestamp === undefined && batchStartTimestamp === undefined) ||
      (timestamp !== undefined &&
        batchStartTimestamp !== undefined &&
        batchStartTimestamp - timestamp <= INGESTION_BATCH_GAP_MS);
    if (!sameBatch) {
      batches.push(currentBatch);
      currentBatch = [];
      batchStartTimestamp = undefined;
    }
    currentBatch.push(candidate);
    if (batchStartTimestamp === undefined) {
      batchStartTimestamp = timestamp;
    }
  }
  if (currentBatch.length > 0) batches.push(currentBatch);

  // 优先选择能覆盖最多对象的一批，覆盖率相同时取入库时间最新的一批。
  const batchScore = (batch: typeof ordered) => {
    const objects = new Set<string>();
    let latest = Number.NEGATIVE_INFINITY;
    for (const { row, timestamp } of batch) {
      row.objects.forEach((objectType) => objects.add(objectType));
      if (Number.isFinite(timestamp)) latest = Math.max(latest, timestamp);
    }
    return { coverage: objects.size, latest };
  };
  let chosen = batches[0];
  let chosenScore = batchScore(chosen);
  for (const batch of batches.slice(1)) {
    const score = batchScore(batch);
    if (
      score.coverage > chosenScore.coverage ||
      (score.coverage === chosenScore.coverage && score.latest > chosenScore.latest)
    ) {
      chosen = batch;
      chosenScore = score;
    }
  }

  // 在同一批内每个对象只取最新的一条，避免同一批里重复写入同一对象类。
  const selected: Array<{ id: string; index: number }> = [];
  const coveredObjects = new Set<string>();
  for (const { row, index } of chosen) {
    if (row.objects.every((objectType) => coveredObjects.has(objectType))) {
      continue;
    }
    selected.push({ id: row.id, index });
    row.objects.forEach((objectType) => coveredObjects.add(objectType));
  }
  return selected.sort((left, right) => left.index - right.index).map((item) => item.id);
}

/**
 * 判断已选数据集是否可以“合并导入”：
 * 只有所有已选数据集共享同一个同名列（与后端 pickJoinKey 的行为一致）时才返回该列名。
 */
export function mergeableJoinColumn(
  selectedRows: readonly ImportablePreflightRow[],
  links: readonly PreflightSheetLinkLike[],
): string {
  const datasetIds = new Set(selectedRows.map((row) => row.id.split("::")[0] || row.id));
  if (datasetIds.size < 2) return "";
  const coveredByColumn = new Map<string, Set<string>>();
  for (const link of links) {
    if (!datasetIds.has(link.leftDatasetId) || !datasetIds.has(link.rightDatasetId)) {
      continue;
    }
    const leftColumn = (link.leftColumn ?? link.column).trim();
    const rightColumn = (link.rightColumn ?? link.column).trim();
    if (!leftColumn || leftColumn !== rightColumn) continue;
    if (NON_BUSINESS_JOIN_COLUMN.test(leftColumn)) continue;
    const covered = coveredByColumn.get(leftColumn) ?? new Set<string>();
    covered.add(link.leftDatasetId);
    covered.add(link.rightDatasetId);
    coveredByColumn.set(leftColumn, covered);
  }
  for (const [column, covered] of coveredByColumn) {
    if (Array.from(datasetIds).every((datasetId) => covered.has(datasetId))) {
      return column;
    }
  }
  return "";
}

export function duplicatePreflightObjectTypes(rows: readonly ImportablePreflightRow[]): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.rows <= 0 || row.objects.length === 0) continue;
    for (const objectType of row.objects) {
      counts.set(objectType, (counts.get(objectType) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .map(([objectType]) => objectType);
}

export function chosenImportablePreflightRows<T extends ImportablePreflightRow>(
  rows: readonly T[],
  selectedIds: Iterable<string>,
): T[] {
  const selected = new Set(selectedIds);
  return rows.filter((row) => selected.has(row.id) && isNormalBatchImportable(row));
}

export function orderPreflightRowsForReview<T extends ImportablePreflightRow>(
  rows: readonly T[],
): T[] {
  const importable: T[] = [];
  const attention: T[] = [];
  for (const row of rows) {
    if (row.rows > 0 && row.objects.length > 0) importable.push(row);
    else attention.push(row);
  }
  return [...importable, ...attention];
}
