/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  isNotFoundError,
  reconcileDatasetSelections,
  resolveDatasetSelection,
} from "./dataset-selection";

describe("dataset selection reconciliation", () => {
  const datasets = [{ id: "dataset-a" }, { id: "dataset-b" }];

  it("keeps an existing selection", () => {
    expect(resolveDatasetSelection("dataset-b", datasets)).toBe("dataset-b");
  });

  it("moves a deleted selection to the first remaining dataset", () => {
    expect(resolveDatasetSelection("deleted", datasets)).toBe("dataset-a");
  });

  it("clears a stale selection when no datasets remain", () => {
    expect(resolveDatasetSelection("deleted", [])).toBe("");
  });

  it("resets records when the selected catalog dataset was deleted", () => {
    expect(
      reconcileDatasetSelections({ catalogDatasetId: "deleted", uploadDatasetId: "deleted" }, []),
    ).toEqual({
      catalogDatasetId: "",
      uploadDatasetId: "",
      recordsShouldReset: true,
    });
  });

  it("does not reset records while the selected dataset still exists", () => {
    expect(
      reconcileDatasetSelections(
        { catalogDatasetId: "dataset-b", uploadDatasetId: "dataset-b" },
        datasets,
      ),
    ).toEqual({
      catalogDatasetId: "dataset-b",
      uploadDatasetId: "dataset-b",
      recordsShouldReset: false,
    });
  });

  it("recognizes a record API 404", () => {
    expect(isNotFoundError({ response: { status: 404 } })).toBe(true);
    expect(isNotFoundError({ response: { status: 500 } })).toBe(false);
    expect(isNotFoundError(new Error("network"))).toBe(false);
  });
});
