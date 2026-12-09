/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { buildAppPath } from "@/app/router/app-paths";

const NO_AGENT_IMPORT_PATH =
  "/data-ingestion/import?purpose=report_extraction&mode=no_agent";

export function buildNoAgentImportPath() {
  return buildAppPath(NO_AGENT_IMPORT_PATH);
}
