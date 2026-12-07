/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { createContext } from "react";

import type {
  ReportGraphCollection,
  ReportGraphSpace,
} from "@/modules/report-graph/types/report-graph";

export type WorkspaceScopeValue = {
  spaces: ReportGraphSpace[];
  graphCollections: ReportGraphCollection[];
  spaceId: string;
  graphId: string;
  loadingSpaces: boolean;
  loadingGraphs: boolean;
  error: string;
  selectSpace: (spaceId: string) => void;
  selectGraph: (graphId: string) => void;
  addGraphCollection: (collection: ReportGraphCollection) => void;
  refreshSpaces: () => void;
  refreshGraphs: () => void;
};

export const WorkspaceScopeContext = createContext<WorkspaceScopeValue | null>(null);
