/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { versionFileNames } from "@/modules/data-ingestion/lib/version-display";

describe("versionFileNames", () => {
  it("uses the grouped file list for one batch version", () => {
    expect(
      versionFileNames({
        file_names: ["first.md", "second.md", "third.md"],
        original_name: "third.md",
      }),
    ).toEqual(["first.md", "second.md", "third.md"]);
  });

  it("falls back to the single source file for legacy version rows", () => {
    expect(versionFileNames({ original_name: "legacy.csv" })).toEqual(["legacy.csv"]);
    expect(versionFileNames({ source_object: "source.csv" })).toEqual(["source.csv"]);
    expect(versionFileNames({})).toEqual([]);
  });
});
