/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useCallback, useEffect, useState } from "react";
import i18n from "@/app/locales/i18n";
import { http } from "@/framework/request/http";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { catalogListPhysicalQuery, hasCatalogOperation, listCatalogs } from "@/shared/catalog";
import { useMock } from "./shared/runtime";

export const managedRoot = "/bkn-backend/v1/managed-storage";
export function newStorageRequest() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 15) | 64;
  bytes[8] = ((bytes[8] ?? 0) & 63) | 128;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export type Destination = { catalog_id: string; schema: string };
type Settings = Partial<Destination> & { editable: boolean; configured: boolean };
type Progress = {
  managed: boolean;
  total: number;
  ready: number;
  failed: number;
  reasons?: string[];
};
const silent = { skipErrorToast: true };

export type StorageOperation = "inspect" | "repair" | "rebuild";
export type ModelStorage = {
  state: string;
  resource_id?: string;
  resource_name?: string;
  catalog_name?: string;
  schema?: string;
  table?: string;
  columns: number;
  primary_keys?: string[];
  missing_fields?: string[];
  conflicts?: string[];
  index_status?: string;
  managed: boolean;
  created: boolean;
  repaired: boolean;
  queued: boolean;
};

export async function modelStorage(
  networkId: string,
  kind: "object" | "relation",
  id: string,
  operation: StorageOperation,
) {
  const path = `${managedRoot}/networks/${encodeURIComponent(networkId)}/storage/${kind}/${encodeURIComponent(id)}`;
  const response =
    operation === "inspect"
      ? await http.get<ModelStorage>(path, silent)
      : await http.post<ModelStorage>(path, {}, { ...silent, params: { operation } });
  return response.data;
}

export function storageError(error: unknown) {
  const data = (error as { response?: { data?: { error_details?: unknown; details?: unknown } } })
    ?.response?.data;
  const detail = data?.error_details ?? data?.details;
  const reason =
    typeof detail === "object" && detail !== null && "managed_storage" in detail
      ? String(detail.managed_storage)
      : "";
  if (reason) return i18n.t("knowledgeNetwork.storageErrors." + reason, { defaultValue: reason });
  return extractRequestErrorMessage(error);
}

export async function defaultStorage(): Promise<Settings> {
  if (useMock) return { editable: false, configured: true };
  return (await http.get<Settings>(managedRoot + "/default", silent)).data;
}

export async function saveStorage(value: Destination) {
  await http.put(managedRoot + "/default", value, silent);
}

export async function storageChoices() {
  const result: { id: string; name: string; schemas: string[] }[] = [];
  for (let page = 1; ; page++) {
    const list = await listCatalogs(
      catalogListPhysicalQuery({ page, pageSize: 500, enabled: true }),
    );
    for (const entry of list.items) {
      if (
        !entry.builtin &&
        ["mysql", "mariadb"].includes(entry.connectorType) &&
        hasCatalogOperation(entry, "resource_manage") &&
        hasCatalogOperation(entry, "task_manage")
      ) {
        result.push({ id: entry.id, name: entry.name, schemas: entry.schemas ?? [] });
      }
    }
    if (page * 500 >= list.total || !list.items.length) return result;
  }
}

type Retained = {
  network: string;
  kind: string;
  model: string;
  resource: string;
  request: string;
  state: string;
};
export async function storageInventory() {
  return (await http.get<{ entries: Retained[] }>(managedRoot + "/inventory", silent)).data.entries;
}

export function useCreatedResources(request: string) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(0);
    if (!request || useMock) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const update = async () => {
      if (!active) return;
      const result = await http
        .get<{ created: number }>(managedRoot + "/requests/" + request, silent)
        .catch(() => undefined);
      if (!active) return;
      if (result) setCount(result.data.created);
      timer = setTimeout(update, 1500);
    };
    timer = setTimeout(update, 1500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [request]);
  return count;
}

export function useManagedStorage(id: string, monitor = false) {
  const [record, setRecord] = useState<{ id: string; data?: Progress; error?: string }>();
  const [revision, setRevision] = useState(0);
  const path = managedRoot + "/networks/" + encodeURIComponent(id);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const retry = async () => {
    await http.post(path + "/retry", {}, silent);
    reload();
  };
  useEffect(() => {
    if (!id || useMock) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      try {
        const { data } = await http.get<Progress>(path, silent);
        if (!active) return;
        setRecord({ id, data });
        if (monitor && data.managed)
          timer = setTimeout(refresh, data.total > data.ready + data.failed ? 3500 : 60000);
      } catch (error) {
        if (!active) return;
        if ((error as { response?: { status?: number } })?.response?.status === 404) {
          setRecord({ id, data: { managed: false, total: 0, ready: 0, failed: 0 } });
        } else setRecord({ id, error: storageError(error) });
      }
    };
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, path, monitor, revision]);
  const current = record?.id === id ? record : undefined;
  return {
    ...current?.data,
    error: current?.error,
    loading: Boolean(id && !useMock && !current),
    retry,
    reload,
  };
}
