/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listDataSpaces: vi.fn(),
  listDatasets: vi.fn(),
  setDataIngestionSpace: vi.fn(),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    listDataSpaces: mocks.listDataSpaces,
    listDatasets: mocks.listDatasets,
  },
  setDataIngestionSpace: mocks.setDataIngestionSpace,
}));

import { listCopilotIngestionDatasets } from "./copilot-ingestion.service";

function dataset(
  id: string,
  name: string,
  recordCount: number,
  lastIngestedAt: string | null,
  createdAt: string,
) {
  return {
    id,
    name,
    description: "",
    data_type: "tabular",
    record_count: recordCount,
    last_ingested_at: lastIngestedAt,
    created_at: createdAt,
  };
}

describe("listCopilotIngestionDatasets", () => {
  beforeEach(() => {
    mocks.listDataSpaces.mockReset();
    mocks.listDatasets.mockReset();
    mocks.setDataIngestionSpace.mockReset();
    mocks.listDataSpaces.mockResolvedValue([
      { id: "default", name: "默认数据空间", is_default: true, status: "ready" },
    ]);
  });

  it("puts the newest ingested datasets first with creation time as fallback", async () => {
    mocks.listDatasets.mockResolvedValue([
      dataset("old-ingest", "旧入库", 900, "2026-12-20T10:00:00Z", "2026-12-20T09:00:00Z"),
      dataset("latest", "最新入库", 5, "2026-12-22T10:00:00Z", "2026-12-18T09:00:00Z"),
      dataset("old-created", "旧创建", 2, null, "2026-12-19T10:00:00Z"),
      dataset("new-created", "新创建", 1, null, "2026-12-21T10:00:00Z"),
    ]);

    const result = await listCopilotIngestionDatasets();

    expect(result.datasets.map((item) => item.id)).toEqual([
      "latest",
      "new-created",
      "old-ingest",
      "old-created",
    ]);
  });
});
