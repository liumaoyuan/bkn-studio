/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";

const PREFIX = "/data-ingestion";

export interface DataUsageTarget {
  id: string;
  target_kn_id: string;
  target_kn_name: string;
  target_object_type_id: string;
  target_object_type_name: string;
  target_scope: "object_type" | "instance";
  target_instance_key: Record<string, string>;
  target_instance_uk: string;
  target_instance_display: string;
  mount_kind: string;
  origin: string;
  status: string;
  created_at: string;
}

export interface DataUsagePage {
  items: DataUsageTarget[];
  total: number;
  page: number;
  page_size: number;
}

export const dataUsageService = {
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
      .get<DataUsagePage>(`${PREFIX}/instance-mounts/by-record/page`, {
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
};
