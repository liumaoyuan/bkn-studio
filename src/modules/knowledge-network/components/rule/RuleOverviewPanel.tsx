/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Descriptions } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ruleActionSummary, ruleBranchSubjects } from "@/modules/knowledge-network/lib/rule-action";
import {
  collectRuleConditionObjectTypeIds,
  ruleConditionToText,
} from "@/modules/knowledge-network/lib/rule-condition";
import { getKnowledgeNetworkObjectType } from "@/modules/knowledge-network/services/object-type.service";
import { listKnowledgeNetworkRelationTypes } from "@/modules/knowledge-network/services/relation-type.service";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";
import styles from "@/modules/knowledge-network/scenes/RuleDetailScene.module.css";

type RuleOverviewPanelProps = {
  networkId: string;
  rule: KnowledgeNetworkRule;
};

/**
 * Read-only rule definition: metadata plus every branch's subject, condition and action. Shared by
 * the rule detail page and the detail modal on the rule list.
 */
export function RuleOverviewPanel({ networkId, rule }: RuleOverviewPanelProps) {
  const { t } = useTranslation();
  const [objectTypeNames, setObjectTypeNames] = useState<Record<string, string>>({});
  const [relationNames, setRelationNames] = useState<Record<string, string>>({});

  useEffect(() => {
    const objectTypeIds = [
      ...ruleBranchSubjects(rule.branches),
      ...rule.branches.flatMap((branch) => collectRuleConditionObjectTypeIds(branch.condition)),
    ].filter(Boolean);
    const uniqueObjectTypeIds = [...new Set(objectTypeIds)];
    if (uniqueObjectTypeIds.length === 0) {
      return;
    }
    let cancelled = false;
    for (const objectTypeId of uniqueObjectTypeIds) {
      void getKnowledgeNetworkObjectType(networkId, objectTypeId)
        .then((record) => {
          if (!cancelled && record) {
            setObjectTypeNames((current) => ({ ...current, [objectTypeId]: record.name }));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [networkId, rule]);

  useEffect(() => {
    let cancelled = false;
    void listKnowledgeNetworkRelationTypes(networkId)
      .then((records) => {
        if (!cancelled) {
          setRelationNames(Object.fromEntries(records.map((record) => [record.id, record.name])));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [networkId]);

  const objectTypeName = (objectTypeId: string) => objectTypeNames[objectTypeId] || objectTypeId;
  const relationName = (relationTypeId: string) => relationNames[relationTypeId] || relationTypeId;

  return (
    <div className={styles.panel}>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleDetailOverviewTitle")}</h3>
        <Descriptions
          column={2}
          items={[
            { key: "id", label: t("common.id"), children: rule.id },
            {
              key: "creator",
              label: t("knowledgeNetwork.ruleCreatorLabel"),
              children: rule.creatorName || "--",
            },
            {
              key: "updateTime",
              label: t("knowledgeNetwork.ruleUpdateTimeLabel"),
              children: formatTimestamp(rule.updateTime),
            },
            {
              key: "comment",
              label: t("knowledgeNetwork.ruleDescriptionLabel"),
              children: rule.comment || "--",
              span: 2,
            },
          ]}
        />
      </section>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleDetailBranchesTitle")}</h3>
        <div className={styles.branchList}>
          {rule.branches.map((branch, index) => (
            <div className={styles.branchItem} key={index}>
              <span className={styles.branchIndex}>{index + 1}</span>
              <div className={styles.branchContent}>
                <span className={styles.branchObjectType}>
                  {t("knowledgeNetwork.ruleBranchSubjectLabel")}：
                  {objectTypeName(branch.objectTypeId)}
                </span>
                {branch.onlyOnEnter && <span>{t("knowledgeNetwork.ruleOnlyOnEnter")}</span>}
                <code className={styles.expressionInline}>
                  {ruleConditionToText(branch.condition, { relationName }) || "--"}
                </code>
                <span className={styles.branchAction}>
                  {ruleActionSummary(branch.action, (key, options) => t(key, options), {
                    objectTypeName,
                  })}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
