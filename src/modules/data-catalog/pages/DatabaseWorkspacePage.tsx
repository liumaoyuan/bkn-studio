/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Navigate, useParams, useSearchParams } from "react-router-dom";

import { DEFAULT_APP_ENTRY_PATH } from "@/app/router/app-paths";
import { DatabaseWorkspaceScene } from "@/modules/data-catalog/scenes/DatabaseWorkspaceScene";

export function DatabaseWorkspacePage() {
  const params = useParams<{ catalogId?: string }>();
  const [searchParams] = useSearchParams();
  const catalogId = params.catalogId?.trim();

  if (!catalogId) {
    return <Navigate replace to={DEFAULT_APP_ENTRY_PATH} />;
  }

  return (
    <DatabaseWorkspaceScene
      catalogId={catalogId}
      initialSchema={searchParams.get("schema")?.trim() || undefined}
      initialTableResourceId={searchParams.get("table")?.trim() || undefined}
    />
  );
}
