/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  DataIngestionInstanceMount,
  DataIngestionInstanceMountPage,
} from "@/modules/data-ingestion/types/data-ingestion";
import type { ObjectTypeResourcePreview } from "@/modules/knowledge-network/types/object-type";

export const MEDIA_EVIDENCE_OBJECT_TYPE_ID = "media_evidence";

export function isMediaEvidenceObjectType(objectTypeId?: string) {
  return objectTypeId === MEDIA_EVIDENCE_OBJECT_TYPE_ID;
}

function mountToPreviewRow(mount: DataIngestionInstanceMount) {
  const instanceIdentity = JSON.stringify(mount.target_instance_key ?? {});
  const sources = mount.sources ?? [];
  const visibleSources = sources.length
    ? sources.filter((source) => source.status !== "removed")
    : [];
  const sourceSummary = visibleSources
    .map(
      (source) =>
        `${source.source_space_name || source.source_space_id} / ${source.dataset_name || source.dataset_id} / ${source.record_id}`,
    )
    .join("；");
  return {
    business_instance_display: mount.target_instance_display,
    business_instance_key: instanceIdentity,
    business_kn_id: mount.target_kn_id,
    business_kn_name: mount.target_kn_name,
    business_object_type_id: mount.target_object_type_id,
    business_object_type_name: mount.target_object_type_name,
    content_preview: mount.content_preview,
    dataset_id: mount.dataset_id,
    dataset_name: mount.dataset_name,
    evidence_id: mount.media_instance_id || `media_mount_${mount.id}`,
    file_name: mount.source_title || mount.source_object || mount.dataset_name,
    file_size: mount.file_size,
    id: mount.media_instance_id || `media_mount_${mount.id}`,
    media_sync_error: mount.media_sync_error,
    media_sync_status: mount.media_sync_status,
    media_type: mount.media_type,
    mount_id: mount.id,
    mount_kind: mount.mount_kind,
    mount_reason: mount.reason,
    mounted_at: mount.created_at,
    source_space_id: mount.source_space_id,
    source_space_name: mount.source_space_name,
    source_count: mount.source_count ?? Math.max(visibleSources.length, 1),
    source_summary: sourceSummary,
    status: mount.status,
  };
}

export function buildMediaEvidencePreview(
  page: DataIngestionInstanceMountPage,
  name = MEDIA_EVIDENCE_OBJECT_TYPE_ID,
): ObjectTypeResourcePreview {
  return {
    columns: [
      { dataIndex: "file_name", title: "file_name" },
      { dataIndex: "business_kn_name", title: "business_kn_name" },
      { dataIndex: "business_object_type_name", title: "business_object_type_name" },
      { dataIndex: "business_instance_display", title: "business_instance_display" },
      { dataIndex: "dataset_name", title: "dataset_name" },
      { dataIndex: "mounted_at", title: "mounted_at" },
    ],
    name,
    rowTotalCount: page.total,
    rows: page.items.map(mountToPreviewRow),
  };
}
