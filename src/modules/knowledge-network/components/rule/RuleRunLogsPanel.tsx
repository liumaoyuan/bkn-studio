/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ReloadOutlined } from "@ant-design/icons";
import { Alert, Descriptions, Empty, Select, Table, Tag, Tooltip, Typography } from "antd";
import type { TableProps } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { TablePaginationBar } from "@/framework/ui/common/TablePaginationBar";
import { RULE_ACTION_KIND_LABEL_KEY } from "@/modules/knowledge-network/components/rule/RuleActionPreview";
import listStyles from "@/modules/knowledge-network/components/shared/ResourceListPanel.module.css";
import { listKnowledgeNetworkRuleRunLogs } from "@/modules/knowledge-network/services/rule.service";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import type { RuleRunLog, RuleRunLogStatus } from "@/modules/knowledge-network/types/rule";

const STATUS_ORDER: RuleRunLogStatus[] = [
  "running",
  "unmatched",
  "succeeded",
  "partial",
  "failed",
  "skipped",
  "accepted",
  "error",
];

const STATUS_COLOR: Record<RuleRunLogStatus, string> = {
  accepted: "processing",
  error: "error",
  failed: "error",
  partial: "warning",
  running: "processing",
  skipped: "default",
  succeeded: "success",
  unmatched: "default",
};

const STATUS_LABEL_KEY: Record<RuleRunLogStatus, string> = {
  accepted: "ruleRunLogStatusAccepted",
  error: "ruleRunLogStatusError",
  failed: "ruleRunLogStatusFailed",
  partial: "ruleRunLogStatusPartial",
  running: "ruleRunLogStatusRunning",
  skipped: "ruleRunLogStatusSkipped",
  succeeded: "ruleRunLogStatusSucceeded",
  unmatched: "ruleRunLogStatusUnmatched",
};

const preStyle = { margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-all" } as const;

function StatusTag({ status }: { status: RuleRunLogStatus }) {
  const { t } = useTranslation();
  return (
    <Tag color={STATUS_COLOR[status]}>{t(`knowledgeNetwork.${STATUS_LABEL_KEY[status]}`)}</Tag>
  );
}

function RunLogDetail({ log }: { log: RuleRunLog }) {
  const { t } = useTranslation();
  const resultJson = log.result === undefined ? "" : JSON.stringify(log.result, null, 2);
  return (
    <Descriptions
      column={1}
      items={[
        {
          key: "triggerId",
          label: t("knowledgeNetwork.ruleRunLogDetailTriggerId"),
          children: log.triggerId || "--",
        },
        {
          key: "objectType",
          label: t("knowledgeNetwork.ruleRunLogDetailObjectType"),
          children: log.objectTypeId || "--",
        },
        {
          key: "branch",
          label: t("knowledgeNetwork.ruleRunLogDetailBranch"),
          children: log.branchIndex >= 0 ? String(log.branchIndex + 1) : "--",
        },
        {
          key: "account",
          label: t("knowledgeNetwork.ruleRunLogDetailAccount"),
          children: log.accountId || "--",
        },
        {
          key: "error",
          label: t("knowledgeNetwork.ruleRunLogDetailError"),
          children: log.error ? (
            <Typography.Text type="danger">
              <pre style={preStyle}>{log.error}</pre>
            </Typography.Text>
          ) : (
            "--"
          ),
        },
        {
          key: "result",
          label: t("knowledgeNetwork.ruleRunLogDetailResult"),
          children: resultJson ? (
            <pre style={preStyle}>{resultJson}</pre>
          ) : (
            <Typography.Text type="secondary">
              {t("knowledgeNetwork.ruleRunLogDetailResultEmpty")}
            </Typography.Text>
          ),
        },
      ]}
    />
  );
}

type RuleRunLogsPanelProps = {
  networkId: string;
  ruleId: string;
};

/**
 * Shows the runs that instance writes triggered automatically. Unlike a trial or manual execution,
 * these runs happen in the background, so this panel is the only place to see their outcome.
 */
export function RuleRunLogsPanel({ networkId, ruleId }: RuleRunLogsPanelProps) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<RuleRunLogStatus | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [logs, setLogs] = useState<RuleRunLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const refresh = useCallback(() => setRefreshVersion((current) => current + 1), []);

  useEffect(() => {
    if (!networkId || !ruleId) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    void listKnowledgeNetworkRuleRunLogs(
      networkId,
      ruleId,
      { page, pageSize, status },
      { skipErrorToast: true },
    )
      .then((result) => {
        if (cancelled) return;
        setLogs(result.entries);
        setTotal(result.totalCount);
        setError(null);
      })
      .catch((nextError) => {
        if (cancelled) return;
        setLogs([]);
        setTotal(0);
        setError(extractRequestErrorMessage(nextError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, page, pageSize, refreshVersion, ruleId, status]);

  const columns: TableProps<RuleRunLog>["columns"] = useMemo(
    () => [
      {
        dataIndex: "createTime",
        key: "createTime",
        title: t("knowledgeNetwork.ruleRunLogsColumnTime"),
        width: 190,
        render: (value: number) => formatTimestamp(value),
      },
      {
        dataIndex: "triggerEvent",
        key: "triggerEvent",
        title: t("knowledgeNetwork.ruleRunLogsColumnTrigger"),
        width: 110,
        render: (value: RuleRunLog["triggerEvent"]) => (
          <Tag color={value === "delete" ? "red" : value === "create" ? "blue" : "purple"}>
            {value === "delete"
              ? t("knowledgeNetwork.ruleRunLogTriggerDelete")
              : value === "create"
              ? t("knowledgeNetwork.ruleRunLogTriggerCreate")
              : t("knowledgeNetwork.ruleRunLogTriggerUpdate")}
          </Tag>
        ),
      },
      {
        key: "instance",
        title: t("knowledgeNetwork.ruleRunLogsColumnInstance"),
        width: 200,
        render: (_value, record) => (
          <span title={record.instanceDisplay || record.instanceId}>
            {record.instanceDisplay || record.instanceId || "--"}
          </span>
        ),
      },
      {
        dataIndex: "status",
        key: "status",
        title: t("knowledgeNetwork.ruleRunLogsColumnStatus"),
        width: 120,
        render: (value: RuleRunLogStatus) => <StatusTag status={value} />,
      },
      {
        dataIndex: "actionKind",
        key: "actionKind",
        title: t("knowledgeNetwork.ruleRunLogsColumnAction"),
        width: 140,
        render: (value: RuleRunLog["actionKind"]) =>
          value ? t(`knowledgeNetwork.${RULE_ACTION_KIND_LABEL_KEY[value]}`) : "--",
      },
      {
        dataIndex: "error",
        key: "error",
        title: t("knowledgeNetwork.ruleRunLogsColumnError"),
        ellipsis: true,
        render: (value: string | undefined) =>
          value ? (
            <Tooltip title={value}>
              <Typography.Text type="danger">{value}</Typography.Text>
            </Tooltip>
          ) : (
            "--"
          ),
      },
    ],
    [t],
  );

  return (
    <div>
      {error ? (
        <Alert className={listStyles.noticeBanner} message={error} showIcon type="error" />
      ) : null}
      <div className={listStyles.toolbar}>
        <div className={listStyles.toolbarLeft}>
          <span className={listStyles.filterLabel}>
            {t("knowledgeNetwork.ruleRunLogsStatusFilter")}
          </span>
          <Select<RuleRunLogStatus>
            allowClear
            className={listStyles.filterSelect}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={STATUS_ORDER.map((entry) => ({
              label: t(`knowledgeNetwork.${STATUS_LABEL_KEY[entry]}`),
              value: entry,
            }))}
            placeholder={t("knowledgeNetwork.ruleRunLogsStatusAll")}
            value={status}
          />
        </div>
        <div className={listStyles.toolbarRight}>
          <AppButton
            className={listStyles.iconButton}
            icon={<ReloadOutlined />}
            onClick={refresh}
            title={t("common.refresh")}
          />
        </div>
      </div>
      <div className={listStyles.tableCard}>
        <Table<RuleRunLog>
          columns={columns}
          dataSource={logs}
          expandable={{ expandedRowRender: (record) => <RunLogDetail log={record} /> }}
          loading={loading}
          locale={{ emptyText: <Empty description={t("knowledgeNetwork.ruleRunLogsEmpty")} /> }}
          pagination={false}
          rowKey="id"
          scroll={{ x: 960 }}
          size="middle"
        />
        {total > 0 ? (
          <TablePaginationBar
            current={page}
            onChange={(nextPage, nextPageSize) => {
              setPage(nextPage);
              setPageSize(nextPageSize);
            }}
            pageSize={pageSize}
            showSizeChanger
            showTotal={(count) => t("common.total", { total: count })}
            total={total}
          />
        ) : null}
      </div>
    </div>
  );
}
