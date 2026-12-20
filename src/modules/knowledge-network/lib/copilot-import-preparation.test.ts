/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  ensureUniqueGeneratedNetworkId,
  prepareCopilotDraft,
  remapCopilotSelectionAfterRepair,
} from "@/modules/knowledge-network/lib/copilot-import-preparation";
import type { CopilotIr } from "@/modules/knowledge-network/services/ontology-copilot.service";

const before: CopilotIr = {
  networkId: "kn_generated",
  networkName: "订单履约",
  objectTypes: [
    { id: "raw-order", name: "订单", properties: [] },
    { id: "raw-line", name: "订单行", properties: [] },
    { id: "raw-product", name: "商品", properties: [] },
  ],
  relations: [
    { id: "raw-contains", name: "包含", source: "raw-order", target: "raw-line" },
    { id: "raw-product-rel", name: "关联", source: "raw-line", target: "raw-product" },
  ],
};

const repaired: CopilotIr = {
  ...before,
  objectTypes: [
    { id: "order", name: "订单", properties: [] },
    { id: "order_line", name: "订单行", properties: [] },
    { id: "product", name: "商品", properties: [] },
  ],
  relations: [
    { id: "order_contains_line", name: "包含", source: "order", target: "order_line" },
    { id: "line_product", name: "关联", source: "order_line", target: "product" },
  ],
};

describe("copilot import preparation", () => {
  it("keeps all repaired objects selected after IDs are normalized", () => {
    expect(
      remapCopilotSelectionAfterRepair(before, repaired, {
        objectIds: before.objectTypes.map((object) => object.id),
        relationIds: before.relations.map((relation) => relation.id),
      }),
    ).toEqual({
      objectIds: ["order", "order_line", "product"],
      relationIds: ["order_contains_line", "line_product"],
    });
  });

  it("preserves a partial selection by business name and relation signature", () => {
    expect(
      remapCopilotSelectionAfterRepair(before, repaired, {
        objectIds: ["raw-line", "raw-product"],
        relationIds: ["raw-product-rel"],
      }),
    ).toEqual({
      objectIds: ["order_line", "product"],
      relationIds: ["line_product"],
    });
  });

  it("creates a stable unique ID and colors before the first import", () => {
    const prepared = prepareCopilotDraft(before, "abc12xy");
    expect(prepared.networkId).toBe("kn_generated_abc12xy");
    expect(new Set(prepared.objectTypes.map((object) => object.color)).size).toBe(3);
    expect(ensureUniqueGeneratedNetworkId(prepared, "other")).toBe(prepared);
  });
});
