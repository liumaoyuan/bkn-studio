/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type StatusDescriptor = {
  color: string;
  labelKey: string;
};

const STATUS_COLORS: Record<string, string> = {
  success: "green",
  success_with_warnings: "gold",
  completed: "green",
  active: "green",
  approved: "green",
  published: "green",
  synced: "green",
  running: "processing",
  processing: "processing",
  parsing: "processing",
  queued: "blue",
  pending: "gold",
  review: "gold",
  warning: "gold",
  candidate: "default",
  failed: "red",
  ocr_required: "orange",
  rejected: "red",
  withdrawn: "volcano",
  merged: "purple",
  dead: "red",
};

export function statusDescriptor(status: string): StatusDescriptor {
  return {
    color: STATUS_COLORS[status] ?? "default",
    labelKey: `reportGraph.status.${status}`,
  };
}

export function graphSyncStatusDescriptor(status: string): StatusDescriptor {
  if (status === "pending") {
    return {
      color: "gold",
      labelKey: "reportGraph.status.pendingGraph",
    };
  }
  return statusDescriptor(status);
}

export function shouldDrainProjection(overview: { failed: number; pending: number }): boolean {
  return overview.failed > 0 || overview.pending > 0;
}
