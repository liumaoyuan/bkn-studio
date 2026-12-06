/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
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
const STORAGE_CONFIRMATION_PREFIX = "report-graph.storage-confirmation";

function storageConfirmationKey(spaceId: string, graphId: string) {
  return `${STORAGE_CONFIRMATION_PREFIX}:${spaceId}:${graphId}`;
}

function isStorageConfirmed(spaceId: string, graphId: string) {
  return (
    Boolean(spaceId && graphId) &&
    window.localStorage.getItem(storageConfirmationKey(spaceId, graphId)) === "confirmed"
  );
}

export function ReportGraphAgentPage() {
  const { t } = useTranslation();
  const [spaces, setSpaces] = useState<ReportGraphSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [graphCollections, setGraphCollections] = useState<ReportGraphCollection[]>([]);
  const [graphId, setGraphId] = useState("");
  const [error, setError] = useState("");
  const [storageConfirmed, setStorageConfirmed] = useState(false);
  const [graphCollectionOpen, setGraphCollectionOpen] = useState(false);
  const [graphCollectionForm] = Form.useForm<{
    name: string;
    description?: string;
  }>();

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
    setStorageConfirmed(false);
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
        setStorageConfirmed(isStorageConfirmed(spaceId, next));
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
    setStorageConfirmed(isStorageConfirmed(spaceId, next));
    reportGraphService.setActiveGraph(next);
    setDataIngestionGraph(next);
  }

  function confirmStorageLocation() {
    if (!spaceId || !graphId) {
      return;
    }
    window.localStorage.setItem(storageConfirmationKey(spaceId, graphId), "confirmed");
    setStorageConfirmed(true);
  }

  function changeStorageLocation() {
    if (spaceId && graphId) {
      window.localStorage.removeItem(storageConfirmationKey(spaceId, graphId));
    }
    setStorageConfirmed(false);
  }

  async function createGraphCollection() {
    const values = await graphCollectionForm.validateFields();
    try {
      const created = await reportGraphService.createGraphCollection({
        name: values.name,
        description: values.description,
      });
      setGraphCollections((current) => [...current, created]);
      setGraphId(created.id);
      setStorageConfirmed(false);
      window.localStorage.removeItem(storageConfirmationKey(spaceId, created.id));
      reportGraphService.setActiveGraph(created.id);
      setDataIngestionGraph(created.id);
      setGraphCollectionOpen(false);
      graphCollectionForm.resetFields();
      message.success(t("reportGraph.graphCollection.created"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const selectedSpace = spaces.find((item) => item.id === spaceId);
  const selectedGraph = graphCollections.find((item) => item.id === graphId);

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
      {spaceId && graphId ? (
        <>
          <Card size="small" title={t("reportGraph.storageLocation.title")}>
            <Space direction="vertical" size={4} style={{ width: "100%" }}>
              {[
                {
                  key: "space",
                  label: t("reportGraph.storageLocation.space"),
                  value: selectedSpace?.name || spaceId,
                },
                {
                  key: "database",
                  label: t("reportGraph.storageLocation.database"),
                  value: selectedSpace?.database_label || "—",
                },
                {
                  key: "graph",
                  label: t("reportGraph.storageLocation.graph"),
                  value: selectedGraph?.name || graphId,
                },
                {
                  key: "tables",
                  label: t("reportGraph.storageLocation.tables"),
                  value: t("reportGraph.storageLocation.tableNames"),
                },
              ].map((item) => (
                <div key={item.key}>
                  <Typography.Text type="secondary">{item.label}</Typography.Text>
                  <div>{item.value}</div>
                </div>
              ))}
            </Space>
            <Alert
              showIcon
              style={{ marginTop: 12 }}
              type="info"
              message={t("reportGraph.storageLocation.logicalIsolation")}
            />
            <Space wrap style={{ marginTop: 12 }}>
              {storageConfirmed ? (
                <>
                  <Tag color="green">{t("reportGraph.storageLocation.confirmed")}</Tag>
                  <Button onClick={changeStorageLocation}>
                    {t("reportGraph.storageLocation.change")}
                  </Button>
                </>
              ) : (
                <Button
                  data-testid="confirm-storage-location"
                  type="primary"
                  onClick={confirmStorageLocation}
                >
                  {t("reportGraph.storageLocation.confirm")}
                </Button>
              )}
              <Button onClick={() => setGraphCollectionOpen(true)}>
                {t("reportGraph.graphCollection.create")}
              </Button>
            </Space>
          </Card>
          {!storageConfirmed ? (
            <Alert showIcon type="warning" message={t("reportGraph.storageLocation.required")} />
          ) : null}
          {storageConfirmed ? <ReportExtractionRulesPanel compact spaceId={spaceId} /> : null}
          <AgentWorkbenchScene
            acceptedFileTypes=".txt,.md,.docx,.pdf"
            agentKey="marine-message-graph-agent"
            interactionDisabled={!storageConfirmed}
            key={`${spaceId}:${graphId}`}
            showBatchPlans={false}
            showCapabilityManagers={false}
          />
        </>
      ) : (
        <Alert message={t("reportGraph.space.required")} showIcon type="info" />
      )}
      <Modal
        destroyOnHidden
        okText={t("reportGraph.graphCollection.create")}
        open={graphCollectionOpen}
        title={t("reportGraph.graphCollection.createTitle")}
        onCancel={() => setGraphCollectionOpen(false)}
        onOk={() => void createGraphCollection()}
      >
        <Form form={graphCollectionForm} layout="vertical">
          <Form.Item
            label={t("reportGraph.graphCollection.name")}
            name="name"
            rules={[
              {
                required: true,
                message: t("reportGraph.graphCollection.nameRequired"),
              },
            ]}
          >
            <Input maxLength={160} placeholder={t("reportGraph.graphCollection.namePlaceholder")} />
          </Form.Item>
          <Form.Item label={t("reportGraph.graphCollection.description")} name="description">
            <Input.TextArea maxLength={1000} rows={3} />
          </Form.Item>
          <Alert
            showIcon
            type="info"
            message={t("reportGraph.graphCollection.storageHint", {
              space: selectedSpace?.name || spaceId,
              database: selectedSpace?.database_label || "—",
            })}
          />
        </Form>
      </Modal>
    </Space>
  );
}
