/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Space, Spin, Tabs } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { RuleOverviewPanel } from "@/modules/knowledge-network/components/rule/RuleOverviewPanel";
import { RuleRunLogsPanel } from "@/modules/knowledge-network/components/rule/RuleRunLogsPanel";
import type { RuleRunMode } from "@/modules/knowledge-network/components/rule/RuleRunModal";
import { RuleRunModal } from "@/modules/knowledge-network/components/rule/RuleRunModal";
import { KnowledgeNetworkResourceConfigShell } from "@/modules/knowledge-network/components/shared/KnowledgeNetworkResourceConfigShell";
import { knowledgeNetworkReturnPath } from "@/modules/knowledge-network/lib/knowledge-network-navigation";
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
        <div className={styles.panel}>
          <Tabs
            items={[
              {
                children: <RuleOverviewPanel networkId={networkId} rule={rule} />,
                key: "overview",
                label: t("knowledgeNetwork.ruleDetailTabOverview"),
              },
              {
                children: <RuleRunLogsPanel networkId={networkId} ruleId={rule.id} />,
                key: "runLogs",
                label: t("knowledgeNetwork.ruleRunLogsTab"),
              },
            ]}
          />
        </div>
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
