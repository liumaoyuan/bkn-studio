/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { RuleFormScene } from "@/modules/knowledge-network/scenes/RuleFormScene";
import { KnowledgeNetworkResourceConfigStandalonePage } from "@/modules/knowledge-network/pages/KnowledgeNetworkResourceConfigStandalonePage";

export function RuleCreatePage() {
  return (
    <KnowledgeNetworkResourceConfigStandalonePage>
      <RuleFormScene mode="create" />
    </KnowledgeNetworkResourceConfigStandalonePage>
  );
}
