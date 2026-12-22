/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";

export type RecordEditMode = "table" | "document" | "ocr" | "media";

type EditableRecord = Pick<DataIngestionDatasetRecord, "data_type" | "payload">;
type IdentifiableEditableRecord = Pick<
  DataIngestionDatasetRecord,
  "data_type" | "payload" | "id" | "stable_record_id"
>;

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function isSystemTableField(key: string) {
  return key.startsWith("__");
}

export function resolveRecordEditMode(templateCode = "", record?: EditableRecord): RecordEditMode {
  const payload = record?.payload ?? {};
  const dataType = stringValue(record?.data_type).toLowerCase();
  const recordType = stringValue(payload.record_type).toLowerCase();
  const normalizedTemplate = templateCode.trim().toLowerCase();

  if (
    normalizedTemplate === "media_standard" ||
    recordType === "media" ||
    dataType === "image" ||
    dataType === "video" ||
    typeof payload.mediaId === "string"
  ) {
    return "media";
  }
  if (
    normalizedTemplate === "document_standard" ||
    recordType === "document_chunk" ||
    dataType === "document" ||
    (typeof payload.documentId === "string" && payload.chunkIndex !== undefined)
  ) {
    return "document";
  }
  if (
    normalizedTemplate === "ocr_standard" ||
    dataType === "ocr_page" ||
    typeof payload.ocr_engine === "string"
  ) {
    return "ocr";
  }
  return "table";
}

export function resolveRecordsEditMode(
  templateCode = "",
  records: EditableRecord[] = [],
): RecordEditMode {
  if (templateCode.trim()) {
    return resolveRecordEditMode(templateCode);
  }
  const modes = new Set(records.map((record) => resolveRecordEditMode("", record)));
  return modes.size === 1 ? Array.from(modes)[0] : "table";
}

export function editableRecordPayload(mode: RecordEditMode, payload: Record<string, unknown>) {
  if (mode === "media") {
    return {};
  }
  if (mode === "document") {
    return {
      content: stringValue(payload.content) || stringValue(payload.recognized_text),
    };
  }
  if (mode === "ocr") {
    return {
      recognized_text: stringValue(payload.recognized_text) || stringValue(payload.text),
    };
  }
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !isSystemTableField(key)));
}

export function forbiddenRecordFields(mode: RecordEditMode, payload: Record<string, unknown>) {
  const keys = Object.keys(payload);
  if (mode === "table") {
    return keys.filter(isSystemTableField);
  }
  if (mode === "document") {
    return keys.filter((key) => key !== "content" && key !== "recognized_text");
  }
  if (mode === "ocr") {
    return keys.filter((key) => key !== "recognized_text" && key !== "text");
  }
  return keys;
}

export function supportsSingleRecordFileReplacement(mode: RecordEditMode) {
  return mode === "document" || mode === "ocr" || mode === "media";
}

export function isDocumentGroupMode(mode: RecordEditMode) {
  return mode === "document" || mode === "ocr";
}

export function recordIdentityKey(record: IdentifiableEditableRecord) {
  return record.id || record.stable_record_id;
}

export function logicalDocumentId(mode: RecordEditMode, record: EditableRecord) {
  if (!isDocumentGroupMode(mode)) {
    return "";
  }
  const payload = record.payload ?? {};
  return stringValue(payload.documentId).trim() || stringValue(payload.document_id).trim();
}

export function documentGroupRecordKeys(
  mode: RecordEditMode,
  records: IdentifiableEditableRecord[],
  record: IdentifiableEditableRecord,
) {
  if (!isDocumentGroupMode(mode)) {
    return [recordIdentityKey(record)];
  }
  const documentId = logicalDocumentId(mode, record);
  if (!documentId) {
    return [recordIdentityKey(record)];
  }
  const group = records.filter((candidate) => logicalDocumentId(mode, candidate) === documentId);
  return (group.length ? group : [record]).map(recordIdentityKey);
}

export function hasPartialDocumentSelection(
  mode: RecordEditMode,
  records: IdentifiableEditableRecord[],
  selectedRecords: IdentifiableEditableRecord[],
) {
  if (!isDocumentGroupMode(mode) || !selectedRecords.length) {
    return false;
  }
  const selectedKeys = new Set(selectedRecords.map(recordIdentityKey));
  const groups = new Map<string, string[]>();
  for (const record of records) {
    const documentId = logicalDocumentId(mode, record);
    if (!documentId) {
      continue;
    }
    const group = groups.get(documentId) ?? [];
    group.push(recordIdentityKey(record));
    groups.set(documentId, group);
  }
  return Array.from(groups.values()).some((groupKeys) => {
    const selectedCount = groupKeys.filter((key) => selectedKeys.has(key)).length;
    return selectedCount > 0 && selectedCount < groupKeys.length;
  });
}
