/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import { Alert, Button, Card, Space, Tag, Typography } from "antd";
import { useTranslation } from "react-i18next";

import type { ReportGraphWarning } from "@/modules/report-graph/types/report-graph";
import {
  WARNING_META,
  warningMeta,
  type WarningAction,
} from "@/modules/report-graph/components/warning-details";

export function ReportWarningDetails({
  warnings,
  pendingReviewCount = 0,
  onOpenReport,
  onOpenRules,
  onOpenEvaluation,
  onRetry,
  onReview,
}: {
  warnings: ReportGraphWarning[];
  pendingReviewCount?: number;
  onOpenReport?: () => void;
  onOpenRules?: () => void;
  onOpenEvaluation?: () => void;
  onRetry?: () => void;
  onReview?: () => void;
}) {
  const { t } = useTranslation();
  if (!warnings.length) {
    return null;
  }

  const actionButton = (code: string, meta?: (typeof WARNING_META)[string]) => {
    if (!meta?.action) {
      return undefined;
    }
    if (code === "facts_require_review" && pendingReviewCount === 0) {
      return undefined;
    }
    const action = meta.action === "retry" && !onRetry && onOpenReport ? "report" : meta.action;
    const handlers: Record<WarningAction, (() => void) | undefined> = {
      review: onReview,
      retry: onRetry,
      report: onOpenReport,
      rules: onOpenRules,
      evaluation: onOpenEvaluation,
    };
    const handler = handlers[action];
    return handler ? (
      <Button onClick={handler} size="small">
        {t(`reportGraph.warnings.actions.${action}`)}
      </Button>
    ) : undefined;
  };

  return (
    <Card title={t("reportGraph.warnings.title", { count: warnings.length })}>
      <Space direction="vertical" size={12} style={{ width: "100%" }}>
        {warnings.map((warning, index) => {
          const code = warning.code || "unknown";
          const meta = warningMeta(code);
          const key = meta?.key ?? "unknown";
          const reviewResolved = code === "facts_require_review" && pendingReviewCount === 0;
          const informational = Boolean(meta?.informational);
          return (
            <Alert
              action={actionButton(code, meta)}
              description={
                <Space direction="vertical" size={4} style={{ width: "100%" }}>
                  <Typography.Text>
                    <Typography.Text strong>
                      {t("reportGraph.warnings.reasonLabel")}：
                    </Typography.Text>
                    {t(`reportGraph.warnings.${key}.reason`)}
                  </Typography.Text>
                  <Typography.Text>
                    <Typography.Text strong>
                      {t("reportGraph.warnings.impactLabel")}：
                    </Typography.Text>
                    {t(`reportGraph.warnings.${key}.impact`)}
                  </Typography.Text>
                  <Typography.Text>
                    <Typography.Text strong>
                      {t("reportGraph.warnings.actionLabel")}：
                    </Typography.Text>
                    {reviewResolved
                      ? t("reportGraph.warnings.factsRequireReview.resolvedAction")
                      : t(`reportGraph.warnings.${key}.action`)}
                  </Typography.Text>
                  {warning.message ? (
                    <Typography.Text code>
                      {t("reportGraph.warnings.originalMessage")}：{warning.message}
                    </Typography.Text>
                  ) : null}
                </Space>
              }
              key={`${code}-${index}`}
              message={
                <Space wrap>
                  <Tag color={informational ? "blue" : "gold"}>{code}</Tag>
                  <span>
                    {reviewResolved
                      ? t("reportGraph.warnings.factsRequireReview.resolvedTitle")
                      : t(`reportGraph.warnings.${key}.title`)}
                  </span>
                </Space>
              }
              showIcon
              type={reviewResolved ? "success" : informational ? "info" : "warning"}
            />
          );
        })}
      </Space>
    </Card>
  );
}
