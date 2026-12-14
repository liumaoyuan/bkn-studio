/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function formatRelationProperties(properties: unknown): string {
  return JSON.stringify(isRecord(properties) ? properties : {}, null, 2);
}

export function parseRelationProperties(draft: string): Record<string, unknown> {
  if (!draft.trim()) return {};
  const parsed: unknown = JSON.parse(draft);
  if (!isRecord(parsed)) {
    throw new Error("关系属性必须是 JSON 对象，不能是数组或空值");
  }
  return parsed;
}
