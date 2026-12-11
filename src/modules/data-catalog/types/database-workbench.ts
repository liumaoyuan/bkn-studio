/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/** Unified column types accepted by the structured DDL endpoints. */
export const DDL_COLUMN_TYPES = [
  "integer",
  "unsigned integer",
  "large_integer",
  "float",
  "decimal",
  "string",
  "text",
  "date",
  "time",
  "datetime",
  "timestamp",
  "boolean",
  "binary",
  "json",
] as const;

export type DdlColumnType = (typeof DDL_COLUMN_TYPES)[number];

export type DdlColumnInput = {
  autoIncrement?: boolean;
  comment?: string;
  defaultValue?: string;
  length?: number;
  name: string;
  nullable: boolean;
  precision?: number;
  primaryKey?: boolean;
  scale?: number;
  type: DdlColumnType;
};

export type CatalogDdlResult = {
  catalog_id: string;
  column?: string;
  discover_task_id?: string;
  namespace?: string;
  object_type: "namespace" | "table";
  table?: string;
  warning?: string;
};

export type DdlAction = "create-namespace" | "drop-namespace" | "create-table" | "drop-table" | "add-column";

/** One editable table row as returned by the source preview. */
export type TableRow = Record<string, unknown>;

export type TableRowWriteResult = {
  affected_rows: number;
  identity?: Record<string, unknown>;
};

export type SqlQueryColumn = {
  name: string;
  type: string;
};

export type SqlQueryResult = {
  columns: SqlQueryColumn[];
  entries: Record<string, unknown>[];
  total_count?: number | string;
  warnings?: string[];
};

export type DatabaseTreeSelection = {
  resourceId?: string;
  schema?: string;
};

export type EditableRowState = {
  dirtyFields: string[];
  original: TableRow;
  values: TableRow;
};
