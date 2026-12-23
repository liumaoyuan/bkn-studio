/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ruleInvolvedObjectTypeIds } from "@/modules/knowledge-network/lib/rule-action";
import { getKnowledgeNetworkObjectType } from "@/modules/knowledge-network/services/object-type.service";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";

/** Resolve a page together so one response cannot invalidate other pending lookups. */
export async function loadRuleObjectTypeNames(
  networkId: string,
  rules: Pick<KnowledgeNetworkRule, "branches">[],
): Promise<Record<string, string>> {
  const ids = new Set(rules.flatMap(ruleInvolvedObjectTypeIds));
  const entries = await Promise.all(
    Array.from(ids, async (id) => {
      const record = await getKnowledgeNetworkObjectType(networkId, id).catch(() => null);
      return [id, record?.name?.trim() || id] as const;
    }),
  );
  return Object.fromEntries(entries);
}
