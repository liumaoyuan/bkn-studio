/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  isNotFoundError,
  persistStoredDatasetSelection,
  readRequestedSpaceId,
  readStoredDatasetSelection,
  reconcileDatasetSelections,
  resolveDataSpaceSelection,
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

  it("persists the selected dataset across page reloads", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => {
        values.delete(key);
      },
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };

    persistStoredDatasetSelection("dataset-b", storage);
    expect(readStoredDatasetSelection(storage)).toBe("dataset-b");

    persistStoredDatasetSelection("", storage);
    expect(readStoredDatasetSelection(storage)).toBe("");
  });
});

describe("data space selection", () => {
  const spaces = [
    { id: "default-space", is_default: true },
    { id: "recent-space", is_default: false },
  ];

  it("reads the canonical space query parameter", () => {
    expect(readRequestedSpaceId(new URLSearchParams("space=recent-space"))).toBe("recent-space");
  });

  it("reads the no-Agent import spaceId query parameter", () => {
    expect(readRequestedSpaceId(new URLSearchParams("spaceId=recent-space"))).toBe("recent-space");
  });

  it("ignores blank space query parameters", () => {
    expect(readRequestedSpaceId(new URLSearchParams("space=  &spaceId="))).toBe("");
  });

  it("prefers an explicit space from the URL", () => {
    expect(resolveDataSpaceSelection(spaces, "recent-space", "default-space")).toBe("recent-space");
  });

  it("keeps the user's last selected space when no URL override is present", () => {
    expect(resolveDataSpaceSelection(spaces, "", "recent-space")).toBe("recent-space");
  });

  it("falls back to the default space when there is no stored selection", () => {
    expect(resolveDataSpaceSelection(spaces, "", "")).toBe("default-space");
  });
});
