/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";

export type RecordEditMode = "table" | "document" | "ocr" | "media";

type EditableRecord = Pick<DataIngestionDatasetRecord, "data_type" | "payload">;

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
