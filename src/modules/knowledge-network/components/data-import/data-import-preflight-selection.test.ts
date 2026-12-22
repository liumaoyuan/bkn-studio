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
  initialPreflightSelection,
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

  it("recommends one dataset per object type when multiple copies are compatible", () => {
    const duplicates = [
      { id: "orders-a", rows: 10, objects: ["订单"] },
      { id: "customers-a", rows: 4, objects: ["客户"] },
      { id: "orders-b", rows: 10, objects: ["订单"] },
      { id: "customers-b", rows: 4, objects: ["客户"] },
    ];

    expect(initialPreflightSelection(duplicates, "all")).toEqual([
      "orders-a",
      "customers-a",
    ]);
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

    expect(initialPreflightSelection(timestampedRows, "all")).toEqual([
      "readers-new",
      "books-new",
    ]);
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
});
