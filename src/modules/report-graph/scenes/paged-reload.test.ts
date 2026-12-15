/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it, vi } from "vitest";

import { applyPagedReload } from "./paged-reload";

describe("paged reload", () => {
  it("loads the updated page immediately", async () => {
    const load = vi.fn().mockResolvedValue(undefined);
    const next = applyPagedReload(
      { timelinePage: 1, timelineAssertionPage: 1 },
      { timelinePage: 3 },
      load,
      vi.fn(),
    );

    expect(next).toEqual({ timelinePage: 3, timelineAssertionPage: 1 });
    await vi.waitFor(() =>
      expect(load).toHaveBeenCalledWith({
        timelinePage: 3,
        timelineAssertionPage: 1,
      }),
    );
  });

  it("keeps the other independent pager unchanged", async () => {
    const load = vi.fn().mockResolvedValue(undefined);
    const next = applyPagedReload(
      { timelinePage: 2, timelineAssertionPage: 1 },
      { timelineAssertionPage: 4 },
      load,
      vi.fn(),
    );

    expect(next).toEqual({ timelinePage: 2, timelineAssertionPage: 4 });
    await vi.waitFor(() =>
      expect(load).toHaveBeenCalledWith({
        timelinePage: 2,
        timelineAssertionPage: 4,
      }),
    );
  });

  it("reports load errors", async () => {
    const error = new Error("load failed");
    const onError = vi.fn();

    applyPagedReload(
      { timelinePage: 1, timelineAssertionPage: 1 },
      { timelinePage: 2 },
      vi.fn().mockRejectedValue(error),
      onError,
    );

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(error));
  });
});
