/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { CAPABILITIES } from "@/framework/entitlement/capabilities";

/**
 * Knowledge-network features this distribution hides from the product. Hidden features keep their
 * code and APIs; only the workspace navigation entries, detail-page links and routes are removed,
 * so a direct URL falls through to the shell's 404 page.
 */
export const KNOWLEDGE_NETWORK_FEATURE_VISIBILITY = {
  conceptGroups: false,
  cypherQuery: false,
  graphExplorer: false,
  objectMetrics: false,
} as const;

/** Extension capabilities whose contributed routes, nav entries and actions must not surface. */
export const HIDDEN_EXTENSION_CAPABILITIES: ReadonlySet<string> = new Set(
  KNOWLEDGE_NETWORK_FEATURE_VISIBILITY.graphExplorer ? [] : [CAPABILITIES.GRAPH_EXPLORER],
);
