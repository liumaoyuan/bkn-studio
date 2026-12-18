/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createInstance,
  deleteInstance,
  loadInstanceEditorSchema,
  updateInstance,
} from "./instance-edit.service";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  detail: vi.fn(),
  resource: vi.fn(),
}));
vi.mock("@/framework/request/http", () => ({ http: mocks }));
vi.mock("@/app/locales/i18n", () => ({ default: { t: (key: string) => key } }));
vi.mock("./object-type.service", () => ({
  getKnowledgeNetworkObjectTypeDetail: mocks.detail,
  listObjectTypeInstancesForMount: vi.fn(),
}));
vi.mock("./object-type-resource.service", () => ({ getObjectTypeResourceDetail: mocks.resource }));
vi.mock("./relation-type.service", () => ({
  getKnowledgeNetworkRelationTypeDetail: vi.fn(),
  listKnowledgeNetworkRelationTypes: vi.fn(),
}));

const path = "/vega-backend/v1/resources/customers";
const customer = { id: "a", name: "Alice", level: "a", status: "a" };
const values = { customer_id: "a", customer_name: "Alice", level: "a", status: "a" };
const table = {
  id: "customers",
  category: "table",
  source_metadata: { primary_keys: ["customer_id"] },
  schema_definition: Object.keys(values).map((name) => ({ name, type: "string" })),
};
async function load() {
  const schema = await loadInstanceEditorSchema("kn", "customer");
  if (!schema) throw new Error("Missing schema");
  return schema;
}

describe("instance editor writes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.detail.mockResolvedValue({
      name: "Customer",
      dataSource: { id: "customers" },
      primaryKeys: ["id"],
      dataProperties: Object.keys(customer).map((name, index) => ({
        name,
        displayName: name,
        type: "string",
        primaryKey: index === 0,
        mappedField: { name: Object.keys(values)[index] },
      })),
    });
    mocks.resource.mockResolvedValue(table);
    mocks.post.mockResolvedValue({ data: { affected_rows: 1 } });
  });
  it("creates a table row using mapped fields without the dataset override", async () => {
    await createInstance(await load(), customer);
    expect(mocks.post).toHaveBeenCalledWith(
      path + "/rows",
      { values },
      expect.objectContaining({ skipErrorToast: true }),
    );
  });
  it("patches only changed fields and deletes by the full original key", async () => {
    mocks.resource.mockResolvedValue({
      ...table,
      index_config: { primary_key_fields: ["customer_id", "level"] },
    });
    const schema = await load();
    const identity = { customer_id: "a", level: "a" };
    await updateInstance(schema, customer, { ...customer, name: "Bob" });
    expect(mocks.patch).toHaveBeenCalledWith(
      path + "/rows",
      { identity, patch: { customer_name: "Bob" } },
      expect.anything(),
    );
    await deleteInstance(schema, customer);
    expect(mocks.delete).toHaveBeenCalledWith(
      path + "/rows",
      expect.objectContaining({ data: { identity } }),
    );
    await expect(deleteInstance(schema, { id: "a" })).rejects.toThrow();
    expect(mocks.delete).toHaveBeenCalledTimes(1);
  });
  it("preserves large numeric keys and converts boolean input", async () => {
    mocks.resource.mockResolvedValue({
      ...table,
      schema_definition: [
        { name: "customer_id", type: "integer" },
        { name: "customer_name", type: "string" },
        { name: "level", type: "integer" },
        { name: "status", type: "boolean" },
      ],
    });
    const schema = await load();
    await createInstance(schema, { id: "9007199254740993", level: "0", status: "false" });
    const [, body, config] = mocks.post.mock.calls[0] as [
      string,
      unknown,
      { transformRequest: (value: unknown) => string },
    ];
    expect(config.transformRequest(body)).toBe(
      '{"values":{"customer_id":9007199254740993,"level":0,"status":false}}',
    );
  });
  it("creates a dataset document and resolves its unique document ID before editing", async () => {
    mocks.resource.mockResolvedValue({ ...table, category: "dataset" });
    const schema = await load();
    await createInstance(schema, customer);
    expect(mocks.post).toHaveBeenCalledWith(
      path + "/data",
      values,
      expect.objectContaining({
        headers: expect.objectContaining({
          "X-HTTP-Method-Override": "POST",
        }) as unknown,
      }),
    );
    mocks.post.mockResolvedValueOnce({ data: { entries: [{ ...values, _id: "doc-a" }] } });
    await updateInstance(schema, customer, { status: "done" });
    expect(mocks.patch).toHaveBeenCalledWith(
      path + "/data/doc-a",
      { status: "done" },
      expect.anything(),
    );
    mocks.post.mockResolvedValueOnce({
      data: {
        entries: [
          { ...values, _id: "1" },
          { ...values, _id: "2" },
        ],
      },
    });
    await expect(deleteInstance(schema, customer)).rejects.toThrow();
    expect(mocks.delete).not.toHaveBeenCalled();
  });
});
