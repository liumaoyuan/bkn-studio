/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Card, Descriptions, Drawer, Space, Steps, Tag, Typography } from "antd";
import { useTranslation } from "react-i18next";

import type { ReportExtractionExecutionMode } from "./ReportExtractionModeGuide";

type FlowStep = {
  title: string;
  description: string;
  output?: string;
};

function readFlowSteps(value: unknown): FlowStep[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") {
      return [];
    }
    const step = item as Partial<FlowStep>;
    if (typeof step.title !== "string" || typeof step.description !== "string") {
      return [];
    }
    return [
      {
        title: step.title,
        description: step.description,
        output: typeof step.output === "string" ? step.output : undefined,
      },
    ];
  });
}

export function ReportExtractionFlowDrawer({
  mode,
  open,
  onClose,
}: {
  mode: ReportExtractionExecutionMode | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const resolvedMode = mode ?? "no_agent";
  const titleKey =
    resolvedMode === "agent"
      ? "dataIngestion.reportExtractionModes.agent.title"
      : "dataIngestion.reportExtractionModes.noAgent.title";
  const detailKey =
    resolvedMode === "agent"
      ? "dataIngestion.reportExtractionModes.flowDetails.agent"
      : "dataIngestion.reportExtractionModes.flowDetails.noAgent";
  const translatedSteps: unknown = t(`${detailKey}.steps`, { returnObjects: true });
  const translatedSummary: unknown = t(`${detailKey}.summary`, { returnObjects: true });
  const translatedDependencies: unknown = t(`${detailKey}.dependencies`, {
    returnObjects: true,
  });
  const steps = readFlowSteps(translatedSteps);
  const summary =
    translatedSummary && typeof translatedSummary === "object"
      ? (translatedSummary as Record<string, unknown>)
      : {};
  const dependencies: string[] = Array.isArray(translatedDependencies)
    ? translatedDependencies.filter((item): item is string => typeof item === "string")
    : [];
  const summaryRows = [
    ["environment", summary.environment],
    ["rules", summary.rules],
    ["writePath", summary.writePath],
    ["failurePolicy", summary.failurePolicy],
  ].filter(([, value]) => typeof value === "string" && value) as Array<[string, string]>;

  return (
    <Drawer
      destroyOnHidden
      open={open}
      title={`${t(titleKey)} · ${t("dataIngestion.reportExtractionModes.flowDetails.title")}`}
      width={720}
      onClose={onClose}
    >
      <Space direction="vertical" size={18} style={{ width: "100%" }}>
        <Card
          size="small"
          title={t("dataIngestion.reportExtractionModes.flowDetails.summaryTitle")}
        >
          <Descriptions
            bordered
            column={1}
            items={summaryRows.map(([key, value]) => ({
              key,
              label: t(`dataIngestion.reportExtractionModes.flowDetails.summaryLabels.${key}`),
              children: value,
            }))}
            size="small"
          />
        </Card>
        <div>
          <Typography.Text strong>
            {t("dataIngestion.reportExtractionModes.flowDetails.stepsTitle")}
          </Typography.Text>
          <Steps
            direction="vertical"
            items={steps.map((step) => ({
              title: step.title,
              description: (
                <Space direction="vertical" size={6} style={{ width: "100%" }}>
                  <Typography.Paragraph style={{ marginBottom: 0 }}>
                    {step.description}
                  </Typography.Paragraph>
                  {step.output ? (
                    <Tag color="blue">
                      {t("dataIngestion.reportExtractionModes.flowDetails.stepOutput")}：
                      {step.output}
                    </Tag>
                  ) : null}
                </Space>
              ),
            }))}
            size="small"
            style={{ marginTop: 12 }}
          />
        </div>
        <div>
          <Typography.Text strong>
            {t("dataIngestion.reportExtractionModes.flowDetails.dependenciesTitle")}
          </Typography.Text>
          <Space wrap style={{ marginTop: 8 }}>
            {dependencies.map((dependency) => (
              <Tag key={dependency}>{dependency}</Tag>
            ))}
          </Space>
        </div>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t(`${detailKey}.restart`)}
        </Typography.Paragraph>
      </Space>
    </Drawer>
  );
}
