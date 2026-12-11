/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import type {
  CatalogDdlResult,
  DdlColumnInput,
} from "@/modules/data-catalog/types/database-workbench";

function ddlPath(catalogId: string) {
  return `/vega-backend/v1/catalogs/${encodeURIComponent(catalogId)}/ddl`;
}

type DdlRequestOptions = {
  skipErrorToast?: boolean;
};

function mapColumn(column: DdlColumnInput) {
  return {
    name: column.name.trim(),
    type: column.type,
    ...(column.length ? { length: column.length } : {}),
    ...(column.precision ? { precision: column.precision } : {}),
    ...(column.scale ? { scale: column.scale } : {}),
    nullable: column.nullable,
    ...(column.primaryKey ? { primary_key: true } : {}),
    ...(column.autoIncrement ? { auto_increment: true } : {}),
    ...(column.defaultValue !== undefined && column.defaultValue !== ""
      ? { default_value: column.defaultValue }
      : {}),
    ...(column.comment ? { comment: column.comment } : {}),
  };
}

/** Creates a database/schema after the backend validates the physical catalog. */
export async function createDdlNamespace(
  catalogId: string,
  input: { ifNotExists?: boolean; namespace: string },
  options: DdlRequestOptions = {},
) {
  const response = await http.post<CatalogDdlResult>(
    `${ddlPath(catalogId)}/namespaces`,
    {
      namespace: input.namespace.trim(),
      if_not_exists: Boolean(input.ifNotExists),
    },
    { skipErrorToast: options.skipErrorToast ?? true },
  );
  return response.data;
}

/** Drops a database/schema; the caller must collect the exact confirm name. */
export async function dropDdlNamespace(
  catalogId: string,
  input: { confirmName: string; namespace: string },
  options: DdlRequestOptions = {},
) {
  const response = await http.post<CatalogDdlResult>(
    `${ddlPath(catalogId)}/namespaces/drop`,
    {
      namespace: input.namespace.trim(),
      confirm_name: input.confirmName,
    },
    { skipErrorToast: options.skipErrorToast ?? true },
  );
  return response.data;
}

/** Creates one table from a structured column list; no raw SQL is accepted. */
export async function createDdlTable(
  catalogId: string,
  input: {
    columns: DdlColumnInput[];
    comment?: string;
    ifNotExists?: boolean;
    name: string;
    namespace: string;
  },
  options: DdlRequestOptions = {},
) {
  const response = await http.post<CatalogDdlResult>(
    `${ddlPath(catalogId)}/tables`,
    {
      namespace: input.namespace.trim(),
      name: input.name.trim(),
      ...(input.comment ? { comment: input.comment } : {}),
      if_not_exists: Boolean(input.ifNotExists),
      columns: input.columns.map(mapColumn),
    },
    { skipErrorToast: options.skipErrorToast ?? true },
  );
  return response.data;
}

/** Drops one table; the caller must collect the exact confirm name. */
export async function dropDdlTable(
  catalogId: string,
  input: { confirmName: string; name: string; namespace: string },
  options: DdlRequestOptions = {},
) {
  const response = await http.post<CatalogDdlResult>(
    `${ddlPath(catalogId)}/tables/drop`,
    {
      namespace: input.namespace.trim(),
      name: input.name.trim(),
      confirm_name: input.confirmName,
    },
    { skipErrorToast: options.skipErrorToast ?? true },
  );
  return response.data;
}

/** Appends one column to an existing table. */
export async function addDdlColumn(
  catalogId: string,
  input: { column: DdlColumnInput; namespace: string; table: string },
  options: DdlRequestOptions = {},
) {
  const response = await http.post<CatalogDdlResult>(
    `${ddlPath(catalogId)}/tables/columns`,
    {
      namespace: input.namespace.trim(),
      table: input.table.trim(),
      column: mapColumn(input.column),
    },
    { skipErrorToast: options.skipErrorToast ?? true },
  );
  return response.data;
}
