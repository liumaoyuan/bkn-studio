/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it, vi } from "vitest";

import { applyAssertionFilterChange } from "./assertion-filters";

describe("assertion filter changes", () => {
  it("reloads immediately with the newly selected status", async () => {
    const load = vi.fn().mockResolvedValue(undefined);
    const onError = vi.fn();
    const current = { predicate: "指挥", status: "" };

    const next = applyAssertionFilterChange(current, { status: "review" }, load, onError);

    expect(next).toEqual({ predicate: "指挥", status: "review" });
    await vi.waitFor(() =>
      expect(load).toHaveBeenCalledWith(1, {
        predicate: "指挥",
        status: "review",
      }),
    );
    expect(onError).not.toHaveBeenCalled();
  });

  it("clearing a predicate preserves the selected status", async () => {
    const load = vi.fn().mockResolvedValue(undefined);

    const next = applyAssertionFilterChange(
      { predicate: "位于", status: "candidate" },
      { predicate: "" },
      load,
      vi.fn(),
    );

    expect(next).toEqual({ predicate: "", status: "candidate" });
    await vi.waitFor(() =>
      expect(load).toHaveBeenCalledWith(1, {
        predicate: "",
        status: "candidate",
      }),
    );
  });

  it("reports reload failures without discarding the selected filters", async () => {
    const error = new Error("load failed");
    const onError = vi.fn();

    applyAssertionFilterChange(
      { predicate: "", status: "" },
      { status: "review" },
      vi.fn().mockRejectedValue(error),
      onError,
    );

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(error));
  });
});
