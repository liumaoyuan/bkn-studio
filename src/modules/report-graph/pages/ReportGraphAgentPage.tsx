/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Select, Space, Typography } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AgentWorkbenchScene } from "@/modules/data-ingestion";
import { setDataIngestionSpace } from "@/modules/data-ingestion/services/data-ingestion.service";
import { ReportExtractionRulesPanel } from "@/modules/report-graph/components/ReportExtractionRulesPanel";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { ReportGraphSpace } from "@/modules/report-graph/types/report-graph";

const { Paragraph, Title } = Typography;

export function ReportGraphAgentPage() {
  const { t } = useTranslation();
  const [spaces, setSpaces] = useState<ReportGraphSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void reportGraphService
      .listSpaces()
      .then((items) => {
        setSpaces(items);
        const saved =
          window.localStorage.getItem("report-graph.active-space") ||
          window.localStorage.getItem("data-ingestion.active-space") ||
          "";
        const next = items.some((item) => item.id === saved) ? saved : items[0]?.id || "";
        setSpaceId(next);
        if (next) {
          reportGraphService.setActiveSpace(next);
          setDataIngestionSpace(next);
        }
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => setDataIngestionSpace("");
  }, []);

  function changeSpace(next: string) {
    reportGraphService.setActiveSpace(next);
    setDataIngestionSpace(next);
    setSpaceId(next);
  }

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <div>
        <Title level={2}>{t("reportGraph.agent.title")}</Title>
        <Paragraph type="secondary">{t("reportGraph.agent.description")}</Paragraph>
        <Space>
          <Typography.Text strong>{t("reportGraph.space.label")}</Typography.Text>
          <Select
            onChange={changeSpace}
            options={spaces.map((item) => ({ label: item.name, value: item.id }))}
            placeholder={t("reportGraph.space.placeholder")}
            style={{ minWidth: 240 }}
            value={spaceId || undefined}
          />
        </Space>
      </div>
      {error ? <Alert message={error} showIcon type="error" /> : null}
      {spaceId ? <ReportExtractionRulesPanel compact spaceId={spaceId} /> : null}
      {spaceId ? (
        <AgentWorkbenchScene
          acceptedFileTypes=".txt,.md,.docx,.pdf"
          agentKey="marine-message-graph-agent"
          key={spaceId}
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      ) : (
        <Alert message={t("reportGraph.space.required")} showIcon type="info" />
      )}
    </Space>
  );
}
