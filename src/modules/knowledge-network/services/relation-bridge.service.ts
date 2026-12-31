/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import { transformPrecisionSafeJSONResponse } from "@/framework/request/precision-safe-json";

export type LinkRow = Record<string, string | number>;
export type LinkPair = { source: LinkRow; target: LinkRow };

function endpoint(networkId: string, relationId: string) {
  return `/bkn-backend/v1/knowledge-networks/${encodeURIComponent(networkId)}/relation-instances/${encodeURIComponent(relationId)}`;
}

export function projectKeys(row: LinkRow, fields: string[]): LinkRow {
  return Object.fromEntries(fields.map((field) => [field, row[field]]));
}

export function tuple(row: LinkRow, fields: string[]) {
  const values = fields.map((field) => String(row[field] ?? "").trim());
  return values.length && values.every(Boolean) ? JSON.stringify(values) : "";
}

export async function readLinks(
  networkId: string,
  relationId: string,
  filter: Partial<LinkPair>,
  max: number,
) {
  const rows: LinkPair[] = [];
  while (rows.length < max) {
    const limit = Math.min(500, max - rows.length);
    const response = await http.post<{ entries: LinkPair[] }>(
      endpoint(networkId, relationId) + "/query",
      { ...filter, limit, offset: rows.length },
      { skipErrorToast: true, transformResponse: transformPrecisionSafeJSONResponse },
    );
    const page = response.data.entries;
    rows.push(...page);
    if (page.length < limit) break;
  }
  return rows;
}

export async function writeLink(
  networkId: string,
  relationId: string,
  pair: LinkPair,
  unlink: boolean,
) {
  await http.post(endpoint(networkId, relationId) + (unlink ? "/unlink" : "/link"), pair, {
    skipErrorToast: true,
  });
}
