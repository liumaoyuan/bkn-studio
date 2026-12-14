/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { DataIngestionDataset } from "@/modules/data-ingestion/types/data-ingestion";

const AGENT_SESSION_STORAGE_PREFIX = "bkn-studio:data-ingestion-agent-session:";

export function selectedSessionStorageKey(agentKey: string, sessionScopeKey = "") {
  const scope = sessionScopeKey.trim();
  return `${AGENT_SESSION_STORAGE_PREFIX}${scope ? `${scope}:` : ""}${agentKey}`;
}

export function readSelectedSessionId(agentKey: string, sessionScopeKey = "") {
  if (typeof window === "undefined") {
    return undefined;
  }
  return (
    window.localStorage.getItem(selectedSessionStorageKey(agentKey, sessionScopeKey)) || undefined
  );
}

export function persistSelectedSessionId(
  agentKey: string,
  sessionId?: string,
  sessionScopeKey = "",
) {
  if (typeof window === "undefined") {
    return;
  }
  const key = selectedSessionStorageKey(agentKey, sessionScopeKey);
  if (sessionId) {
    window.localStorage.setItem(key, sessionId);
  } else {
    window.localStorage.removeItem(key);
  }
}

export function targetableAgentDatasets(datasets: DataIngestionDataset[]) {
  const datasetIds = new Set(datasets.map((dataset) => dataset.id));
  return datasets.filter((dataset) => {
    const metadata = dataset.source_metadata;
    if (!metadata || metadata.kind !== "excel_sheet") {
      return true;
    }
    const parentId =
      typeof metadata.base_dataset_id === "string" ? metadata.base_dataset_id.trim() : "";
    return Boolean(parentId && parentId !== dataset.id && datasetIds.has(parentId));
  });
}
