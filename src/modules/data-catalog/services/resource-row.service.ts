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
import type {
  TableRow,
  TableRowWriteResult,
} from "@/modules/data-catalog/types/database-workbench";

type RowWriteOptions = {
  skipErrorToast?: boolean;
};

function rowsPath(resourceId: string) {
  return `/vega-backend/v1/resources/${encodeURIComponent(resourceId)}/rows`;
}

const precisionSafeConfig = {
  transformRequest: transformPrecisionSafeJSONRequest,
  transformResponse: transformPrecisionSafeJSONResponse,
};

/** Inserts one row; returns the resolved primary key when the source provides it. */
export async function createTableRow(
  resourceId: string,
  values: TableRow,
  options: RowWriteOptions = {},
) {
  const response = await http.post<TableRowWriteResult>(
    rowsPath(resourceId),
    { values },
    { ...precisionSafeConfig, skipErrorToast: options.skipErrorToast ?? true },
  );
  return response.data;
}

/** Updates one row selected by the complete primary key. */
export async function updateTableRow(
  resourceId: string,
  input: { expected?: TableRow; identity: TableRow; patch: TableRow },
  options: RowWriteOptions = {},
) {
  const response = await http.patch<TableRowWriteResult>(
    rowsPath(resourceId),
    {
      identity: input.identity,
      patch: input.patch,
      ...(input.expected && Object.keys(input.expected).length > 0
        ? { expected: input.expected }
        : {}),
    },
    { ...precisionSafeConfig, skipErrorToast: options.skipErrorToast ?? true },
  );
  return response.data;
}

/** Deletes one row selected by the complete primary key. */
export async function deleteTableRow(
  resourceId: string,
  input: { expected?: TableRow; identity: TableRow },
  options: RowWriteOptions = {},
) {
  const response = await http.delete<TableRowWriteResult>(rowsPath(resourceId), {
    ...precisionSafeConfig,
    data: {
      identity: input.identity,
      ...(input.expected && Object.keys(input.expected).length > 0
        ? { expected: input.expected }
        : {}),
    },
    skipErrorToast: options.skipErrorToast ?? true,
  });
  return response.data;
}
