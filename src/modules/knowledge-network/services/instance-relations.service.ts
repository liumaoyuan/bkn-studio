/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/** 实例关系持久化 API 客户端（M4）。 */
import { getStoredAccessToken } from "@/framework/auth/token-store";

export type InstanceRelationRecord = {
  id: string;
  networkId: string;
  relationTypeId: string;
  sourceTypeId: string;
  sourceInstanceId: string;
  targetTypeId: string;
  targetInstanceId: string;
  validFrom?: string | null;
  validTo?: string | null;
  properties?: Record<string, unknown> | null;
  manualEdited?: boolean;
  sourceValues?: Omit<
    InstanceRelationRecord,
    "id" | "networkId" | "createdAt" | "manualEdited" | "sourceValues"
  > | null;
  createdAt?: string;
};

export type InstanceRelationEdit = Partial<
  Pick<
    InstanceRelationRecord,
    | "relationTypeId"
    | "sourceTypeId"
    | "sourceInstanceId"
    | "targetTypeId"
    | "targetInstanceId"
    | "properties"
    | "validFrom"
    | "validTo"
  >
>;

const PATH = "/api/copilot/data/instance-relations";

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredAccessToken();
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  const payload = text ? (JSON.parse(text) as T) : ({} as T);
  if (!response.ok) {
    const error =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error?: unknown }).error)
        : `请求失败（HTTP ${response.status}）`;
    throw new Error(error);
  }
  return payload;
}

export async function listInstanceRelations(
  networkId: string,
  asOf?: string,
): Promise<InstanceRelationRecord[]> {
  const params = new URLSearchParams({ networkId });
  if (asOf) params.set("asOf", asOf);
  const payload = await call<{ ok: boolean; items: InstanceRelationRecord[] }>(
    `${PATH}?${params.toString()}`,
  );
  return payload.items ?? [];
}

export async function addInstanceRelations(
  networkId: string,
  relations: Array<Omit<InstanceRelationRecord, "id" | "networkId">>,
): Promise<number> {
  const payload = await call<{ ok: boolean; written: number }>(PATH, {
    method: "POST",
    body: JSON.stringify({ networkId, relations }),
  });
  return payload.written;
}

export async function deleteInstanceRelation(networkId: string, id: string): Promise<boolean> {
  const payload = await call<{ ok: boolean }>(
    `${PATH}/${encodeURIComponent(id)}?networkId=${encodeURIComponent(networkId)}`,
    { method: "DELETE" },
  );
  return payload.ok;
}

export async function updateInstanceRelationProperties(
  networkId: string,
  id: string,
  properties: Record<string, unknown>,
): Promise<boolean> {
  const payload = await call<{ ok: boolean }>(
    `${PATH}/${encodeURIComponent(id)}?networkId=${encodeURIComponent(networkId)}`,
    { method: "PUT", body: JSON.stringify({ properties }) },
  );
  return payload.ok;
}

export async function updateInstanceRelation(
  networkId: string,
  id: string,
  patch: InstanceRelationEdit,
): Promise<InstanceRelationRecord> {
  const payload = await call<{ ok: boolean; item: InstanceRelationRecord | null }>(
    `${PATH}/${encodeURIComponent(id)}?networkId=${encodeURIComponent(networkId)}`,
    { method: "PUT", body: JSON.stringify(patch) },
  );
  if (!payload.ok || !payload.item) {
    throw new Error("关系不存在或已被删除");
  }
  return payload.item;
}

export async function restoreInstanceRelation(
  networkId: string,
  id: string,
): Promise<InstanceRelationRecord> {
  const payload = await call<{ ok: boolean; item: InstanceRelationRecord | null }>(
    `${PATH}/${encodeURIComponent(id)}/restore?networkId=${encodeURIComponent(networkId)}`,
    { method: "POST", body: JSON.stringify({}) },
  );
  if (!payload.ok || !payload.item) {
    throw new Error("没有可恢复的识别原值");
  }
  return payload.item;
}
