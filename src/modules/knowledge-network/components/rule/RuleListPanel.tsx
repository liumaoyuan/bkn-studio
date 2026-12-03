/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import { Button, Empty, Input, Modal, Space, Spin, Table } from "antd";
import type { TableProps } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { useDebouncedValue } from "@/framework/hooks/use-debounced-value";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { TablePaginationBar } from "@/framework/ui/common/TablePaginationBar";
import { ObjectTypeRemoteFilter } from "@/modules/knowledge-network/components/shared/ObjectTypeRemoteFilter";
import listStyles from "@/modules/knowledge-network/components/shared/ResourceListPanel.module.css";
import { getKnowledgeNetworkObjectType } from "@/modules/knowledge-network/services/object-type.service";
import {
  deleteKnowledgeNetworkRules,
  evaluateKnowledgeNetworkRule,
  executeKnowledgeNetworkRule,
  listKnowledgeNetworkRules,
} from "@/modules/knowledge-network/services/rule.service";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import type {
  KnowledgeNetworkRule,
  RuleEvaluateResult,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleListPanel.module.css";

type RuleListPanelProps = {
  networkId: string;
};

export function RuleListPanel({ networkId }: RuleListPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { message, modal } = useAppServices();
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebouncedValue(keyword.trim(), 250);
  const [objectTypeFilter, setObjectTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [rules, setRules] = useState<KnowledgeNetworkRule[]>([]);
  const [rulesTotal, setRulesTotal] = useState(0);
  const [rulesLoading, setRulesLoading] = useState(false);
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
      keyword: debouncedKeyword,
      objectTypeId: objectTypeFilter === "all" ? undefined : objectTypeFilter,
      page,
      pageSize,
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
  }, [debouncedKeyword, message, networkId, objectTypeFilter, page, pageSize, refreshVersion]);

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
        content: rule.name,
        onOk: async () => {
          try {
            await executeKnowledgeNetworkRule(networkId, rule.id);
            void message.success(t("common.success"));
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

  const ruleColumns: TableProps<KnowledgeNetworkRule>["columns"] = useMemo(
    () => [
      {
        dataIndex: "name",
        key: "name",
        title: t("knowledgeNetwork.ruleNameLabel"),
        width: 260,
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
        dataIndex: "ruleVersion",
        key: "ruleVersion",
        title: t("knowledgeNetwork.ruleVersionLabel"),
        width: 90,
        render: (value: number) => `v${value}`,
      },
      {
        dataIndex: "updateTime",
        key: "updateTime",
        title: t("knowledgeNetwork.ruleUpdateTimeLabel"),
        width: 190,
        render: (value: number) => formatTimestamp(value),
      },
      {
        key: "actions",
        title: t("common.actions"),
        width: 240,
        fixed: "right",
        render: (_value, record) => (
          <Space size={4}>
            <Button onClick={() => void openEvaluate(record)} size="small" type="link">
              {t("knowledgeNetwork.ruleEvaluateAction")}
            </Button>
            <Button onClick={() => confirmExecute(record)} size="small" type="link">
              {t("knowledgeNetwork.ruleExecuteAction")}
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

  return (
    <section className={`${styles.page} ${listStyles.page}`}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarSide}>
          <Input
            allowClear
            className={listStyles.searchInput}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPage(1);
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
              setPage(1);
            }}
            value={objectTypeFilter}
          />
        </div>
        <div className={styles.toolbarSide}>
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
        <Table<KnowledgeNetworkRule>
          columns={ruleColumns}
          dataSource={rules}
          loading={rulesLoading}
          locale={{ emptyText: <Empty description={t("knowledgeNetwork.ruleListEmpty")} /> }}
          pagination={false}
          rowKey="id"
          scroll={{ x: 960 }}
          size="small"
        />
        {rulesTotal > 0 ? (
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
              total={rulesTotal}
            />
          </div>
        ) : null}
      </div>

      <Modal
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
                    title: t("knowledgeNetwork.ruleExecutionInstance"),
                    render: (value: string, record) => value || record.instanceId,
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
    </section>
  );
}
