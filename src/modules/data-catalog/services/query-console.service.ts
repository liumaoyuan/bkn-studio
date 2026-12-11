/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import {
  transformPrecisionSafeJSONRequest,
  transformPrecisionSafeJSONResponse,
} from "@/framework/request/precision-safe-json";
import type { SqlQueryResult } from "@/modules/data-catalog/types/database-workbench";

/** Maps a Vega connector type to the SQL dialect understood by Raw Query. */
export function sqlDialectForConnector(connectorType: string) {
  switch (connectorType.trim().toLowerCase()) {
    case "postgresql":
    case "postgres":
      return "postgres";
    case "mariadb":
    case "mysql":
      return "mysql";
    default:
      return "mysql";
  }
}

type SqlQueryOptions = {
  limit?: number;
  offset?: number;
  skipErrorToast?: boolean;
};

/**
 * Executes one read-only SELECT through Raw Query. Table references must use
 * `{{resourceId}}` placeholders; the backend compiles them to source tables.
 */
export async function executeConsoleSql(
  sql: string,
  connectorType: string,
  options: SqlQueryOptions = {},
) {
  const response = await http.post<SqlQueryResult>(
    "/vega-backend/v1/resources/query",
    {
      query: sql,
      query_format: "sql",
      input_dialect: sqlDialectForConnector(connectorType),
      need_total: true,
      paging: {
        mode: "single",
        offset: options.offset ?? 0,
        limit: options.limit ?? 100,
      },
    },
    {
      skipErrorToast: options.skipErrorToast ?? true,
      transformRequest: transformPrecisionSafeJSONRequest,
      transformResponse: transformPrecisionSafeJSONResponse,
    },
  );
  return response.data;
}
