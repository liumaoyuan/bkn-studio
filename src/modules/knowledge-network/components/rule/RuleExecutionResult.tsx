/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fixedActionLabel } from "../../lib/fixed-action";
import { Alert, Empty, Table, Tag, Typography } from "antd";
import { useTranslation } from "react-i18next";

import { RULE_ACTION_KIND_LABEL_KEY } from "@/modules/knowledge-network/components/rule/RuleActionPreview";
import type {
  RuleActionExecution,
  RuleExecuteInstanceResult,
  RuleExecuteResult,
  RuleExecuteStatus,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleExecutionResult.module.css";

const STATUS_ORDER: RuleExecuteStatus[] = ["succeeded", "partial", "failed", "skipped", "accepted"];

const STATUS_COLOR: Record<RuleExecuteStatus, string> = {
  accepted: "processing",
  failed: "error",
  partial: "warning",
  skipped: "default",
  succeeded: "success",
};

const STATUS_LABEL_KEY: Record<RuleExecuteStatus, string> = {
  accepted: "ruleExecuteStatusAccepted",
  failed: "ruleExecuteStatusFailed",
  partial: "ruleExecuteStatusPartial",
  skipped: "ruleExecuteStatusSkipped",
  succeeded: "ruleExecuteStatusSucceeded",
};

function formatValue(value: unknown) {
  if (value === null || value === undefined) {
    return "--";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value) ?? "--";
}

function StatusTag({ status }: { status: RuleExecuteStatus }) {
  const { t } = useTranslation();
  return (
    <Tag color={STATUS_COLOR[status]}>{t(`knowledgeNetwork.${STATUS_LABEL_KEY[status]}`)}</Tag>
  );
}

function ActionDetail({ action }: { action: RuleActionExecution }) {
  const { t } = useTranslation();
  return (
    <div className={styles.detail}>
      {action.actionTypeId && <strong>{fixedActionLabel(action.actionTypeId, t)}</strong>}
      {action.kind === "text" ? (
        <Typography.Text type="secondary">
          {t("knowledgeNetwork.ruleExecuteTextSkipped")}
        </Typography.Text>
      ) : null}

      {action.kind === "update_property" || action.updates?.length ? (
        (action.updates ?? []).length === 0 ? (
          <span className={styles.muted}>{t("knowledgeNetwork.ruleActionPreviewUpdateNone")}</span>
        ) : (
          <div className={styles.updates}>
            {(action.updates ?? []).map((update, index) => (
              <div className={styles.updateCard} key={`${update.instanceId}-${index}`}>
                <div className={styles.updateHeader}>
                  <Tag color={update.targetKind === "subject" ? "blue" : "purple"}>
                    {update.targetKind === "instance"
                      ? update.objectTypeId
                      : update.targetKind === "subject"
                        ? t("knowledgeNetwork.ruleActionPreviewUpdateSubject")
                        : t("knowledgeNetwork.ruleActionPreviewUpdateRelated")}
                  </Tag>
                  <span className={styles.updateInstance}>
                    {update.instanceDisplay || update.instanceId}
                  </span>
                  {update.relationTypeId ? (
                    <span className={styles.muted}>
                      {t("knowledgeNetwork.ruleActionPreviewUpdateRelation", {
                        direction: update.relationDirection ?? "",
                        relation: update.relationTypeId,
                      })}
                    </span>
                  ) : null}
                  <StatusTag status={update.status} />
                </div>
                {update.properties.map((entry) => (
                  <div className={styles.row} key={entry.property}>
                    <span className={styles.label}>{entry.property}</span>
                    <span className={styles.previous}>{formatValue(entry.previous)}</span>
                    <span className={styles.arrow}>→</span>
                    <span>{formatValue(entry.value)}</span>
                    {entry.warning ? <span className={styles.muted}>{entry.warning}</span> : null}
                  </div>
                ))}
                {update.error ? <Alert message={update.error} showIcon type="error" /> : null}
              </div>
            ))}
          </div>
        )
      ) : null}

      {action.created ? (
        <div className={styles.row}>
          <span className={styles.label}>{t("knowledgeNetwork.ruleExecuteCreatedInstance")}</span>
          <span>
            {action.created.objectTypeId} /{" "}
            {action.created.instanceId || formatValue(action.created.primaryKeyValues)}
          </span>
        </div>
      ) : null}

      {action.kind === "execute_operation" && action.executionId ? (
        <div className={styles.row}>
          <span className={styles.label}>{t("knowledgeNetwork.ruleExecuteExecutionId")}</span>
          <Typography.Text code>{action.executionId}</Typography.Text>
        </div>
      ) : null}

      {action.warnings && action.warnings.length > 0 ? (
        <Alert
          message={t("knowledgeNetwork.ruleExecuteWarnings", {
            warnings: action.warnings
              .map((warning) =>
                warning === "previous_action_failed"
                  ? t("knowledgeNetwork.rulePreviousActionFailed")
                  : warning,
              )
              .join(", "),
          })}
          showIcon
          type="warning"
        />
      ) : null}
      {action.error ? <Alert message={action.error} showIcon type="error" /> : null}
    </div>
  );
}

/** Renders every instance and every applied write of a real execution, without collapsing them. */
export function RuleExecutionResult({ result }: { result: RuleExecuteResult }) {
  const { t } = useTranslation();

  return (
    <div className={styles.resultSection}>
      <h4 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleExecuteResultTitle")}</h4>

      <div className={styles.summary}>
        {STATUS_ORDER.map((status) => (
          <div className={styles.summaryItem} key={status}>
            <span className={styles.modeLabel}>
              {t(`knowledgeNetwork.${STATUS_LABEL_KEY[status]}`)}
            </span>
            <span className={styles.summaryValue}>{result[status]}</span>
          </div>
        ))}
      </div>

      <div className={styles.hint}>
        {t("knowledgeNetwork.ruleExecuteScannedHint", {
          matched: result.matched,
          scanned: result.scanned,
          unmatched: result.unmatched,
        })}
      </div>
      {result.accepted > 0 ? (
        <Alert
          className={styles.hint}
          message={t("knowledgeNetwork.ruleExecuteAcceptedHint")}
          showIcon
          type="info"
        />
      ) : null}

      {result.results.length === 0 ? (
        <Empty description={t("knowledgeNetwork.ruleExecuteNoResults")} />
      ) : (
        <Table<RuleExecuteInstanceResult & { step?: number }>
          columns={[
            {
              dataIndex: "instanceDisplay",
              key: "instanceDisplay",
              title: t("knowledgeNetwork.ruleRunInstance"),
              render: (value: string, record) => value || record.instanceId,
            },
            {
              dataIndex: "matched",
              key: "matched",
              title: t("knowledgeNetwork.ruleRunMatched"),
              render: (value: boolean) => (value ? "✓" : "—"),
              width: 90,
            },
            {
              dataIndex: "branchIndex",
              key: "branchIndex",
              title: t("knowledgeNetwork.ruleBranchColumn"),
              render: (value: number) =>
                value >= 0 ? value + 1 : t("knowledgeNetwork.ruleRunUnmatched"),
              width: 90,
            },
            {
              key: "action",
              title: t("knowledgeNetwork.ruleActionLabel"),
              render: (_value, record) =>
                record.action ? (
                  <>
                    {record.step && <Tag>#{record.step}</Tag>}
                    {record.action.actionTypeId
                      ? fixedActionLabel(record.action.actionTypeId, t)
                      : t(`knowledgeNetwork.${RULE_ACTION_KIND_LABEL_KEY[record.action.kind]}`)}
                  </>
                ) : (
                  t("knowledgeNetwork.ruleRunNoAction")
                ),
            },
            {
              key: "status",
              title: t("knowledgeNetwork.ruleExecuteStatusColumn"),
              render: (_value, record) =>
                record.action ? <StatusTag status={record.action.status} /> : "—",
              width: 110,
            },
          ]}
          dataSource={result.results.flatMap((record) =>
            record.actions?.length
              ? record.actions.map((action, i) => ({ ...record, action, step: i + 1 }))
              : [record],
          )}
          expandable={{
            expandedRowRender: (record) =>
              record.action ? <ActionDetail action={record.action} /> : null,
            rowExpandable: (record) => Boolean(record.action),
          }}
          pagination={{ pageSize: 10 }}
          rowKey={(record) => `${record.instanceId}-${record.step ?? 0}`}
          size="small"
        />
      )}
    </div>
  );
}
