/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { RuleScopeOption } from "@/modules/knowledge-network/lib/rule-condition";

import styles from "./RuleScopeOptionLabel.module.css";

type RuleScopeOptionLabelProps = {
  objectType: string;
  option: Pick<RuleScopeOption, "relationDirection" | "relationName" | "relationTypeId">;
};

/**
 * Renders a scope option as "class ← relation" (forward) or "class → relation" (backward), so the
 * class reads first while the arrow still describes the direction from the subject. The subject
 * scope is the class itself.
 */
export function RuleScopeOptionLabel({ objectType, option }: RuleScopeOptionLabelProps) {
  if (!option.relationTypeId) {
    return <>{objectType}</>;
  }
  return (
    <span>
      {objectType} {option.relationDirection === "backward" ? "→" : "←"}{" "}
      <span className={styles.relation}>{option.relationName ?? option.relationTypeId}</span>
    </span>
  );
}
