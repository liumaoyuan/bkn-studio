/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import i18n from "@/app/locales/i18n";
import { http } from "@/framework/request/http";
import type {
  CatalogResource,
  ResourceListQuery,
  ResourcePreviewQuery,
  ResourcePreviewResult,
} from "@/modules/data-catalog/types/data-catalog";
import {
  catalogMatchesIngestionEndpoint,
  parseIngestionDatabaseEndpoint,
} from "@/modules/data-ingestion/services/ingestion-catalog-sync.service";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import { getCatalog, listCatalogs, type CatalogRecord } from "@/shared/catalog";

export const DATA_INGESTION_CATALOG_ID = "data-ingestion";
const DATASET_RESOURCE_PREFIX = "data-ingestion:dataset:";
const TABLE_RESOURCE_PREFIX = "data-ingestion:table:";

type ControlDatabaseStatus = {
  configured: boolean;
  database_label: string;
};

type IngestionSpace = {
  id: string;
  name: string;
  database_label: string;
};

type IngestionDataset = {
  created_at: string;
  data_type: string;
  description: string;
  id: string;
  last_ingested_at: string | null;
  name: string;
  record_count: number;
  slug: string;
  target_table: string;
  table_count?: number;
  default_table_id?: string;
  tables?: IngestionTable[];
};

type IngestionTable = {
  id: string;
  dataset_id: string;
  display_name: string;
  slug: string;
  is_default: boolean;
  table_type: string;
  schema_signature: string;
  field_schema: Array<Record<string, unknown>>;
  record_count: number;
  current_version_number: number;
  table_revision: number;
  publication_status: string;
  quality_status: string;
};

type IngestionDatasetSchema = {
  fields: Array<{
    data_type: string;
    name: string;
    nullable: boolean;
  }>;
};

type IngestionRecordsResponse = {
  items: Array<{
    payload: Record<string, unknown>;
  }>;
  total: number;
};

type SpaceDataset = {
  dataset: IngestionDataset;
  space: IngestionSpace;
};

type IngestionCatalogBinding = {
  databaseLabel: string;
  spaceId: string;
  spaceName: string;
  catalogId: string | null;
};

export type IngestionDatasetTableSummary = {
  displayName: string;
  fieldCount: number;
  id: string;
  isDefault: boolean;
  recordCount: number;
  resourceId: string;
};

export const matchIngestionSpaceCatalog = (
  space: Pick<IngestionSpace, "name" | "database_label">,
  catalogs: CatalogRecord[],
) => {
  const endpoint = parseIngestionDatabaseEndpoint(space.database_label ?? "");
  const matched = catalogs.find((catalog) =>
    catalogMatchesIngestionEndpoint(catalog, endpoint, space.name),
  );
  return matched?.id ?? null;
};

/**
 * 数据空间 -> 平台数据连接（catalog）的映射。
 * 数据空间绑定的是某个 MySQL 连接上的库，数据集应该出现在那个连接下，而不是伪造一个「数据入库」目录。
 */
export async function listIngestionCatalogBindings(): Promise<IngestionCatalogBinding[]> {
  const spaces = await listControlSpaces().catch(() => []);
  if (spaces.length === 0) {
    return [];
  }
  const loadPhysicalCatalogs = async () => {
    const summaries = await listCatalogs(
      { direction: "asc", keyword: "", page: 1, pageSize: 200, type: "physical" },
      { skipErrorToast: true },
    )
      .then((result) => result.items)
      .catch(() => []);
    // 列表接口不返回 connector_config，必须逐个拉详情才能按库名匹配数据空间。
    return Promise.all(
      summaries.map((summary) =>
        getCatalog(summary.id, { skipErrorToast: true })
          .then((detail) => detail ?? summary)
          .catch(() => summary),
      ),
    );
  };
  const buildBindings = (catalogs: CatalogRecord[]) =>
    spaces.map((space) => ({
      databaseLabel: space.database_label ?? "",
      spaceId: space.id,
      spaceName: space.name,
      catalogId: matchIngestionSpaceCatalog(space, catalogs),
    }));

  let bindings = buildBindings(await loadPhysicalCatalogs());
  const unbound = bindings.filter((binding) => binding.catalogId === null);
  if (unbound.length > 0) {
    // Existing spaces created before catalog sync existed repair themselves once the
    // current user has task-manage permission. Permission failures remain a fallback
    // to the built-in ingestion view instead of breaking the data catalog.
    const results = await Promise.allSettled(
      unbound.map(async (binding) => dataIngestionService.syncDataSpaceCatalog(binding.spaceId)),
    );
    if (results.some((result) => result.status === "fulfilled")) {
      bindings = buildBindings(await loadPhysicalCatalogs());
    }
  }
  return bindings;
}

function scopedConfig(spaceId: string) {
  return {
    headers: {
      "x-data-ingestion-space": spaceId,
    },
    skipErrorToast: true,
  };
}

function resourceId(spaceId: string, datasetId: string) {
  return `${DATASET_RESOURCE_PREFIX}${encodeURIComponent(spaceId)}:${encodeURIComponent(datasetId)}`;
}

function tableResourceId(spaceId: string, datasetId: string, tableId: string) {
  return `${TABLE_RESOURCE_PREFIX}${encodeURIComponent(spaceId)}:${encodeURIComponent(datasetId)}:${encodeURIComponent(tableId)}`;
}

export function isMultiTableIngestionDatasetResource(
  resource: Pick<CatalogResource, "category" | "id" | "tags">,
): boolean {
  return (
    resource.category === "dataset" &&
    resource.id.startsWith(DATASET_RESOURCE_PREFIX) &&
    Boolean(resource.tags?.includes("multi_table"))
  );
}

function parseResourceId(
  id: string,
):
  | { kind: "dataset"; datasetId: string; spaceId: string }
  | { kind: "table"; datasetId: string; spaceId: string; tableId: string }
  | null {
  if (id.startsWith(DATASET_RESOURCE_PREFIX)) {
    const [spaceId, datasetId] = id
      .slice(DATASET_RESOURCE_PREFIX.length)
      .split(":")
      .map((value) => decodeURIComponent(value));
    return spaceId && datasetId ? { kind: "dataset", datasetId, spaceId } : null;
  }
  if (!id.startsWith(TABLE_RESOURCE_PREFIX)) {
    return null;
  }
  const [spaceId, datasetId, tableId] = id
    .slice(TABLE_RESOURCE_PREFIX.length)
    .split(":")
    .map((value) => decodeURIComponent(value));
  return spaceId && datasetId && tableId ? { kind: "table", datasetId, spaceId, tableId } : null;
}

export async function listControlSpaces(): Promise<IngestionSpace[]> {
  const status = await http
    .get<ControlDatabaseStatus>("/data-ingestion/bootstrap/status", {
      skipErrorToast: true,
    })
    .then((response) => response.data);
  if (!status.configured) {
    return [];
  }
  return http
    .get<IngestionSpace[]>("/data-ingestion/spaces", { skipErrorToast: true })
    .then((response) => response.data);
}

async function listDatasetsForSpace(space: IngestionSpace, keyword: string) {
  const datasets = await http
    .get<IngestionDataset[]>("/data-ingestion/datasets", {
      ...scopedConfig(space.id),
      params: { q: keyword.trim() || undefined },
    })
    .then((response) => response.data);
  return datasets.map((dataset) => ({ dataset, space }));
}

async function listAllDatasets(keyword = ""): Promise<SpaceDataset[]> {
  const spaces = await listControlSpaces();
  return (await Promise.all(spaces.map((space) => listDatasetsForSpace(space, keyword)))).flat();
}

function mapDataset(item: SpaceDataset, catalogId: string): CatalogResource {
  const updatedAt = item.dataset.last_ingested_at || item.dataset.created_at;
  return {
    catalogId,
    category: "dataset",
    columnCount: null,
    createTime: item.dataset.created_at,
    description: item.dataset.description,
    enabled: true,
    expectedUpdateTime: Date.parse(updatedAt) || 0,
    id: resourceId(item.space.id, item.dataset.id),
    localIndexStatus: "unavailable",
    name: item.dataset.name,
    operations: ["view_detail", "query_data"],
    rowCount: item.dataset.record_count,
    schema: [],
    schemaName: parseIngestionDatabaseEndpoint(item.space.database_label)?.databaseName,
    sourceIdentifier: `${item.space.name} / ${item.dataset.slug}`,
    status: "active",
    tags: [
      item.dataset.data_type,
      ...((item.dataset.tables?.length ?? 0) > 1 ? ["multi_table"] : []),
    ],
    updateTime: updatedAt,
  };
}

function mapTable(item: SpaceDataset, table: IngestionTable, catalogId: string): CatalogResource {
  const updatedAt = item.dataset.last_ingested_at || item.dataset.created_at;
  return {
    catalogId,
    category: "table",
    columnCount: table.field_schema?.length ?? null,
    createTime: item.dataset.created_at,
    description: item.dataset.description,
    enabled: true,
    expectedUpdateTime: Date.parse(updatedAt) || 0,
    id: tableResourceId(item.space.id, item.dataset.id, table.id),
    localIndexStatus: "unavailable",
    name: `${item.dataset.name} / ${table.display_name}`,
    operations: ["view_detail", "query_data"],
    rowCount: table.record_count,
    schema: [],
    schemaName: parseIngestionDatabaseEndpoint(item.space.database_label)?.databaseName,
    sourceIdentifier: `${item.space.name} / ${item.dataset.slug} / ${table.slug}`,
    status: "active",
    tags: [table.table_type],
    updateTime: updatedAt,
  };
}

export async function getIngestionCatalogRecord(keyword = ""): Promise<CatalogRecord | null> {
  try {
    const bindings = await listIngestionCatalogBindings();
    const unbound = bindings.find((binding) => binding.catalogId === null);
    if (!unbound) {
      // 所有数据空间都已绑定到数据连接，不再显示临时目录。
      return null;
    }
    const endpoint = parseIngestionDatabaseEndpoint(unbound.databaseLabel);
    const connectorType = endpoint?.connectorType ?? "mysql";
    const catalogName = endpoint?.databaseName ?? unbound.spaceName;
    const name = i18n.t("dataCatalog.ingestionCatalog.name");
    if (
      keyword.trim() &&
      !name.toLowerCase().includes(keyword.trim().toLowerCase()) &&
      !DATA_INGESTION_CATALOG_ID.includes(keyword.trim().toLowerCase())
    ) {
      return null;
    }
    return {
      builtin: true,
      category: "table",
      connectorConfig: {},
      connectorType,
      createTime: "",
      creatorName: "",
      description: i18n.t("dataCatalog.ingestionCatalog.description"),
      enabled: true,
      expectedUpdateTime: 0,
      healthCheckResult: "",
      healthStatus: "healthy",
      id: DATA_INGESTION_CATALOG_ID,
      lastCheckTime: "",
      metadata: {},
      mode: "local",
      name: catalogName || name,
      operations: ["view_detail"],
      schemas: [],
      status: "enabled",
      tags: [i18n.t("dataCatalog.ingestionCatalog.tag")],
      type: "physical",
      updateTime: "",
      updaterName: "",
    };
  } catch {
    return null;
  }
}

export async function listIngestionCatalogResources(
  query: ResourceListQuery,
): Promise<{ items: CatalogResource[]; total: number }> {
  if (
    (query.category && !["dataset", "table"].includes(query.category)) ||
    query.enabled === false ||
    (query.status && query.status !== "active") ||
    query.lastDiscoverStatus
  ) {
    return { items: [], total: 0 };
  }
  const bindings = await listIngestionCatalogBindings();
  // 传了真实 catalogId 时，只返回绑定到该数据连接的数据集；否则只返回尚未绑定连接的（兼容旧目录）。
  const targetedCatalogId =
    query.catalogId && query.catalogId !== DATA_INGESTION_CATALOG_ID ? query.catalogId : null;
  const spaces = bindings
    .filter((binding) => binding.catalogId === targetedCatalogId)
    .filter(
      (binding) =>
        !query.schema ||
        parseIngestionDatabaseEndpoint(binding.databaseLabel)?.databaseName === query.schema,
    )
    .map((binding): IngestionSpace => ({
      id: binding.spaceId,
      name: binding.spaceName,
      database_label: binding.databaseLabel,
    }));
  const datasets = (
    await Promise.all(spaces.map((space) => listDatasetsForSpace(space, query.keyword ?? "")))
  ).flat();
  const items = datasets.flatMap((item) => [
    ...(query.category && query.category !== "dataset"
      ? []
      : [mapDataset(item, targetedCatalogId ?? DATA_INGESTION_CATALOG_ID)]),
    ...(query.category && query.category !== "table"
      ? []
      : (item.dataset.tables ?? []).map((table) =>
          mapTable(item, table, targetedCatalogId ?? DATA_INGESTION_CATALOG_ID),
        )),
  ]);
  items.sort(
    (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
  );
  if (query.direction === "desc") {
    items.reverse();
  }
  const offset = Math.max(0, query.offset ?? 0);
  const limit = query.limit ?? 500;
  return {
    items: limit === -1 ? items.slice(offset) : items.slice(offset, offset + limit),
    total: items.length,
  };
}

export async function getIngestionCatalogResources(ids: string[]): Promise<CatalogResource[]> {
  const requested = new Map(
    ids
      .map((id) => [id, parseResourceId(id)] as const)
      .filter(
        (entry): entry is readonly [string, NonNullable<ReturnType<typeof parseResourceId>>] =>
          entry[1] !== null,
      ),
  );
  if (requested.size === 0) {
    return [];
  }
  const all = await listAllDatasets();
  const bindings = await listIngestionCatalogBindings();
  const catalogBySpace = new Map(
    bindings.map((binding) => [binding.spaceId, binding.catalogId ?? DATA_INGESTION_CATALOG_ID]),
  );
  const resources: CatalogResource[] = [];
  for (const parsed of requested.values()) {
    const item = all.find(
      (candidate) =>
        candidate.space.id === parsed.spaceId && candidate.dataset.id === parsed.datasetId,
    );
    if (!item) continue;
    const catalogId = catalogBySpace.get(item.space.id) ?? DATA_INGESTION_CATALOG_ID;
    const table =
      parsed.kind === "table"
        ? (item.dataset.tables ?? []).find((candidate) => candidate.id === parsed.tableId)
        : undefined;
    if (parsed.kind === "table" && !table) continue;
    const schemaEndpoint = table
      ? `/data-ingestion/datasets/${encodeURIComponent(item.dataset.id)}/tables/${encodeURIComponent(table.id)}/schema`
      : `/data-ingestion/datasets/${encodeURIComponent(item.dataset.id)}/schema`;
    const canLoadSchema = Boolean(table) || (item.dataset.tables?.length ?? 0) <= 1;
    const schema = canLoadSchema
      ? await http
          .get<IngestionDatasetSchema>(schemaEndpoint, scopedConfig(item.space.id))
          .then((response) => response.data)
          .catch(() => null)
      : null;
    const resource = table ? mapTable(item, table, catalogId) : mapDataset(item, catalogId);
    resources.push({
      ...resource,
      columnCount: schema?.fields.length ?? resource.columnCount,
      schema:
        schema?.fields.map((field) => ({
          name: field.name,
          type: field.data_type,
        })) ?? [],
    });
  }
  return resources;
}

export async function listIngestionDatasetTableSummaries(
  resourceId: string,
): Promise<IngestionDatasetTableSummary[]> {
  const parsed = parseResourceId(resourceId);
  if (!parsed || parsed.kind !== "dataset") {
    return [];
  }
  const datasets = await http
    .get<IngestionDataset[]>("/data-ingestion/datasets", scopedConfig(parsed.spaceId))
    .then((response) => response.data);
  const item = datasets.find((dataset) => dataset.id === parsed.datasetId);
  return [...(item?.tables ?? [])]
    .sort(
      (left, right) =>
        Number(right.is_default) - Number(left.is_default) ||
        left.display_name.localeCompare(right.display_name),
    )
    .map((table) => ({
      displayName: table.display_name,
      fieldCount: table.field_schema?.length ?? 0,
      id: table.id,
      isDefault: Boolean(table.is_default),
      recordCount: table.record_count,
      resourceId: tableResourceId(parsed.spaceId, parsed.datasetId, table.id),
    }));
}

export async function previewIngestionCatalogResource(
  id: string,
  query: ResourcePreviewQuery,
): Promise<ResourcePreviewResult> {
  const parsed = parseResourceId(id);
  if (!parsed) {
    return { rows: [], total: 0 };
  }
  let tableId = parsed.kind === "table" ? parsed.tableId : "";
  if (!tableId) {
    const all = await listAllDatasets();
    const item = all.find(
      (candidate) =>
        candidate.space.id === parsed.spaceId && candidate.dataset.id === parsed.datasetId,
    );
    tableId =
      item?.dataset.default_table_id ||
      (item?.dataset.tables?.length === 1 ? item.dataset.tables[0].id : "");
  }
  const recordsPath = tableId
    ? `/data-ingestion/datasets/${encodeURIComponent(parsed.datasetId)}/tables/${encodeURIComponent(tableId)}/records`
    : `/data-ingestion/datasets/${encodeURIComponent(parsed.datasetId)}/records`;
  const response = await http
    .get<IngestionRecordsResponse>(recordsPath, {
      ...scopedConfig(parsed.spaceId),
      params: {
        page: Math.floor(query.offset / Math.max(1, query.limit)) + 1,
        page_size: query.limit,
      },
    })
    .then((result) => result.data);
  return {
    querySource: "source",
    rows: response.items.map((item) => item.payload),
    total: response.total,
  };
}
