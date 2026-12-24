/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  CopilotBindingDetails,
  CopilotBindingStats,
  CopilotChatMessage,
  CopilotClarification,
  CopilotEvidenceStats,
  CopilotIr,
  CopilotSchemaStats,
} from "@/modules/knowledge-network/services/ontology-copilot.service";
import type { CopilotBaseNetwork } from "@/modules/knowledge-network/services/copilot-base.service";

/** 会话消息：与抽屉内部的 ChatEntry 保持一致，保留操作记录与待确认选项。 */
export type CopilotSessionMessage = CopilotChatMessage & {
  applied?: string[];
  clarifications?: CopilotClarification[];
};

/** 一次构建快照：恢复会话所需的全部上下文（等价于抽屉的本地草稿缓存）。 */
export type CopilotSessionSnapshot = {
  draft: CopilotIr | null;
  draftMode: "llm" | "heuristic";
  messages: CopilotSessionMessage[];
  binding: CopilotBindingStats | null;
  bindingDetails: CopilotBindingDetails | null;
  evidence: CopilotEvidenceStats | null;
  schema: CopilotSchemaStats | null;
  openQuestions: string[];
  baseNetwork: CopilotBaseNetwork | null;
  runId: string | null;
  /** 图谱编辑器里拖动后的节点位置，按对象 id 存。 */
  layout?: Record<string, { x: number; y: number }> | null;
  savedAt: number;
};

export type CopilotSessionStatus = "draft" | "imported";

/** 一次手动保存的版本快照，用于回滚到某个历史状态。 */
export type CopilotSessionVersion = {
  id: string;
  at: number;
  label: string;
  snapshot: CopilotSessionSnapshot;
};

export type CopilotSession = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  status: CopilotSessionStatus;
  importedNetworkId?: string;
  snapshot: CopilotSessionSnapshot | null;
  versions?: CopilotSessionVersion[];
};

export const COPILOT_SESSIONS_STORAGE_KEY = "bkn-studio:copilot-sessions:v1";
export const COPILOT_SESSIONS_ARCHIVE_KEY = "bkn-studio:copilot-sessions:archive:v1";
/** 活跃会话上限：超出的会话移入归档，避免 localStorage 无界增长。 */
export const MAX_COPILOT_SESSIONS = 20;
/** 每个会话保留的版本数上限。 */
export const MAX_COPILOT_VERSIONS = 20;
const MAX_ARCHIVED_SESSIONS = 100;
const TITLE_MAX_LENGTH = 24;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function newCopilotSessionId(now: number = Date.now()): string {
  const suffix = Math.random().toString(36).slice(2, 7);
  return `cps_${now.toString(36)}_${suffix}`;
}

export function newCopilotVersionId(now: number = Date.now()): string {
  const suffix = Math.random().toString(36).slice(2, 6);
  return `cpv_${now.toString(36)}_${suffix}`;
}

function cloneSnapshot(snapshot: CopilotSessionSnapshot): CopilotSessionSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as CopilotSessionSnapshot;
}

/** 会话标题优先取首条用户输入；去掉「聚焦对象」前缀，避免标题被上下文标记占据。 */
export function deriveCopilotSessionTitle(
  messages: readonly CopilotSessionMessage[] | null | undefined,
  draftName?: string | null,
): string {
  const first = messages?.find((message) => message.role === "user");
  const text =
    first?.content
      .replace(/^(?:【聚焦对象：[^】]*】|\[Focused object:[^\]]*\])\s*/, "")
      .replace(/\s+/g, " ")
      .trim() ?? "";
  if (text !== "") {
    return text.length > TITLE_MAX_LENGTH ? `${text.slice(0, TITLE_MAX_LENGTH)}…` : text;
  }
  const name = draftName?.replace(/\s+/g, " ").trim() ?? "";
  if (name === "") {
    return "";
  }
  return name.length > TITLE_MAX_LENGTH ? `${name.slice(0, TITLE_MAX_LENGTH)}…` : name;
}

export function createCopilotSession(now: number = Date.now()): CopilotSession {
  return {
    id: newCopilotSessionId(now),
    title: "",
    createdAt: now,
    updatedAt: now,
    status: "draft",
    snapshot: null,
    versions: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseVersion(value: unknown): CopilotSessionVersion | null {
  if (!isRecord(value) || typeof value.id !== "string" || value.id === "") {
    return null;
  }
  if (!isRecord(value.snapshot)) {
    return null;
  }
  return {
    id: value.id,
    at: typeof value.at === "number" ? value.at : Date.now(),
    label: typeof value.label === "string" ? value.label : "",
    snapshot: value.snapshot as CopilotSessionSnapshot,
  };
}

function parseVersions(value: unknown): CopilotSessionVersion[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map(parseVersion)
    .filter((item): item is CopilotSessionVersion => item !== null)
    .slice(0, MAX_COPILOT_VERSIONS);
}

function parseSession(value: unknown): CopilotSession | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = value.id;
  if (typeof id !== "string" || id === "") {
    return null;
  }
  const createdAt = typeof value.createdAt === "number" ? value.createdAt : Date.now();
  return {
    id,
    title: typeof value.title === "string" ? value.title : "",
    createdAt,
    updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : createdAt,
    status: value.status === "imported" ? "imported" : "draft",
    importedNetworkId:
      typeof value.importedNetworkId === "string" ? value.importedNetworkId : undefined,
    snapshot: isRecord(value.snapshot) ? (value.snapshot as CopilotSessionSnapshot) : null,
    versions: parseVersions(value.versions),
  };
}

function readList(key: string): CopilotSession[] {
  const store = storage();
  if (!store) {
    return [];
  }
  try {
    const raw = store.getItem(key);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .map(parseSession)
      .filter((item): item is CopilotSession => item !== null)
      .sort((left, right) => right.updatedAt - left.updatedAt);
  } catch {
    return [];
  }
}

function writeList(key: string, sessions: readonly CopilotSession[]): void {
  const store = storage();
  if (!store) {
    return;
  }
  try {
    store.setItem(key, JSON.stringify(sessions));
  } catch {
    // 超配额等异常不影响主流程。
  }
}

export function listCopilotSessions(): CopilotSession[] {
  return readList(COPILOT_SESSIONS_STORAGE_KEY);
}

export function getCopilotSession(id: string): CopilotSession | null {
  return listCopilotSessions().find((session) => session.id === id) ?? null;
}

function archiveOverflow(overflow: readonly CopilotSession[]): void {
  if (overflow.length === 0) {
    return;
  }
  const archived = readList(COPILOT_SESSIONS_ARCHIVE_KEY);
  const merged = [...overflow, ...archived]
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, MAX_ARCHIVED_SESSIONS);
  writeList(COPILOT_SESSIONS_ARCHIVE_KEY, merged);
}

/** 新增或更新会话；超过上限的旧会话自动归档。 */
export function upsertCopilotSession(session: CopilotSession): CopilotSession[] {
  const others = listCopilotSessions().filter((item) => item.id !== session.id);
  const next = [session, ...others].sort((left, right) => right.updatedAt - left.updatedAt);
  const active = next.slice(0, MAX_COPILOT_SESSIONS);
  archiveOverflow(next.slice(MAX_COPILOT_SESSIONS));
  writeList(COPILOT_SESSIONS_STORAGE_KEY, active);
  return active;
}

export function updateCopilotSession(
  id: string,
  patch: Partial<Omit<CopilotSession, "id" | "createdAt">>,
): CopilotSession[] {
  const current = getCopilotSession(id);
  if (!current) {
    return listCopilotSessions();
  }
  return upsertCopilotSession({
    ...current,
    ...patch,
    updatedAt: patch.updatedAt ?? Date.now(),
  });
}

export function saveCopilotSessionSnapshot(
  id: string,
  snapshot: CopilotSessionSnapshot,
): CopilotSession[] {
  const title = deriveCopilotSessionTitle(snapshot.messages, snapshot.draft?.networkName);
  return updateCopilotSession(id, {
    snapshot,
    ...(title === "" ? {} : { title }),
    updatedAt: snapshot.savedAt || Date.now(),
  });
}

export function markCopilotSessionImported(
  id: string,
  payload: { networkId: string; networkName?: string },
): CopilotSession[] {
  const patch: Partial<CopilotSession> = {
    status: "imported",
    importedNetworkId: payload.networkId,
    updatedAt: Date.now(),
  };
  if (payload.networkName) {
    patch.title = payload.networkName;
  }
  return updateCopilotSession(id, patch);
}

export function deleteCopilotSession(id: string): CopilotSession[] {
  const next = listCopilotSessions().filter((item) => item.id !== id);
  writeList(COPILOT_SESSIONS_STORAGE_KEY, next);
  return next;
}

export function listArchivedCopilotSessions(): CopilotSession[] {
  return readList(COPILOT_SESSIONS_ARCHIVE_KEY);
}

/** 保存当前快照为一个新版本（深拷贝，最多保留最新的 MAX_COPILOT_VERSIONS 个）。 */
export function addCopilotSessionVersion(
  id: string,
  label: string = "",
  now: number = Date.now(),
): CopilotSession[] {
  const current = getCopilotSession(id);
  if (!current?.snapshot) {
    return listCopilotSessions();
  }
  const version: CopilotSessionVersion = {
    id: newCopilotVersionId(now),
    at: now,
    label: label.trim(),
    snapshot: cloneSnapshot(current.snapshot),
  };
  const versions = [version, ...(current.versions ?? [])].slice(0, MAX_COPILOT_VERSIONS);
  return updateCopilotSession(id, { versions });
}

/** 把会话快照回滚到指定版本；返回更新后的会话列表。 */
export function restoreCopilotSessionVersion(id: string, versionId: string): CopilotSession[] {
  const current = getCopilotSession(id);
  const version = current?.versions?.find((item) => item.id === versionId);
  if (!current || !version) {
    return listCopilotSessions();
  }
  return updateCopilotSession(id, {
    snapshot: cloneSnapshot(version.snapshot),
    updatedAt: Date.now(),
  });
}

export function deleteCopilotSessionVersion(id: string, versionId: string): CopilotSession[] {
  const current = getCopilotSession(id);
  if (!current) {
    return listCopilotSessions();
  }
  return updateCopilotSession(id, {
    versions: (current.versions ?? []).filter((item) => item.id !== versionId),
  });
}
