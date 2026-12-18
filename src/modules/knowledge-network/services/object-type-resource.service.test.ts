/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getMock = vi.hoisted(() => vi.fn());
const postMock = vi.hoisted(() => vi.fn());

vi.mock("@/framework/request/http", () => ({
  http: { get: getMock, post: postMock },
}));

describe("object-type-resource.service", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_USE_MOCK", "false");
    getMock.mockReset();
    postMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("distinguishes a missing object resource from a failed lookup", async () => {
    const { findObjectResource } =
      await import("@/modules/knowledge-network/services/object-type-resource.service");
    getMock.mockResolvedValueOnce({ data: { entries: [] } });
    await expect(findObjectResource("kn-1", "orders")).resolves.toBeNull();
    getMock.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(findObjectResource("kn-1", "orders")).rejects.toThrow("Forbidden");
    expect(postMock).not.toHaveBeenCalled();
  });

  it("creates a physical table resource with a system-generated ID", async () => {
    const { createObjectResource } =
      await import("@/modules/knowledge-network/services/object-type-resource.service");
    postMock.mockResolvedValueOnce({ data: { id: "019a5f5e-7c1d-7f00-8a5f-000000000001" } });
    const binding = await createObjectResource(
      "kn-1",
      "catalog-1",
      "Orders",
      [
        {
          displayKey: true,
          displayName: "Order number",
          incrementalKey: false,
          name: "order_id",
          primaryKey: true,
          type: "string",
        },
      ],
      "bkn",
      { id: "orders", description: "Order detail" },
    );
    expect(binding.source).toMatchObject({
      id: "019a5f5e-7c1d-7f00-8a5f-000000000001",
      dataSourceId: "catalog-1",
      schema: "bkn",
    });
    expect(postMock).toHaveBeenCalledWith(
      "/vega-backend/v1/resources",
      expect.objectContaining({
        auto_create_table: true,
        object_owner: { kn_id: "kn-1", object_type_id: "orders" },
        description: "Order detail",
        category: "table",
        catalog_id: "catalog-1",
        schema: "bkn",
        source_metadata: { primary_keys: ["order_id"] },
        schema_definition: [
          expect.objectContaining({
            name: "order_id",
            display_name: "Order number",
            type: "string",
          }),
        ],
        status: "active",
      }),
      { skipErrorToast: true },
    );
    expect(postMock.mock.calls[0]?.[1]).not.toHaveProperty("id");
  });

  it("uses Vega paging for the object-type resource preview", async () => {
    getMock.mockResolvedValue({
      data: {
        entries: [
          {
            id: "r-1",
            name: "orders",
            operations: ["query_data"],
            schema_definition: [{ name: "id" }],
          },
        ],
      },
    });
    postMock.mockResolvedValue({ data: { entries: [{ id: 1 }], total_count: 1 } });
    const { getObjectTypeResourcePreview } =
      await import("@/modules/knowledge-network/services/object-type-resource.service");
    const { transformPrecisionSafeJSONResponse } =
      await import("@/framework/request/precision-safe-json");

    const result = await getObjectTypeResourcePreview("kn-1", "r-1");

    expect(postMock).toHaveBeenCalledWith(
      "/vega-backend/v1/resources/r-1/data",
      {
        need_total: true,
        paging: { limit: 20, mode: "single", offset: 0 },
      },
      {
        headers: { "X-HTTP-Method-Override": "GET" },
        skipErrorToast: true,
        transformResponse: transformPrecisionSafeJSONResponse,
      },
    );
    expect(result?.rowTotalCount).toBe(1);
  });

  it("does not request preview rows when resource operations omit query_data", async () => {
    getMock.mockResolvedValue({
      data: {
        entries: [
          {
            id: "r-1",
            name: "orders",
            operations: ["view_detail"],
            schema_definition: [{ name: "id" }],
          },
        ],
      },
    });
    const { getObjectTypeResourcePreview } =
      await import("@/modules/knowledge-network/services/object-type-resource.service");

    const result = await getObjectTypeResourcePreview("kn-1", "r-1");

    expect(result).toMatchObject({ name: "orders", queryDenied: true, rows: [] });
    expect(postMock).not.toHaveBeenCalled();
  });

  it("keeps backend authorization as the fallback when resource operations are unavailable", async () => {
    getMock.mockResolvedValue({
      data: {
        entries: [{ id: "r-1", name: "orders", schema_definition: [{ name: "id" }] }],
      },
    });
    postMock.mockResolvedValue({ data: { entries: [{ id: 1 }], total_count: 1 } });
    const { getObjectTypeResourcePreview } =
      await import("@/modules/knowledge-network/services/object-type-resource.service");

    const result = await getObjectTypeResourcePreview("kn-1", "r-1");

    expect(result).toMatchObject({ name: "orders", rows: [{ id: 1 }] });
    expect(postMock).toHaveBeenCalledOnce();
  });

  it("only lists physical catalog groups for the object editor", async () => {
    getMock
      .mockResolvedValueOnce({
        data: {
          entries: [
            {
              id: "p",
              name: "Orders",
              type: "physical",
              connector_type: "mysql",
              schemas: ["test", "bkn", "test"],
            },
            { id: "l", name: "Internal", type: "logical", connector_type: "" },
          ],
          total_count: 2,
        },
      })
      .mockResolvedValueOnce({ data: { entries: [], total_count: 0 } });
    const { listObjectTypeResourceGroups } =
      await import("@/modules/knowledge-network/services/object-type-resource.service");

    const groups = await listObjectTypeResourceGroups("kn-1", true);
    expect(groups.map((group) => group.id)).toEqual(["source-type:mysql", "p"]);
    expect(groups[1].schemas).toEqual(["bkn", "test"]);
    expect(getMock).toHaveBeenCalledWith("/vega-backend/v1/catalogs", {
      params: expect.objectContaining({ type: "physical" }) as unknown,
    });
  });

  it("paginates search results across the selected physical catalogs only", async () => {
    const { queryObjectTypeResources } =
      await import("@/modules/knowledge-network/services/object-type-resource.service");
    getMock
      .mockResolvedValueOnce({
        data: {
          entries: [
            { id: "a", catalog_id: "p1", update_time: 3 },
            { id: "b", catalog_id: "p1", update_time: 1 },
          ],
          total_count: 2,
        },
      })
      .mockResolvedValueOnce({
        data: { entries: [{ id: "c", catalog_id: "p2", update_time: 2 }], total_count: 1 },
      });
    const result = await queryObjectTypeResources("kn-1", {
      dataSourceIds: ["p1", "p2"],
      name: "Orders",
      page: 2,
      pageSize: 1,
    });
    expect(result).toMatchObject({ items: [{ id: "c" }], total: 3 });
    expect(getMock).toHaveBeenCalledTimes(2);
    for (const id of ["p1", "p2"]) {
      expect(getMock).toHaveBeenCalledWith("/vega-backend/v1/resources", {
        params: expect.objectContaining({ catalog_id: id, name: "Orders" }) as unknown,
      });
    }
  });

  it("preserves resource search name casing for backend requests", async () => {
    getMock.mockResolvedValue({ data: { entries: [], total_count: 0 } });
    const { queryObjectTypeResources } =
      await import("@/modules/knowledge-network/services/object-type-resource.service");

    await queryObjectTypeResources("kn-1", {
      dataSourceId: "catalog-1",
      schema: "test",
      name: "  Supply_DEMO  ",
      page: 2,
      pageSize: 20,
    });

    expect(getMock).toHaveBeenCalledWith("/vega-backend/v1/resources", {
      params: {
        catalog_id: "catalog-1",
        schema: "test",
        limit: 20,
        name: "Supply_DEMO",
        offset: 20,
        sort: "update_time",
      },
    });
  });
});
