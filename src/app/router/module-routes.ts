/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { RouteObject } from "react-router-dom";

import type { AppRouteContribution } from "@/app/router/types";
import { COMMERCIAL_EDITIONS_ENABLED } from "@/framework/entitlement/product-edition-policy";
import { accountRouteContribution } from "@/modules/account/routes";
import { apiKeysRouteContribution } from "@/modules/api-keys/routes";
import { bknTraceRouteContribution } from "@/modules/bkn-trace/routes";
import { dataCatalogRouteContribution } from "@/modules/data-catalog/routes";
import { dataConnectRouteContribution } from "@/modules/data-connect/routes";
import { dataIngestionRouteContribution } from "@/modules/data-ingestion/routes";
import { executionFactoryLabRouteContribution } from "@/modules/execution-factory-lab/routes";
import { executionFactoryRouteContribution } from "@/modules/execution-factory/routes";
import { homeRouteContribution } from "@/modules/home/routes";
import { knowledgeNetworkRouteContribution } from "@/modules/knowledge-network/routes";
import { modelResourcesRouteContribution } from "@/modules/model-resources/routes";
import { reportGraphRouteContribution } from "@/modules/report-graph/routes";
import { subscriptionRouteContribution } from "@/modules/subscription/routes";
import { systemAdminRouteContribution } from "@/modules/system-admin/routes";

const routeContributions: AppRouteContribution[] = [
  homeRouteContribution,
  knowledgeNetworkRouteContribution,
  dataCatalogRouteContribution,
  dataConnectRouteContribution,
  dataIngestionRouteContribution,
  reportGraphRouteContribution,
  executionFactoryRouteContribution,
  modelResourcesRouteContribution,
  executionFactoryLabRouteContribution,
  bknTraceRouteContribution,
  systemAdminRouteContribution,
  ...(COMMERCIAL_EDITIONS_ENABLED ? [subscriptionRouteContribution] : []),
  apiKeysRouteContribution,
  accountRouteContribution,
];

export const defaultModuleRoutePath =
  routeContributions.find((contribution) => contribution.defaultEntryPath)?.defaultEntryPath ??
  "/home";

export const moduleRoutes: RouteObject[] = routeContributions.flatMap(
  (contribution) => contribution.routes,
);

export const standaloneModuleRoutes: RouteObject[] = routeContributions.flatMap(
  (contribution) => contribution.standaloneRoutes ?? [],
);
