/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import type {
  DataIngestionInstanceMount,
  DataIngestionInstanceMountBatchItem,
  DataIngestionInstanceMountBatchResult,
  DataIngestionInstanceMountCreate,
  DataIngestionInstanceDeleteResult,
  DataIngestionInstanceMountPage,
  DataIngestionInstanceMountReconcileResult,
} from "@/modules/data-ingestion/types/data-ingestion";

const PREFIX = "/data-ingestion";

export const instanceMountService = {
  create: (payload: DataIngestionInstanceMountCreate) =>
    http
      .post<DataIngestionInstanceMount>(`${PREFIX}/instance-mounts`, payload)
      .then((response) => response.data),

  batchCreate: (mounts: DataIngestionInstanceMountCreate[]) =>
    http
      .post<DataIngestionInstanceMountBatchResult>(`${PREFIX}/instance-mounts/batch`, {
        mounts,
      })
      .then((response) => response.data),

  async batchCreateAll(mounts: DataIngestionInstanceMountCreate[]) {
    const items: DataIngestionInstanceMountBatchItem[] = [];
    for (let offset = 0; offset < mounts.length; offset += 200) {
      const chunk = mounts.slice(offset, offset + 200);
      let result: DataIngestionInstanceMountBatchResult;
      try {
        result = await instanceMountService.batchCreate(chunk);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        for (let index = 0; index < chunk.length; index += 1) {
          items.push({
            error: detail || "批量挂载请求失败",
            index: offset + index,
            mount: null,
          });
        }
        continue;
      }
      const returnedIndexes = new Set<number>();
      for (const item of result.items) {
        returnedIndexes.add(item.index);
        items.push({ ...item, index: offset + item.index });
      }
      for (let index = 0; index < chunk.length; index += 1) {
        if (!returnedIndexes.has(index)) {
          items.push({
            error: "批量接口未返回该记录的挂载结果",
            index: offset + index,
            mount: null,
          });
        }
      }
    }
    return items;
  },

  listByRecord: (params: {
    sourceSpaceId: string;
    datasetId: string;
    recordId: string;
    stableRecordId?: string;
    includeUnhealthy?: boolean;
  }) =>
    http
      .get<DataIngestionInstanceMount[]>(`${PREFIX}/instance-mounts/by-record`, {
        params: {
          source_space_id: params.sourceSpaceId,
          dataset_id: params.datasetId,
          record_id: params.recordId,
          stable_record_id: params.stableRecordId || undefined,
          ...(params.includeUnhealthy ? { include_unhealthy: true } : {}),
        },
      })
      .then((response) => response.data),

  listByRecordPage: (params: {
    sourceSpaceId: string;
    datasetId: string;
    recordId: string;
    stableRecordId?: string;
    includeUnhealthy?: boolean;
    page: number;
    pageSize: number;
  }) =>
    http
      .get<DataIngestionInstanceMountPage>(`${PREFIX}/instance-mounts/by-record/page`, {
        params: {
          source_space_id: params.sourceSpaceId,
          dataset_id: params.datasetId,
          record_id: params.recordId,
          stable_record_id: params.stableRecordId || undefined,
          include_unhealthy: params.includeUnhealthy || undefined,
          page: params.page,
          page_size: params.pageSize,
        },
      })
      .then((response) => response.data),

  listByInstance: (params: {
    targetKnId: string;
    targetObjectTypeId: string;
    targetInstanceKey: Record<string, string | number | boolean>;
    includeUnhealthy?: boolean;
  }) =>
    http
      .get<DataIngestionInstanceMount[]>(`${PREFIX}/instance-mounts/by-instance`, {
        params: {
          target_kn_id: params.targetKnId,
          target_object_type_id: params.targetObjectTypeId,
          target_instance_key: JSON.stringify(params.targetInstanceKey),
          ...(params.includeUnhealthy ? { include_unhealthy: true } : {}),
        },
      })
      .then((response) => response.data),

  listByObjectType: (params: {
    targetKnId: string;
    targetObjectTypeId: string;
    includeUnhealthy?: boolean;
  }) =>
    http
      .get<DataIngestionInstanceMount[]>(`${PREFIX}/instance-mounts/by-object-type`, {
        params: {
          target_kn_id: params.targetKnId,
          target_object_type_id: params.targetObjectTypeId,
          ...(params.includeUnhealthy ? { include_unhealthy: true } : {}),
        },
      })
      .then((response) => response.data),

  listByTargetPage: (params: {
    targetKnId: string;
    targetObjectTypeId: string;
    targetInstanceKey?: Record<string, string | number | boolean>;
    includeUnhealthy?: boolean;
    page: number;
    pageSize: number;
  }) =>
    http
      .get<DataIngestionInstanceMountPage>(`${PREFIX}/instance-mounts/by-target/page`, {
        params: {
          target_kn_id: params.targetKnId,
          target_object_type_id: params.targetObjectTypeId,
          target_instance_key: params.targetInstanceKey
            ? JSON.stringify(params.targetInstanceKey)
            : undefined,
          include_unhealthy: params.includeUnhealthy || undefined,
          page: params.page,
          page_size: params.pageSize,
        },
      })
      .then((response) => response.data),

  listMediaEvidence: (params: {
    targetKnId: string;
    includeUnhealthy?: boolean;
    page?: number;
    pageSize?: number;
  }) =>
    http
      .get<DataIngestionInstanceMountPage>(`${PREFIX}/instance-mounts/media-evidence/page`, {
        params: {
          target_kn_id: params.targetKnId,
          include_unhealthy: params.includeUnhealthy ?? true,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 100,
        },
      })
      .then((response) => response.data),

  reconcile: (mountIds: string[] = []) =>
    http
      .post<DataIngestionInstanceMountReconcileResult>(`${PREFIX}/instance-mounts/reconcile`, {
        mount_ids: mountIds,
      })
      .then((response) => response.data),

  deleteInstances: (payload: {
    targetKnId: string;
    targetObjectTypeId: string;
    resourceId: string;
    instanceIds: string[];
    targetInstanceKeys: Array<Record<string, string | number | boolean>>;
  }) =>
    http
      .post<DataIngestionInstanceDeleteResult>(`${PREFIX}/instance-mounts/instances/delete`, {
        target_kn_id: payload.targetKnId,
        target_object_type_id: payload.targetObjectTypeId,
        resource_id: payload.resourceId,
        instance_ids: payload.instanceIds,
        target_instance_keys: payload.targetInstanceKeys,
      })
      .then((response) => response.data),

  remove: (mountId: string) =>
    http
      .delete<{ deleted: boolean }>(`${PREFIX}/instance-mounts/${encodeURIComponent(mountId)}`)
      .then((response) => response.data),

  get: (mountId: string) =>
    http
      .get<DataIngestionInstanceMount>(`${PREFIX}/instance-mounts/${encodeURIComponent(mountId)}`)
      .then((response) => response.data),

  syncMediaEvidence: (mountId: string) =>
    http
      .post<DataIngestionInstanceMount>(
        `${PREFIX}/instance-mounts/${encodeURIComponent(mountId)}/media-evidence/sync`,
      )
      .then((response) => response.data),

  getAsset: (mountId: string) =>
    http
      .get<Blob>(`${PREFIX}/instance-mounts/${encodeURIComponent(mountId)}/asset`, {
        responseType: "blob",
      })
      .then((response) => response.data),

  getAssetPreview: (mountId: string) =>
    http
      .get<Blob>(`${PREFIX}/instance-mounts/${encodeURIComponent(mountId)}/asset/preview`, {
        responseType: "blob",
      })
      .then((response) => response.data),
};
