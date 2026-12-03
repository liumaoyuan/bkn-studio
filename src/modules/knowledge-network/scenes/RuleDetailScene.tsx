/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Descriptions, Space, Spin, Tag } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { KnowledgeNetworkResourceConfigShell } from "@/modules/knowledge-network/components/shared/KnowledgeNetworkResourceConfigShell";
import { RuleTestModal } from "@/modules/knowledge-network/components/rule/RuleTestModal";
import { ruleConditionToText } from "@/modules/knowledge-network/lib/rule-condition";
import { knowledgeNetworkReturnPath } from "@/modules/knowledge-network/lib/knowledge-network-navigation";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import { getKnowledgeNetworkRule } from "@/modules/knowledge-network/services/rule.service";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";

import styles from "./RuleDetailScene.module.css";

export function RuleDetailScene() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { networkId = "", ruleId = "" } = useParams<{ networkId: string; ruleId: string }>();
  const [rule, setRule] = useState<KnowledgeNetworkRule | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [testOpen, setTestOpen] = useState(false);

  const listPath = `/knowledge-network/workspace/${networkId}/rules`;
  const returnPath = knowledgeNetworkReturnPath(networkId, location.state, listPath);

  useEffect(() => {
    if (!networkId || !ruleId) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void getKnowledgeNetworkRule(networkId, ruleId)
      .then((result) => {
        if (!cancelled) {
          setRule(result);
        }
      })
      .catch((nextError) => {
        if (!cancelled) {
          setError(extractRequestErrorMessage(nextError));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, ruleId]);

  if (loading) {
    return (
      <div className={styles.loadingState}>
        <Spin />
      </div>
    );
  }

  if (error || !rule) {
    return <Alert message={error ?? t("common.notFound")} showIcon type="error" />;
  }

  const enabled = rule.status === "enabled";
  const overviewPanel = (
    <div className={styles.panel}>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleTabsOverview")}</h3>
        <Descriptions
          column={2}
          items={[
            { key: "id", label: t("common.id"), children: rule.id },
            {
              key: "objectType",
              label: t("knowledgeNetwork.ruleObjectTypeLabel"),
              children: rule.objectTypeId || "--",
            },
            {
              key: "version",
              label: t("knowledgeNetwork.ruleVersionLabel"),
              children: `v${rule.ruleVersion}`,
            },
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
            {
              key: "triggerCondition",
              label: t("knowledgeNetwork.ruleTriggerConditionLabel"),
              children: rule.triggerCondition || "--",
              span: 2,
            },
          ]}
        />
      </section>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleEnumConclusionLabel")}</h3>
        <Descriptions
          column={1}
          items={[
            {
              key: "options",
              label: t("knowledgeNetwork.ruleEnumOptionsLabel"),
              children: (
                <div className={styles.tagRow}>
                  {rule.enumOptions.map((option) => (
                    <Tag key={option.value}>{option.label || option.value}</Tag>
                  ))}
                </div>
              ),
            },
            {
              key: "default",
              label: t("knowledgeNetwork.ruleEnumDefaultLabel"),
              children: rule.defaultResult || "--",
            },
            {
              key: "branches",
              label: t("knowledgeNetwork.ruleEnumBranchesLabel"),
              children: (
                <div className={styles.branchList}>
                  {rule.branches.map((branch, index) => (
                    <div className={styles.branchItem} key={index}>
                      <span className={styles.branchIndex}>{index + 1}</span>
                      <code className={styles.expressionInline}>
                        {ruleConditionToText(branch.condition) || "--"}
                      </code>
                      <Tag>{branch.result}</Tag>
                    </div>
                  ))}
                </div>
              ),
            },
          ]}
        />
      </section>
    </div>
  );

  return (
    <>
      <KnowledgeNetworkResourceConfigShell
        actions={
          <Space>
            <Button disabled={!enabled} onClick={() => setTestOpen(true)} type="primary">
              {t("knowledgeNetwork.ruleTestAction")}
            </Button>
          </Space>
        }
        onBack={() => {
          void navigate(returnPath);
        }}
        subtitle={rule.id}
        title={rule.name}
      >
        {overviewPanel}
      </KnowledgeNetworkResourceConfigShell>

      {testOpen ? (
        <RuleTestModal networkId={networkId} onClose={() => setTestOpen(false)} open rule={rule} />
      ) : null}
    </>
  );
}
