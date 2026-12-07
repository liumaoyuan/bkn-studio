/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Descriptions, Space, Spin } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { KnowledgeNetworkResourceConfigShell } from "@/modules/knowledge-network/components/shared/KnowledgeNetworkResourceConfigShell";
import type { RuleRunMode } from "@/modules/knowledge-network/components/rule/RuleRunModal";
import { RuleRunModal } from "@/modules/knowledge-network/components/rule/RuleRunModal";
import { ruleActionSummary, ruleBranchSubjects } from "@/modules/knowledge-network/lib/rule-action";
import {
  collectRuleConditionObjectTypeIds,
  ruleConditionToText,
} from "@/modules/knowledge-network/lib/rule-condition";
import { knowledgeNetworkReturnPath } from "@/modules/knowledge-network/lib/knowledge-network-navigation";
import { getKnowledgeNetworkObjectType } from "@/modules/knowledge-network/services/object-type.service";
import { listKnowledgeNetworkRelationTypes } from "@/modules/knowledge-network/services/relation-type.service";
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
  const [objectTypeNames, setObjectTypeNames] = useState<Record<string, string>>({});
  const [relationNames, setRelationNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runMode, setRunMode] = useState<RuleRunMode | null>(null);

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

  useEffect(() => {
    if (!rule) {
      return;
    }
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
    if (!networkId || !rule) {
      return;
    }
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
  }, [networkId, rule]);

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
  const objectTypeName = (objectTypeId: string) => objectTypeNames[objectTypeId] || objectTypeId;
  const relationName = (relationTypeId: string) => relationNames[relationTypeId] || relationTypeId;
  const overviewPanel = (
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

  return (
    <>
      <KnowledgeNetworkResourceConfigShell
        actions={
          <Space>
            <Button disabled={!enabled} onClick={() => setRunMode("trial")}>
              {t("knowledgeNetwork.ruleRunTrialAction")}
            </Button>
            <Button danger disabled={!enabled} onClick={() => setRunMode("execute")} type="primary">
              {t("knowledgeNetwork.ruleRunExecuteAction")}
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

      {runMode ? (
        <RuleRunModal
          mode={runMode}
          networkId={networkId}
          onClose={() => setRunMode(null)}
          open
          rule={rule}
        />
      ) : null}
    </>
  );
}
