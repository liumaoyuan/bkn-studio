/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it } from "vitest";

import {
  clearLayoutStore,
  DEFAULT_VIEW,
  layoutStorageKey,
  loadLayoutStore,
  saveLayoutStore,
} from "./instance-graph.layout-storage";

describe("instance graph layout storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("round-trips node offsets and view per network", () => {
    saveLayoutStore("kn_a", {
      offsets: { "org-1": { x: 120, y: 240 } },
      view: { zoom: 1.6, pan: { x: -30, y: 12 } },
    });

    expect(loadLayoutStore("kn_a")).toEqual({
      offsets: { "org-1": { x: 120, y: 240 } },
      view: { zoom: 1.6, pan: { x: -30, y: 12 } },
    });
    // 不同网络互不影响
    expect(loadLayoutStore("kn_b")).toEqual({ offsets: {}, view: DEFAULT_VIEW });
  });

  it("falls back to defaults when the payload is corrupt", () => {
    window.localStorage.setItem(layoutStorageKey("kn_bad"), "{not-json");
    expect(loadLayoutStore("kn_bad")).toEqual({ offsets: {}, view: DEFAULT_VIEW });
  });

  it("ignores layouts from the version that persisted automatic timeline positions", () => {
    window.localStorage.setItem(
      "bkn-studio:instance-graph:layout:v3:kn_old",
      JSON.stringify({
        offsets: { old: { x: 1, y: 2 } },
        view: { zoom: 1, pan: { x: 0, y: 0 } },
      }),
    );

    expect(loadLayoutStore("kn_old")).toEqual({ offsets: {}, view: DEFAULT_VIEW });
  });

  it("drops invalid offsets and clamps zoom", () => {
    window.localStorage.setItem(
      layoutStorageKey("kn_clamp"),
      JSON.stringify({
        offsets: { ok: { x: 10, y: 20 }, bad: { x: "nope", y: 1 } },
        view: { zoom: 99, pan: { x: 1, y: 2 } },
      }),
    );

    const loaded = loadLayoutStore("kn_clamp");
    expect(loaded.offsets).toEqual({ ok: { x: 10, y: 20 } });
    expect(loaded.view.zoom).toBe(4);
  });

  it("clears the stored layout for one network", () => {
    saveLayoutStore("kn_clear", {
      offsets: { a: { x: 1, y: 2 } },
      view: DEFAULT_VIEW,
    });
    clearLayoutStore("kn_clear");

    expect(window.localStorage.getItem(layoutStorageKey("kn_clear"))).toBeNull();
    expect(loadLayoutStore("kn_clear")).toEqual({ offsets: {}, view: DEFAULT_VIEW });
  });
});
