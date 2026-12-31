/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { linkInstanceRelation, loadRelationTargets, saveRelation, describeCandidate } from "./instance-edit.service";

const mocks = vi.hoisted(() => ({
  relation: vi.fn(), object: vi.fn(), schema: vi.fn(), rows: vi.fn(),
  write: vi.fn(), query: vi.fn(), bridge: vi.fn(),
}));
vi.mock("./relation-type.service", () => ({ getKnowledgeNetworkRelationTypeDetail: mocks.relation }));
vi.mock("./object-type.service", () => ({
  getKnowledgeNetworkObjectTypeDetail: mocks.object, listObjectTypeInstancesForMount: mocks.rows,
  originalJoinValue: (row: Record<string, unknown>, key: string) => row[key],
}));
vi.mock("./object-instance.service", () => ({ getInstanceSchema: mocks.schema }));
vi.mock("./object-instance-editor.service", () => ({ writeEditor: mocks.write }));
vi.mock("./relation-bridge.service", async (original) => ({
  ...await original<typeof import("./relation-bridge.service")>(),
  readLinks: mocks.query, writeLink: mocks.bridge,
}));

const customer = {
  id: "customer-CUST002", label: "李四", objectTypeId: "customer", objectTypeName: "客户",
  row: { customer_id: "CUST002", customer_name: "李四" },
};
const order = {
  id: "order-ORD029", label: "ORD029", objectTypeId: "order", objectTypeName: "订单",
  row: { order_id: "ORD029", customer_id: "CUST001" },
};
const relation = {
  sourceObjectTypeId: "order", targetObjectTypeId: "customer", name: "属于客户",
  propertyMappings: [{ sourcePropertyName: "customer_id", targetPropertyName: "customer_id" }],
};

describe("instance links", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.relation.mockResolvedValue(relation);
    mocks.object.mockImplementation((_network: string, id: string) => {
      const primary = id + "_id";
      return Promise.resolve({
        id, name: id, primaryKeys: [primary], displayKey: primary,
        dataProperties: Object.keys(id === "customer" ? customer.row : order.row)
          .map((name) => ({ name, primaryKey: name === primary, type: "string" })),
      });
    });
    mocks.schema.mockResolvedValue({
      objectTypeId: "order", canUpdate: true, primaryKeys: ["order_id"],
      fields: [{ name: "customer_id", editable: true, primaryKey: false }],
    });
  });

  it("keeps the business name and code, and searches beyond the first 100 rows", async () => {
    const plan = await linkInstanceRelation("kn", "r", order);
    mocks.rows.mockResolvedValue({ rows: [customer.row], total: 105 });
    const page = await loadRelationTargets(plan, order, "李四", 14);
    expect(mocks.rows).toHaveBeenCalledWith("kn", "customer", expect.objectContaining({
      offset: 104, keyword: "李四", searchProperties: ["customer_id", "customer_name"],
    }));
    expect(page.rows[0]).toMatchObject({ label: "李四", code: "CUST002" });
    await saveRelation(plan, order, page.rows[0], false);
    expect(mocks.write).toHaveBeenCalledWith(plan.schema, expect.objectContaining({
      objectTypeId: "order", original: order.row,
    }), "update", { customer_id: "CUST002" });
  });

  it("updates the selected order from the customer side, including unassigned orders", async () => {
    const plan = await linkInstanceRelation("kn", "r", customer);
    const first = describeCandidate(plan, customer, order.row);
    const second = describeCandidate(plan, customer, { ...order.row, order_id: "ORD030" });
    expect(first.id).not.toBe(second.id);
    const blank = describeCandidate(plan, customer, { order_id: "ORD031" });
    expect(blank.unavailable).toBe(false);
    await saveRelation(plan, customer, blank, false);
    expect(mocks.schema).toHaveBeenCalledOnce();
    expect(mocks.write).toHaveBeenCalledWith(plan.schema, expect.objectContaining({
      objectTypeId: "order", original: { order_id: "ORD031", customer_id: null },
    }), "update", { customer_id: "CUST002" });
  });

  it("does not link a duplicate and clears only the foreign key on unlink", async () => {
    const plan = await linkInstanceRelation("kn", "r", customer);
    const row = describeCandidate(plan, customer, { ...order.row, customer_id: "CUST002" });
    await expect(saveRelation(plan, customer, row, false)).rejects.toThrow();
    expect(mocks.write).not.toHaveBeenCalled();
    await saveRelation(plan, customer, row, true);
    expect(mocks.write).toHaveBeenCalledWith(plan.schema, expect.anything(), "update", { customer_id: "" });
  });

  it("refuses a primary-to-primary write before requesting a schema", async () => {
    mocks.relation.mockResolvedValue({ ...relation, propertyMappings: [
      { sourcePropertyName: "order_id", targetPropertyName: "customer_id" },
    ] });
    await expect(linkInstanceRelation("kn", "r", customer)).rejects.toThrow();
    expect(mocks.schema).not.toHaveBeenCalled();
  });

  it("preserves source and target order on a reverse bridge unlink", async () => {
    mocks.relation.mockResolvedValue({
      ...relation, mappingMode: "resource", backingDataSourceId: "table",
      resourceMappings: [{ sourceObjectPropertyName: "order_id", targetObjectPropertyName: "customer_id" }],
    });
    const pair = { source: { order_id: "ORD029" }, target: { customer_id: "CUST002" } };
    mocks.query.mockResolvedValue([pair]);
    const plan = await linkInstanceRelation("kn", "r", customer);
    const item = describeCandidate(plan, customer, order.row);
    expect(item.linked).toBe(true);
    await saveRelation(plan, customer, item, true);
    expect(mocks.bridge).toHaveBeenCalledWith("kn", "r", pair, true);
    expect(mocks.write).not.toHaveBeenCalled();
  });
});
