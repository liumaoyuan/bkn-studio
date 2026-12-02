/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it } from "vitest";

import {
  buildSavedConnection,
  readSavedConnections,
  writeSavedConnections,
} from "./copilot-connections";

const STORAGE_KEY = "bkn-studio:copilot-connections:v1";

describe("saved copilot connections", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns an empty list when nothing was saved", () => {
    expect(readSavedConnections()).toEqual([]);
  });

  it("round-trips saved connections without passwords", () => {
    const record = buildSavedConnection("main-db", {
      dialect: "mysql",
      flavor: "mysql",
      host: "10.0.0.8",
      port: 3306,
      database: "erp",
      user: "reader",
      sslMode: "require",
    });
    writeSavedConnections([record]);
    const stored = window.localStorage.getItem(STORAGE_KEY);
    expect(stored).not.toContain("password");
    expect(readSavedConnections()).toEqual([record]);
  });

  it("falls back to user@host when no name is given", () => {
    const record = buildSavedConnection("  ", {
      dialect: "postgres",
      host: "10.0.0.9",
      user: "ops",
    });
    expect(record.name).toBe("ops@10.0.0.9");
  });
});
