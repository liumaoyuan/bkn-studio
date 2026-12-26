/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock("@/framework/request/http", () => ({ http }));

import { bulkBatchService } from "@/modules/data-ingestion/services/bulk-batch.service";

describe("bulk batch service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem("data-ingestion.active-space", "space-1");
    http.get.mockResolvedValue({ data: { items: [], total: 0, page: 1, page_size: 20 } });
    http.post.mockResolvedValue({ data: { id: "batch-1" } });
  });

  it("reads shared configuration and paged items with the active space", async () => {
    await bulkBatchService.config();
    await bulkBatchService.items("batch-1", { page: 2, pageSize: 50 });

    expect(http.get).toHaveBeenNthCalledWith(1, "/data-ingestion/bulk-batches/config");
    expect(http.get).toHaveBeenNthCalledWith(2, "/data-ingestion/bulk-batches/batch-1/items", {
      headers: { "x-data-ingestion-space": "space-1" },
      timeout: 120_000,
      params: {
        status: undefined,
        parent_item_id: undefined,
        page: 2,
        page_size: 50,
      },
    });
  });

  it("seals append sessions and retries failed items", async () => {
    await bulkBatchService.seal("batch-1");
    await bulkBatchService.retry("batch-1", ["item-1"]);

    expect(http.post).toHaveBeenNthCalledWith(
      1,
      "/data-ingestion/bulk-batches/batch-1/seal",
      undefined,
      { headers: { "x-data-ingestion-space": "space-1" } },
    );
    expect(http.post).toHaveBeenNthCalledWith(
      2,
      "/data-ingestion/bulk-batches/batch-1/retry",
      { item_ids: ["item-1"] },
      { headers: { "x-data-ingestion-space": "space-1" } },
    );
  });
});
