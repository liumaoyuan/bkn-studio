/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  dataIngestionService,
  setDataIngestionSpace,
} from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
  DataIngestionRun,
  DataIngestionSpace,
} from "@/modules/data-ingestion/types/data-ingestion";
import { instanceMountService } from "@/modules/knowledge-network/services/instance-mount.service";
import type { InstanceMount } from "@/modules/knowledge-network/types/instance-mount";

const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|jpe?g|png|webp)$/i;
const EVIDENCE_DATASET_PREFIX = "实例图片证据-";
const RUN_POLL_MS = 1000;
const RUN_TIMEOUT_MS = 90_000;
const RECORD_PAGE_SIZE = 100;
const MAX_RECORD_PAGES = 10;

export type InstanceEvidenceTarget = {
  networkId: string;
  objectTypeId: string;
  objectTypeName: string;
  instanceDisplay: string;
  instanceIdentity: Record<string, string | number | boolean>;
};

function payloadText(record: DataIngestionDatasetRecord, key: string) {
  const value = record.payload[key];
  return typeof value === "string" ? value : "";
}

function payloadNumber(record: DataIngestionDatasetRecord, key: string) {
  const value = record.payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function isImageEvidenceMount(mount: InstanceMount): boolean {
  const mediaType = String(mount.media_type || "").toLowerCase();
  if (mediaType.startsWith("image/")) return true;
  return IMAGE_EXTENSION.test(mount.source_title || mount.source_object || "");
}

function readyEvidenceSpace(spaces: DataIngestionSpace[]) {
  const ready = spaces.filter((space) => space.status === "ready");
  return ready.find((space) => space.is_default) ?? ready[0] ?? null;
}

async function ensureEvidenceDataset(
  spaceId: string,
  networkId: string,
): Promise<DataIngestionDataset> {
  const name = `${EVIDENCE_DATASET_PREFIX}${networkId}`.slice(0, 120);
  const findDataset = async () =>
    (await dataIngestionService.listDatasetsForSpace(spaceId)).find(
      (dataset) => dataset.name === name && dataset.data_type === "media",
    ) ?? null;
  const existing = await findDataset();
  if (existing) return existing;

  try {
    return await dataIngestionService.createDataset({
      name,
      description: `从实例详情页面维护的图片证据：${networkId}`,
      data_type: "media",
      storage_mode: "dedicated",
    });
  } catch (error) {
    const raced = await findDataset();
    if (raced) return raced;
    throw error;
  }
}

async function waitForRun(
  spaceId: string,
  runId: string,
  wait: (ms: number) => Promise<void>,
): Promise<DataIngestionRun> {
  const deadline = Date.now() + RUN_TIMEOUT_MS;
  let current = await dataIngestionService.getRunForSpace(spaceId, runId);
  while (["queued", "running"].includes(current.status)) {
    if (Date.now() >= deadline) {
      throw new Error("图片入库超时，请稍后重试");
    }
    await wait(RUN_POLL_MS);
    current = await dataIngestionService.getRunForSpace(spaceId, runId);
  }
  if (current.status !== "success") {
    throw new Error(current.error_message || "图片入库失败");
  }
  return current;
}

async function findIngestedRecord(
  spaceId: string,
  datasetId: string,
  runId: string,
  fileName: string,
): Promise<DataIngestionDatasetRecord | null> {
  for (let page = 1; page <= MAX_RECORD_PAGES; page += 1) {
    const result = await dataIngestionService.listRecordsForSpace(spaceId, datasetId, {
      page,
      pageSize: RECORD_PAGE_SIZE,
      query: fileName,
    });
    const match =
      result.items.find((record) => record.run_id === runId) ??
      result.items.find(
        (record) =>
          payloadText(record, "filename") === fileName ||
          record.source_object === fileName,
      );
    if (match) return match;
    if (result.items.length === 0 || page * RECORD_PAGE_SIZE >= result.total) {
      break;
    }
  }
  return null;
}

export async function listInstanceEvidenceImages(
  target: InstanceEvidenceTarget,
): Promise<InstanceMount[]> {
  const mounts = await instanceMountService.listByInstance({
    targetKnId: target.networkId,
    targetObjectTypeId: target.objectTypeId,
    targetInstanceKey: target.instanceIdentity,
  });
  return mounts.filter(isImageEvidenceMount);
}

export async function uploadInstanceEvidenceImages(
  files: File[],
  target: InstanceEvidenceTarget,
  wait: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => window.setTimeout(resolve, ms)),
): Promise<InstanceMount[]> {
  if (files.length === 0) return [];
  if (Object.keys(target.instanceIdentity).length === 0) {
    throw new Error("当前实例缺少可用主键，不能关联图片");
  }

  const spaces = await dataIngestionService.listDataSpaces();
  const space = readyEvidenceSpace(spaces);
  if (!space) {
    throw new Error("数据入库没有可用的数据空间");
  }
  setDataIngestionSpace(space.id);
  const dataset = await ensureEvidenceDataset(space.id, target.networkId);
  const created: InstanceMount[] = [];

  for (const file of files) {
    const queued = await dataIngestionService.createRun({
      file,
      datasetId: dataset.id,
      templateCode: "media_standard",
    });
    const run = await waitForRun(space.id, queued.id, wait);
    const record = await findIngestedRecord(
      space.id,
      dataset.id,
      run.id,
      file.name,
    );
    if (!record) {
      throw new Error(`图片已入库，但未找到记录：${file.name}`);
    }
    const title =
      payloadText(record, "filename") || record.source_object || file.name;
    const mount = await instanceMountService.create({
      source_space_id: space.id,
      source_space_name: space.name,
      dataset_id: dataset.id,
      dataset_name: dataset.name,
      record_id: record.id,
      stable_record_id: record.stable_record_id,
      run_id: record.run_id,
      source_kind: record.data_type || "image",
      source_title: title,
      source_object: record.source_object,
      asset_path: record.asset_path,
      media_type: payloadText(record, "media_type") || file.type || "",
      file_size: payloadNumber(record, "size") || file.size,
      content_preview: `从实例详情上传的图片：${file.name}`,
      target_kn_id: target.networkId,
      target_object_type_id: target.objectTypeId,
      target_object_type_name: target.objectTypeName,
      target_scope: "instance",
      target_instance_key: target.instanceIdentity,
      target_instance_display: target.instanceDisplay,
      mount_kind: "evidence",
      origin: "manual",
      reason: `实例图片：${file.name}`,
      sync_media_evidence: false,
    });
    created.push(mount);
  }
  return created;
}

