/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getIngestionCatalogRecord,
  getIngestionCatalogResources,
  isMultiTableIngestionDatasetResource,
  listIngestionCatalogResources,
  listIngestionDatasetTableSummaries,
  matchIngestionSpaceCatalog,
  previewIngestionCatalogResource,
} from "@/modules/data-catalog/services/ingestion-catalog.service";
import type { CatalogRecord } from "@/shared/catalog/types";

const httpGetMock = vi.hoisted(() => vi.fn());

vi.mock("@/framework/request/http", () => ({
  http: {
    get: httpGetMock,
  },
}));

const dataset = {
  created_at: "2026-11-23T08:00:00Z",
  data_type: "tabular",
  description: "Imported marine observations",
  id: "dataset-1",
  last_ingested_at: "2026-11-23T09:00:00Z",
  name: "Marine observations",
  record_count: 12,
  slug: "marine-observations",
  target_table: "marine_observations",
};

describe("ingestion catalog adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    httpGetMock.mockImplementation((url: string) => {
      if (url === "/data-ingestion/bootstrap/status") {
        return Promise.resolve({
          data: {
            configured: true,
            database_label: "mysql://db:3306/bkn",
          },
        });
      }
      if (url === "/data-ingestion/spaces") {
        return Promise.resolve({
          data: [
            {
              database_label: "mysql://db:3306/bkn",
              id: "default",
              name: "Default data space",
            },
          ],
        });
      }
      if (url === "/data-ingestion/datasets") {
        return Promise.resolve({ data: [dataset] });
      }
      if (url === "/data-ingestion/datasets/dataset-1/schema") {
        return Promise.resolve({
          data: {
            fields: [
              { data_type: "string", name: "station", nullable: false },
              { data_type: "number", name: "temperature", nullable: true },
            ],
          },
        });
      }
      if (url === "/data-ingestion/datasets/dataset-1/records") {
        return Promise.resolve({
          data: {
            items: [{ payload: { station: "A1", temperature: 22.4 } }],
            total: 12,
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
  });

  it("maps ingestion datasets into the unified catalog resource shape", async () => {
    const result = await listIngestionCatalogResources({
      catalogId: "data-ingestion",
      limit: 10,
      offset: 0,
    });

    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      catalogId: "data-ingestion",
      category: "dataset",
      id: "data-ingestion:dataset:default:dataset-1",
      name: "Marine observations",
      rowCount: 12,
    });
  });

  it("only counts datasets in the selected database and matching lifecycle filters", async () => {
    const query = { catalogId: "data-ingestion", schema: "bkn" };
    expect((await listIngestionCatalogResources(query)).total).toBe(1);
    for (const filter of [
      { schema: "test" },
      { enabled: false },
      { status: "stale" },
      { lastDiscoverStatus: "missing" },
    ] as const) {
      expect(await listIngestionCatalogResources({ ...query, ...filter })).toEqual({
        items: [],
        total: 0,
      });
    }
  });

  it("labels the unbound ingestion directory from the real database and connector", async () => {
    await expect(getIngestionCatalogRecord()).resolves.toMatchObject({
      connectorType: "mysql",
      id: "data-ingestion",
      name: "bkn",
    });
  });

  it("hydrates the dataset schema for the resource detail page", async () => {
    const resources = await getIngestionCatalogResources([
      "data-ingestion:dataset:default:dataset-1",
    ]);

    expect(resources).toHaveLength(1);
    expect(resources[0]?.columnCount).toBe(2);
    expect(resources[0]?.schema).toEqual([
      { name: "station", type: "string" },
      { name: "temperature", type: "number" },
    ]);
  });

  it("uses ingestion records for the unified data preview", async () => {
    const result = await previewIngestionCatalogResource(
      "data-ingestion:dataset:default:dataset-1",
      { limit: 20, offset: 0 },
    );

    expect(result).toEqual({
      querySource: "source",
      rows: [{ station: "A1", temperature: 22.4 }],
      total: 12,
    });
  });

  it("exposes table resources while preserving the dataset aggregate resource", async () => {
    const multiDataset = {
      ...dataset,
      default_table_id: "table-orders",
      table_count: 2,
      tables: [
        {
          current_version_number: 2,
          dataset_id: "dataset-1",
          display_name: "Orders",
          field_schema: [{ name: "order_id" }],
          id: "table-orders",
          is_default: true,
          publication_status: "ready",
          quality_status: "passed",
          record_count: 8,
          schema_signature: "sig-orders",
          slug: "orders",
          table_revision: 2,
          table_type: "tabular",
        },
        {
          current_version_number: 1,
          dataset_id: "dataset-1",
          display_name: "Items",
          field_schema: [{ name: "item_id" }],
          id: "table-items",
          is_default: false,
          publication_status: "not_published",
          quality_status: "not_checked",
          record_count: 4,
          schema_signature: "sig-items",
          slug: "items",
          table_revision: 1,
          table_type: "tabular",
        },
      ],
    };
    httpGetMock.mockImplementation((url: string) => {
      if (url === "/data-ingestion/bootstrap/status") {
        return Promise.resolve({
          data: {
            configured: true,
            database_label: "mysql://db:3306/bkn",
          },
        });
      }
      if (url === "/data-ingestion/spaces") {
        return Promise.resolve({
          data: [
            {
              database_label: "mysql://db:3306/bkn",
              id: "default",
              name: "Default data space",
            },
          ],
        });
      }
      if (url === "/data-ingestion/datasets") {
        return Promise.resolve({ data: [multiDataset] });
      }
      if (url === "/data-ingestion/datasets/dataset-1/tables/table-orders/schema") {
        return Promise.resolve({
          data: {
            fields: [{ data_type: "integer", name: "order_id", nullable: false }],
          },
        });
      }
      if (url === "/data-ingestion/datasets/dataset-1/tables/table-orders/records") {
        return Promise.resolve({
          data: {
            items: [{ payload: { order_id: 1 } }],
            total: 8,
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const listed = await listIngestionCatalogResources({
      catalogId: "data-ingestion",
      limit: 20,
      offset: 0,
    });
    expect(listed.total).toBe(3);
    expect(listed.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([
        "data-ingestion:dataset:default:dataset-1",
        "data-ingestion:table:default:dataset-1:table-orders",
        "data-ingestion:table:default:dataset-1:table-items",
      ]),
    );

    const resources = await getIngestionCatalogResources([
      "data-ingestion:table:default:dataset-1:table-orders",
    ]);
    expect(resources[0]).toMatchObject({
      category: "table",
      columnCount: 1,
      id: "data-ingestion:table:default:dataset-1:table-orders",
      rowCount: 8,
      schema: [{ name: "order_id", type: "integer" }],
    });
    expect(
      isMultiTableIngestionDatasetResource({
        category: "dataset",
        id: "data-ingestion:dataset:default:dataset-1",
        tags: ["tabular", "multi_table"],
      }),
    ).toBe(true);
    await expect(
      listIngestionDatasetTableSummaries("data-ingestion:dataset:default:dataset-1"),
    ).resolves.toEqual([
      {
        displayName: "Orders",
        fieldCount: 1,
        id: "table-orders",
        isDefault: true,
        recordCount: 8,
        resourceId: "data-ingestion:table:default:dataset-1:table-orders",
      },
      {
        displayName: "Items",
        fieldCount: 1,
        id: "table-items",
        isDefault: false,
        recordCount: 4,
        resourceId: "data-ingestion:table:default:dataset-1:table-items",
      },
    ]);
    await expect(
      previewIngestionCatalogResource("data-ingestion:dataset:default:dataset-1", {
        limit: 20,
        offset: 0,
      }),
    ).resolves.toEqual({
      querySource: "source",
      rows: [{ order_id: 1 }],
      total: 8,
    });
  });
});

const catalogRecord = (overrides: Partial<CatalogRecord> = {}): CatalogRecord => ({
  builtin: false,
  category: "physical",
  connectorConfig: {
    database: "bkn",
    host: "10.31.112.10",
    password: "secret",
    port: 3306,
    username: "root",
  },
  connectorType: "mysql",
  createTime: "",
  creatorName: "",
  description: "",
  enabled: true,
  expectedUpdateTime: 0,
  healthCheckResult: "",
  healthStatus: "healthy",
  id: "catalog-bkn",
  lastCheckTime: "",
  metadata: {},
  mode: "local",
  name: "bkn",
  operations: ["view_detail"],
  status: "enabled",
  tags: [],
  type: "physical",
  updateTime: "",
  updaterName: "",
  ...overrides,
});

describe("ingestion catalog binding to data connections", () => {
  it("matches a space to the data connection with the same database", () => {
    expect(
      matchIngestionSpaceCatalog(
        { name: "Default data space", database_label: "mysql://10.31.112.10:3306/bkn" },
        [catalogRecord()],
      ),
    ).toBe("catalog-bkn");
  });

  it("falls back to the catalog name when the label has no host", () => {
    expect(
      matchIngestionSpaceCatalog({ name: "bkn", database_label: "bkn" }, [
        catalogRecord({ connectorConfig: {}, id: "catalog-named", name: "bkn" }),
      ]),
    ).toBe("catalog-named");
  });

  it("returns null when no data connection matches the space", () => {
    expect(
      matchIngestionSpaceCatalog(
        { name: "Other space", database_label: "mysql://10.31.112.10:3306/other" },
        [catalogRecord()],
      ),
    ).toBeNull();
  });
});
