/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useContext } from "react";

import { WorkspaceScopeContext } from "@/modules/report-graph/context/workspace-scope-context";

export function useWorkspaceScope() {
  const value = useContext(WorkspaceScopeContext);
  if (!value) {
    throw new Error("useWorkspaceScope must be used inside WorkspaceScopeProvider");
  }
  return value;
}
