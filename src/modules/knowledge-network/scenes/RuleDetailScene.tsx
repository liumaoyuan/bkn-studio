/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Descriptions, Empty, Modal, Space, Spin, Table, Tabs, Tag } from "antd";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { TablePaginationBar } from "@/framework/ui/common/TablePaginationBar";
import { KnowledgeNetworkResourceConfigShell } from "@/modules/knowledge-network/components/shared/KnowledgeNetworkResourceConfigShell";
import { ruleConditionToText } from "@/modules/knowledge-network/lib/rule-condition";
import {
  knowledgeNetworkReturnPath,
  knowledgeNetworkReturnState,
} from "@/modules/knowledge-network/lib/knowledge-network-navigation";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import {
  evaluateKnowledgeNetworkRule,
  executeKnowledgeNetworkRule,
  getKnowledgeNetworkRule,
  listKnowledgeNetworkRuleAlerts,
  listKnowledgeNetworkRuleExecutions,
  updateKnowledgeNetworkRuleAlert,
} from "@/modules/knowledge-network/services/rule.service";
import type {
  KnowledgeNetworkRule,
  RuleAlertRecord,
  RuleAlertStatus,
  RuleEvaluateResult,
  RuleExecutionRecord,
  RuleLevel,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleDetailScene.module.css";

const LEVEL_TAG_COLORS: Record<RuleLevel, string> = {
  critical: "red",
  high: "orange",
  low: "blue",
  medium: "gold",
};

const ALERT_STATUS_TAG_COLORS: Record<RuleAlertStatus, string> = {
  confirmed: "success",
  ignored: "default",
  new: "processing",
};

type RuleDetailTab = "overview" | "executions" | "alerts";

export function RuleDetailScene() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { message, modal } = useAppServices();
  const { networkId = "", ruleId = "" } = useParams<{ networkId: string; ruleId: string }>();
  const [rule, setRule] = useState<KnowledgeNetworkRule | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<RuleDetailTab>("overview");
  const [executions, setExecutions] = useState<RuleExecutionRecord[]>([]);
  const [executionsTotal, setExecutionsTotal] = useState(0);
  const [executionsLoading, setExecutionsLoading] = useState(false);
  const [executionsPage, setExecutionsPage] = useState(1);
  const [executionsPageSize, setExecutionsPageSize] = useState(10);
  const [alerts, setAlerts] = useState<RuleAlertRecord[]>([]);
  const [alertsTotal, setAlertsTotal] = useState(0);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [alertsPage, setAlertsPage] = useState(1);
  const [alertsPageSize, setAlertsPageSize] = useState(10);
  const [evaluateOpen, setEvaluateOpen] = useState(false);
  const [evaluateLoading, setEvaluateLoading] = useState(false);
  const [evaluateResult, setEvaluateResult] = useState<RuleEvaluateResult>();
  const [refreshVersion, setRefreshVersion] = useState(0);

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
  }, [networkId, refreshVersion, ruleId]);

  useEffect(() => {
    if (tab !== "executions" || !networkId || !ruleId) {
      return;
    }
    let cancelled = false;
    setExecutionsLoading(true);
    void listKnowledgeNetworkRuleExecutions(networkId, ruleId, {
      page: executionsPage,
      pageSize: executionsPageSize,
    })
      .then((result) => {
        if (!cancelled) {
          setExecutions(result.entries);
          setExecutionsTotal(result.totalCount);
        }
      })
      .catch((nextError) => {
        if (!cancelled) {
          setExecutions([]);
          setExecutionsTotal(0);
          void message.error(extractRequestErrorMessage(nextError));
        }
      })
      .finally(() => {
        if (!cancelled) setExecutionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [executionsPage, executionsPageSize, message, networkId, refreshVersion, ruleId, tab]);

  useEffect(() => {
    if (tab !== "alerts" || !networkId || !ruleId) {
      return;
    }
    let cancelled = false;
    setAlertsLoading(true);
    void listKnowledgeNetworkRuleAlerts(networkId, {
      page: alertsPage,
      pageSize: alertsPageSize,
      ruleId,
    })
      .then((result) => {
        if (!cancelled) {
          setAlerts(result.entries);
          setAlertsTotal(result.totalCount);
        }
      })
      .catch((nextError) => {
        if (!cancelled) {
          setAlerts([]);
          setAlertsTotal(0);
          void message.error(extractRequestErrorMessage(nextError));
        }
      })
      .finally(() => {
        if (!cancelled) setAlertsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [alertsPage, alertsPageSize, message, networkId, refreshVersion, ruleId, tab]);

  const refresh = useCallback(() => setRefreshVersion((current) => current + 1), []);

  const openEvaluate = useCallback(async () => {
    if (!rule) return;
    setEvaluateOpen(true);
    setEvaluateResult(undefined);
    setEvaluateLoading(true);
    try {
      setEvaluateResult(await evaluateKnowledgeNetworkRule(networkId, rule.id));
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
      setEvaluateOpen(false);
    } finally {
      setEvaluateLoading(false);
    }
  }, [message, networkId, rule]);

  const confirmExecute = useCallback(() => {
    if (!rule) return;
    modal.confirm({
      content: rule.name,
      onOk: async () => {
        try {
          const result = await executeKnowledgeNetworkRule(networkId, rule.id);
          void message.success(
            t("knowledgeNetwork.ruleExecuteSuccess", {
              count: result.alertsCreated,
              skipped: result.skipped,
            }),
          );
          refresh();
        } catch (error) {
          void message.error(extractRequestErrorMessage(error));
          throw error;
        }
      },
      title: t("knowledgeNetwork.ruleExecuteAction"),
    });
  }, [message, modal, networkId, refresh, rule, t]);

  const changeAlertStatus = useCallback(
    async (alert: RuleAlertRecord, status: RuleAlertStatus) => {
      try {
        await updateKnowledgeNetworkRuleAlert(networkId, alert.id, status);
        refresh();
      } catch (error) {
        void message.error(extractRequestErrorMessage(error));
      }
    },
    [message, networkId, refresh],
  );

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
              key: "conclusionType",
              label: t("knowledgeNetwork.ruleConclusionTypeLabel"),
              children:
                rule.conclusionType === "enum"
                  ? t("knowledgeNetwork.ruleConclusionEnum")
                  : t("knowledgeNetwork.ruleConclusionAlert"),
            },
            {
              key: "level",
              label: t("knowledgeNetwork.ruleLevelLabel"),
              children: (
                <Tag color={LEVEL_TAG_COLORS[rule.level]}>
                  {t(
                    `knowledgeNetwork.ruleLevel${rule.level[0].toUpperCase()}${rule.level.slice(1)}`,
                  )}
                </Tag>
              ),
            },
            {
              key: "status",
              label: t("knowledgeNetwork.ruleStatusLabel"),
              children: t(
                `knowledgeNetwork.ruleStatus${rule.status[0].toUpperCase()}${rule.status.slice(1)}`,
              ),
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
            {
              key: "tags",
              label: t("common.tag"),
              children:
                rule.tags.length > 0 ? (
                  <div className={styles.tagRow}>
                    {rule.tags.map((tag) => (
                      <Tag key={tag}>{tag}</Tag>
                    ))}
                  </div>
                ) : (
                  "--"
                ),
              span: 2,
            },
          ]}
        />
      </section>
      {rule.conclusionType === "enum" ? (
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
      ) : (
        <>
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
              {t("knowledgeNetwork.ruleStructuredConditionLabel")}
            </h3>
            <pre className={styles.expression}>{ruleConditionToText(rule.condition) || "--"}</pre>
          </section>
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleTitleTemplateLabel")}</h3>
            <pre className={styles.expression}>{rule.titleTemplate || "--"}</pre>
            <h3 className={styles.sectionTitle} style={{ marginTop: 16 }}>
              {t("knowledgeNetwork.ruleMessageTemplateLabel")}
            </h3>
            <pre className={styles.expression}>{rule.messageTemplate || "--"}</pre>
          </section>
        </>
      )}
    </div>
  );

  const executionsPanel = (
    <>
      <Table<RuleExecutionRecord>
        columns={[
          {
            dataIndex: "batchId",
            key: "batchId",
            title: t("knowledgeNetwork.ruleExecutionBatch"),
            ellipsis: true,
            width: 220,
          },
          {
            dataIndex: "instanceId",
            key: "instanceId",
            title: t("knowledgeNetwork.ruleExecutionInstance"),
            ellipsis: true,
          },
          {
            dataIndex: "matched",
            key: "matched",
            title: t("knowledgeNetwork.ruleExecutionMatched"),
            width: 90,
            render: (value: boolean) => (value ? "✓" : "—"),
          },
          {
            key: "result",
            title: t("knowledgeNetwork.ruleResultColumn"),
            render: (_value, record) => record.resultLabel || record.result || "—",
            width: 140,
          },
          {
            key: "branchIndex",
            title: t("knowledgeNetwork.ruleBranchColumn"),
            render: (_value, record) => (record.branchIndex >= 0 ? record.branchIndex + 1 : "—"),
            width: 80,
          },
          {
            dataIndex: "status",
            key: "status",
            title: t("knowledgeNetwork.ruleExecutionStatus"),
            width: 110,
            render: (value: RuleExecutionRecord["status"]) =>
              t(`knowledgeNetwork.ruleExecution${value[0].toUpperCase()}${value.slice(1)}`),
          },
          {
            dataIndex: "evaluationTime",
            key: "evaluationTime",
            title: t("knowledgeNetwork.ruleExecutionEvaluationTime"),
            width: 180,
            render: (value: number) => formatTimestamp(value),
          },
        ]}
        dataSource={executions}
        loading={executionsLoading}
        locale={{
          emptyText: <Empty description={t("knowledgeNetwork.ruleExecutionEmpty")} />,
        }}
        pagination={false}
        rowKey="id"
        size="small"
      />
      {executionsTotal > 0 ? (
        <div className={styles.paginationBar}>
          <TablePaginationBar
            current={executionsPage}
            onChange={(nextPage, nextPageSize) => {
              setExecutionsPage(nextPage);
              setExecutionsPageSize(nextPageSize);
            }}
            pageSize={executionsPageSize}
            showSizeChanger
            showTotal={(total) => t("common.total", { total })}
            total={executionsTotal}
          />
        </div>
      ) : null}
    </>
  );

  const alertsPanel = (
    <>
      <Table<RuleAlertRecord>
        columns={[
          {
            dataIndex: "title",
            key: "title",
            title: t("knowledgeNetwork.ruleAlertTitle"),
            ellipsis: true,
          },
          {
            dataIndex: "instanceDisplay",
            key: "instanceDisplay",
            title: t("knowledgeNetwork.ruleAlertInstance"),
            render: (value: string, record) => value || record.instanceId,
            width: 200,
          },
          {
            dataIndex: "level",
            key: "level",
            title: t("knowledgeNetwork.ruleAlertLevel"),
            width: 100,
            render: (value: RuleLevel) => (
              <Tag color={LEVEL_TAG_COLORS[value]}>
                {t(`knowledgeNetwork.ruleLevel${value[0].toUpperCase()}${value.slice(1)}`)}
              </Tag>
            ),
          },
          {
            dataIndex: "alertTime",
            key: "alertTime",
            title: t("knowledgeNetwork.ruleAlertTime"),
            width: 180,
            render: (value: number) => formatTimestamp(value),
          },
          {
            dataIndex: "status",
            key: "status",
            title: t("knowledgeNetwork.ruleAlertStatus"),
            width: 110,
            render: (value: RuleAlertStatus) => (
              <Tag color={ALERT_STATUS_TAG_COLORS[value]}>
                {t(`knowledgeNetwork.ruleAlertStatus${value[0].toUpperCase()}${value.slice(1)}`)}
              </Tag>
            ),
          },
          {
            key: "actions",
            title: t("common.actions"),
            width: 160,
            render: (_value, record) => (
              <Space size={4}>
                <Button
                  disabled={record.status !== "new"}
                  onClick={() => void changeAlertStatus(record, "confirmed")}
                  size="small"
                  type="link"
                >
                  {t("knowledgeNetwork.ruleAlertConfirm")}
                </Button>
                <Button
                  disabled={record.status !== "new"}
                  onClick={() => void changeAlertStatus(record, "ignored")}
                  size="small"
                  type="link"
                >
                  {t("knowledgeNetwork.ruleAlertIgnore")}
                </Button>
              </Space>
            ),
          },
        ]}
        dataSource={alerts}
        loading={alertsLoading}
        locale={{ emptyText: <Empty description={t("knowledgeNetwork.ruleAlertEmpty")} /> }}
        pagination={false}
        rowKey="id"
        size="small"
      />
      {alertsTotal > 0 ? (
        <div className={styles.paginationBar}>
          <TablePaginationBar
            current={alertsPage}
            onChange={(nextPage, nextPageSize) => {
              setAlertsPage(nextPage);
              setAlertsPageSize(nextPageSize);
            }}
            pageSize={alertsPageSize}
            showSizeChanger
            showTotal={(total) => t("common.total", { total })}
            total={alertsTotal}
          />
        </div>
      ) : null}
    </>
  );

  return (
    <>
      <KnowledgeNetworkResourceConfigShell
        actions={
          <Space>
            <Button disabled={!enabled} onClick={() => void openEvaluate()}>
              {t("knowledgeNetwork.ruleEvaluateAction")}
            </Button>
            <Button disabled={!enabled} onClick={confirmExecute} type="primary">
              {t("knowledgeNetwork.ruleExecuteAction")}
            </Button>
            <Button
              onClick={() =>
                void navigate(`${listPath}/${rule.id}/edit`, {
                  state: knowledgeNetworkReturnState(returnPath),
                })
              }
            >
              {t("common.edit")}
            </Button>
          </Space>
        }
        onBack={() => {
          void navigate(returnPath);
        }}
        subtitle={rule.id}
        title={rule.name}
      >
        <Tabs
          activeKey={tab}
          items={[
            {
              children: overviewPanel,
              key: "overview",
              label: t("knowledgeNetwork.ruleTabsOverview"),
            },
            {
              children: executionsPanel,
              key: "executions",
              label: t("knowledgeNetwork.ruleTabsExecutions"),
            },
            {
              children: alertsPanel,
              key: "alerts",
              label: t("knowledgeNetwork.ruleTabsAlerts"),
            },
          ]}
          onChange={(nextTab) => setTab(nextTab as RuleDetailTab)}
        />
      </KnowledgeNetworkResourceConfigShell>

      <Modal
        footer={<Button onClick={() => setEvaluateOpen(false)}>{t("common.cancel")}</Button>}
        onCancel={() => setEvaluateOpen(false)}
        open={evaluateOpen}
        title={t("knowledgeNetwork.ruleEvaluateTitle")}
        width={720}
      >
        {evaluateLoading || !evaluateResult ? (
          <Spin />
        ) : (
          <>
            <div className={styles.evaluateSummary}>
              <div className={styles.evaluateSummaryItem}>
                <span className={styles.evaluateSummaryLabel}>
                  {t("knowledgeNetwork.ruleEvaluateScanned")}
                </span>
                <span className={styles.evaluateSummaryValue}>{evaluateResult.scanned}</span>
              </div>
              <div className={styles.evaluateSummaryItem}>
                <span className={styles.evaluateSummaryLabel}>
                  {t("knowledgeNetwork.ruleEvaluateMatched")}
                </span>
                <span className={styles.evaluateSummaryValue}>{evaluateResult.matched}</span>
              </div>
            </div>
            {evaluateResult.trace.length === 0 ? (
              <Empty description={t("knowledgeNetwork.ruleEvaluateEmpty")} />
            ) : (
              <Table
                columns={[
                  {
                    dataIndex: "instanceDisplay",
                    key: "instanceDisplay",
                    title: t("knowledgeNetwork.ruleAlertInstance"),
                    render: (value: string, record) => value || record.instanceId,
                  },
                  {
                    dataIndex: "matched",
                    key: "matched",
                    title: t("knowledgeNetwork.ruleExecutionMatched"),
                    width: 80,
                    render: (value: boolean) => (value ? "✓" : "—"),
                  },
                  {
                    dataIndex: "result",
                    key: "result",
                    title: t("knowledgeNetwork.ruleResultColumn"),
                    render: (value: string) => value || "—",
                    width: 120,
                  },
                  {
                    dataIndex: "branchIndex",
                    key: "branchIndex",
                    title: t("knowledgeNetwork.ruleBranchColumn"),
                    render: (value: number) => (value >= 0 ? value + 1 : "—"),
                    width: 80,
                  },
                ]}
                dataSource={evaluateResult.trace}
                pagination={{ pageSize: 10 }}
                rowKey="instanceId"
                size="small"
              />
            )}
          </>
        )}
      </Modal>
    </>
  );
}
