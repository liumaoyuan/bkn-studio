/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  isInternalResourceName,
  isResourceVisibleByDefault,
} from "@/modules/data-catalog/lib/resource-visibility";

describe("isResourceVisibleByDefault", () => {
  it("hides disabled, stale, and missing resources", () => {
    expect(isResourceVisibleByDefault({ enabled: false, status: "active" })).toBe(false);
    expect(isResourceVisibleByDefault({ enabled: true, status: "stale" })).toBe(false);
    expect(
      isResourceVisibleByDefault({
        enabled: true,
        lastDiscoverStatus: "missing",
        status: "active",
      }),
    ).toBe(false);
  });

  it("keeps active user resources visible", () => {
    expect(
      isResourceVisibleByDefault({
        enabled: true,
        lastDiscoverStatus: "unchanged",
        status: "active",
      }),
    ).toBe(true);
  });

  it("matches backend-provided internal table names exactly", () => {
    const internal = new Set(["datasets", "ingestion_runs"]);
    expect(
      isInternalResourceName({ name: "datasets", sourceIdentifier: "bkn.datasets" }, internal),
    ).toBe(true);
    expect(
      isInternalResourceName(
        { name: "datasets_archive", sourceIdentifier: "bkn.datasets_archive" },
        internal,
      ),
    ).toBe(false);
  });
});
