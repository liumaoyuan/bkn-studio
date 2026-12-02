/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { RuleBranch, RuleEnumOption } from "@/modules/knowledge-network/types/rule";

export type RuleEnumConclusionValue = {
  options: RuleEnumOption[];
  branches: RuleBranch[];
  defaultResult: string;
};

export function emptyRuleEnumConclusion(): RuleEnumConclusionValue {
  return { options: [], branches: [], defaultResult: "" };
}
