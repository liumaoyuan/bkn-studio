/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  COPILOT_DATABASES,
  COPILOT_DATABASE_OPTIONS,
  getCopilotDatabaseMeta,
} from "./copilot-databases";

describe("copilot database catalog", () => {
  it("covers mainstream, domestic and platform connector types", () => {
    const flavors = COPILOT_DATABASES.map((item) => item.flavor);
    for (const expected of [
      "mysql",
      "mariadb",
      "gbase",
      "oceanbase",
      "tidb",
      "postgresql",
      "kingbase",
      "highgo",
      "gaussdb",
      "uxdb",
      "vastbase",
      "sqlserver",
      "oracle",
      "dameng",
      "hana",
    ]) {
      expect(flavors).toContain(expected);
    }
    expect(COPILOT_DATABASE_OPTIONS).toHaveLength(3);
    const grouped = COPILOT_DATABASE_OPTIONS.flatMap((group) => group.options);
    expect(grouped).toHaveLength(COPILOT_DATABASES.length);
  });

  it("provides domestic default ports and database requirements", () => {
    expect(getCopilotDatabaseMeta("kingbase")).toMatchObject({
      dialect: "postgres",
      defaultPort: 54321,
      requiresDatabase: true,
    });
    expect(getCopilotDatabaseMeta("gbase")).toMatchObject({ dialect: "mysql", defaultPort: 5258 });
    expect(getCopilotDatabaseMeta("oceanbase").defaultPort).toBe(2881);
    expect(getCopilotDatabaseMeta("highgo").defaultPort).toBe(5866);
    expect(getCopilotDatabaseMeta("dameng")).toMatchObject({
      dialect: "dameng",
      defaultPort: 5236,
      requiresDatabase: false,
    });
    expect(getCopilotDatabaseMeta("hana")).toMatchObject({
      dialect: "hana",
      defaultPort: 30015,
      requiresDatabase: false,
    });
    expect(getCopilotDatabaseMeta("oracle").databaseLabelKey).toBe(
      "knowledgeNetwork.copilotIntrospectDatabaseOracle",
    );
  });

  it("falls back to MySQL metadata for unknown flavors", () => {
    expect(getCopilotDatabaseMeta(undefined)).toMatchObject({
      flavor: "mysql",
      dialect: "mysql",
      defaultPort: 3306,
    });
  });
});
