/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { getStoredAccessToken } from "@/framework/auth/token-store";

const SPACES_PATH = "/api/copilot/data/spaces";
const DATASETS_PATH = "/api/copilot/data/datasets";
const PREVIEW_PATH = "/api/copilot/data/preview";
const IMPORT_PATH = "/api/copilot/data/import";
const MERGE_PATH = "/api/copilot/data/merge";

function withAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const token = getStoredAccessToken();
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  return headers;
}

async function requestJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: withAuthHeaders() });
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const rawError =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: unknown }).error
        : undefined;
    const fallback = /^\s*</.test(text)
      ? `服务暂时不可用（HTTP ${response.status}），请稍后重试`
      : text.slice(0, 200);
    const message = typeof rawError === "string" ? rawError : fallback;
    throw new Error(message || `请求失败（HTTP ${response.status}）`);
  }
  return payload as T;
}

export type DataImportSpace = {
  id: string;
  name: string;
  databaseLabel: string;
  isDefault: boolean;
};

export type DataImportDataset = {
  id: string;
  name: string;
  dataType: string;
  description: string;
  recordCount: number;
  targetTable: string;
  lastIngestedAt?: string;
  tableCount?: number;
  defaultTableId?: string;
  tables?: DataImportDatasetTable[];
};

export type DataImportReportGraph = {
  id: string;
  name: string;
  description: string;
  reportCount: number;
  currentVersionNumber: number;
  updatedAt?: string;
};

export type DataImportReportGraphRecordType = "entity" | "assertion" | "event";

export type DataImportDatasetTable = {
  id: string;
  datasetId: string;
  displayName: string;
  slug: string;
  isDefault: boolean;
  tableType: string;
  schemaSignature: string;
  fieldSchema: Array<Record<string, unknown>>;
  recordCount: number;
  currentVersionNumber: number;
  tableRevision: number;
};

export type DataImportSheet = {
  name: string;
  index: number;
  rowCount: number;
  columns: string[];
};

export type DataImportFieldType = "string" | "number" | "boolean" | "datetime";

export type DataImportFieldMapping = {
  sourceColumn: string;
  propertyName: string;
  type: DataImportFieldType;
  fixedValue?: string;
};

export type DataImportSourceField = {
  name: string;
  type: DataImportFieldType;
  distinctCount: number;
  nullRate: number;
  samples: string[];
};

export type DataImportObjectMapping = {
  objectTypeId: string;
  objectTypeName: string;
  primaryKeyColumn?: string;
  fields: DataImportFieldMapping[];
};

export type DataImportRoutingMode = "single" | "project";

export type DataImportMapping = {
  identityMode?: "system" | "business";
  routingMode?: DataImportRoutingMode;
  objects: DataImportObjectMapping[];
};

export type DataImportObjectType = {
  id: string;
  name: string;
  primaryKey?: string;
  primaryKeys?: string[];
  displayKey?: string;
  properties: Array<{ name: string; displayName: string; type: string }>;
};

export type DataImportStats = {
  rows: number;
  documents: number;
  skipped: number;
  issueCount: number;
  byObjectType?: Record<string, number>;
  skippedReasons?: Record<string, number>;
};

export type DataImportIssue = { row: number; field?: string; message: string };

export type DataImportSourceKind = "file" | "dataset" | "table" | "report_graph";

export type DataImportWriteMode = "replace" | "upsert";

export type DataImportWriteOptions = {
  writeMode?: DataImportWriteMode;
  watermarkField?: string;
  watermarkValue?: string;
  /** 原始行号（0 起）→ 剔除，不写入。 */
  excludeIndexes?: number[];
  /** 原始行号 → 单元格覆盖（列名 → 新值）。 */
  overrides?: Record<number, Record<string, unknown>>;
};

// Older Studio versions sent "replace" even when the user had made no choice.
function importWriteParams(options?: DataImportWriteOptions) {
  return options?.writeMode === "replace" ? { ...options, replaceScope: "all" } : options;
}

export type DataImportLastImport = {
  finishedAt: string;
  writeMode?: DataImportWriteMode;
  watermark?: { field: string; value?: string };
};

export type DataImportPreview = {
  dataset: DataImportDataset;
  table?: DataImportDatasetTable | null;
  tables?: DataImportDatasetTable[];
  sheets?: DataImportSheet[];
  sheetName?: string;
  mapping: DataImportMapping;
  objectTypes: DataImportObjectType[];
  sourceFields?: DataImportSourceField[];
  warnings: string[];
  stats: DataImportStats;
  documents: Record<string, Array<Record<string, unknown>>>;
  issues: DataImportIssue[];
  watermarkCandidates?: string[];
  rows?: Array<Record<string, unknown>>;
  lastImport?: DataImportLastImport;
};

export type DataImportObjectReport = {
  deleted?: number;
  objectTypeId: string;
  objectTypeName: string;
  written: number;
  failed: number;
  bound: boolean;
  resourceId?: string;
  resourceName?: string;
  watermark?: string;
  error?: string;
};

export type DataImportRelationReport = {
  relationTypeId: string;
  relationTypeName: string;
  sourceObjectTypeId: string;
  targetObjectTypeId: string;
  edgeCount: number;
  samples: Array<{ sourceId: string; targetId: string }>;
  note?: string;
};

export type DataImportReport = {
  ok: boolean;
  networkId: string;
  datasetId: string;
  startedAt: string;
  finishedAt: string;
  elapsedMs: number;
  objects: DataImportObjectReport[];
  relations?: DataImportRelationReport[];
  issues: DataImportIssue[];
  writeMode?: DataImportWriteMode;
  watermark?: { field: string; value?: string };
  sourceLabel?: string;
  routingMode?: DataImportRoutingMode;
  routing?: {
    total: number;
    assigned: number;
    skipped: number;
    byObjectType: Record<string, number>;
    skippedReasons?: Record<string, number>;
    deduped?: number;
  };
  error?: string;
};

export async function listDataImportSpaces(): Promise<DataImportSpace[]> {
  const payload = await requestJson<{ ok: boolean; spaces?: DataImportSpace[] }>(SPACES_PATH, {
    method: "GET",
  });
  return payload.spaces ?? [];
}

export async function listDataImportDatasets(spaceId: string): Promise<DataImportDataset[]> {
  const payload = await requestJson<{ ok: boolean; datasets?: DataImportDataset[] }>(
    `${DATASETS_PATH}?spaceId=${encodeURIComponent(spaceId)}`,
    { method: "GET" },
  );
  return payload.datasets ?? [];
}

export async function listDataImportReportGraphs(
  spaceId: string,
): Promise<DataImportReportGraph[]> {
  const payload = await requestJson<{
    ok: boolean;
    reportGraphs?: DataImportReportGraph[];
  }>(
    `/api/copilot/data/report-graphs?spaceId=${encodeURIComponent(spaceId)}`,
    { method: "GET" },
  );
  return payload.reportGraphs ?? [];
}

export async function listDataImportSheets(
  spaceId: string,
  datasetId: string,
): Promise<DataImportSheet[]> {
  const payload = await requestJson<{ ok: boolean; sheets?: DataImportSheet[] }>(
    `${DATASETS_PATH}/${encodeURIComponent(datasetId)}/sheets?spaceId=${encodeURIComponent(spaceId)}`,
    { method: "GET" },
  );
  return payload.sheets ?? [];
}

export async function listDataImportDatasetTables(
  spaceId: string,
  datasetId: string,
): Promise<DataImportDatasetTable[]> {
  const payload = await requestJson<{
    ok: boolean;
    tables?: DataImportDatasetTable[];
  }>(
    `${DATASETS_PATH}/${encodeURIComponent(datasetId)}/tables?spaceId=${encodeURIComponent(spaceId)}`,
    { method: "GET" },
  );
  return payload.tables ?? [];
}

export async function previewDataImport(input: {
  spaceId: string;
  datasetId: string;
  tableId?: string;
  networkId: string;
  mapping?: DataImportMapping;
  sheetName?: string;
  allowFallback?: boolean;
}): Promise<DataImportPreview> {
  const payload = await requestJson<{ ok: boolean } & DataImportPreview>(PREVIEW_PATH, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return payload;
}

export async function previewDataReportGraph(input: {
  spaceId: string;
  networkId: string;
  graphId: string;
  recordType: DataImportReportGraphRecordType;
  mapping?: DataImportMapping;
  allowFallback?: boolean;
}): Promise<DataImportPreview> {
  const payload = await requestJson<{ ok: boolean } & DataImportPreview>(
    "/api/copilot/data/report-graph/preview",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return payload;
}

export type DataImportRow = Record<string, unknown>;

export async function fetchDataImportRows(input: {
  spaceId: string;
  datasetId: string;
  tableId?: string;
  sheetName?: string;
  limit?: number;
}): Promise<DataImportRow[]> {
  const payload = await requestJson<{ ok: boolean; rows: DataImportRow[] }>(
    "/api/copilot/data/rows",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return payload.rows ?? [];
}

function withAuthOnly(): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = getStoredAccessToken();
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  return headers;
}

async function requestMultipart<T>(url: string, form: FormData): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: withAuthOnly(), body: form });
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const rawError =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: unknown }).error
        : undefined;
    const fallback = /^\s*</.test(text)
      ? `服务暂时不可用（HTTP ${response.status}），请稍后重试`
      : text.slice(0, 200);
    const message = typeof rawError === "string" ? rawError : fallback;
    throw new Error(message || `请求失败（HTTP ${response.status}）`);
  }
  return payload as T;
}

export type DataImportFilePreview = {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: number;
  sampleRows: Array<Record<string, unknown>>;
  mapping: DataImportMapping;
  objectTypes: DataImportObjectType[];
  sourceFields?: DataImportSourceField[];
  warnings: string[];
  stats: DataImportStats;
  documents: Record<string, Array<Record<string, unknown>>>;
  issues: DataImportIssue[];
  watermarkCandidates?: string[];
  lastImport?: DataImportLastImport;
};

export async function previewDataFile(input: {
  file: File;
  networkId: string;
  mapping?: DataImportMapping;
}): Promise<DataImportFilePreview> {
  const form = new FormData();
  form.append("networkId", input.networkId);
  if (input.mapping) form.append("mapping", JSON.stringify(input.mapping));
  form.append("file", input.file, input.file.name);
  const payload = await requestMultipart<{ ok: boolean } & DataImportFilePreview>(
    "/api/copilot/data/file/preview",
    form,
  );
  return payload;
}

export async function runDataFileImport(input: {
  file: File;
  networkId: string;
  mapping: DataImportMapping;
  options?: DataImportWriteOptions;
}): Promise<DataImportReport> {
  const form = new FormData();
  form.append("networkId", input.networkId);
  form.append("mapping", JSON.stringify(input.mapping));
  if (input.options?.writeMode) form.append("writeMode", input.options.writeMode);
  if (input.options?.writeMode === "replace") form.append("replaceScope", "all");
  if (input.options?.watermarkField) form.append("watermarkField", input.options.watermarkField);
  if (input.options?.watermarkValue) form.append("watermarkValue", input.options.watermarkValue);
  form.append("file", input.file, input.file.name);
  const payload = await requestMultipart<{ ok: boolean; report: DataImportReport }>(
    "/api/copilot/data/file/import",
    form,
  );
  return payload.report;
}

export async function runDataImport(input: {
  spaceId: string;
  datasetId: string;
  tableId?: string;
  networkId: string;
  mapping: DataImportMapping;
  sheetName?: string;
  options?: DataImportWriteOptions;
}): Promise<DataImportReport> {
  const payload = await requestJson<{ ok: boolean; report: DataImportReport }>(IMPORT_PATH, {
    method: "POST",
    body: JSON.stringify({
      spaceId: input.spaceId,
      datasetId: input.datasetId,
      tableId: input.tableId,
      networkId: input.networkId,
      mapping: input.mapping,
      sheetName: input.sheetName,
      ...importWriteParams(input.options),
    }),
  });
  return payload.report;
}

export async function runDataReportGraphImport(input: {
  spaceId: string;
  networkId: string;
  graphId: string;
  recordType: DataImportReportGraphRecordType;
  mapping: DataImportMapping;
  options?: DataImportWriteOptions;
}): Promise<DataImportReport> {
  const payload = await requestJson<{ ok: boolean; report: DataImportReport }>(
    "/api/copilot/data/report-graph/import",
    {
      method: "POST",
      body: JSON.stringify({
        spaceId: input.spaceId,
        networkId: input.networkId,
        graphId: input.graphId,
        recordType: input.recordType,
        mapping: input.mapping,
        ...importWriteParams(input.options),
      }),
    },
  );
  return payload.report;
}

export type DataImportSheetLink = {
  leftDatasetId: string;
  leftLabel: string;
  rightDatasetId: string;
  rightLabel: string;
  leftColumn?: string;
  rightColumn?: string;
  column: string;
  matchRate: number;
};

export type DataImportMergeResult = {
  joinKey: string;
  sourceCount: number;
  recordCount: number;
  links: DataImportSheetLink[];
  report: DataImportReport;
};

const SHEET_LINKS_PATH = "/api/copilot/data/sheet-links";

export async function fetchSheetLinks(input: {
  spaceId: string;
  datasets: Array<{ datasetId: string; tableId?: string; label?: string }>;
}): Promise<DataImportSheetLink[]> {
  const payload = await requestJson<{ ok: boolean; links: DataImportSheetLink[] }>(
    SHEET_LINKS_PATH,
    {
      method: "POST",
      body: JSON.stringify({
        spaceId: input.spaceId || "default",
        datasets: input.datasets,
      }),
    },
  );
  return payload.links ?? [];
}

export type DataImportDatasetObjectBinding = {
  objectTypeId: string;
  fields: Array<{
    sourceColumn: string;
    propertyName: string;
  }>;
};

export type DataImportDatasetBinding = {
  datasetId: string;
  objects: DataImportDatasetObjectBinding[];
};

export type DataImportSheetLinkRelationCandidate = {
  relationId: string;
  relationName: string;
  sourceObjectTypeId: string;
  targetObjectTypeId: string;
  sourceDatasetId: string;
  targetDatasetId: string;
  sourceProperty: string;
  targetProperty: string;
  column: string;
  matchRate: number;
};

function mappedProperty(binding: DataImportDatasetObjectBinding, sourceColumn: string): string {
  return (
    binding.fields.find((field) => field.sourceColumn === sourceColumn)?.propertyName ??
    sourceColumn
  );
}

/**
 * 把工作表之间的公共列探测结果转换成关系类型连接字段。
 * 只处理端点对象类与关系定义完全匹配的组合；关系方向以关系类型定义为准。
 */
export function resolveSheetLinkRelationMappings(input: {
  selectedDatasetIds?: Iterable<string>;
  links: DataImportSheetLink[];
  datasets: DataImportDatasetBinding[];
  relations: DataImportRelationMapping[];
}): {
  candidates: DataImportSheetLinkRelationCandidate[];
  skipped: number;
} {
  const datasetById = new Map(input.datasets.map((item) => [item.datasetId, item]));
  const selectedDatasetIds = input.selectedDatasetIds
    ? new Set(
        Array.from(input.selectedDatasetIds, (value) => String(value).split("::")[0] ?? value),
      )
    : null;
  const candidates = new Map<string, DataImportSheetLinkRelationCandidate>();
  let skipped = 0;

  for (const link of input.links) {
    if (
      selectedDatasetIds &&
      (!selectedDatasetIds.has(link.leftDatasetId) || !selectedDatasetIds.has(link.rightDatasetId))
    ) {
      continue;
    }
    const left = datasetById.get(link.leftDatasetId);
    const right = datasetById.get(link.rightDatasetId);
    const leftColumn = link.leftColumn ?? link.column;
    const rightColumn = link.rightColumn ?? link.column;
    const displayColumn =
      leftColumn === rightColumn ? leftColumn : `${leftColumn} → ${rightColumn}`;
    let matched = false;
    if (left && right) {
      for (const leftObject of left.objects) {
        for (const rightObject of right.objects) {
          for (const relation of input.relations) {
            const forward =
              leftObject.objectTypeId === relation.sourceObjectTypeId &&
              rightObject.objectTypeId === relation.targetObjectTypeId;
            const reverse =
              leftObject.objectTypeId === relation.targetObjectTypeId &&
              rightObject.objectTypeId === relation.sourceObjectTypeId;
            if (!forward && !reverse) continue;

            const candidate: DataImportSheetLinkRelationCandidate = reverse
              ? {
                  relationId: relation.id,
                  relationName: relation.name,
                  sourceObjectTypeId: relation.sourceObjectTypeId,
                  targetObjectTypeId: relation.targetObjectTypeId,
                  sourceDatasetId: link.rightDatasetId,
                  targetDatasetId: link.leftDatasetId,
                  sourceProperty: mappedProperty(rightObject, rightColumn),
                  targetProperty: mappedProperty(leftObject, leftColumn),
                  column: displayColumn,
                  matchRate: link.matchRate,
                }
              : {
                  relationId: relation.id,
                  relationName: relation.name,
                  sourceObjectTypeId: relation.sourceObjectTypeId,
                  targetObjectTypeId: relation.targetObjectTypeId,
                  sourceDatasetId: link.leftDatasetId,
                  targetDatasetId: link.rightDatasetId,
                  sourceProperty: mappedProperty(leftObject, leftColumn),
                  targetProperty: mappedProperty(rightObject, rightColumn),
                  column: displayColumn,
                  matchRate: link.matchRate,
                };
            const key = candidate.relationId;
            const previous = candidates.get(key);
            if (!previous || candidate.matchRate > previous.matchRate) {
              candidates.set(key, candidate);
            }
            matched = true;
          }
        }
      }
    }
    if (!matched) skipped += 1;
  }

  return {
    candidates: Array.from(candidates.values()).sort(
      (left, right) =>
        right.matchRate - left.matchRate ||
        left.relationName.localeCompare(right.relationName, "zh-CN"),
    ),
    skipped,
  };
}

export async function runMergedDataImport(input: {
  spaceId: string;
  networkId: string;
  sheets: Array<{ datasetId: string; tableId?: string; sheetName?: string; label?: string }>;
  options?: DataImportWriteOptions;
}): Promise<DataImportMergeResult> {
  const payload = await requestJson<{ ok: boolean } & DataImportMergeResult>(MERGE_PATH, {
    method: "POST",
    body: JSON.stringify({
      spaceId: input.spaceId,
      networkId: input.networkId,
      sheets: input.sheets,
      ...importWriteParams(input.options),
    }),
  });
  return {
    joinKey: payload.joinKey,
    sourceCount: payload.sourceCount,
    recordCount: payload.recordCount,
    links: payload.links ?? [],
    report: payload.report,
  };
}

const RELATION_MAPPINGS_PATH = "/api/copilot/data/relation-mappings";
const RELATION_MAPPING_PATH = "/api/copilot/data/relation-mapping";

export type DataImportRelationMapping = {
  id: string;
  name: string;
  type?: string;
  sourceObjectTypeId: string;
  targetObjectTypeId: string;
  sourceProperty: string;
  targetProperty: string;
  validFromProperty?: string;
  validToProperty?: string;
};

const GENERIC_JOIN_KEYS = new Set(["id", "ref"]);

const HIERARCHY_KEY_PATTERN = /(parent|pid|上级|父|ref)/i;

function relationValueSet(
  rows: Array<Record<string, unknown>>,
  key: string,
  limit = 500,
): Set<string> {
  const values = new Set<string>();
  for (const row of rows) {
    const raw = row[key];
    if (typeof raw !== "string" && typeof raw !== "number" && typeof raw !== "boolean") continue;
    const text = String(raw).trim();
    if (!text) continue;
    values.add(text);
    if (values.size >= limit) break;
  }
  return values;
}

export type DataImportRelationJoinSuggestion = {
  relationId: string;
  sourceProperty: string;
  targetProperty: string;
  column: string;
  score: number;
};

/**
 * 根据预览文档里两端实例的字段值重合度，推断关系的连接字段。
 * 用于导入前自动补齐「关系连接属性」，避免手工逐条配置。
 */
export function suggestRelationJoins(input: {
  relations: DataImportRelationMapping[];
  documents: Record<string, Array<Record<string, unknown>>>;
  objectTypes: Array<{ id: string; primaryKey?: string }>;
}): DataImportRelationJoinSuggestion[] {
  const primaryKeys = new Map(input.objectTypes.map((item) => [item.id, item.primaryKey ?? ""]));
  const suggestions: DataImportRelationJoinSuggestion[] = [];
  for (const relation of input.relations) {
    const sourceRows = input.documents[relation.sourceObjectTypeId];
    const targetRows = input.documents[relation.targetObjectTypeId];
    if (!sourceRows?.length || !targetRows?.length) continue;
    const sourceKeys = Object.keys(sourceRows[0]);
    const targetKeySet = new Set(Object.keys(targetRows[0]));
    const candidates: Array<{ key: string; score: number }> = [];
    for (const key of sourceKeys) {
      if (!targetKeySet.has(key)) continue;
      const left = relationValueSet(sourceRows, key);
      const right = relationValueSet(targetRows, key);
      if (left.size === 0 || right.size === 0) continue;
      let matched = 0;
      for (const value of left) {
        if (right.has(value)) matched += 1;
      }
      if (matched === 0) continue;
      candidates.push({ key, score: matched / Math.min(left.size, right.size) });
    }
    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const targetPrimary = primaryKeys.get(relation.targetObjectTypeId) ?? "";
      const aPrimary = a.key === targetPrimary;
      const bPrimary = b.key === targetPrimary;
      if (aPrimary !== bPrimary) return aPrimary ? -1 : 1;
      const aGeneric = GENERIC_JOIN_KEYS.has(a.key);
      const bGeneric = GENERIC_JOIN_KEYS.has(b.key);
      if (aGeneric !== bGeneric) return aGeneric ? 1 : -1;
      return a.key.localeCompare(b.key);
    });
    const isSelf = relation.sourceObjectTypeId === relation.targetObjectTypeId;
    const picked = candidates.find((candidate) => {
      if (candidate.score < 0.6) return false;
      const generic = GENERIC_JOIN_KEYS.has(candidate.key);
      if (isSelf) {
        if (generic) return false;
        if (!HIERARCHY_KEY_PATTERN.test(candidate.key)) return false;
      } else if (generic && candidate.score < 0.999) {
        return false;
      }
      if (relation.sourceProperty === candidate.key && relation.targetProperty === candidate.key) {
        return false;
      }
      return true;
    });
    if (!picked) continue;
    suggestions.push({
      relationId: relation.id,
      sourceProperty: picked.key,
      targetProperty: picked.key,
      column: picked.key,
      score: picked.score,
    });
  }
  return suggestions;
}

export async function listDataImportRelationMappings(
  networkId: string,
): Promise<DataImportRelationMapping[]> {
  const payload = await requestJson<{ ok: boolean; items?: DataImportRelationMapping[] }>(
    `${RELATION_MAPPINGS_PATH}?networkId=${encodeURIComponent(networkId)}`,
    { method: "GET" },
  );
  return payload.items ?? [];
}

export type DataImportCreatedProperty = {
  objectTypeId: string;
  objectTypeName?: string;
  propertyName: string;
  side: "source" | "target";
};

export async function saveDataImportRelationMapping(input: {
  networkId: string;
  relationTypeId: string;
  sourceProperty: string;
  targetProperty: string;
  autoCreate?: boolean;
  validFromProperty?: string;
  validToProperty?: string;
}): Promise<{ item: DataImportRelationMapping; createdProperties: DataImportCreatedProperty[] }> {
  const payload = await requestJson<{
    ok: boolean;
    item: DataImportRelationMapping;
    createdProperties?: DataImportCreatedProperty[];
  }>(RELATION_MAPPING_PATH, { method: "POST", body: JSON.stringify(input) });
  return { item: payload.item, createdProperties: payload.createdProperties ?? [] };
}

export type DataImportConnection = {
  id: string;
  name: string;
  connectorType: string;
  database?: string;
};

export type DataImportTable = {
  id: string;
  name: string;
  category: string;
  sourceIdentifier: string;
  fields: string[];
};

export async function listDataImportConnections(): Promise<
  { ok: true; connections: DataImportConnection[] } | { ok: false; error: string }
> {
  try {
    const payload = await requestJson<{
      ok: boolean;
      connections?: DataImportConnection[];
      error?: string;
    }>("/api/copilot/data/connections", { method: "GET", headers: withAuthOnly() });
    return { ok: true, connections: payload.connections ?? [] };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "连接列表获取失败" };
  }
}

export async function listDataImportTables(
  catalogId: string,
): Promise<{ ok: true; tables: DataImportTable[] } | { ok: false; error: string }> {
  try {
    const payload = await requestJson<{ ok: boolean; tables?: DataImportTable[]; error?: string }>(
      `/api/copilot/data/connections/${encodeURIComponent(catalogId)}/tables`,
      { method: "GET", headers: withAuthOnly() },
    );
    return { ok: true, tables: payload.tables ?? [] };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "表列表获取失败" };
  }
}

export type DataImportConnectionPreview = DataImportPreview & {
  tableName: string;
  rows: number;
};

export async function previewDataConnection(input: {
  networkId: string;
  catalogId: string;
  resourceId: string;
  tableName: string;
  mapping?: DataImportMapping;
}): Promise<DataImportConnectionPreview> {
  const payload = await requestJson<{ ok: boolean } & DataImportConnectionPreview>(
    "/api/copilot/data/connection/preview",
    {
      method: "POST",
      headers: { ...withAuthOnly(), "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  return payload;
}

export async function runDataConnectionImport(input: {
  networkId: string;
  catalogId: string;
  resourceId: string;
  tableName: string;
  mapping: DataImportMapping;
  options?: DataImportWriteOptions;
}): Promise<DataImportReport> {
  const { options, ...source } = input;
  const payload = await requestJson<{ ok: boolean; report: DataImportReport }>(
    "/api/copilot/data/connection/import",
    {
      method: "POST",
      headers: { ...withAuthOnly(), "content-type": "application/json" },
      body: JSON.stringify({ ...source, ...importWriteParams(options) }),
    },
  );
  return payload.report;
}

export type DataProvenanceField = {
  propertyName: string;
  sourceColumn?: string;
  type?: string;
  mapped?: boolean;
};

export type DataProvenanceObject = {
  objectTypeId: string;
  objectTypeName: string;
  resourceId?: string;
  resourceName?: string;
  bound: boolean;
  sourceLabel?: string;
  sourceKind?: DataImportSourceKind;
  sourceName?: string;
  importedAt?: string;
  writeMode?: DataImportWriteMode;
  written?: number;
  fields: DataProvenanceField[];
};

export type DataProvenanceBatch = {
  sourceLabel: string;
  sourceKind?: DataImportSourceKind;
  sourceName?: string;
  writeMode?: DataImportWriteMode;
  finishedAt?: string;
  elapsedMs?: number;
  written: number;
  failed: number;
  objects: Array<{ objectTypeName: string; written: number; failed: number }>;
  relations: Array<{ relationTypeName: string; edgeCount: number }>;
};

export type DataProvenanceRelation = {
  relationTypeId: string;
  relationTypeName: string;
  sourceObjectTypeId?: string;
  targetObjectTypeId?: string;
  sourceProperty?: string;
  targetProperty?: string;
  edgeCount?: number;
};

export type DataProvenance = {
  networkId: string;
  generatedAt: string;
  objects: DataProvenanceObject[];
  batches: DataProvenanceBatch[];
  relations: DataProvenanceRelation[];
};

export async function getDataProvenance(networkId: string): Promise<DataProvenance> {
  const payload = await requestJson<{ ok: boolean; provenance: DataProvenance }>(
    `/api/copilot/data/provenance?networkId=${encodeURIComponent(networkId)}`,
    { headers: withAuthOnly() },
  );
  return payload.provenance;
}
