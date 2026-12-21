/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
} from "@/modules/data-ingestion/types/data-ingestion";
import type {
  InstanceMount,
  InstanceMountCreate,
} from "@/modules/knowledge-network/types/instance-mount";

const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|jpe?g|png|webp)$/i;
const IMAGE_CAPABLE_DATASET_TYPES = new Set(["media", "ocr", "mixed"]);
const IMAGE_FIELD_HEADERS = new Set([
  "file",
  "filename",
  "image",
  "imagefile",
  "图片",
  "图片文件",
  "图片文件名",
  "文件名",
]);
const OBJECT_TYPE_HEADERS = new Set([
  "objecttype",
  "objecttypeid",
  "targetobjecttype",
  "targetobjecttypeid",
  "对象类型",
  "对象类",
]);
const INSTANCE_KEY_HEADERS = new Set([
  "instancekey",
  "instanceid",
  "key",
  "targetinstancekey",
  "targetkey",
  "实例主键",
  "对象实例",
  "业务主键",
  "实例id",
]);

export type BatchEvidenceImage = {
  filename: string;
  record: DataIngestionDatasetRecord;
};

export type BatchEvidenceInstance = {
  display: string;
  identity: Record<string, string | number | boolean>;
  objectTypeId: string;
  objectTypeName: string;
  row: Record<string, string | number>;
};

export type BatchEvidenceMapping = {
  imageFile: string;
  instanceKey: string;
  objectType: string;
};

export type BatchEvidenceMatchStatus = "ready" | "unmatched" | "multiple" | "already_mounted";

export type BatchEvidenceMatch = {
  candidates: BatchEvidenceInstance[];
  image: BatchEvidenceImage;
  reason: string;
  sourceKey: string;
  status: BatchEvidenceMatchStatus;
  target?: BatchEvidenceInstance;
};

function payloadText(record: DataIngestionDatasetRecord, key: string) {
  const value = record.payload[key];
  return typeof value === "string" ? value : "";
}

function payloadNumber(record: DataIngestionDatasetRecord, key: string) {
  const value = record.payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function normalizeBatchMatchKey(value: string) {
  return value.normalize("NFKC").trim().toLocaleLowerCase();
}

export function imageFileMatchKey(filename: string) {
  const basename = filename.split(/[\\/]/).pop() || filename;
  return normalizeBatchMatchKey(basename.replace(/\.[^.]+$/, ""));
}

export function batchImageFilename(record: DataIngestionDatasetRecord) {
  return (
    payloadText(record, "filename") || record.source_object || record.stable_record_id || record.id
  );
}

export function isBatchImageRecord(record: DataIngestionDatasetRecord) {
  const mediaType = payloadText(record, "media_type").toLowerCase();
  if (record.data_type === "image" || mediaType.startsWith("image/")) {
    return true;
  }
  return IMAGE_EXTENSION.test(batchImageFilename(record));
}

export function isImageCapableDataset(dataset: Pick<DataIngestionDataset, "data_type">) {
  return IMAGE_CAPABLE_DATASET_TYPES.has(dataset.data_type);
}

function normalizeHeader(value: string) {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLocaleLowerCase()
    .replace(/[\s_-]+/g, "");
}

function parseCsvRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

export function parseBatchImageMappingCsv(text: string): BatchEvidenceMapping[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error("映射表至少需要包含表头和一行数据");
  }
  const headers = rows[0].map(normalizeHeader);
  const imageIndex = headers.findIndex((item) => IMAGE_FIELD_HEADERS.has(item));
  const keyIndex = headers.findIndex((item) => INSTANCE_KEY_HEADERS.has(item));
  const objectTypeIndex = headers.findIndex((item) => OBJECT_TYPE_HEADERS.has(item));
  if (imageIndex < 0 || keyIndex < 0) {
    throw new Error("映射表需要包含“图片文件名”和“实例主键”两列");
  }
  const mappings: BatchEvidenceMapping[] = [];
  for (const row of rows.slice(1)) {
    const imageFile = (row[imageIndex] || "").trim();
    const instanceKey = (row[keyIndex] || "").trim();
    if (!imageFile && !instanceKey) continue;
    if (!imageFile || !instanceKey) {
      throw new Error("映射表中存在图片文件名或实例主键为空的行");
    }
    mappings.push({
      imageFile,
      instanceKey,
      objectType: objectTypeIndex >= 0 ? (row[objectTypeIndex] || "").trim() : "",
    });
  }
  return mappings;
}

function canonicalIdentity(identity: Record<string, string | number | boolean>) {
  return JSON.stringify(
    Object.keys(identity)
      .sort()
      .map((key) => [key, String(identity[key])]),
  );
}

function instanceMatchValue(instance: BatchEvidenceInstance, matchProperty: string) {
  const value =
    matchProperty === "id"
      ? (instance.row.id ?? instance.row._instance_id ?? instance.identity.id)
      : instance.row[matchProperty];
  return value === undefined || value === null ? "" : normalizeBatchMatchKey(String(value));
}

function existingMountLookup(mounts: InstanceMount[]) {
  const lookup = new Set<string>();
  for (const mount of mounts) {
    const target = `${mount.target_object_type_id}|${canonicalIdentity(mount.target_instance_key)}`;
    const sources = [mount, ...(mount.sources ?? [])];
    for (const source of sources) {
      for (const identifier of [source.stable_record_id, source.record_id]) {
        if (identifier) lookup.add(`${target}|${identifier}`);
      }
    }
  }
  return lookup;
}

function mappingMatchesTargetType(
  mapping: BatchEvidenceMapping,
  targetObjectTypeId: string,
  targetObjectTypeName: string,
) {
  if (!mapping.objectType.trim()) return true;
  const actual = normalizeBatchMatchKey(mapping.objectType);
  return (
    actual === normalizeBatchMatchKey(targetObjectTypeId) ||
    actual === normalizeBatchMatchKey(targetObjectTypeName)
  );
}

export function matchBatchImageEvidence(input: {
  existingMounts: InstanceMount[];
  images: BatchEvidenceImage[];
  instances: BatchEvidenceInstance[];
  mappingRows: BatchEvidenceMapping[] | null;
  matchProperty: string;
  targetObjectTypeId: string;
  targetObjectTypeName: string;
}): BatchEvidenceMatch[] {
  const mounted = existingMountLookup(input.existingMounts);
  const mappedByFile = new Map<string, BatchEvidenceMapping[]>();
  for (const mapping of input.mappingRows ?? []) {
    const key = normalizeBatchMatchKey(mapping.imageFile);
    mappedByFile.set(key, [...(mappedByFile.get(key) ?? []), mapping]);
  }

  return input.images.map((image) => {
    let sourceKey = imageFileMatchKey(image.filename);
    if (input.mappingRows !== null) {
      const mappedRows = mappedByFile.get(normalizeBatchMatchKey(image.filename)) ?? [];
      if (mappedRows.length === 0) {
        return {
          candidates: [],
          image,
          reason: "映射表中没有这张图片",
          sourceKey,
          status: "unmatched" as const,
        };
      }
      const mapping =
        mappedRows.find((item) =>
          mappingMatchesTargetType(item, input.targetObjectTypeId, input.targetObjectTypeName),
        ) ?? mappedRows[0];
      if (
        !mappingMatchesTargetType(mapping, input.targetObjectTypeId, input.targetObjectTypeName)
      ) {
        return {
          candidates: [],
          image,
          reason: `映射表对象类型“${mapping.objectType}”与当前选择不一致`,
          sourceKey,
          status: "unmatched" as const,
        };
      }
      sourceKey = normalizeBatchMatchKey(mapping.instanceKey);
    }

    const candidates = input.instances.filter(
      (instance) => instanceMatchValue(instance, input.matchProperty) === sourceKey,
    );
    if (candidates.length === 0) {
      return {
        candidates,
        image,
        reason: "没有匹配到实例，可人工选择",
        sourceKey,
        status: "unmatched" as const,
      };
    }
    if (candidates.length > 1) {
      return {
        candidates,
        image,
        reason: "匹配到多个实例，需要人工确认",
        sourceKey,
        status: "multiple" as const,
      };
    }
    const target = candidates[0];
    const targetKey = `${target.objectTypeId}|${canonicalIdentity(target.identity)}`;
    const alreadyMounted =
      mounted.has(`${targetKey}|${image.record.stable_record_id}`) ||
      mounted.has(`${targetKey}|${image.record.id}`);
    return {
      candidates,
      image,
      reason: alreadyMounted ? "该图片已关联到此实例" : "匹配成功",
      sourceKey,
      status: alreadyMounted ? ("already_mounted" as const) : ("ready" as const),
      target,
    };
  });
}

export function assignBatchEvidenceTarget(
  match: BatchEvidenceMatch,
  target: BatchEvidenceInstance,
  existingMounts: InstanceMount[],
): BatchEvidenceMatch {
  const mounted = existingMountLookup(existingMounts);
  const targetKey = `${target.objectTypeId}|${canonicalIdentity(target.identity)}`;
  const alreadyMounted =
    mounted.has(`${targetKey}|${match.image.record.stable_record_id}`) ||
    mounted.has(`${targetKey}|${match.image.record.id}`);
  return {
    ...match,
    candidates: [target],
    reason: alreadyMounted ? "该图片已关联到此实例" : "已人工指定实例",
    status: alreadyMounted ? "already_mounted" : "ready",
    target,
  };
}

export function buildBatchEvidenceMountPayloads(input: {
  dataset: { id: string; name: string };
  matches: BatchEvidenceMatch[];
  networkId: string;
  space: { id: string; name: string };
}): InstanceMountCreate[] {
  return input.matches.flatMap((match) => {
    if (match.status !== "ready" || !match.target) return [];
    const record = match.image.record;
    const filename = match.image.filename || batchImageFilename(record);
    return [
      {
        asset_path: record.asset_path,
        content_preview: `批量图片关联：${filename}`,
        dataset_id: input.dataset.id,
        dataset_name: input.dataset.name,
        file_size: payloadNumber(record, "size") || payloadNumber(record, "file_size"),
        media_type: payloadText(record, "media_type"),
        mount_kind: "evidence",
        origin: "manual",
        reason: `批量图片关联：${filename}`,
        record_id: record.id,
        run_id: record.run_id,
        source_kind: record.data_type || "image",
        source_object: record.source_object,
        source_space_id: input.space.id,
        source_space_name: input.space.name,
        source_title: filename,
        stable_record_id: record.stable_record_id,
        sync_media_evidence: false,
        target_instance_display: match.target.display,
        target_instance_key: match.target.identity,
        target_kn_id: input.networkId,
        target_object_type_id: match.target.objectTypeId,
        target_object_type_name: match.target.objectTypeName,
        target_scope: "instance",
      },
    ];
  });
}
