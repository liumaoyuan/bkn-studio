/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
}));

vi.mock("@/framework/request/http", () => ({ http }));

import { dataUsageService } from "@/modules/data-ingestion/services/data-usage.service";

describe("data-usage service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    http.get.mockResolvedValue({ data: { items: [], total: 0, page: 1, page_size: 10 } });
  });

  it("reads where a record is used through the shared mount backend", async () => {
    await dataUsageService.listByRecordPage({
      sourceSpaceId: "default",
      datasetId: "dataset-1",
      recordId: "record-1",
      stableRecordId: "stable-1",
      includeUnhealthy: true,
      page: 2,
      pageSize: 10,
    });

    expect(http.get).toHaveBeenCalledWith("/data-ingestion/instance-mounts/by-record/page", {
      params: {
        source_space_id: "default",
        dataset_id: "dataset-1",
        record_id: "record-1",
        stable_record_id: "stable-1",
        include_unhealthy: true,
        page: 2,
        page_size: 10,
      },
    });
  });
});
