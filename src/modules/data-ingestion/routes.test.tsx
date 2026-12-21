/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { AppRouteHandle } from "@/app/shell/route-meta";
import { dataIngestionNavigation } from "@/modules/data-ingestion/navigation";
import { dataIngestionRoutes } from "@/modules/data-ingestion/routes";
import { dataIngestionModuleManifest } from "@/modules/data-ingestion/module.manifest";

describe("data-ingestion module registration", () => {
  it("registers ingestion workbench views without a separate run list", () => {
    expect(dataIngestionRoutes.map((route) => route.path)).toEqual([
      "data-ingestion",
      "data-ingestion/import",
      "data-ingestion/pipelines",
      "data-ingestion/sources",
      "data-ingestion/runs",
      "data-ingestion/runs/:runId",
      "data-ingestion/catalog",
      "data-ingestion/versions",
      "data-ingestion/auto-scan",
      "data-ingestion/agent",
    ]);
    expect(dataIngestionModuleManifest.scenes[0].inputs).not.toContain("runId?");
  });

  it("adds one ingestion navigation entry under the data group", () => {
    expect(dataIngestionNavigation.parentKey).toBe("general-business-knowledge-network");
    expect(dataIngestionNavigation.items).toHaveLength(1);
    expect(dataIngestionNavigation.items[0]).toMatchObject({
      path: "/data-ingestion",
      permission: "data_ingestion:view",
    });
  });

  it("keeps every ingestion workbench route highlighted on the data ingestion item", () => {
    const ingestionRoutes = dataIngestionRoutes.filter((route) =>
      route.path?.startsWith("data-ingestion"),
    );
    const versionsRoute = dataIngestionRoutes.find(
      (route) => route.path === "data-ingestion/versions",
    );

    for (const route of ingestionRoutes) {
      const routeHandle = route.handle as AppRouteHandle | undefined;
      if (routeHandle?.console?.menuKey) {
        expect(routeHandle.console.menuKey).toBe("data-ingestion");
      }
    }
    expect(versionsRoute?.handle).toMatchObject({
      console: {
        menuKey: "data-ingestion",
        titleKey: "dataIngestion.tabs.versions",
      },
    });
  });

  it("declares the same permission points used by navigation and controls", () => {
    expect(dataIngestionModuleManifest.permissions).toEqual(
      expect.arrayContaining([
        "data_ingestion:view",
        "data_ingestion:create",
        "data_ingestion:modify",
        "data_ingestion:delete",
        "data_ingestion:task_manage",
        "data_ingestion:agent_use",
        "data_ingestion:mcp_execute",
      ]),
    );
  });
});
