/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { collectLinkedFlowNodeIds } from "@/modules/knowledge-network/services/instance-graph.flow";

describe("collectLinkedFlowNodeIds", () => {
  it("does not pull sibling orders through a shared upstream customer", () => {
    const result = collectLinkedFlowNodeIds(
      [
        { source: "customer-1", target: "order-1" },
        { source: "customer-1", target: "order-2" },
        { source: "order-1", target: "line-1" },
        { source: "order-2", target: "line-2" },
      ],
      "order-1",
    );

    expect([...result].sort()).toEqual(["customer-1", "line-1", "order-1"]);
  });

  it("continues from an exclusive detail row into product and inventory", () => {
    const typeById = new Map([
      ["order-1", "order"],
      ["order-2", "order"],
      ["customer-1", "customer"],
      ["line-1", "order_line"],
      ["product-1", "product"],
      ["inventory-1", "inventory"],
      ["warehouse-1", "warehouse"],
    ]);
    const result = collectLinkedFlowNodeIds(
      [
        { source: "customer-1", target: "order-1" },
        { source: "customer-1", target: "order-2" },
        { source: "line-1", target: "order-1" },
        { source: "line-1", target: "product-1" },
        { source: "product-1", target: "inventory-1" },
        { source: "warehouse-1", target: "inventory-1" },
      ],
      "order-1",
      { rootTypeId: "order", typeById },
    );

    expect([...result].sort()).toEqual([
      "customer-1",
      "inventory-1",
      "line-1",
      "order-1",
      "product-1",
      "warehouse-1",
    ]);
  });
});
