/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Card, Space, Table, Tag, Typography, type TableColumnsType } from "antd";
import { useTranslation } from "react-i18next";

import { sourceStanceLabel } from "@/modules/report-graph/scenes/display-labels";
import type { AssertionView } from "@/modules/report-graph/types/report-graph";

type SourceClaimsPanelProps = {
  claims: AssertionView[];
  current: AssertionView;
  loading?: boolean;
  onPageChange: (page: number) => void;
  page: number;
  total: number;
};

export function SourceClaimsPanel({
  claims,
  current,
  loading,
  onPageChange,
  page,
  total,
}: SourceClaimsPanelProps) {
  const { t, i18n } = useTranslation();
  const columns: TableColumnsType<AssertionView> = [
    {
      title: t("reportGraph.sourceClaims.source"),
      key: "source",
      render: (_, assertion) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>
            {assertion.reported_source || assertion.subject_name || assertion.id.slice(0, 10)}
          </Typography.Text>
          <Typography.Text type="secondary">
            {assertion.source_stance
              ? sourceStanceLabel(assertion.source_stance, i18n.language || "zh-CN")
              : "—"}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t("reportGraph.sourceClaims.confidence"),
      key: "confidence",
      width: 130,
      render: (_, assertion) => (
        <Typography.Text>
          {assertion.confidence.toFixed(2)} / {assertion.credibility.toFixed(2)}
        </Typography.Text>
      ),
    },
    {
      title: t("reportGraph.sourceClaims.status"),
      key: "status",
      width: 130,
      render: (_, assertion) =>
        assertion.status ? (
          <Tag>
            {t(`reportGraph.status.${assertion.status}`, {
              defaultValue: assertion.status,
            })}
          </Tag>
        ) : (
          "—"
        ),
    },
    {
      title: t("reportGraph.sourceClaims.adoption"),
      key: "adoption",
      width: 150,
      render: (_, assertion) => {
        const adopted =
          assertion.is_current ?? (assertion.id === current.id && assertion.status === "published");
        return (
          <Tag color={adopted ? "green" : "default"}>
            {adopted
              ? t("reportGraph.sourceClaims.adopted")
              : t("reportGraph.sourceClaims.notAdopted")}
          </Tag>
        );
      },
    },
    {
      title: t("reportGraph.sourceClaims.support"),
      key: "support",
      width: 150,
      render: (_, assertion) => (
        <Typography.Text type="secondary">
          {t("reportGraph.assertions.supportConflict", {
            support: assertion.support_count,
            contradict: assertion.contradict_count,
          })}
        </Typography.Text>
      ),
    },
  ];

  return (
    <Card title={t("reportGraph.sourceClaims.title")}>
      <Typography.Paragraph type="secondary">
        {t("reportGraph.sourceClaims.description")}
      </Typography.Paragraph>
      <Space direction="vertical" size={2} style={{ marginBottom: 16 }}>
        <Typography.Text type="secondary">
          {t("reportGraph.sourceClaims.currentFact")}
        </Typography.Text>
        <Typography.Text strong>
          {current.subject_name} {current.predicate} {current.object_name}
        </Typography.Text>
        <Typography.Text>
          {t("reportGraph.sourceClaims.source")}: {current.reported_source || "—"} ·{" "}
          {t("reportGraph.sourceClaims.confidence")}: {current.confidence.toFixed(2)} /{" "}
          {current.credibility.toFixed(2)}
        </Typography.Text>
      </Space>
      <Table
        columns={columns}
        dataSource={claims}
        loading={loading}
        pagination={{
          current: page,
          pageSize: 50,
          total,
          onChange: onPageChange,
        }}
        rowKey={(assertion) => assertion.id}
        size="small"
        scroll={{ x: 760 }}
      />
    </Card>
  );
}
