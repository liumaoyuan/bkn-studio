/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { lazy, Suspense } from "react";
import type { RouteObject } from "react-router-dom";

import { RouteLoading } from "@/app/router/RouteLoading";
import type { AppRouteContribution } from "@/app/router/types";
import { RequirePermission } from "@/framework/permission/RequirePermission";
import { WorkspaceScopeProvider } from "@/modules/report-graph/context/WorkspaceScopeProvider";

const ReportGraphPage = lazy(async () => {
  const module = await import("@/modules/report-graph/pages/ReportGraphPage");
  return { default: module.ReportGraphPage };
});
const ReportGraphAgentPage = lazy(async () => {
  const module = await import("@/modules/report-graph/pages/ReportGraphAgentPage");
  return { default: module.ReportGraphAgentPage };
});

export const reportGraphRoutes: RouteObject[] = [
  {
    path: "report-graph/agent",
    handle: {
      console: {
        titleKey: "reportGraph.agent.title",
        descriptionKey: "reportGraph.agent.description",
        menuKey: "report-graph-agent",
      },
    },
    element: (
      <RequirePermission permissions="data_ingestion:agent_use">
        <WorkspaceScopeProvider>
          <Suspense fallback={<RouteLoading />}>
            <ReportGraphAgentPage />
          </Suspense>
        </WorkspaceScopeProvider>
      </RequirePermission>
    ),
  },
  {
    path: "report-graph",
    handle: {
      console: {
        titleKey: "reportGraph.title",
        descriptionKey: "reportGraph.description",
        menuKey: "report-graph",
      },
    },
    element: (
      <RequirePermission permissions="data_ingestion:view">
        <WorkspaceScopeProvider>
          <Suspense fallback={<RouteLoading />}>
            <ReportGraphPage />
          </Suspense>
        </WorkspaceScopeProvider>
      </RequirePermission>
    ),
  },
];

export const reportGraphRouteContribution: AppRouteContribution = {
  moduleId: "report-graph",
  routes: reportGraphRoutes,
};
