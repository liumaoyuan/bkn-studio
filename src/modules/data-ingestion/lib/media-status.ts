/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { DataIngestionRun } from "@/modules/data-ingestion/types/data-ingestion";

export interface MediaRuntimeStatus {
  metadataStatus: string;
  validationStatus: string;
  thumbnailStatus: string;
  previewStatus: string;
  transcodeStatus: string;
  browserPreviewSupported: boolean | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  codec: string;
  format: string;
  warnings: string[];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function mediaRuntimeStatus(run: DataIngestionRun): MediaRuntimeStatus {
  const quality = record(run.quality_metadata);
  const asset = run.assets?.[0];
  const assetMetadata = record(asset?.asset_metadata);
  const metadata = {
    ...assetMetadata,
    ...record(quality.metadata),
  };
  return {
    metadataStatus: text(metadata.metadata_status),
    validationStatus: text(metadata.validation_status),
    thumbnailStatus: text(metadata.thumbnail_status),
    previewStatus: text(metadata.preview_status),
    transcodeStatus: text(metadata.transcode_status),
    browserPreviewSupported:
      typeof metadata.browser_preview_supported === "boolean"
        ? metadata.browser_preview_supported
        : null,
    width: number(metadata.width),
    height: number(metadata.height),
    durationSeconds: number(metadata.duration_seconds),
    codec: text(metadata.codec),
    format: text(metadata.format),
    warnings: Array.isArray(metadata.warnings)
      ? metadata.warnings.filter((item): item is string => typeof item === "string")
      : [],
  };
}

export function mediaStatusColor(status: string) {
  if (["valid", "success", "native", "not_needed"].includes(status)) {
    return "green";
  }
  if (["failed", "invalid", "unsupported"].includes(status)) {
    return "red";
  }
  if (["pending", "warning", "transcoded", "not_created"].includes(status)) {
    return "orange";
  }
  return "default";
}
