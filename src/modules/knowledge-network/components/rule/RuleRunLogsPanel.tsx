/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ReloadOutlined } from "@ant-design/icons";
import { Alert, Button, Descriptions, Empty, Select, Table, Tag, Tooltip, Typography } from "antd";
import type { TableProps } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { TablePaginationBar } from "@/framework/ui/common/TablePaginationBar";
import { fixedActionLabel } from "../../lib/fixed-action";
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
          key: "chain",
          label: t("knowledgeNetwork.chainId"),
          children: log.chainId ? <Typography.Text copyable>{log.chainId}</Typography.Text> : "--",
        },
        {
          key: "run",
          label: t("knowledgeNetwork.chainRun"),
          children: <Typography.Text copyable>{log.id}</Typography.Text>,
        },
        {
          key: "parent",
          label: t("knowledgeNetwork.chainParent"),
          children: log.parentRunId ? (
            <Typography.Text copyable>{log.parentRunId}</Typography.Text>
          ) : (
            "--"
          ),
        },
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
            <>
              {log.actionResults?.map((step, index) => (
                <div key={index} style={{ marginBottom: 6 }}>
                  <StatusTag status={step.status} />#{index + 1} ·{" "}
                  {fixedActionLabel(step.actionTypeId, t)}
                  {step.error && <Typography.Text type="danger"> · {step.error}</Typography.Text>}
                  {step.warnings?.includes("previous_action_failed") && (
                    <Typography.Text type="secondary">
                      {" "}
                      · {t("knowledgeNetwork.rulePreviousActionFailed")}
                    </Typography.Text>
                  )}
                </div>
              ))}
              <pre style={preStyle}>{resultJson}</pre>
            </>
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

/** A chain view follows one root across rules and object types within this network. */
export function RuleRunLogsPanel({ networkId, ruleId }: RuleRunLogsPanelProps) {
  const { t } = useTranslation();
  const [chainId, setChainId] = useState<string>();
  const [status, setStatus] = useState<RuleRunLogStatus | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [logs, setLogs] = useState<RuleRunLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const refresh = useCallback(() => setRefreshVersion((current) => current + 1), []);

  const viewChain = useCallback((id?: string) => {
    setChainId(id);
    setPage(1);
    setStatus(undefined);
    setLogs([]);
    setTotal(0);
  }, []);

  useEffect(() => {
    viewChain();
  }, [networkId, ruleId, viewChain]);

  useEffect(() => {
    if (!networkId || !ruleId) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    void listKnowledgeNetworkRuleRunLogs(
      networkId,
      ruleId,
      { page, pageSize, status, chainId },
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
  }, [chainId, networkId, page, pageSize, refreshVersion, ruleId, status]);

  const columns: TableProps<RuleRunLog>["columns"] = useMemo(
    () => [
      {
        key: "chain",
        title: t("knowledgeNetwork.chainTitle"),
        width: 220,
        render: (_, record) => (
          <div>
            {chainId && (
              <div>
                {record.ruleName || record.ruleId} · {record.objectTypeId}
              </div>
            )}
            {chainId ? (
              <Tag>{t("knowledgeNetwork.chainLevel", { depth: record.depth ?? 1 })}</Tag>
            ) : record.chainId ? (
              <Button
                type="link"
                size="small"
                onClick={() => viewChain(record.chainId)}
                title={record.chainId}
              >
                {t("knowledgeNetwork.chainLevel", { depth: record.depth ?? 1 })} ·{" "}
                {t("knowledgeNetwork.chainView")}
              </Button>
            ) : (
              "--"
            )}
            {chainId && (
              <div>
                <Typography.Text type="secondary">
                  {record.parentRunId && record.parentRunId.slice(-8) + " → "}
                  {record.id.slice(-8)}
                </Typography.Text>
              </div>
            )}
          </div>
        ),
      },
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
            {value === "manual"
              ? t("knowledgeNetwork.chainManual")
              : value === "delete"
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
        render: (value: RuleRunLogStatus, record) => (
          <>
            <StatusTag status={value} />
            {record.skipReason && (
              <div>
                {t("knowledgeNetwork.chainSkip_" + record.skipReason, {
                  defaultValue: record.skipReason,
                })}
              </div>
            )}
          </>
        ),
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
    [chainId, t, viewChain],
  );

  return (
    <div>
      {chainId && (
        <Alert
          type="info"
          message={<Typography.Text copyable>{chainId}</Typography.Text>}
          action={
            <Button size="small" onClick={() => viewChain()}>
              {t("knowledgeNetwork.chainBack")}
            </Button>
          }
        />
      )}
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
          scroll={{ x: 1180 }}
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
