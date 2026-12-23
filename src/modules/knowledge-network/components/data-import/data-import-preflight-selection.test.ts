/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  chosenImportablePreflightRows,
  duplicatePreflightObjectTypes,
  fullPreflightRowCount,
  initialPreflightSelection,
  isWideMappingUnderrouted,
  mergeableJoinColumn,
  orderPreflightRowsForReview,
} from "./data-import-preflight-selection";

type Row = {
  id: string;
  rows: number;
  objects: string[];
  lastIngestedAt?: string;
};

const rows: Row[] = [
  { id: "officers", rows: 6, objects: ["军官"] },
  { id: "empty", rows: 0, objects: ["舰艇"] },
  { id: "orgs", rows: 19, objects: ["组织单位"] },
];

describe("data import preflight selection", () => {
  it("selects every importable dataset when smart preflight opens", () => {
    expect(initialPreflightSelection(rows, "all")).toEqual(["officers", "orgs"]);
  });

  it("starts with no datasets selected when choosing multiple datasets", () => {
    expect(initialPreflightSelection(rows, "none")).toEqual([]);
  });

  it("returns only checked datasets that can actually be imported", () => {
    expect(chosenImportablePreflightRows(rows, ["officers", "empty"])).toEqual([rows[0]]);
  });

  it("keeps multi-object wide tables out of normal batch selection", () => {
    const mixed = [
      ...rows,
      {
        id: "wide",
        rows: 55,
        objects: ["订单", "订单行", "库存"],
        lastIngestedAt: "2026-12-22T09:00:00Z",
      },
    ];

    expect(initialPreflightSelection(mixed, "all")).toEqual(["officers", "orgs"]);
    expect(chosenImportablePreflightRows(mixed, ["wide", "officers"])).toEqual([rows[0]]);
  });

  it("recommends one dataset per object type when multiple copies are compatible", () => {
    const duplicates = [
      { id: "orders-a", rows: 10, objects: ["订单"] },
      { id: "customers-a", rows: 4, objects: ["客户"] },
      { id: "orders-b", rows: 10, objects: ["订单"] },
      { id: "customers-b", rows: 4, objects: ["客户"] },
    ];

    expect(initialPreflightSelection(duplicates, "all")).toEqual(["orders-a", "customers-a"]);
  });

  it("prefers the most recently ingested datasets when duplicate object mappings exist", () => {
    const timestampedRows = [
      {
        id: "readers-old",
        rows: 4,
        objects: ["读者"],
        lastIngestedAt: "2026-12-21T09:00:00Z",
      },
      {
        id: "books-old",
        rows: 4,
        objects: ["图书"],
        lastIngestedAt: "2026-12-21T09:00:00Z",
      },
      {
        id: "readers-new",
        rows: 4,
        objects: ["读者"],
        lastIngestedAt: "2026-12-22T09:00:00Z",
      },
      {
        id: "books-new",
        rows: 4,
        objects: ["图书"],
        lastIngestedAt: "2026-12-22T09:00:00Z",
      },
    ];

    expect(initialPreflightSelection(timestampedRows, "all")).toEqual(["readers-new", "books-new"]);
  });

  it("prefers a complete ingestion batch over a newer partial batch", () => {
    const mixedBatches = [
      {
        id: "orders-old",
        rows: 30,
        objects: ["订单"],
        lastIngestedAt: "2026-12-22T09:00:00Z",
      },
      {
        id: "customers-old",
        rows: 5,
        objects: ["客户"],
        lastIngestedAt: "2026-12-22T09:02:00Z",
      },
      {
        id: "orders-new",
        rows: 10,
        objects: ["订单"],
        lastIngestedAt: "2026-12-22T10:00:00Z",
      },
      {
        id: "orders-newest",
        rows: 11,
        objects: ["订单"],
        lastIngestedAt: "2026-12-22T11:00:00Z",
      },
    ];

    // 09:00 那批完整覆盖订单+客户；11:00 只有订单，不能因为“最新”就只选它而漏掉客户。
    expect(initialPreflightSelection(mixedBatches, "all")).toEqual(["orders-old", "customers-old"]);
  });

  it("treats datasets ingested in the same short window as one batch", () => {
    const batch = [
      { id: "a", rows: 1, objects: ["对象A"], lastIngestedAt: "2026-12-22T09:00:00Z" },
      { id: "b", rows: 1, objects: ["对象B"], lastIngestedAt: "2026-12-22T09:04:00Z" },
      { id: "c", rows: 1, objects: ["对象C"], lastIngestedAt: "2026-12-22T09:08:00Z" },
      { id: "newer-d", rows: 1, objects: ["对象D"], lastIngestedAt: "2026-12-22T10:00:00Z" },
    ];

    expect(initialPreflightSelection(batch, "all")).toEqual(["a", "b", "c"]);
  });

  it("caps one ingestion batch to a fixed window instead of chaining adjacent rows", () => {
    const chain = [
      { id: "t1", rows: 1, objects: ["对象A"], lastIngestedAt: "2026-12-22T10:00:00Z" },
      { id: "t2", rows: 1, objects: ["对象B"], lastIngestedAt: "2026-12-22T09:55:00Z" },
      { id: "t3", rows: 1, objects: ["对象C"], lastIngestedAt: "2026-12-22T09:50:00Z" },
      { id: "t4", rows: 1, objects: ["对象D"], lastIngestedAt: "2026-12-22T09:45:00Z" },
      { id: "t5", rows: 1, objects: ["对象E"], lastIngestedAt: "2026-12-22T09:40:00Z" },
    ];

    // 10:00 起算 10 分钟窗口只包含 t1/t2/t3；t4/t5 不能被相邻间隔“串”进来。
    expect(initialPreflightSelection(chain, "all")).toEqual(["t1", "t2", "t3"]);
  });

  it("reports object types with multiple importable dataset candidates", () => {
    const duplicates = [
      { id: "orders-a", rows: 10, objects: ["订单"] },
      { id: "customers-a", rows: 4, objects: ["客户"] },
      { id: "orders-b", rows: 10, objects: ["订单"] },
      { id: "customers-b", rows: 4, objects: ["客户"] },
    ];

    expect(duplicatePreflightObjectTypes(duplicates)).toEqual(["订单", "客户"]);
  });

  it("puts writable datasets before unrelated and failed rows for review", () => {
    const reviewRows = [
      { id: "unrelated", rows: 10, objects: [], error: "no match" },
      { id: "target", rows: 6, objects: ["订单"] },
    ];

    expect(orderPreflightRowsForReview(reviewRows).map((row) => row.id)).toEqual([
      "target",
      "unrelated",
    ]);
  });

  it("uses the real dataset count instead of the 50-row preview cap", () => {
    expect(fullPreflightRowCount(74, 74, 50)).toBe(74);
    expect(fullPreflightRowCount(undefined, 55, 50)).toBe(55);
    expect(fullPreflightRowCount(undefined, undefined, 18)).toBe(18);
  });

  it("blocks a wide mapping when rows would be routed to only one object", () => {
    expect(isWideMappingUnderrouted(3, 0)).toBe(true);
    expect(isWideMappingUnderrouted(3, 1)).toBe(true);
    expect(isWideMappingUnderrouted(3, 2)).toBe(false);
    expect(isWideMappingUnderrouted(1, 0)).toBe(false);
  });

  it("only offers merged import when every selected dataset shares one join column", () => {
    const selected = [
      { id: "a::t1", rows: 1, objects: ["订单"] },
      { id: "b::t2", rows: 1, objects: ["订单行"] },
      { id: "c::t3", rows: 1, objects: ["客户"] },
    ];
    const sharedLinks = [
      {
        leftDatasetId: "a",
        rightDatasetId: "b",
        leftColumn: "order_no",
        rightColumn: "order_no",
        column: "order_no",
        matchRate: 0.9,
      },
      {
        leftDatasetId: "b",
        rightDatasetId: "c",
        leftColumn: "order_no",
        rightColumn: "order_no",
        column: "order_no",
        matchRate: 0.8,
      },
    ];
    expect(mergeableJoinColumn(selected, sharedLinks)).toBe("order_no");

    const chainLinks = [
      {
        leftDatasetId: "a",
        rightDatasetId: "b",
        leftColumn: "customer_id",
        rightColumn: "customer_id",
        column: "customer_id",
        matchRate: 0.9,
      },
      {
        leftDatasetId: "b",
        rightDatasetId: "c",
        leftColumn: "product_id",
        rightColumn: "product_id",
        column: "product_id",
        matchRate: 0.9,
      },
    ];
    expect(mergeableJoinColumn(selected, chainLinks)).toBe("");

    const systemLinks = [
      {
        leftDatasetId: "a",
        rightDatasetId: "b",
        leftColumn: "recorded_at",
        rightColumn: "recorded_at",
        column: "recorded_at",
        matchRate: 1,
      },
      {
        leftDatasetId: "b",
        rightDatasetId: "c",
        leftColumn: "recorded_at",
        rightColumn: "recorded_at",
        column: "recorded_at",
        matchRate: 1,
      },
    ];
    expect(mergeableJoinColumn(selected, systemLinks)).toBe("");
  });
});
