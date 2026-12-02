/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import type {
  DataIngestionInstanceMount,
  DataIngestionInstanceMountBatchResult,
  DataIngestionInstanceMountCreate,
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

  reconcile: (mountIds: string[] = []) =>
    http
      .post<DataIngestionInstanceMountReconcileResult>(`${PREFIX}/instance-mounts/reconcile`, {
        mount_ids: mountIds,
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
