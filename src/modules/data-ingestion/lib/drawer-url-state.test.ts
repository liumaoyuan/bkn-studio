/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { pathWithSearchParams, updateDrawerSearchParams } from "./drawer-url-state";

describe("drawer URL state", () => {
  it("removes only drawer-specific parameters and preserves filters", () => {
    const current = new URLSearchParams(
      "dataset=ds-1&table=tb-1&tab=records&drawer=provenance&q=订单&view=datasets",
    );
    const next = updateDrawerSearchParams(
      current,
      { table: undefined, tab: undefined, drawer: undefined },
      ["table", "tab", "drawer"],
    );
    expect(next.toString()).toContain("dataset=ds-1");
    expect(next.toString()).toContain("q=%E8%AE%A2%E5%8D%95");
    expect(next.toString()).toContain("view=datasets");
    expect(next.has("table")).toBe(false);
    expect(next.has("tab")).toBe(false);
    expect(next.has("drawer")).toBe(false);
  });

  it("can return from provenance to the data detail tab", () => {
    const current = new URLSearchParams("dataset=ds-1&table=tb-1&drawer=provenance&q=abc");
    const next = updateDrawerSearchParams(
      current,
      { dataset: "ds-1", table: "tb-1", tab: "records", drawer: undefined },
      ["drawer"],
    );
    expect(pathWithSearchParams("/data-ingestion/catalog", next)).toBe(
      "/data-ingestion/catalog?dataset=ds-1&table=tb-1&q=abc&tab=records",
    );
  });
});
