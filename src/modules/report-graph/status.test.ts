/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  graphSyncStatusDescriptor,
  shouldDrainProjection,
  statusDescriptor,
} from "@/modules/report-graph/status";

describe("report graph status descriptors", () => {
  it("distinguishes pending projection from work awaiting review", () => {
    expect(graphSyncStatusDescriptor("pending")).toEqual({
      color: "gold",
      labelKey: "reportGraph.status.pendingGraph",
    });
    expect(statusDescriptor("pending").labelKey).toBe("reportGraph.status.pending");
  });

  it("keeps successful and failed projection semantics", () => {
    expect(graphSyncStatusDescriptor("synced")).toMatchObject({
      color: "green",
      labelKey: "reportGraph.status.synced",
    });
    expect(graphSyncStatusDescriptor("failed")).toMatchObject({
      color: "red",
      labelKey: "reportGraph.status.failed",
    });
  });

  it("drains pending and failed projection work automatically", () => {
    expect(shouldDrainProjection({ failed: 0, pending: 1 })).toBe(true);
    expect(shouldDrainProjection({ failed: 1, pending: 0 })).toBe(true);
    expect(shouldDrainProjection({ failed: 0, pending: 0 })).toBe(false);
  });
});
