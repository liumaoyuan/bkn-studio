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
import {
  setDataIngestionGraph,
  setDataIngestionSpace,
} from "@/modules/data-ingestion/services/data-ingestion.service";
import { ReportExtractionRulesPanel } from "@/modules/report-graph/components/ReportExtractionRulesPanel";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type {
  ReportGraphCollection,
  ReportGraphSpace,
} from "@/modules/report-graph/types/report-graph";

const { Paragraph, Title } = Typography;

export function ReportGraphAgentPage() {
  const { t } = useTranslation();
  const [spaces, setSpaces] = useState<ReportGraphSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [graphCollections, setGraphCollections] = useState<ReportGraphCollection[]>([]);
  const [graphId, setGraphId] = useState("");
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
    return () => {
      setDataIngestionSpace("");
      setDataIngestionGraph("");
    };
  }, []);

  function changeSpace(next: string) {
    reportGraphService.setActiveSpace(next);
    setDataIngestionSpace(next);
    setSpaceId(next);
    setGraphId("");
    setGraphCollections([]);
  }

  useEffect(() => {
    if (!spaceId) {
      return;
    }
    let cancelled = false;
    void reportGraphService
      .listGraphCollections()
      .then((items) => {
        if (cancelled) {
          return;
        }
        const remembered = reportGraphService.rememberedGraphId();
        const next =
          items.find((item) => item.id === remembered)?.id ||
          items.find((item) => item.is_default)?.id ||
          items[0]?.id ||
          "";
        setGraphCollections(items);
        setGraphId(next);
        reportGraphService.setActiveGraph(next);
        setDataIngestionGraph(next);
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [spaceId]);

  function changeGraph(next: string) {
    setGraphId(next);
    reportGraphService.setActiveGraph(next);
    setDataIngestionGraph(next);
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
          <Typography.Text strong>{t("reportGraph.graphCollection.label")}</Typography.Text>
          <Select
            onChange={changeGraph}
            options={graphCollections.map((item) => ({
              label: item.name,
              value: item.id,
            }))}
            placeholder={t("reportGraph.graphCollection.placeholder")}
            style={{ minWidth: 220 }}
            value={graphId || undefined}
          />
        </Space>
      </div>
      {error ? <Alert message={error} showIcon type="error" /> : null}
      {spaceId && graphId ? <ReportExtractionRulesPanel compact spaceId={spaceId} /> : null}
      {spaceId && graphId ? (
        <AgentWorkbenchScene
          acceptedFileTypes=".txt,.md,.docx,.pdf"
          agentKey="marine-message-graph-agent"
          key={`${spaceId}:${graphId}`}
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      ) : (
        <Alert message={t("reportGraph.space.required")} showIcon type="info" />
      )}
    </Space>
  );
}
