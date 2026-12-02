/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { PlusOutlined, ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import { Button, Empty, Input, Modal, Segmented, Select, Space, Spin, Table, Tag } from "antd";
import type { TableProps } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { useDebouncedValue } from "@/framework/hooks/use-debounced-value";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { TablePaginationBar } from "@/framework/ui/common/TablePaginationBar";
import { ObjectTypeRemoteFilter } from "@/modules/knowledge-network/components/shared/ObjectTypeRemoteFilter";
import listStyles from "@/modules/knowledge-network/components/shared/ResourceListPanel.module.css";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import { getKnowledgeNetworkObjectType } from "@/modules/knowledge-network/services/object-type.service";
import {
  deleteKnowledgeNetworkRules,
  evaluateKnowledgeNetworkRule,
  executeKnowledgeNetworkRule,
  listKnowledgeNetworkRuleAlerts,
  listKnowledgeNetworkRules,
  updateKnowledgeNetworkRuleAlert,
} from "@/modules/knowledge-network/services/rule.service";
import type {
  KnowledgeNetworkRule,
  RuleAlertRecord,
  RuleAlertStatus,
  RuleCategory,
  RuleEvaluateResult,
  RuleLevel,
  RuleStatus,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleListPanel.module.css";

type RuleListPanelProps = {
  networkId: string;
};

const LEVEL_TAG_COLORS: Record<RuleLevel, string> = {
  critical: "red",
  high: "orange",
  low: "blue",
  medium: "gold",
};

const STATUS_TAG_COLORS: Record<RuleStatus, string> = {
  disabled: "default",
  draft: "default",
  enabled: "success",
};

const ALERT_STATUS_TAG_COLORS: Record<RuleAlertStatus, string> = {
  confirmed: "success",
  ignored: "default",
  new: "processing",
};

export function RuleListPanel({ networkId }: RuleListPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { message, modal } = useAppServices();
  const [tab, setTab] = useState<"rules" | "alerts">("rules");
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebouncedValue(keyword.trim(), 250);
  const [statusFilter, setStatusFilter] = useState<RuleStatus>();
  const [categoryFilter, setCategoryFilter] = useState<RuleCategory>();
  const [objectTypeFilter, setObjectTypeFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState<RuleLevel>();
  const [alertStatusFilter, setAlertStatusFilter] = useState<RuleAlertStatus>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [rules, setRules] = useState<KnowledgeNetworkRule[]>([]);
  const [rulesTotal, setRulesTotal] = useState(0);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [alerts, setAlerts] = useState<RuleAlertRecord[]>([]);
  const [alertsTotal, setAlertsTotal] = useState(0);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [objectTypeNames, setObjectTypeNames] = useState<Record<string, string>>({});
  const [evaluateTarget, setEvaluateTarget] = useState<KnowledgeNetworkRule>();
  const [evaluateLoading, setEvaluateLoading] = useState(false);
  const [evaluateResult, setEvaluateResult] = useState<RuleEvaluateResult>();
  const objectTypeNameRequests = useRef(new Set<string>());
  const listPath = `/knowledge-network/workspace/${networkId}/rules`;

  const refresh = useCallback(() => setRefreshVersion((current) => current + 1), []);

  useEffect(() => {
    let cancelled = false;
    setRulesLoading(true);
    void listKnowledgeNetworkRules(networkId, {
      category: categoryFilter,
      keyword: debouncedKeyword,
      objectTypeId: objectTypeFilter === "all" ? undefined : objectTypeFilter,
      page,
      pageSize,
      status: statusFilter,
    })
      .then((result) => {
        if (cancelled) return;
        setRules(result.entries);
        setRulesTotal(result.totalCount);
      })
      .catch((error) => {
        if (cancelled) return;
        setRules([]);
        setRulesTotal(0);
        void message.error(extractRequestErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setRulesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    categoryFilter,
    debouncedKeyword,
    message,
    networkId,
    objectTypeFilter,
    page,
    pageSize,
    refreshVersion,
    statusFilter,
  ]);

  useEffect(() => {
    if (tab !== "alerts") {
      return;
    }
    let cancelled = false;
    setAlertsLoading(true);
    void listKnowledgeNetworkRuleAlerts(networkId, {
      level: levelFilter,
      page,
      pageSize,
      status: alertStatusFilter,
    })
      .then((result) => {
        if (cancelled) return;
        setAlerts(result.entries);
        setAlertsTotal(result.totalCount);
      })
      .catch((error) => {
        if (cancelled) return;
        setAlerts([]);
        setAlertsTotal(0);
        void message.error(extractRequestErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setAlertsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [alertStatusFilter, levelFilter, message, networkId, page, pageSize, refreshVersion, tab]);

  useEffect(() => {
    const missing = [...new Set(rules.map((rule) => rule.objectTypeId))].filter(
      (id) => id && !objectTypeNames[id] && !objectTypeNameRequests.current.has(id),
    );
    if (missing.length === 0) {
      return;
    }
    let cancelled = false;
    for (const id of missing) {
      objectTypeNameRequests.current.add(id);
      void getKnowledgeNetworkObjectType(networkId, id)
        .then((item) => {
          if (!cancelled && item) {
            setObjectTypeNames((current) => ({ ...current, [id]: item.name }));
          }
        })
        .catch(() => undefined)
        .finally(() => objectTypeNameRequests.current.delete(id));
    }
    return () => {
      cancelled = true;
    };
  }, [networkId, objectTypeNames, rules]);

  const openEvaluate = useCallback(
    async (rule: KnowledgeNetworkRule) => {
      setEvaluateTarget(rule);
      setEvaluateResult(undefined);
      setEvaluateLoading(true);
      try {
        setEvaluateResult(await evaluateKnowledgeNetworkRule(networkId, rule.id));
      } catch (error) {
        void message.error(extractRequestErrorMessage(error));
        setEvaluateTarget(undefined);
      } finally {
        setEvaluateLoading(false);
      }
    },
    [message, networkId],
  );

  const confirmExecute = useCallback(
    (rule: KnowledgeNetworkRule) => {
      modal.confirm({
        content: t("knowledgeNetwork.ruleExecuteAction") + ": " + rule.name,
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
    },
    [message, modal, networkId, refresh, t],
  );

  const confirmDelete = useCallback(
    (rule: KnowledgeNetworkRule) => {
      modal.confirm({
        content: t("knowledgeNetwork.ruleDeleteConfirmDescription", { name: rule.name }),
        okButtonProps: { danger: true },
        onOk: async () => {
          await deleteKnowledgeNetworkRules(networkId, [rule.id]);
          void message.success(t("common.success"));
          refresh();
        },
        title: t("knowledgeNetwork.ruleDeleteConfirmTitle"),
      });
    },
    [message, modal, networkId, refresh, t],
  );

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

  const ruleColumns: TableProps<KnowledgeNetworkRule>["columns"] = useMemo(
    () => [
      {
        dataIndex: "name",
        key: "name",
        title: t("knowledgeNetwork.ruleNameLabel"),
        width: 240,
        render: (value: string, record) => (
          <Button
            className={styles.nameCell}
            onClick={() =>
              void navigate(`${listPath}/${record.id}/detail`, {
                state: { knowledgeNetworkReturnTo: listPath },
              })
            }
            type="link"
          >
            {value || record.id}
          </Button>
        ),
      },
      {
        dataIndex: "objectTypeId",
        key: "objectTypeId",
        title: t("knowledgeNetwork.ruleObjectTypeLabel"),
        width: 180,
        render: (value: string) => objectTypeNames[value] ?? value ?? "--",
      },
      {
        dataIndex: "ruleCategory",
        key: "ruleCategory",
        title: t("knowledgeNetwork.ruleCategoryLabel"),
        width: 110,
        render: (value: RuleCategory) =>
          t(`knowledgeNetwork.ruleCategory${value[0].toUpperCase()}${value.slice(1)}`),
      },
      {
        dataIndex: "level",
        key: "level",
        title: t("knowledgeNetwork.ruleLevelLabel"),
        width: 100,
        render: (value: RuleLevel) => (
          <Tag color={LEVEL_TAG_COLORS[value]}>
            {t(`knowledgeNetwork.ruleLevel${value[0].toUpperCase()}${value.slice(1)}`)}
          </Tag>
        ),
      },
      {
        dataIndex: "status",
        key: "status",
        title: t("knowledgeNetwork.ruleStatusLabel"),
        width: 100,
        render: (value: RuleStatus) => (
          <Tag color={STATUS_TAG_COLORS[value]}>
            {t(`knowledgeNetwork.ruleStatus${value[0].toUpperCase()}${value.slice(1)}`)}
          </Tag>
        ),
      },
      {
        dataIndex: "ruleVersion",
        key: "ruleVersion",
        title: t("knowledgeNetwork.ruleVersionLabel"),
        width: 80,
        render: (value: number) => `v${value}`,
      },
      {
        dataIndex: "updateTime",
        key: "updateTime",
        title: t("knowledgeNetwork.ruleUpdateTimeLabel"),
        width: 180,
        render: (value: number) => formatTimestamp(value),
      },
      {
        key: "actions",
        title: t("common.actions"),
        width: 260,
        fixed: "right",
        render: (_value, record) => (
          <Space size={4}>
            <Button
              disabled={record.status !== "enabled"}
              onClick={() => void openEvaluate(record)}
              size="small"
              type="link"
            >
              {t("knowledgeNetwork.ruleEvaluateAction")}
            </Button>
            <Button
              disabled={record.status !== "enabled"}
              onClick={() => confirmExecute(record)}
              size="small"
              type="link"
            >
              {t("knowledgeNetwork.ruleExecuteAction")}
            </Button>
            <Button
              onClick={() =>
                void navigate(`${listPath}/${record.id}/edit`, {
                  state: { knowledgeNetworkReturnTo: listPath },
                })
              }
              size="small"
              type="link"
            >
              {t("knowledgeNetwork.ruleEditAction")}
            </Button>
            <Button danger onClick={() => confirmDelete(record)} size="small" type="link">
              {t("knowledgeNetwork.ruleDeleteAction")}
            </Button>
          </Space>
        ),
      },
    ],
    [confirmDelete, confirmExecute, listPath, navigate, objectTypeNames, openEvaluate, t],
  );

  const alertColumns: TableProps<RuleAlertRecord>["columns"] = useMemo(
    () => [
      {
        dataIndex: "title",
        key: "title",
        title: t("knowledgeNetwork.ruleAlertTitle"),
        ellipsis: true,
        width: 260,
      },
      {
        dataIndex: "instanceDisplay",
        key: "instanceDisplay",
        title: t("knowledgeNetwork.ruleAlertInstance"),
        width: 180,
        render: (value: string, record) => value || record.instanceId,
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
        width: 180,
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
    ],
    [changeAlertStatus, t],
  );

  const resetPage = () => setPage(1);
  const currentTotal = tab === "rules" ? rulesTotal : alertsTotal;

  return (
    <section className={`${styles.page} ${listStyles.page}`}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarSide}>
          <Segmented
            onChange={(value) => {
              setTab(value as "rules" | "alerts");
              resetPage();
            }}
            options={[
              { label: t("knowledgeNetwork.ruleSectionRules"), value: "rules" },
              { label: t("knowledgeNetwork.ruleSectionAlerts"), value: "alerts" },
            ]}
            value={tab}
          />
          {tab === "rules" ? (
            <AppButton
              className={listStyles.toolbarButton}
              icon={<PlusOutlined />}
              onClick={() =>
                void navigate(`${listPath}/create`, {
                  state: { knowledgeNetworkReturnTo: listPath },
                })
              }
              type="primary"
            >
              {t("knowledgeNetwork.ruleCreateAction")}
            </AppButton>
          ) : null}
        </div>
        <div className={styles.toolbarSide}>
          {tab === "rules" ? (
            <>
              <Input
                allowClear
                className={listStyles.searchInput}
                onChange={(event) => {
                  setKeyword(event.target.value);
                  resetPage();
                }}
                placeholder={t("knowledgeNetwork.ruleSearchPlaceholder")}
                prefix={<SearchOutlined className={listStyles.searchIcon} />}
                value={keyword}
              />
              <ObjectTypeRemoteFilter
                label={t("knowledgeNetwork.ruleObjectTypeLabel")}
                networkId={networkId}
                onChange={(value) => {
                  setObjectTypeFilter(value);
                  resetPage();
                }}
                value={objectTypeFilter}
              />
              <Select
                allowClear
                className={listStyles.filterSelect}
                onChange={(value) => {
                  setStatusFilter(value);
                  resetPage();
                }}
                options={(["draft", "enabled", "disabled"] as RuleStatus[]).map((value) => ({
                  label: t(`knowledgeNetwork.ruleStatus${value[0].toUpperCase()}${value.slice(1)}`),
                  value,
                }))}
                placeholder={t("knowledgeNetwork.ruleAllStatus")}
                value={statusFilter}
              />
              <Select
                allowClear
                className={listStyles.filterSelect}
                onChange={(value) => {
                  setCategoryFilter(value);
                  resetPage();
                }}
                options={(["quality", "compliance", "risk"] as RuleCategory[]).map((value) => ({
                  label: t(
                    `knowledgeNetwork.ruleCategory${value[0].toUpperCase()}${value.slice(1)}`,
                  ),
                  value,
                }))}
                placeholder={t("knowledgeNetwork.ruleAllCategories")}
                value={categoryFilter}
              />
            </>
          ) : (
            <>
              <Select
                allowClear
                className={listStyles.filterSelect}
                onChange={(value) => {
                  setLevelFilter(value);
                  resetPage();
                }}
                options={(["low", "medium", "high", "critical"] as RuleLevel[]).map((value) => ({
                  label: t(`knowledgeNetwork.ruleLevel${value[0].toUpperCase()}${value.slice(1)}`),
                  value,
                }))}
                placeholder={t("knowledgeNetwork.ruleAllLevels")}
                value={levelFilter}
              />
              <Select
                allowClear
                className={listStyles.filterSelect}
                onChange={(value) => {
                  setAlertStatusFilter(value);
                  resetPage();
                }}
                options={(["new", "confirmed", "ignored"] as RuleAlertStatus[]).map((value) => ({
                  label: t(
                    `knowledgeNetwork.ruleAlertStatus${value[0].toUpperCase()}${value.slice(1)}`,
                  ),
                  value,
                }))}
                placeholder={t("knowledgeNetwork.ruleAllStatus")}
                value={alertStatusFilter}
              />
            </>
          )}
          <button
            aria-label={t("common.refresh")}
            className={listStyles.iconButton}
            onClick={refresh}
            type="button"
          >
            <ReloadOutlined />
          </button>
        </div>
      </div>

      <div className={`${styles.tableCard} ${listStyles.tableCard}`}>
        {tab === "rules" ? (
          <Table<KnowledgeNetworkRule>
            columns={ruleColumns}
            dataSource={rules}
            loading={rulesLoading}
            locale={{
              emptyText: <Empty description={t("knowledgeNetwork.ruleListEmpty")} />,
            }}
            pagination={false}
            rowKey="id"
            scroll={{ x: 1180 }}
            size="small"
          />
        ) : (
          <Table<RuleAlertRecord>
            columns={alertColumns}
            dataSource={alerts}
            loading={alertsLoading}
            locale={{ emptyText: <Empty description={t("knowledgeNetwork.ruleAlertEmpty")} /> }}
            pagination={false}
            rowKey="id"
            scroll={{ x: 1050 }}
            size="small"
          />
        )}
        {currentTotal > 0 ? (
          <div className={listStyles.paginationBar}>
            <TablePaginationBar
              current={page}
              onChange={(nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              }}
              pageSize={pageSize}
              showSizeChanger
              showTotal={(total) => t("common.total", { total })}
              total={currentTotal}
            />
          </div>
        ) : null}
      </div>

      <Modal
        destroyOnHidden
        footer={<Button onClick={() => setEvaluateTarget(undefined)}>{t("common.cancel")}</Button>}
        onCancel={() => setEvaluateTarget(undefined)}
        open={Boolean(evaluateTarget)}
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
                    render: (value: boolean) => (value ? "✓" : "—"),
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
    </section>
  );
}
