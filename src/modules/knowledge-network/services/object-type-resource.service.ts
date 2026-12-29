/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import { transformPrecisionSafeJSONResponse } from "@/framework/request/precision-safe-json";
import {
  catalogListAllQuery,
  catalogListPhysicalQuery,
  hasCatalogOperation,
  listCatalogs,
} from "@/shared/catalog";
import { listDataConnectConnectorTypes } from "@/modules/data-connect/services/data-connect.service";
import type {
  ObjectTypeDataProperty,
  ObjectTypeDataSource,
  ObjectTypeResourceField,
  ObjectTypeResourceGroup,
  ObjectTypeResourceListQuery,
  ObjectTypeResourceListResult,
  ObjectTypeResourcePreview,
} from "@/modules/knowledge-network/types/knowledge-network";
import {
  mockObjectTypeResourceFields,
  mockObjectTypeResourceGroups,
  mockObjectTypeResourcePreviewRows,
  mockObjectTypeResources,
} from "@/modules/knowledge-network/services/mock/state";
import { useMock, wait } from "@/modules/knowledge-network/services/shared/runtime";
import {
  DATA_INGESTION_CATALOG_ID,
  listIngestionCatalogResources,
} from "@/modules/data-catalog/services/ingestion-catalog.service";
import {
  getCatalogResource,
  previewCatalogResource,
} from "@/modules/data-catalog/services/resource.service";

type BackendResourceListEntry = {
  catalog_id?: string;
  schema?: string;
  id: string;
  name?: string;
  operations?: string[];
  update_time?: number;
};

type BackendResourceListResponse = {
  entries?: BackendResourceListEntry[];
  total_count?: number;
};

type BackendResourceField = {
  description?: string;
  display_name?: string;
  name?: string;
  original_name?: string;
  type?: string;
};

type BackendResourceDetail = {
  category?: string;
  index_config?: { primary_key_fields?: string[] };
  update_time?: number;
  source_identifier?: string;
  source_metadata?: {
    bkn_owner_kn_id?: string;
    bkn_owner_object_type_id?: string;
    primary_keys?: string[];
  };
  catalog_id?: string;
  schema?: string;
  id: string;
  name?: string;
  operations?: string[];
  schema_definition?: BackendResourceField[] | null;
};

type BackendResourceDetailResponse = {
  entries?: BackendResourceDetail[];
};

type BackendResourcePreviewResponse = {
  entries?: Array<Record<string, unknown>>;
  total_count?: number;
};

export async function getObjectTypeResourceDetail(
  resourceId: string,
): Promise<BackendResourceDetail | null> {
  const response = await http.get<BackendResourceDetailResponse>(
    `/vega-backend/v1/resources/${encodeURIComponent(resourceId)}`,
    { skipErrorToast: true },
  );
  return response.data.entries?.[0] ?? null;
}

function normalizePreviewCellValue(value: unknown): string | number {
  if (value == null) {
    return "";
  }

  if (typeof value === "boolean") {
    return String(value);
  }

  if (typeof value === "number" || typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "";
    }

    if (value.every((item) => typeof item === "string" || typeof item === "number")) {
      return value.join(", ");
    }

    if (value.every((item) => typeof item === "number") && value.length > 8) {
      return `[${value.length} values]`;
    }

    return value
      .map((item) => normalizePreviewCellValue(item))
      .filter((item) => item !== "")
      .join("; ");
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sourceProperty = record.source_property as
      { display_name?: string; name?: string } | undefined;
    const targetProperty = record.target_property as
      { display_name?: string; name?: string } | undefined;

    if (sourceProperty || targetProperty) {
      const source = sourceProperty?.name ?? sourceProperty?.display_name ?? "";
      const target = targetProperty?.name ?? targetProperty?.display_name ?? "";
      return [source, target].filter(Boolean).join(" → ");
    }

    const displayName = record.display_name;
    if (typeof displayName === "string" && displayName) {
      return displayName;
    }

    const name = record.name;
    if (typeof name === "string" && name) {
      return name;
    }

    const id = record.id;
    if (typeof id === "string" && id) {
      return id;
    }

    try {
      const serialized = JSON.stringify(value);
      return serialized.length > 120 ? `${serialized.slice(0, 120)}…` : serialized;
    } catch {
      return "[object]";
    }
  }

  return "";
}

function normalizeResourcePreviewRows(rows: Array<Record<string, unknown>> | undefined) {
  return (rows ?? []).map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, normalizePreviewCellValue(value)]),
    ),
  );
}

function mapResourceField(field: BackendResourceField) {
  const fieldName = field.name ?? field.display_name ?? field.original_name ?? "";
  return {
    comment: field.description,
    displayName: field.display_name || fieldName,
    name: fieldName,
    type: field.type ?? "string",
  };
}

export type ObjectResourceBinding = {
  source: ObjectTypeDataSource;
  fields: ObjectTypeResourceField[];
};

export type ObjectResourceCatalog = { id: string; name: string; schemas: string[] };

function catalogSchemas(schemas?: string[]) {
  return [...new Set(schemas?.filter((schema) => schema.trim()))].sort((a, b) =>
    a.localeCompare(b),
  );
}

export async function listWritableObjectResourceCatalogs(networkId: string) {
  if (useMock) {
    return (mockObjectTypeResourceGroups[networkId] ?? [])
      .filter((group) => group.selectable !== false && group.type !== "other")
      .map(({ id, name, schemas }) => ({ id, name, schemas: catalogSchemas(schemas) }));
  }
  const catalogs: ObjectResourceCatalog[] = [];
  const pageSize = 500;
  for (let page = 1; ; page += 1) {
    const result = await listCatalogs(catalogListPhysicalQuery({ page, pageSize, enabled: true }));
    for (const item of result.items) {
      if (!item.builtin && hasCatalogOperation(item, "resource_manage")) {
        catalogs.push({ id: item.id, name: item.name, schemas: catalogSchemas(item.schemas) });
      }
    }
    if (page * pageSize >= result.total) return catalogs;
  }
}

export async function findObjectResource(
  networkId: string,
  id: string,
): Promise<ObjectResourceBinding | null> {
  if (useMock) {
    const source = mockObjectTypeResources[networkId]?.find((item) => item.id === id);
    return source ? { source, fields: await listObjectTypeResourceFields(networkId, id) } : null;
  }
  const response = await http.get<BackendResourceDetailResponse>(
    `/vega-backend/v1/resources/${encodeURIComponent(id)}`,
    { params: { ignore_missing: true }, skipErrorToast: true },
  );
  const entries = response.data.entries;
  if (!Array.isArray(entries) || entries.some((entry) => entry.id !== id)) {
    throw new Error("Unexpected resource lookup response");
  }
  const item = entries[0];
  if (!item) return null;
  return {
    source: {
      id,
      name: item.name || id,
      dataSourceId: item.catalog_id,
      schema: item.schema,
      ownerNetwork: item.source_metadata?.bkn_owner_kn_id,
      ownerObject: item.source_metadata?.bkn_owner_object_type_id,
      revision: item.update_time,
      physicalTable: item.source_identifier,
      type: "resource",
    },
    fields: (item.schema_definition ?? []).map(mapResourceField),
  };
}

export async function createObjectResource(
  networkId: string,
  catalogId: string,
  name: string,
  properties: ObjectTypeDataProperty[],
  schema?: string,
  owner?: { id: string; description: string; networkName?: string },
): Promise<ObjectResourceBinding> {
  const resourceName = owner?.networkName ? `${owner.networkName}_${name}` : name;
  const sourceFields: Omit<ObjectTypeDataSource, "id"> = {
    name: resourceName,
    dataSourceId: catalogId,
    schema,
    type: "resource",
  };
  const fields = properties.map(({ name, displayName, type, comment }) => ({
    name,
    displayName,
    type,
    comment,
  }));
  const primaryKeys = properties.filter((item) => item.primaryKey).map((item) => item.name);
  if (useMock) {
    const id = `res-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const source: ObjectTypeDataSource = { ...sourceFields, id };
    (mockObjectTypeResources[networkId] ??= []).push(source);
    (mockObjectTypeResourceFields[networkId] ??= {})[id] = fields;
    return { source, fields };
  }
  const response = await http.post<{ id: string }>(
    "/vega-backend/v1/resources",
    {
      auto_create_table: true,
      ...(owner
        ? {
            object_owner: {
              kn_id: networkId,
              object_type_id: owner.id,
              table_comment: [owner.networkName || networkId, "对象类：" + name, owner.description]
                .filter(Boolean).join("｜"),
            },
            description: owner.description,
          }
        : {}),
      catalog_id: catalogId,
      category: "table",
      schema,
      enabled: true,
      status: "active",
      name: resourceName,
      ...(primaryKeys.length ? { source_metadata: { primary_keys: primaryKeys } } : {}),
      schema_definition: fields.map((field) => ({
        name: field.name,
        original_name: field.name,
        display_name: field.displayName,
        description: field.comment ?? "",
        type: field.type,
      })),
    },
    { skipErrorToast: true },
  );
  const id = response.data.id;
  if (!id) {
    throw new Error("Resource creation did not return an identifier");
  }
  return { source: { ...sourceFields, id }, fields };
}

function getConnectorTypeLabel(type: string, fallback?: string) {
  if (type === "mysql") {
    return "MySQL";
  }

  if (type === "mariadb") {
    return "MariaDB";
  }

  if (type === "postgresql" || type === "postgres") {
    return "PostgreSQL";
  }

  if (type === "opensearch" || type === "index_base") {
    return "Index Base";
  }

  return fallback ?? type;
}

export async function listObjectTypeResourceGroups(networkId: string, physicalOnly = false) {
  if (useMock) {
    const groups = mockObjectTypeResourceGroups[networkId] ?? [];
    return wait(
      groups.filter((item) => !physicalOnly || item.type !== "other").map((item) => ({ ...item })),
    );
  }

  const catalogQuery = physicalOnly ? catalogListPhysicalQuery : catalogListAllQuery;
  const pageSize = 500;
  const [catalogsResult, connectorTypesResult] = await Promise.all([
    listCatalogs(catalogQuery({ pageSize })),
    listDataConnectConnectorTypes(),
  ]);
  const catalogs = [...catalogsResult.items];
  for (let page = 2; page <= Math.ceil(catalogsResult.total / pageSize); page += 1) {
    const next = await listCatalogs(catalogQuery({ page, pageSize }));
    catalogs.push(...next.items);
  }

  const connectorTypeNames = new Map(
    connectorTypesResult.map((item) => [item.type, item.name || item.type]),
  );
  const rootIds = new Set<string>();
  const result: ObjectTypeResourceGroup[] = [];

  catalogs.forEach((catalog) => {
    if (physicalOnly && catalog.type !== "physical") {
      return;
    }
    const connectorType = catalog.connectorType || (physicalOnly ? "unknown" : "other");
    const rootId = `source-type:${connectorType}`;

    if (!rootIds.has(rootId)) {
      rootIds.add(rootId);
      result.push({
        id: rootId,
        name: getConnectorTypeLabel(
          connectorType,
          connectorTypeNames.get(connectorType) ?? connectorType,
        ),
        selectable: false,
        type: connectorType,
      });
    }

    result.push({
      id: catalog.id,
      name: catalog.name,
      parentId: rootId,
      schemas: catalogSchemas(catalog.schemas),
      type: connectorType,
    });
  });

  return result;
}

export async function queryObjectTypeResources(
  networkId: string,
  query: ObjectTypeResourceListQuery = {},
): Promise<ObjectTypeResourceListResult> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 10;
  const trimmedName = query.name?.trim();
  const normalizedName = trimmedName?.toLowerCase();
  const catalogIds = query.dataSourceIds;
  if (
    catalogIds &&
    (!catalogIds.length || (query.dataSourceId && !catalogIds.includes(query.dataSourceId)))
  ) {
    return { items: [], total: 0 };
  }

  if (useMock) {
    let items = (mockObjectTypeResources[networkId] ?? []).map((item) => ({ ...item }));

    if (query.dataSourceId) {
      items = items.filter((item) => item.dataSourceId === query.dataSourceId);
    } else if (catalogIds) {
      items = items.filter((item) => item.dataSourceId && catalogIds.includes(item.dataSourceId));
    }

    if (query.schema) {
      items = items.filter((item) => item.schema === query.schema);
    }
    if (normalizedName) {
      items = items.filter((item) => item.name.toLowerCase().includes(normalizedName));
    }

    const start = (page - 1) * pageSize;
    return wait({
      items: items.slice(start, start + pageSize),
      total: items.length,
    });
  }

  const loadPage = async (catalogId: string | undefined, offset: number, limit: number) => {
    const response = await http.get<BackendResourceListResponse>("/vega-backend/v1/resources", {
      ...(query.signal ? { signal: query.signal, skipErrorToast: true } : {}),
      params: {
        catalog_id: catalogId,
        schema: query.schema,
        limit,
        name: trimmedName || undefined,
        offset,
        sort: "update_time",
      },
    });
    return response.data;
  };

  const start = (page - 1) * pageSize;
  let result: BackendResourceListResponse;
  if (!query.dataSourceId && catalogIds && catalogIds.length > 1) {
    // Vega filters by a single catalog. Merge only the sorted prefixes needed
    // for this page and keep the number of concurrent requests bounded.
    const end = start + pageSize;
    const entries: BackendResourceListEntry[] = [];
    let total = 0;
    const batchSize = 6;
    const limit = 1000;
    for (let index = 0; index < catalogIds.length; index += batchSize) {
      const batch = await Promise.all(
        catalogIds.slice(index, index + batchSize).map(async (id) => {
          const first = await loadPage(id, 0, Math.min(end, limit));
          const rows = [...(first.entries ?? [])];
          const count = first.total_count ?? rows.length;
          for (let offset = limit; offset < Math.min(end, count); offset += limit) {
            const next = await loadPage(id, offset, Math.min(end - offset, limit));
            rows.push(...(next.entries ?? []));
          }
          return { rows, count };
        }),
      );
      for (const { rows, count } of batch) {
        total += count;
        for (const row of rows) entries.push(row);
      }
    }
    entries.sort((a, b) => (b.update_time ?? 0) - (a.update_time ?? 0));
    result = { entries: entries.slice(start, end), total_count: total };
  } else {
    result = await loadPage(query.dataSourceId || catalogIds?.[0], start, pageSize);
  }

  const ingestionPage = query.dataSourceId
    ? await listIngestionCatalogResources({
        catalogId: query.dataSourceId,
        keyword: trimmedName,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }).catch(() => ({ items: [], total: 0 }))
    : { items: [], total: 0 };
  if (query.dataSourceId === DATA_INGESTION_CATALOG_ID) {
    const selectable = ingestionPage.items.filter(
      (item) =>
        !item.id.startsWith("data-ingestion:dataset:") || !item.tags?.includes("multi_table"),
    );
    return {
      items: selectable.map((item) => ({
        dataSourceId: query.dataSourceId,
        id: item.id,
        name: item.name,
        operations: item.operations,
      })),
      total: selectable.length,
    };
  }

  const ingestionItems = ingestionPage.items
    .filter(
      (item) =>
        !item.id.startsWith("data-ingestion:dataset:") || !item.tags?.includes("multi_table"),
    )
    .map((item) => ({
      dataSourceId: query.dataSourceId,
      id: item.id,
      name: item.name,
      operations: item.operations,
    }));
  return {
    items: [
      ...(result.entries ?? []).map((item) => ({
        dataSourceId: item.catalog_id,
        schema: item.schema,
        id: item.id,
        name: item.name ?? item.id,
        operations: item.operations,
      })),
      ...ingestionItems,
    ],
    total: (result.total_count ?? 0) + ingestionItems.length,
  };
}

export async function getObjectTypeResourcePreview(
  networkId: string,
  resourceId: string,
): Promise<ObjectTypeResourcePreview | null> {
  if (
    resourceId.startsWith("data-ingestion:dataset:") ||
    resourceId.startsWith("data-ingestion:table:")
  ) {
    const [resource, preview] = await Promise.all([
      getCatalogResource(resourceId),
      previewCatalogResource(resourceId, { offset: 0, limit: 20 }),
    ]);
    if (!resource) return null;
    const rows = preview.rows.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => {
          if (typeof value === "number" || typeof value === "string") {
            return [key, value];
          }
          if (typeof value === "boolean") {
            return [key, value ? "true" : "false"];
          }
          if (value === null || value === undefined) {
            return [key, ""];
          }
          try {
            return [key, JSON.stringify(value) || ""];
          } catch {
            return [key, ""];
          }
        }),
      ),
    );
    return {
      columns: resource.schema.map((field) => ({
        dataIndex: field.name,
        title: field.displayName ?? field.name,
      })),
      name: resource.name,
      rowTotalCount: Number(preview.total) || 0,
      rows,
    };
  }
  if (useMock) {
    const view = (mockObjectTypeResources[networkId] ?? []).find((item) => item.id === resourceId);
    const fields = mockObjectTypeResourceFields[networkId]?.[resourceId] ?? [];
    const rows =
      mockObjectTypeResourcePreviewRows[networkId]?.[resourceId] ??
      fields.slice(0, 3).map((field, index) => ({
        [field.name]: `${field.displayName}-${index + 1}`,
      }));

    if (!view) {
      return null;
    }

    return wait({
      columns: fields.map((field) => ({
        dataIndex: field.name,
        title: field.displayName,
      })),
      name: view.name,
      rowTotalCount: rows.length > 0 ? 10_401 : 0,
      rows,
    });
  }

  const detail = await getObjectTypeResourceDetail(resourceId);

  if (!detail) {
    return null;
  }

  const fields = (detail.schema_definition ?? []).map(mapResourceField);
  const canQueryData =
    detail.operations === undefined ||
    detail.operations.includes("*") ||
    detail.operations.includes("query_data");

  if (!canQueryData) {
    return {
      columns: fields.map((item) => ({
        dataIndex: item.name,
        title: item.displayName,
      })),
      name: detail.name ?? resourceId,
      queryDenied: true,
      rows: [],
    };
  }

  const previewResponse = await http.post<BackendResourcePreviewResponse>(
    `/vega-backend/v1/resources/${resourceId}/data`,
    {
      need_total: true,
      paging: {
        limit: 20,
        mode: "single",
        offset: 0,
      },
    },
    {
      headers: {
        "X-HTTP-Method-Override": "GET",
      },
      skipErrorToast: true,
      transformResponse: transformPrecisionSafeJSONResponse,
    },
  );

  const rows = normalizeResourcePreviewRows(previewResponse.data.entries);
  const columns =
    fields.length > 0
      ? fields.map((item) => ({
          dataIndex: item.name,
          title: item.displayName,
        }))
      : Object.keys(rows[0] ?? {}).map((key) => ({
          dataIndex: key,
          title: key,
        }));

  return {
    columns,
    name: detail.name ?? resourceId,
    rowTotalCount: previewResponse.data.total_count,
    rows,
  };
}

export async function listObjectTypeResourceFields(networkId: string, resourceId: string) {
  if (
    resourceId.startsWith("data-ingestion:dataset:") ||
    resourceId.startsWith("data-ingestion:table:")
  ) {
    const resource = await getCatalogResource(resourceId);
    return (resource?.schema ?? []).map((field) => ({
      comment: "",
      displayName: field.displayName ?? field.name,
      name: field.name,
      type: field.type ?? "string",
    }));
  }
  if (useMock) {
    return wait(
      (mockObjectTypeResourceFields[networkId]?.[resourceId] ?? []).map((item) => ({
        ...item,
      })),
    );
  }

  const detail = await getObjectTypeResourceDetail(resourceId);

  return (detail?.schema_definition ?? []).map(mapResourceField);
}
