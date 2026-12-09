/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  CheckCircleFilled,
  FileSearchOutlined,
  RobotOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { Button, Card, Segmented, Space, Tag, Typography } from "antd";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ReportExtractionFlowDrawer } from "./ReportExtractionFlowDrawer";
import styles from "./ReportExtractionModeGuide.module.css";

export type ReportExtractionExecutionMode = "agent" | "no_agent";

export function ReportExtractionModeGuide({
  currentMode,
  onSelect,
  selectable = false,
}: {
  currentMode?: ReportExtractionExecutionMode;
  onSelect?: (mode: ReportExtractionExecutionMode) => void;
  selectable?: boolean;
}) {
  const { t } = useTranslation();
  const [detailMode, setDetailMode] = useState<ReportExtractionExecutionMode | null>(null);
  const modes: Array<{
    key: ReportExtractionExecutionMode;
    icon: ReactNode;
    color: string;
    title: string;
    badge: string;
    fit: string;
    flow: string;
    rules: string;
    userRules: string;
    model: string;
    output: string;
  }> = [
    {
      key: "agent",
      icon: <RobotOutlined />,
      color: "blue",
      title: t("dataIngestion.reportExtractionModes.agent.title"),
      badge: t("dataIngestion.reportExtractionModes.agent.badge"),
      fit: t("dataIngestion.reportExtractionModes.agent.fit"),
      flow: t("dataIngestion.reportExtractionModes.agent.flow"),
      rules: t("dataIngestion.reportExtractionModes.agent.rules"),
      userRules: t("dataIngestion.reportExtractionModes.common.supported"),
      model: t("dataIngestion.reportExtractionModes.common.required"),
      output: t("dataIngestion.reportExtractionModes.common.output"),
    },
    {
      key: "no_agent",
      icon: <ThunderboltOutlined />,
      color: "green",
      title: t("dataIngestion.reportExtractionModes.noAgent.title"),
      badge: t("dataIngestion.reportExtractionModes.noAgent.badge"),
      fit: t("dataIngestion.reportExtractionModes.noAgent.fit"),
      flow: t("dataIngestion.reportExtractionModes.noAgent.flow"),
      rules: t("dataIngestion.reportExtractionModes.noAgent.rules"),
      userRules: t("dataIngestion.reportExtractionModes.common.unsupported"),
      model: t("dataIngestion.reportExtractionModes.common.notRequired"),
      output: t("dataIngestion.reportExtractionModes.common.output"),
    },
  ];

  return (
    <Space direction="vertical" size={12} style={{ width: "100%" }}>
      <div>
        <Typography.Title level={4}>
          {t("dataIngestion.reportExtractionModes.title")}
        </Typography.Title>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t("dataIngestion.reportExtractionModes.description")}
        </Typography.Paragraph>
      </div>
      {selectable && onSelect ? (
        <Segmented
          block
          data-testid="report-extraction-mode-entry"
          options={[
            {
              label: (
                <Space>
                  <RobotOutlined />
                  {t("dataIngestion.reportExtractionModes.agent.title")}
                </Space>
              ),
              value: "agent",
            },
            {
              label: (
                <Space>
                  <ThunderboltOutlined />
                  {t("dataIngestion.reportExtractionModes.noAgent.title")}
                </Space>
              ),
              value: "no_agent",
            },
          ]}
          value={currentMode}
          onChange={(value) => onSelect(value as ReportExtractionExecutionMode)}
        />
      ) : null}
      <div className={styles.grid}>
        {modes.map((mode) => {
          const selected = currentMode === mode.key;
          return (
            <Card
              className={selected ? styles.selectedCard : styles.modeCard}
              extra={
                selected ? (
                  <Tag color="success" icon={<CheckCircleFilled />}>
                    {t("dataIngestion.reportExtractionModes.current")}
                  </Tag>
                ) : (
                  <Tag color={mode.color}>{mode.badge}</Tag>
                )
              }
              key={mode.key}
              title={
                <Space>
                  {mode.icon}
                  <span>{mode.title}</span>
                </Space>
              }
            >
              <Space direction="vertical" size={10} style={{ width: "100%" }}>
                <Typography.Text type="secondary">{mode.fit}</Typography.Text>
                <div className={styles.flow}>
                  <Typography.Text strong>
                    {t("dataIngestion.reportExtractionModes.flowLabel")}
                  </Typography.Text>
                  <Typography.Text>{mode.flow}</Typography.Text>
                </div>
                <div className={styles.facts}>
                  {[
                    ["rule", t("dataIngestion.reportExtractionModes.ruleLabel"), mode.rules],
                    [
                      "userRule",
                      t("dataIngestion.reportExtractionModes.userRuleLabel"),
                      mode.userRules,
                    ],
                    ["model", t("dataIngestion.reportExtractionModes.modelLabel"), mode.model],
                    ["output", t("dataIngestion.reportExtractionModes.outputLabel"), mode.output],
                  ].map(([key, label, value]) => (
                    <div className={styles.fact} key={key}>
                      <Typography.Text type="secondary">{label}</Typography.Text>
                      <Typography.Text>{value}</Typography.Text>
                    </div>
                  ))}
                </div>
                <Space className={styles.actions} wrap>
                  <Button
                    icon={<FileSearchOutlined />}
                    onClick={() => setDetailMode(mode.key)}
                  >
                    {t("dataIngestion.reportExtractionModes.viewDetails")}
                  </Button>
                  {selectable && onSelect ? (
                    <Button
                      disabled={selected}
                      onClick={() => onSelect(mode.key)}
                      type={selected ? "default" : "primary"}
                    >
                      {selected
                        ? t("dataIngestion.reportExtractionModes.selected")
                        : t("dataIngestion.reportExtractionModes.enterMode")}
                    </Button>
                  ) : null}
                </Space>
              </Space>
            </Card>
          );
        })}
      </div>
      <ReportExtractionFlowDrawer
        mode={detailMode}
        open={detailMode !== null}
        onClose={() => setDetailMode(null)}
      />
    </Space>
  );
}
