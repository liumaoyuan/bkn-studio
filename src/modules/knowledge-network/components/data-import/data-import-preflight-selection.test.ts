/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  chosenImportablePreflightRows,
  initialPreflightSelection,
} from "./data-import-preflight-selection";

type Row = {
  id: string;
  rows: number;
  objects: string[];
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
});
