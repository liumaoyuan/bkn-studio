/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import i18n from "@/app/locales/i18n";
import { http } from "@/framework/request/http";
import type {
  BulkBatch,
  BulkBatchConfig,
  BulkBatchItem,
  BulkBatchPage,
} from "@/modules/data-ingestion/types/bulk-batch";

const PREFIX = "/data-ingestion/bulk-batches";
const ACTIVE_SPACE_KEY = "data-ingestion.active-space";

function spaceHeaders(extra: Record<string, string> = {}) {
  const spaceId =
    typeof window === "undefined" ? "" : window.localStorage.getItem(ACTIVE_SPACE_KEY) || "";
  if (!spaceId) {
    throw new Error(i18n.t("dataIngestion.errors.selectSpace"));
  }
  return {
    "x-data-ingestion-space": spaceId,
    ...extra,
  };
}

export const bulkBatchService = {
  config: () => http.get<BulkBatchConfig>(`${PREFIX}/config`).then((response) => response.data),

  list: (params: { type?: string; status?: string; page?: number; pageSize?: number } = {}) =>
    http
      .get<BulkBatchPage<BulkBatch>>(PREFIX, {
        headers: spaceHeaders(),
        params: {
          type: params.type || undefined,
          status: params.status || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((response) => response.data),

  get: (batchId: string) =>
    http
      .get<BulkBatch>(`${PREFIX}/${encodeURIComponent(batchId)}`, {
        headers: spaceHeaders(),
        timeout: 120_000,
      })
      .then((response) => response.data),

  items: (
    batchId: string,
    params: {
      status?: string;
      parentItemId?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) =>
    http
      .get<BulkBatchPage<BulkBatchItem>>(`${PREFIX}/${encodeURIComponent(batchId)}/items`, {
        headers: spaceHeaders(),
        timeout: 120_000,
        params: {
          status: params.status || undefined,
          parent_item_id: params.parentItemId || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 50,
        },
      })
      .then((response) => response.data),

  pause: (batchId: string) =>
    http
      .post<BulkBatch>(`${PREFIX}/${encodeURIComponent(batchId)}/pause`, undefined, {
        headers: spaceHeaders(),
      })
      .then((response) => response.data),

  resume: (batchId: string) =>
    http
      .post<BulkBatch>(`${PREFIX}/${encodeURIComponent(batchId)}/resume`, undefined, {
        headers: spaceHeaders(),
      })
      .then((response) => response.data),

  seal: (batchId: string) =>
    http
      .post<BulkBatch>(`${PREFIX}/${encodeURIComponent(batchId)}/seal`, undefined, {
        headers: spaceHeaders(),
      })
      .then((response) => response.data),

  cancel: (batchId: string, reason = "") =>
    http
      .post<BulkBatch>(`${PREFIX}/${encodeURIComponent(batchId)}/cancel`, undefined, {
        headers: spaceHeaders(),
        params: { reason: reason || undefined },
      })
      .then((response) => response.data),

  retry: (batchId: string, itemIds: string[] = []) =>
    http
      .post<BulkBatch>(
        `${PREFIX}/${encodeURIComponent(batchId)}/retry`,
        { item_ids: itemIds },
        { headers: spaceHeaders() },
      )
      .then((response) => response.data),

  create: (payload: {
    type: string;
    source_type?: string;
    source_id?: string;
    target_type?: string;
    target_id?: string;
    config?: Record<string, unknown>;
    summary?: Record<string, unknown>;
  }) =>
    http
      .post<BulkBatch>(PREFIX, payload, { headers: spaceHeaders() })
      .then((response) => response.data),

  appendFiles: (
    batchId: string,
    files: File[],
    itemAssignments: Array<Record<string, unknown>> = [],
    idempotencyKey = "",
  ) => {
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    if (itemAssignments.length) {
      body.append("item_assignments", JSON.stringify(itemAssignments));
    }
    return http
      .post<{ batch: BulkBatch; items: BulkBatchItem[] }>(
        `${PREFIX}/${encodeURIComponent(batchId)}/items`,
        body,
        {
          headers: spaceHeaders(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
          timeout: 180_000,
        },
      )
      .then((response) => response.data);
  },

  appendManifest: (batchId: string, items: Array<Record<string, unknown>>) =>
    http
      .post<{ batch: BulkBatch; items: BulkBatchItem[] }>(
        `${PREFIX}/${encodeURIComponent(batchId)}/items/manifest`,
        { items },
        { headers: spaceHeaders() },
      )
      .then((response) => response.data),
};
