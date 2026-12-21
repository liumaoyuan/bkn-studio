/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { reportGraphModuleManifest } from "@/modules/report-graph/module.manifest";
import { reportGraphNavigation } from "@/modules/report-graph/navigation";
import { reportGraphRoutes } from "@/modules/report-graph/routes";

describe("report-graph module registration", () => {
  it("registers the protected workbench route", () => {
    expect(reportGraphRoutes.map((route) => route.path)).toEqual([
      "report-graph/agent",
      "report-graph",
    ]);
    const workbenchRoute = reportGraphRoutes.find((route) => route.path === "report-graph");
    expect(workbenchRoute?.handle).toMatchObject({
      console: {
        menuKey: "report-graph",
        titleKey: "reportGraph.title",
      },
    });
    const agentRoute = reportGraphRoutes.find((route) => route.path === "report-graph/agent");
    expect(agentRoute?.handle).toMatchObject({
      console: {
        menuKey: "report-graph-agent",
        titleKey: "reportGraph.agent.title",
      },
    });
  });

  it("adds permission-gated workbench and agent entries", () => {
    expect(reportGraphNavigation.parentKey).toBe("general-business-knowledge-network");
    expect(reportGraphNavigation.items).toHaveLength(2);
    expect(reportGraphNavigation.items[0]).toMatchObject({
      key: "report-graph",
      path: "/report-graph",
      permission: "data_ingestion:view",
    });
    expect(reportGraphNavigation.items[1]).toMatchObject({
      key: "report-graph-agent",
      path: "/report-graph/agent",
      permission: "data_ingestion:agent_use",
    });
  });

  it("declares a reusable workbench scene", () => {
    expect(reportGraphModuleManifest.scenes[0]).toMatchObject({
      id: "report-graph.workbench",
      exportName: "ReportGraphWorkbenchScene",
    });
    expect(reportGraphModuleManifest.services).toContain("data-ingestion/report-graph");
    expect(reportGraphModuleManifest.services).toContain("data-ingestion/agent");
    expect(reportGraphModuleManifest.permissions).toContain("data_ingestion:agent_use");
  });
});
