/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { managedRoot } from "./managed-storage";
import { http } from "@/framework/request/http";
import { transformPrecisionSafeJSONResponse } from "@/framework/request/precision-safe-json";
import { unwrapSingleEntryResponse, type SingleEntryResponse } from "@/framework/request/normalize";
import { ensureKnowledgeNetworkChildOperations } from "@/modules/knowledge-network/services/child-resource-operations.service";
import type {
  KnowledgeNetworkImportMode,
  KnowledgeNetworkObjectTypeMutationPayload,
  KnowledgeNetworkObjectTypeRecord,
  ObjectTypeResourcePreview,
} from "@/modules/knowledge-network/types/knowledge-network";
import type {
  BackendListResponse,
  BackendObjectType,
} from "@/modules/knowledge-network/services/mappers/backend-types";
import {
  buildBackendObjectTypePayload,
  mapObjectType,
  mapObjectTypeDetail,
} from "@/modules/knowledge-network/services/mappers";
import {
  buildMockObjectTypeDetail,
  cloneDataProperties,
  mockConceptGroups,
  mockKnowledgeNetworkChildOperations,
  mockObjectTypes,
  mockRecentObjects,
  persistMockObjectTypeProperties,
  removeMockObjectTypeProperties,
  syncKnowledgeNetworkStatistics,
  syncMockConceptGroups,
} from "@/modules/knowledge-network/services/mock/state";
import {
  formatTimestamp,
  rethrowImportConflict,
  useMock,
  wait,
} from "@/modules/knowledge-network/services/shared/runtime";
import { listKnowledgeNetworkConceptGroups } from "@/modules/knowledge-network/services/concept-group.service";

function resolveObjectTypeMutationResultId(value: unknown, fallbackId?: string): string | null {
  if (typeof fallbackId === "string" && fallbackId.trim()) {
    return fallbackId.trim();
  }

  if (Array.isArray(value)) {
    const firstId =
      typeof value[0] === "object" && value[0] !== null && "id" in value[0]
        ? (value[0] as { id?: unknown }).id
        : undefined;

    return typeof firstId === "string" && firstId.trim() ? firstId.trim() : null;
  }

  if (typeof value === "object" && value !== null && "id" in value) {
    const id = (value as { id?: unknown }).id;
    return typeof id === "string" && id.trim() ? id.trim() : null;
  }

  return null;
}

function isBackendObjectTypeRecord(value: unknown): value is BackendObjectType {
  return typeof value === "object" && value !== null && "id" in value && "name" in value;
}

type BackendObjectTypeSampleDataResponse = {
  columns?: Array<{
    data_index?: string;
    title?: string;
  }>;
  entries?: Array<Record<string, unknown>>;
  name?: string;
  total_count?: number;
};

type BackendObjectTypeQueryResponse = {
  datas?: Array<Record<string, unknown>>;
  total_count?: number;
};

function normalizeSampleCellValue(value: unknown): string | number {
  if (value == null) {
    return "";
  }

  if (typeof value === "boolean") {
    return String(value);
  }

  if (typeof value === "number" || typeof value === "string") {
    return value;
  }

  try {
    const serialized = JSON.stringify(value);
    return serialized.length > 120 ? `${serialized.slice(0, 120)}...` : serialized;
  } catch {
    return "[object]";
  }
}

// Display cells collapse null to "". Relation updates must preserve the original guard.
const nullCells = new WeakMap<object, Set<string>>();

export function originalJoinValue(row: Record<string, string | number>, field: string) {
  return nullCells.get(row)?.has(field) ? null : row[field];
}

function normalizeSampleRows(rows: Array<Record<string, unknown>> | undefined) {
  return (rows ?? []).map((row) => {
    const cells = Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, normalizeSampleCellValue(value)]),
    );
    const empty = Object.keys(row).filter((key) => row[key] === null);
    if (empty.length) nullCells.set(cells, new Set(empty));
    return cells;
  });
}

async function resolveObjectTypeConceptGroups(
  networkId: string,
  { conceptGroupIds, conceptGroupNames }: KnowledgeNetworkObjectTypeMutationPayload,
): Promise<Array<{ id: string; name: string }>> {
  if (!conceptGroupIds.length) return [];
  // Preserve the original associations even when the editor cannot list every group.
  if (conceptGroupNames && conceptGroupNames.length === conceptGroupIds.length) {
    return conceptGroupIds.map((id, index) => ({ id, name: conceptGroupNames[index] ?? id }));
  }

  const groups = await listKnowledgeNetworkConceptGroups(networkId);

  return groups
    .filter((group) => conceptGroupIds.includes(group.id))
    .map((group) => ({ id: group.id, name: group.name }));
}

export async function listKnowledgeNetworkObjectTypes(
  networkId: string,
  options: { allPages?: boolean; pageConcurrency?: number; skipErrorToast?: boolean } = {},
) {
  if (useMock) {
    return wait(
      (mockObjectTypes[networkId] ?? []).map((item) => ({
        ...item,
        operations: mockKnowledgeNetworkChildOperations,
      })),
    );
  }

  // Object types are reused as lookup data throughout the workspace. Returning only the first
  // server page makes valid types disappear from forms and detail views once a network has more
  // than 100 types. Callers may still opt into a bounded read explicitly.
  const allPages = options.allPages ?? true;
  const pageSize = 100;
  const entries: BackendObjectType[] = [];
  let offset = 0;
  let hasMore = true;
  const loadPage = (pageOffset: number) =>
    http.get<BackendListResponse<BackendObjectType>>(
      `/bkn-backend/v1/knowledge-networks/${networkId}/object-types`,
      {
        params: {
          direction: "desc",
          limit: pageSize,
          offset: pageOffset,
          sort: "update_time",
        },
        skipErrorToast: options.skipErrorToast,
      },
    );

  while (hasMore) {
    const response = await loadPage(offset);
    const pageEntries = response.data.entries;
    entries.push(...pageEntries);

    hasMore = Boolean(
      allPages && pageEntries.length === pageSize && entries.length < response.data.total_count,
    );
    if (!hasMore) {
      break;
    }
    const concurrency = Math.min(4, Math.max(1, Math.floor(options.pageConcurrency ?? 1)));
    if (offset === 0 && concurrency > 1) {
      const remainingOffsets = Array.from(
        { length: Math.ceil((response.data.total_count - entries.length) / pageSize) },
        (_, index) => (index + 1) * pageSize,
      );
      for (let index = 0; index < remainingOffsets.length; index += concurrency) {
        const batch = await Promise.all(
          remainingOffsets.slice(index, index + concurrency).map(loadPage),
        );
        batch.forEach((page) => entries.push(...page.data.entries));
      }
      break;
    }
    offset += pageEntries.length;
  }

  return entries.map(mapObjectType);
}

export type KnowledgeNetworkObjectTypePageQuery = {
  direction?: "asc" | "desc";
  limit: number;
  namePattern?: string;
  offset: number;
  sort?: "name" | "update_time";
  tag?: string;
};

export type KnowledgeNetworkObjectTypePage = {
  entries: KnowledgeNetworkObjectTypeRecord[];
  totalCount: number;
};

/** Reads one authorization-filtered server page for the object-type workspace. */
export async function listKnowledgeNetworkObjectTypePage(
  networkId: string,
  query: KnowledgeNetworkObjectTypePageQuery,
  options: { skipErrorToast?: boolean } = {},
): Promise<KnowledgeNetworkObjectTypePage> {
  if (useMock) {
    const keyword = query.namePattern?.trim().toLowerCase() ?? "";
    const filtered = (mockObjectTypes[networkId] ?? []).filter((item) => {
      const matchesKeyword =
        !keyword ||
        item.id.toLowerCase().includes(keyword) ||
        item.name.toLowerCase().includes(keyword);
      return matchesKeyword && (!query.tag || item.tags.includes(query.tag));
    });
    const sorted = [...filtered].sort((left, right) => {
      const leftValue = query.sort === "name" ? left.name : left.updateTime;
      const rightValue = query.sort === "name" ? right.name : right.updateTime;
      const result = leftValue.localeCompare(rightValue, undefined, {
        numeric: true,
        sensitivity: "base",
      });
      return query.direction === "asc" ? result : -result;
    });
    return wait({
      entries: sorted
        .slice(query.offset, query.offset + query.limit)
        .map((item) => ({ ...item, operations: mockKnowledgeNetworkChildOperations })),
      totalCount: sorted.length,
    });
  }

  const response = await http.get<BackendListResponse<BackendObjectType>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/object-types`,
    {
      params: {
        direction: query.direction ?? "desc",
        limit: query.limit,
        name_pattern: query.namePattern?.trim() || undefined,
        offset: query.offset,
        sort: query.sort ?? "update_time",
        tag: query.tag?.trim() || undefined,
      },
      skipErrorToast: options.skipErrorToast,
    },
  );

  return {
    entries: response.data.entries.map(mapObjectType),
    totalCount: response.data.total_count,
  };
}

export async function getKnowledgeNetworkObjectType(networkId: string, objectTypeId: string) {
  if (useMock) {
    const record = (mockObjectTypes[networkId] ?? []).find((item) => item.id === objectTypeId);
    return wait(record ? { ...record, operations: mockKnowledgeNetworkChildOperations } : null);
  }

  const response = await http.get<SingleEntryResponse<BackendObjectType>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/object-types/${objectTypeId}`,
  );

  const record = unwrapSingleEntryResponse(response.data);
  return record ? mapObjectType(record) : null;
}

export async function getKnowledgeNetworkObjectTypeDetail(
  networkId: string,
  objectTypeId: string,
  includeResourceUsage = false,
  options?: { signal?: AbortSignal; skipErrorToast?: boolean },
) {
  if (useMock) {
    const detail = buildMockObjectTypeDetail(networkId, objectTypeId);
    return wait(detail ? { ...detail, operations: mockKnowledgeNetworkChildOperations } : null);
  }

  const response = await http.get<SingleEntryResponse<BackendObjectType>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/object-types/${objectTypeId}${includeResourceUsage ? "?include_resource_usage=true" : ""}`,
    options,
  );

  const record = unwrapSingleEntryResponse(response.data);
  return record
    ? ensureKnowledgeNetworkChildOperations(
        networkId,
        "object-types",
        mapObjectTypeDetail(record),
        options,
      )
    : null;
}

export type ObjectTypeSampleDataQuery = {
  limit?: number;
  offset?: number;
};

const OBJECT_TYPE_SAMPLE_DATA_PAGE_SIZE = 20;

export async function getObjectTypeSampleData(
  networkId: string,
  objectTypeId: string,
  query: ObjectTypeSampleDataQuery = {},
): Promise<ObjectTypeResourcePreview | null> {
  const limit = query.limit ?? OBJECT_TYPE_SAMPLE_DATA_PAGE_SIZE;
  const offset = query.offset ?? 0;

  if (useMock) {
    const detail = buildMockObjectTypeDetail(networkId, objectTypeId);
    if (!detail) {
      return wait(null);
    }

    const allRows = detail.dataProperties.slice(0, 3).map((property, index) => ({
      [property.name]: `${property.displayName || property.name}-${index + 1}`,
    }));

    return wait({
      columns: detail.dataProperties.map((property) => ({
        dataIndex: property.name,
        title: property.displayName || property.name,
      })),
      name: detail.name,
      rowTotalCount: allRows.length,
      rows: allRows.slice(offset, offset + limit),
    });
  }

  const response = await http.get<BackendObjectTypeSampleDataResponse>(
    `/ontology-query/v1/knowledge-networks/${networkId}/object-types/${objectTypeId}/sample-data`,
    {
      params: {
        limit,
        need_total: true,
        offset,
      },
      skipErrorToast: true,
      transformResponse: transformPrecisionSafeJSONResponse,
    },
  );

  const rows = normalizeSampleRows(response.data.entries);

  return {
    columns: (response.data.columns ?? []).map((column) => ({
      dataIndex: column.data_index ?? "",
      title: column.title ?? column.data_index ?? "",
    })),
    name: response.data.name ?? objectTypeId,
    rowTotalCount: response.data.total_count,
    rows,
  };
}

/**
 * Loads a bounded instance page for the manual instance-mount picker.
 * Filtering stays in the picker so it works with every data-source backend.
 */
export async function listObjectTypeInstancesForMount(
  networkId: string,
  objectTypeId: string,
  options: {
    limit?: number;
    offset?: number;
    keyword?: string;
    searchProperties?: string[];
    searchFieldTypes?: Record<string, string>;
    /** Exact-match filters (field -> value), AND-ed into the query condition. */
    equals?: Record<string, string | number>;
  } = {},
): Promise<{ rows: Array<Record<string, string | number>>; total: number }> {
  if (useMock) {
    return wait({ rows: [], total: 0 });
  }

  const keyword = options.keyword?.trim() ?? "";
  const searchProperties = Array.from(
    new Set((options.searchProperties ?? []).map((item) => item.trim()).filter(Boolean)),
  ).slice(0, 20);
  const keywordNumber = Number(keyword);
  // Vega 的 like 已按子串匹配，输入中的百分号和反斜杠需要按字面量传递。
  const literalKeyword = keyword.replace(/[\\%]/g, "\\$&");
  const equalsConditions = Object.entries(options.equals ?? {})
    .filter(
      ([field, value]) => field.trim() && value !== undefined && value !== null && value !== "",
    )
    .map(([field, value]) => ({ field, operation: "==", value }));
  const condition =
    equalsConditions.length > 0
      ? {
          operation: "and",
          sub_conditions: equalsConditions,
        }
      : keyword && searchProperties.length
        ? {
            operation: "or",
            sub_conditions: searchProperties.map((field) => {
              const fieldType = options.searchFieldTypes?.[field] ?? "string";
              const stringField = /string|text|keyword|char/i.test(fieldType);
              return {
                field,
                operation: stringField ? "like" : "==",
                value: stringField
                  ? literalKeyword
                  : fieldType === "boolean"
                    ? keyword.toLowerCase() === "true"
                    : Number.isFinite(keywordNumber)
                      ? keywordNumber
                      : keyword,
              };
            }),
          }
        : undefined;
  const body = {
    limit: Math.min(100, Math.max(1, options.limit ?? 100)),
    offset: Math.max(0, options.offset ?? 0),
    ...(condition ? { condition } : {}),
  };
  try {
    const response = await http.post<BackendObjectTypeQueryResponse>(
      `/ontology-query/v1/knowledge-networks/${networkId}/object-types/${objectTypeId}`,
      { ...body, need_total: true },
      {
        headers: { "X-HTTP-Method-Override": "GET" },
        skipErrorToast: true,
        transformResponse: transformPrecisionSafeJSONResponse,
      },
    );
    return {
      rows: normalizeSampleRows(response.data.datas),
      total: response.data.total_count ?? 0,
    };
  } catch (error) {
    // 数据集类资源（导入数据生成）不支持 need_total，会返回 InvalidParameter；
    // 退化为不带 total 的查询，避免「数据实例」整页显示 0 实例。
    if (!isInvalidParameterError(error)) throw error;
    const response = await http.post<BackendObjectTypeQueryResponse>(
      `/ontology-query/v1/knowledge-networks/${networkId}/object-types/${objectTypeId}`,
      body,
      {
        headers: { "X-HTTP-Method-Override": "GET" },
        skipErrorToast: true,
        transformResponse: transformPrecisionSafeJSONResponse,
      },
    );
    const rows = normalizeSampleRows(response.data.datas);
    return { rows, total: rows.length };
  }
}

function isInvalidParameterError(error: unknown): boolean {
  const detail = error as
    { response?: { data?: { error_code?: string; error_details?: string } } } | undefined;
  const code = detail?.response?.data?.error_code ?? "";
  const message = detail?.response?.data?.error_details ?? "";
  return code.includes("InvalidParameter") || message.includes("Binding Paramter Failed");
}

/** Fetch one authorized object by its exact primary-key identity. */
export async function getObjectTypeInstanceData(
  networkId: string,
  objectTypeId: string,
  identity: Record<string, string | number | boolean>,
  properties: string[],
): Promise<Record<string, unknown> | null> {
  if (properties.length === 0) return null;
  if (useMock) return wait(null);

  const response = await http.post<{ datas?: Array<Record<string, unknown>> }>(
    `/ontology-query/v1/knowledge-networks/${networkId}/object-types/${objectTypeId}/properties`,
    { _instance_identities: [identity], properties },
    {
      headers: { "X-HTTP-Method-Override": "GET" },
      skipErrorToast: true,
      transformResponse: transformPrecisionSafeJSONResponse,
    },
  );
  return response.data.datas?.[0] ?? null;
}

export async function createKnowledgeNetworkObjectType(
  networkId: string,
  input: KnowledgeNetworkObjectTypeMutationPayload,
  requestId?: string,
) {
  if (useMock) {
    const relatedGroups = (mockConceptGroups[networkId] ?? []).filter((group) =>
      input.conceptGroupIds.includes(group.id),
    );
    const objectTypeId = input.id?.trim() || crypto.randomUUID();
    const dataProperties = cloneDataProperties(input.dataProperties ?? []);
    const logicProperties = (input.logicProperties ?? []).map((item) => ({ ...item }));
    const nextItem: KnowledgeNetworkObjectTypeRecord = {
      id: objectTypeId,
      name: input.name,
      description: input.description,
      color: input.color,
      icon: input.icon,
      tags: input.tags,
      conceptGroupIds: input.conceptGroupIds,
      conceptGroupNames: relatedGroups.map((group) => group.name),
      hasIndex: false,
      updateTime: formatTimestamp(Date.now()),
      updaterName: "Local Admin",
    };

    mockObjectTypes[networkId] = [nextItem, ...(mockObjectTypes[networkId] ?? [])];
    persistMockObjectTypeProperties(
      networkId,
      objectTypeId,
      dataProperties,
      logicProperties,
      input.dataSource,
    );
    mockRecentObjects[networkId] = [
      {
        id: nextItem.id,
        name: nextItem.name,
        comment: nextItem.description,
        color: nextItem.color,
        icon: nextItem.icon,
        tags: nextItem.tags,
        updateTime: nextItem.updateTime,
        updaterName: nextItem.updaterName,
      },
      ...(mockRecentObjects[networkId] ?? []),
    ].slice(0, 5);
    syncMockConceptGroups(networkId);
    syncKnowledgeNetworkStatistics(networkId);
    await wait(undefined);
    return nextItem;
  }

  const conceptGroups = await resolveObjectTypeConceptGroups(networkId, input);
  const payload = buildBackendObjectTypePayload(input, conceptGroups);

  const response = await http.post<SingleEntryResponse<BackendObjectType> | Array<{ id?: string }>>(
    requestId
      ? `${managedRoot}/networks/${networkId}/object-types?request_id=${requestId}`
      : `/bkn-backend/v1/knowledge-networks/${networkId}/object-types`,
    {
      entries: [payload],
    },
    { skipErrorToast: Boolean(requestId) },
  );

  const record = unwrapSingleEntryResponse(response.data);
  if (isBackendObjectTypeRecord(record)) {
    return mapObjectType(record);
  }

  const createdId = resolveObjectTypeMutationResultId(response.data, input.id);
  return createdId ? getKnowledgeNetworkObjectType(networkId, createdId) : null;
}

export async function updateKnowledgeNetworkObjectType(
  networkId: string,
  objectTypeId: string,
  input: KnowledgeNetworkObjectTypeMutationPayload,
) {
  if (useMock) {
    const relatedGroups = (mockConceptGroups[networkId] ?? []).filter((group) =>
      input.conceptGroupIds.includes(group.id),
    );
    const dataProperties = cloneDataProperties(input.dataProperties ?? []);
    const logicProperties = (input.logicProperties ?? []).map((item) => ({ ...item }));
    mockObjectTypes[networkId] = (mockObjectTypes[networkId] ?? []).map((item) =>
      item.id === objectTypeId
        ? {
            ...item,
            name: input.name,
            description: input.description,
            color: input.color,
            icon: input.icon,
            tags: input.tags,
            conceptGroupIds: input.conceptGroupIds,
            conceptGroupNames: relatedGroups.map((group) => group.name),
            updateTime: formatTimestamp(Date.now()),
            updaterName: "Local Admin",
          }
        : item,
    );
    persistMockObjectTypeProperties(
      networkId,
      objectTypeId,
      dataProperties,
      logicProperties,
      input.dataSource,
    );
    mockRecentObjects[networkId] = (mockRecentObjects[networkId] ?? []).map((item) =>
      item.id === objectTypeId
        ? {
            ...item,
            name: input.name,
            comment: input.description,
            color: input.color,
            icon: input.icon,
            tags: input.tags,
            updateTime: formatTimestamp(Date.now()),
            updaterName: "Local Admin",
          }
        : item,
    );
    syncMockConceptGroups(networkId);
    syncKnowledgeNetworkStatistics(networkId);
    await wait(undefined);
    return (mockObjectTypes[networkId] ?? []).find((item) => item.id === objectTypeId) ?? null;
  }

  const conceptGroups = await resolveObjectTypeConceptGroups(networkId, input);
  const payload = buildBackendObjectTypePayload(input, conceptGroups, objectTypeId);

  const response = await http.put<SingleEntryResponse<BackendObjectType>>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/object-types/${objectTypeId}`,
    input.resourceSync ? { ...payload, resource_sync: input.resourceSync } : payload,
  );

  const record = unwrapSingleEntryResponse(response.data);
  return isBackendObjectTypeRecord(record)
    ? mapObjectType(record)
    : getKnowledgeNetworkObjectType(networkId, objectTypeId);
}

export async function validateKnowledgeNetworkObjectType(
  networkId: string,
  input: KnowledgeNetworkObjectTypeMutationPayload,
  objectTypeId?: string,
) {
  if (useMock) {
    await wait(undefined);
    return;
  }

  const conceptGroups = await resolveObjectTypeConceptGroups(networkId, input);
  const payload = buildBackendObjectTypePayload(input, conceptGroups, objectTypeId);
  const mode = objectTypeId ? "?import_mode=overwrite" : "";
  const response = await http.post<{ valid: boolean; detail?: string }>(
    `/bkn-backend/v1/knowledge-networks/${networkId}/object-types/validation${mode}`,
    { entries: [payload] },
  );
  if (response.data?.valid === false) {
    throw new Error(response.data.detail || "Object type validation failed");
  }
}

export async function deleteKnowledgeNetworkObjectType(networkId: string, objectTypeId: string) {
  if (useMock) {
    mockObjectTypes[networkId] = (mockObjectTypes[networkId] ?? []).filter(
      (item) => item.id !== objectTypeId,
    );
    removeMockObjectTypeProperties(networkId, objectTypeId);
    mockRecentObjects[networkId] = (mockRecentObjects[networkId] ?? []).filter(
      (item) => item.id !== objectTypeId,
    );
    syncMockConceptGroups(networkId);
    syncKnowledgeNetworkStatistics(networkId);
    await wait(undefined);
    return;
  }

  await http.delete(`/bkn-backend/v1/knowledge-networks/${networkId}/object-types/${objectTypeId}`);
}

export async function importKnowledgeNetworkObjectTypes(
  networkId: string,
  payload: Record<string, unknown>,
  importMode?: KnowledgeNetworkImportMode,
) {
  const entries = Array.isArray(payload.entries) ? payload.entries : [payload];

  if (useMock) {
    await wait(undefined);
    return;
  }

  try {
    await http.post(
      `/bkn-backend/v1/knowledge-networks/${networkId}/object-types`,
      { entries },
      {
        params: {
          import_mode: importMode,
          validate_dependency: false,
        },
      },
    );
  } catch (error) {
    rethrowImportConflict(error);
  }
}
