/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { CREATE_RELATION_INSTANCE, fixedActionLabel } from "../../lib/fixed-action";
import { Alert, Tag, Typography } from "antd";
import { useTranslation } from "react-i18next";

import type { RuleActionPreview as RuleActionPreviewValue } from "@/modules/knowledge-network/types/rule";

import styles from "./RuleActionPreview.module.css";

export const RULE_ACTION_KIND_LABEL_KEY = {
  create_object: "ruleActionKindCreateObject",
  execute_operation: "ruleActionKindExecuteOperation",
  text: "ruleActionKindText",
  update_property: "ruleActionKindUpdateProperty",
} as const;

function formatValue(value: unknown) {
  if (value === null || value === undefined) {
    return "--";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value) ?? "--";
}

export function RuleActionPreview({ action }: { action: RuleActionPreviewValue }) {
  const { t } = useTranslation();

  return (
    <div className={styles.preview}>
      <div className={styles.header}>
        <span className={styles.title}>{t("knowledgeNetwork.ruleActionPreviewTitle")}</span>
        <Tag>{t(`knowledgeNetwork.${RULE_ACTION_KIND_LABEL_KEY[action.kind]}`)}</Tag>
      </div>

      {action.kind === "text" ? (
        <Typography.Paragraph className={styles.text}>{action.text}</Typography.Paragraph>
      ) : null}

      {action.kind === "create_object" ? (
        <div className={styles.block}>
          <div className={styles.row}>
            <span className={styles.label}>
              {t("knowledgeNetwork.ruleActionCreateObjectTypeLabel")}
            </span>
            <span>{action.objectTypeId || "--"}</span>
          </div>
          {(action.properties ?? []).map((entry) => (
            <div className={styles.row} key={entry.property}>
              <span className={styles.label}>{entry.property}</span>
              <span>{formatValue(entry.value)}</span>
            </div>
          ))}
        </div>
      ) : null}

      {action.kind === "execute_operation" ? (
        <div className={styles.block}>
          <div className={styles.row}>
            <span className={styles.label}>
              {t("knowledgeNetwork.ruleActionExecuteTargetTypeLabel")}
            </span>
            <span>
              {action.targetType === "function"
                ? t("knowledgeNetwork.ruleActionExecuteTargetFunction")
                : t("knowledgeNetwork.ruleActionExecuteTargetActionType")}
            </span>
          </div>
          <div className={styles.row}>
            <span className={styles.label}>
              {action.targetType === "function"
                ? t("knowledgeNetwork.ruleActionExecuteFunctionLabel")
                : t("knowledgeNetwork.ruleActionExecuteActionTypeLabel")}
            </span>
            <span>
              {action.targetType === "function"
                ? action.function?.toolName || action.function?.toolId || "--"
                : fixedActionLabel(action.actionTypeId, t)}
            </span>
          </div>
          {(action.parameters ?? []).map((entry) => (
            <div className={styles.row} key={entry.name}>
              <span className={styles.label}>
                {action.actionTypeId === CREATE_RELATION_INSTANCE
                  ? t("knowledgeNetwork.fixedInput_" + entry.name)
                  : entry.name}
              </span>
              <span>{entry.value === "{{auto_id}}" ? t("knowledgeNetwork.ruleAutoId") : formatValue(entry.value)}</span>
            </div>
          ))}
        </div>
      ) : null}

      {action.kind === "update_property" ? (
        <div className={styles.block}>
          <div className={styles.row}>
            <span className={styles.label}>
              {t("knowledgeNetwork.ruleActionPreviewUpdateTargets", {
                count: action.updateTotal ?? action.updates?.length ?? 0,
              })}
            </span>
          </div>
          {(action.updates ?? []).length === 0 ? (
            <div className={styles.empty}>{t("knowledgeNetwork.ruleActionPreviewUpdateNone")}</div>
          ) : (
            (action.updates ?? []).map((update) => (
              <div className={styles.updateCard} key={update.instanceId}>
                <div className={styles.updateHeader}>
                  <Tag color={update.targetKind === "subject" ? "blue" : "purple"}>
                    {update.targetKind === "subject"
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
              </div>
            ))
          )}
          {action.updatesTruncated ? (
            <div className={styles.muted}>
              {t("knowledgeNetwork.ruleActionPreviewUpdateTruncated", {
                shown: action.updates?.length ?? 0,
                total: action.updateTotal ?? 0,
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {action.warnings && action.warnings.length > 0 ? (
        <Alert
          className={styles.warning}
          message={t("knowledgeNetwork.ruleActionPreviewWarnings", {
            properties: action.warnings.join(", "),
          })}
          showIcon
          type="warning"
        />
      ) : null}
    </div>
  );
}
