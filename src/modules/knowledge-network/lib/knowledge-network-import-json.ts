/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * 校验「导入知识网络」选择的 JSON 是否像知识网络模型定义，
 * 避免把 Copilot 导出的 evidence.json（证据附件）误当成模型提交给后端。
 */
export type KnowledgeNetworkImportJsonCheck =
  { ok: true } | { ok: false; reason: "evidence" | "invalid_model" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNetworkModelRecord = (record: Record<string, unknown>): boolean => {
  if (Array.isArray(record.object_types) || Array.isArray(record.relation_types)) {
    return true;
  }
  const hasIdentifier =
    (typeof record.id === "string" && record.id.trim().length > 0) ||
    (typeof record.code === "string" && record.code.trim().length > 0);
  const hasName = typeof record.name === "string" && record.name.trim().length > 0;
  return hasIdentifier && hasName;
};

const isEvidenceAttachment = (record: Record<string, unknown>): boolean => {
  const hasEvidenceNetworkHeader = "networkId" in record || "networkName" in record;
  const hasEvidenceLists =
    Array.isArray(record.objects) ||
    Array.isArray(record.relations) ||
    Array.isArray(record.actions) ||
    Array.isArray(record.risks);
  return hasEvidenceNetworkHeader && hasEvidenceLists;
};

export function validateKnowledgeNetworkImportJson(
  payload: unknown,
): KnowledgeNetworkImportJsonCheck {
  if (!isRecord(payload)) {
    return { ok: false, reason: "invalid_model" };
  }
  if (Array.isArray(payload.entries)) {
    const entries = payload.entries.filter(isRecord);
    if (entries.length > 0 && entries.every((entry) => isNetworkModelRecord(entry))) {
      return { ok: true };
    }
  }
  if (isNetworkModelRecord(payload)) {
    return { ok: true };
  }
  if (isEvidenceAttachment(payload)) {
    return { ok: false, reason: "evidence" };
  }
  return { ok: false, reason: "invalid_model" };
}
