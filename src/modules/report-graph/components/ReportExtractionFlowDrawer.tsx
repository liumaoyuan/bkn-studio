/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Drawer, Space, Steps, Tag, Typography } from "antd";
import { useTranslation } from "react-i18next";

import type { ReportExtractionExecutionMode } from "./ReportExtractionModeGuide";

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
  const translatedDependencies: unknown = t(`${detailKey}.dependencies`, {
    returnObjects: true,
  });
  const steps: string[] = Array.isArray(translatedSteps)
    ? translatedSteps.filter((item): item is string => typeof item === "string")
    : [];
  const dependencies: string[] = Array.isArray(translatedDependencies)
    ? translatedDependencies.filter((item): item is string => typeof item === "string")
    : [];

  return (
    <Drawer
      destroyOnHidden
      open={open}
      title={`${t(titleKey)} · ${t("dataIngestion.reportExtractionModes.flowDetails.title")}`}
      width={560}
      onClose={onClose}
    >
      <Space direction="vertical" size={18} style={{ width: "100%" }}>
        <div>
          <Typography.Text strong>
            {t("dataIngestion.reportExtractionModes.flowDetails.stepsTitle")}
          </Typography.Text>
          <Steps
            direction="vertical"
            items={steps.map((step) => ({ title: step }))}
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
