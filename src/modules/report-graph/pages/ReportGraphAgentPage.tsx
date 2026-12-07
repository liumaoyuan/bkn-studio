/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { CheckCircleFilled, DatabaseOutlined, PlusOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AgentWorkbenchScene } from "@/modules/data-ingestion";
import { ReportExtractionRulesPanel } from "@/modules/report-graph/components/ReportExtractionRulesPanel";
import { useWorkspaceScope } from "@/modules/report-graph/context/useWorkspaceScope";
import styles from "@/modules/report-graph/pages/ReportGraphAgentPage.module.css";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";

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
  const {
    spaces,
    graphCollections,
    spaceId,
    graphId,
    loadingSpaces,
    loadingGraphs,
    error: workspaceError,
    selectSpace,
    selectGraph,
    addGraphCollection,
    refreshSpaces,
  } = useWorkspaceScope();
  const [error, setError] = useState("");
  const [storageConfirmed, setStorageConfirmed] = useState(false);
  const [graphCollectionOpen, setGraphCollectionOpen] = useState(false);
  const [graphCollectionForm] = Form.useForm<{
    name: string;
    description?: string;
  }>();

  function changeSpace(next: string) {
    selectSpace(next);
    setStorageConfirmed(false);
  }

  useEffect(() => {
    setStorageConfirmed(isStorageConfirmed(spaceId, graphId));
  }, [graphId, spaceId]);

  function changeGraph(next: string) {
    selectGraph(next);
  }

  function confirmStorageLocation() {
    if (!spaceId || !graphId) {
      return;
    }
    window.localStorage.setItem(storageConfirmationKey(spaceId, graphId), "confirmed");
    setStorageConfirmed(true);
  }

  async function createGraphCollection() {
    const values = await graphCollectionForm.validateFields();
    try {
      const created = await reportGraphService.createGraphCollection({
        name: values.name,
        description: values.description,
      });
      addGraphCollection(created);
      setStorageConfirmed(false);
      window.localStorage.removeItem(storageConfirmationKey(spaceId, created.id));
      setGraphCollectionOpen(false);
      graphCollectionForm.resetFields();
      message.success(t("reportGraph.graphCollection.created"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const selectedSpace = spaces.find((item) => item.id === spaceId);
  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <div className={styles.pageHeading}>
        <Title level={2}>{t("reportGraph.agent.title")}</Title>
        <Paragraph type="secondary">{t("reportGraph.agent.description")}</Paragraph>
      </div>
      {error || workspaceError ? (
        <Alert message={error || workspaceError} showIcon type="error" />
      ) : null}
      {spaceId ? (
        <>
          <Card className={styles.storageCard}>
            <div className={styles.storageHeader}>
              <div className={styles.storageTitle}>
                <span className={styles.storageTitleIcon}>
                  <DatabaseOutlined />
                </span>
                <div>
                  <Typography.Text strong>{t("reportGraph.storageLocation.title")}</Typography.Text>
                  <Typography.Text className={styles.storageDescription} type="secondary">
                    {t("reportGraph.storageLocation.description")}
                  </Typography.Text>
                </div>
              </div>
              {storageConfirmed ? (
                <Tag color="success" icon={<CheckCircleFilled />}>
                  {t("reportGraph.storageLocation.confirmed")}
                </Tag>
              ) : (
                <Tag color="warning">{t("reportGraph.storageLocation.pending")}</Tag>
              )}
            </div>
            <div className={styles.storageControls}>
              <label className={styles.storageField}>
                <span>{t("reportGraph.space.label")}</span>
                <Select
                  data-testid="storage-space-select"
                  onChange={changeSpace}
                  options={spaces.map((item) => ({
                    label: item.name,
                    value: item.id,
                  }))}
                  placeholder={t("reportGraph.space.placeholder")}
                  loading={loadingSpaces}
                  value={spaceId || undefined}
                />
              </label>
              <label className={styles.storageField}>
                <span>{t("reportGraph.graphCollection.label")}</span>
                <Space.Compact block>
                  <Select
                    className={styles.graphSelect}
                    data-testid="storage-graph-select"
                    onChange={changeGraph}
                    options={graphCollections.map((item) => ({
                      label: (
                        <span className={styles.graphOption}>
                          <span>{item.name}</span>
                          <span>{item.report_count}</span>
                        </span>
                      ),
                      value: item.id,
                    }))}
                    loading={loadingGraphs}
                    placeholder={t("reportGraph.graphCollection.placeholder")}
                    value={graphId || undefined}
                  />
                  <Button icon={<PlusOutlined />} onClick={() => setGraphCollectionOpen(true)}>
                    {t("reportGraph.graphCollection.create")}
                  </Button>
                </Space.Compact>
              </label>
              <div className={styles.databaseBox}>
                <DatabaseOutlined />
                <div>
                  <span>{t("reportGraph.storageLocation.database")}</span>
                  <code>{selectedSpace?.database_label || "—"}</code>
                </div>
              </div>
            </div>
            <div className={styles.storageFooter}>
              <Typography.Text type="secondary">
                {storageConfirmed
                  ? t("reportGraph.storageLocation.changeHint")
                  : t("reportGraph.storageLocation.required")}
              </Typography.Text>
              {!storageConfirmed ? (
                <Button
                  data-testid="confirm-storage-location"
                  disabled={!graphId}
                  type="primary"
                  onClick={confirmStorageLocation}
                >
                  {t("reportGraph.storageLocation.confirm")}
                </Button>
              ) : null}
            </div>
            <Typography.Text className={styles.storageNote} type="secondary">
              {t("reportGraph.storageLocation.logicalIsolation")}
            </Typography.Text>
          </Card>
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
      ) : loadingSpaces ? (
        <Card>
          <Space data-testid="space-loading">
            <Spin size="small" />
            <Typography.Text type="secondary">{t("reportGraph.space.loading")}</Typography.Text>
          </Space>
        </Card>
      ) : (
        <Alert
          action={<Button onClick={refreshSpaces}>{t("reportGraph.space.retry")}</Button>}
          message={t("reportGraph.space.required")}
          showIcon
          type="info"
        />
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
