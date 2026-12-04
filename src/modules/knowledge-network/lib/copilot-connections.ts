/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  CopilotIntrospectDialect,
  CopilotIntrospectFlavor,
  CopilotIntrospectSampling,
  CopilotSslMode,
} from "../services/ontology-copilot.service";

/** 保存的数据库连接：只保存非敏感字段，密码一律不落盘。 */
export type SavedCopilotConnection = {
  id: string;
  name: string;
  dialect: CopilotIntrospectDialect;
  flavor?: CopilotIntrospectFlavor;
  host: string;
  port?: number;
  database?: string;
  schema?: string;
  user: string;
  sampling?: CopilotIntrospectSampling;
  sslMode?: CopilotSslMode;
  useSsh?: boolean;
  sshHost?: string;
  sshPort?: number;
  sshUser?: string;
};

const STORAGE_KEY = "bkn-studio:copilot-connections:v1";
const MAX_CONNECTIONS = 12;

/** 读取本地保存的连接列表（解析失败时忽略）。 */
export function readSavedConnections(): SavedCopilotConnection[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is SavedCopilotConnection =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SavedCopilotConnection).id === "string" &&
        typeof (item as SavedCopilotConnection).host === "string",
    );
  } catch {
    return [];
  }
}

/** 写入本地保存的连接列表（最多保留 12 条）。 */
export function writeSavedConnections(connections: SavedCopilotConnection[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(connections.slice(0, MAX_CONNECTIONS)));
  } catch {
    // 存储不可用时静默忽略，避免影响主流程。
  }
}

/** 用当前表单生成一条待保存的连接记录（不含密码）。 */
export function buildSavedConnection(
  name: string,
  source: Omit<SavedCopilotConnection, "id" | "name">,
): SavedCopilotConnection {
  return {
    ...source,
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || `${source.user}@${source.host}`,
  };
}
