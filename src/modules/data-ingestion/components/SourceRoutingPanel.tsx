/*
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, PlusOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDataSource,
  DataIngestionDataset,
  DataIngestionSourceRoute,
  DataIngestionSourceRoutePlan,
  DataIngestionSourceRouteSpec,
  DataIngestionStructuredProfile,
} from "@/modules/data-ingestion/types/data-ingestion";

const { Paragraph, Text } = Typography;
const CLIENT_TABLE_PAGINATION = {
  pageSize: 10,
  showSizeChanger: false,
  hideOnSinglePage: true,
};

type SourceRoutingPanelProps = {
  canManage: boolean;
  datasets: DataIngestionDataset[];
  sources: DataIngestionDataSource[];
};

const defaultTemplateByType: Record<string, string> = {
  csv: "tabular_standard",
  excel: "tabular_standard",
  pdf: "document_standard",
  document: "document_standard",
  image: "media_standard",
  video: "media_standard",
  structured: "structured_standard",
  xml: "structured_standard",
  json: "structured_standard",
  jsonl: "structured_standard",
  ndjson: "structured_standard",
  yaml: "structured_standard",
  yml: "structured_standard",
  tsv: "structured_standard",
};

export function SourceRoutingPanel({ canManage, datasets, sources }: SourceRoutingPanelProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [sourceId, setSourceId] = useState("");
  const [routes, setRoutes] = useState<DataIngestionSourceRoute[]>([]);
  const [catalog, setCatalog] = useState<Record<string, unknown> | null>(null);
  const [plan, setPlan] = useState<DataIngestionSourceRoutePlan | null>(null);
  const [ingestionPlan, setIngestionPlan] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [matchField, setMatchField] = useState("file_type");
  const [matchValue, setMatchValue] = useState("csv");
  const [targetDatasetId, setTargetDatasetId] = useState("");
  const [targetTableId, setTargetTableId] = useState("");
  const [matchingStrategy, setMatchingStrategy] = useState<"schema_match" | "fixed">(
    "schema_match",
  );
  const [templateCode, setTemplateCode] = useState("tabular_standard");
  const [structuredProfiles, setStructuredProfiles] = useState<DataIngestionStructuredProfile[]>(
    [],
  );
  const [structuredProfileId, setStructuredProfileId] = useState("");

  useEffect(() => {
    setSourceId((current) =>
      current && sources.some((source) => source.id === current) ? current : sources[0]?.id || "",
    );
  }, [sources]);

  const load = useCallback(
    async (nextSourceId: string) => {
      if (!nextSourceId) {
        setRoutes([]);
        setCatalog(null);
        setPlan(null);
        setIngestionPlan(null);
        return;
      }
      setLoading(true);
      try {
        const [nextRoutes, nextCatalog, nextProfiles] = await Promise.all([
          dataIngestionService.listSourceRoutes(nextSourceId),
          dataIngestionService.getSourceCatalog(nextSourceId).catch(() => null),
          Promise.resolve(dataIngestionService.listStructuredProfiles?.() ?? []).catch(() => []),
        ]);
        setRoutes(nextRoutes);
        setCatalog(nextCatalog);
        setStructuredProfiles(nextProfiles);
        setPlan(null);
        setIngestionPlan(null);
      } catch (error) {
        message.error(extractRequestErrorMessage(error));
      } finally {
        setLoading(false);
      }
    },
    [message],
  );

  useEffect(() => {
    void load(sourceId);
  }, [load, sourceId]);

  async function testConnection() {
    if (!sourceId) {
      return;
    }
    try {
      await dataIngestionService.testSource(sourceId);
      message.success(t("dataIngestion.sources.passed"));
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  function buildRouteSpec(): DataIngestionSourceRouteSpec | null {
    const value = matchValue.trim();
    if (!value || !targetDatasetId) {
      message.error(t("dataIngestion.sources.routeRequired"));
      return null;
    }
    return {
      match: { [matchField]: value },
      target_dataset_id: targetDatasetId,
      ...(targetTableId ? { target_table_id: targetTableId } : {}),
      matching_strategy: targetTableId ? "fixed" : matchingStrategy,
      template_code: templateCode,
      ...(templateCode === "structured_standard" && structuredProfileId
        ? { structured_profile_id: structuredProfileId }
        : {}),
      enabled: true,
    };
  }

  async function planNewRoute() {
    const route = buildRouteSpec();
    if (!route || !sourceId) {
      return;
    }
    try {
      setPlan(await dataIngestionService.planSourceRoutes(sourceId, [route]));
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function saveNewRoute() {
    const route = buildRouteSpec();
    if (!route || !sourceId || saving) {
      return;
    }
    setSaving(true);
    try {
      await dataIngestionService.createSourceRoutes(sourceId, [route]);
      await load(sourceId);
      message.success(t("dataIngestion.sources.routeSaved"));
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function deleteRoute(routeId: string) {
    try {
      await dataIngestionService.deleteSourceRoute(routeId);
      await load(sourceId);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function createScanPlan() {
    if (!sourceId) {
      return;
    }
    try {
      setIngestionPlan(await dataIngestionService.planSourceIngestion(sourceId));
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  const selectedSource = sources.find((source) => source.id === sourceId);
  const targetDataset = datasets.find((dataset) => dataset.id === targetDatasetId);
  const targetTables = targetDataset?.tables ?? [];
  const catalogItems = [
    ...((catalog?.tables as Array<{ name?: string; kind?: string }> | undefined) ?? []).map(
      (item) => item.name || "",
    ),
    ...((catalog?.files as Array<{ name?: string }> | undefined) ?? []).map(
      (item) => item.name || "",
    ),
    ...((catalog?.entries as Array<{ name?: string }> | undefined) ?? []).map(
      (item) => item.name || "",
    ),
  ].filter(Boolean);
  const catalogSummary = [catalog?.method, catalog?.record_path, catalog?.pagination_type]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" · ");

  return (
    <Card
      extra={
        <Space>
          <Select
            onChange={setSourceId}
            options={sources.map((source) => ({
              label: source.name,
              value: source.id,
            }))}
            placeholder={t("dataIngestion.sources.selectSource")}
            style={{ minWidth: 220 }}
            value={sourceId || undefined}
          />
          <Button
            disabled={!sourceId}
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => void load(sourceId)}
          />
        </Space>
      }
      title={t("dataIngestion.sources.routingTitle")}
    >
      {!selectedSource ? (
        <Empty description={t("dataIngestion.sources.empty")} />
      ) : (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          <Descriptions column={{ md: 2, xs: 1 }} size="small">
            <Descriptions.Item label={t("dataIngestion.sources.type")}>
              {t(`dataIngestion.sourceTypes.${selectedSource.source_type}`, {
                defaultValue: selectedSource.source_type,
              })}
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.sources.status")}>
              <Tag color={selectedSource.status === "ready" ? "green" : "orange"}>
                {t(`dataIngestion.status.${selectedSource.status}`, {
                  defaultValue: selectedSource.status,
                })}
              </Tag>
            </Descriptions.Item>
          </Descriptions>
          <Space wrap>
            <Button disabled={!canManage} onClick={() => void testConnection()}>
              {t("dataIngestion.sources.test")}
            </Button>
            <Button disabled={!routes.length} onClick={() => void createScanPlan()} type="primary">
              {t("dataIngestion.sources.scanPlan")}
            </Button>
          </Space>
          {catalogItems.length ? (
            <Space direction="vertical" size={6}>
              <Space size={[4, 6]} wrap>
                {catalogItems.slice(0, 100).map((item) => (
                  <Tag key={item}>{item}</Tag>
                ))}
              </Space>
              {catalogItems.length > 100 ? (
                <Text type="secondary">
                  {t("dataIngestion.sources.catalogPreviewTruncated", {
                    shown: 100,
                    total: catalogItems.length,
                  })}
                </Text>
              ) : null}
            </Space>
          ) : (
            <Text type="secondary">{catalogSummary || t("dataIngestion.sources.noCatalog")}</Text>
          )}
          <Table<DataIngestionSourceRoute>
            columns={[
              {
                dataIndex: "match",
                render: (value: Record<string, unknown>) =>
                  Object.entries(value)
                    .map(([key, item]) => `${key}=${String(item)}`)
                    .join(" · "),
                title: t("dataIngestion.sources.routeMatch"),
              },
              {
                dataIndex: "target_dataset_name",
                title: t("dataIngestion.agent.targetDataset"),
                render: (value: string, route) => (
                  <Space direction="vertical" size={0}>
                    <Text>{value || route.target_dataset_id}</Text>
                    {route.target_table_name || route.target_table_id ? (
                      <Text type="secondary">
                        {route.target_table_name || route.target_table_id}
                      </Text>
                    ) : null}
                  </Space>
                ),
              },
              {
                dataIndex: "template_code",
                render: (value: string, route) => (
                  <Space direction="vertical" size={0}>
                    <Text>{route.template_name || value}</Text>
                    <Text code>{value}</Text>
                  </Space>
                ),
                title: t("dataIngestion.agent.pipeline"),
              },
              {
                dataIndex: "compatibility_status",
                render: (value: string | undefined, route) => (
                  <Space direction="vertical" size={0}>
                    <Tag
                      color={
                        value === "compatible" ? "green" : value === "unknown" ? "default" : "red"
                      }
                    >
                      {t(`dataIngestion.sources.routeCompatibility.${value || "unknown"}`, {
                        defaultValue: value || "unknown",
                      })}
                    </Tag>
                    {route.compatibility_message ? (
                      <Text type="danger">{route.compatibility_message}</Text>
                    ) : null}
                    {route.dataset_compatibility_status === "warning" ? (
                      <Text type="warning">{route.dataset_compatibility_message}</Text>
                    ) : null}
                  </Space>
                ),
                title: t("dataIngestion.sources.pipelineCompatibility"),
              },
              {
                render: (_, route) => (
                  <Button
                    danger
                    disabled={!canManage}
                    icon={<DeleteOutlined />}
                    onClick={() => void deleteRoute(route.id)}
                    size="small"
                    type="text"
                  />
                ),
                title: t("dataIngestion.actions.delete"),
              },
            ]}
            dataSource={routes}
            pagination={CLIENT_TABLE_PAGINATION}
            rowKey="id"
            size="small"
          />
          <Space wrap>
            <Select
              disabled={!canManage}
              onChange={(value) => {
                setMatchField(value);
                setMatchValue(value === "file_type" ? "csv" : "");
              }}
              options={[
                { label: t("dataIngestion.sources.routeFileType"), value: "file_type" },
                { label: t("dataIngestion.sources.routeTable"), value: "table_name" },
                { label: t("dataIngestion.sources.routeFilename"), value: "filename_pattern" },
              ]}
              value={matchField}
            />
            <Input
              disabled={!canManage}
              onChange={(event) => {
                const value = event.target.value;
                setMatchValue(value);
                if (matchField === "file_type") {
                  const nextTemplate = defaultTemplateByType[value] || "auto";
                  setTemplateCode(nextTemplate);
                  if (nextTemplate !== "structured_standard") {
                    setStructuredProfileId("");
                  }
                }
              }}
              placeholder={t("dataIngestion.sources.routeValue")}
              value={matchValue}
            />
            <Select
              disabled={!canManage}
              onChange={(value) => {
                setTargetDatasetId(value);
                setTargetTableId("");
                setMatchingStrategy("schema_match");
              }}
              options={datasets.map((dataset) => ({
                label: dataset.name,
                value: dataset.id,
              }))}
              placeholder={t("dataIngestion.agent.targetDataset")}
              showSearch
              style={{ minWidth: 220 }}
              value={targetDatasetId || undefined}
            />
            <Select
              disabled={!canManage || !targetDatasetId}
              onChange={(value) => setMatchingStrategy(value)}
              options={[
                {
                  label: t("dataIngestion.sources.matchingStrategies.schema_match"),
                  value: "schema_match",
                },
                {
                  label: t("dataIngestion.sources.matchingStrategies.fixed"),
                  value: "fixed",
                },
              ]}
              style={{ minWidth: 150 }}
              value={matchingStrategy}
            />
            <Select
              allowClear
              disabled={!canManage || !targetDatasetId}
              onChange={(value) => {
                setTargetTableId(String(value || ""));
                setMatchingStrategy(value ? "fixed" : "schema_match");
              }}
              options={targetTables.map((table) => ({
                label: table.display_name,
                value: table.id,
              }))}
              placeholder={t("dataIngestion.sources.routeTargetTable")}
              style={{ minWidth: 200 }}
              value={targetTableId || undefined}
            />
            <Select
              disabled={!canManage}
              onChange={(value) => {
                setTemplateCode(value);
                if (value !== "structured_standard") {
                  setStructuredProfileId("");
                }
              }}
              options={[
                "auto",
                "tabular_standard",
                "structured_standard",
                "ocr_standard",
                "document_standard",
                "media_standard",
              ].map((value) => ({ label: value, value }))}
              value={templateCode}
            />
            {templateCode === "structured_standard" ? (
              <Select
                allowClear
                disabled={!canManage}
                onChange={(value) => setStructuredProfileId(String(value || ""))}
                options={structuredProfiles.map((profile) => ({
                  label: `${profile.name} · v${profile.active_version}`,
                  value: profile.id,
                }))}
                placeholder={t("dataIngestion.structuredProfile.selectProfile")}
                showSearch
                style={{ minWidth: 220 }}
                value={structuredProfileId || undefined}
              />
            ) : null}
            <Button disabled={!canManage} onClick={() => void planNewRoute()}>
              {t("dataIngestion.sources.planRoute")}
            </Button>
            <Button
              disabled={!canManage}
              icon={<PlusOutlined />}
              loading={saving}
              onClick={() => void saveNewRoute()}
              type="primary"
            >
              {t("dataIngestion.sources.saveRoute")}
            </Button>
          </Space>
          {plan?.warnings.length ? (
            <Alert
              description={plan.warnings.join("；")}
              message={t("dataIngestion.sources.routeWarnings")}
              showIcon
              type="warning"
            />
          ) : null}
          {plan ? (
            <Table
              columns={[
                {
                  dataIndex: "match",
                  render: (value: Record<string, unknown>) =>
                    Object.entries(value)
                      .map(([key, item]) => `${key}=${String(item)}`)
                      .join(" · "),
                  title: t("dataIngestion.sources.routeMatch"),
                },
                {
                  dataIndex: "target_dataset_name",
                  title: t("dataIngestion.agent.targetDataset"),
                },
                {
                  render: (_, route) => (
                    <Space direction="vertical" size={0}>
                      <Text>{route.template_name || route.template_code}</Text>
                      <Text code>{route.template_code}</Text>
                    </Space>
                  ),
                  title: t("dataIngestion.agent.pipeline"),
                },
                {
                  dataIndex: "compatibility_status",
                  render: (value: string, route) => (
                    <Space direction="vertical" size={0}>
                      <Tag
                        color={
                          value === "compatible" ? "green" : value === "unknown" ? "default" : "red"
                        }
                      >
                        {t(`dataIngestion.sources.routeCompatibility.${value}`, {
                          defaultValue: value,
                        })}
                      </Tag>
                      {route.compatibility_message ? (
                        <Text type="danger">{route.compatibility_message}</Text>
                      ) : null}
                    </Space>
                  ),
                  title: t("dataIngestion.sources.pipelineCompatibility"),
                },
              ]}
              dataSource={plan.routes}
              pagination={CLIENT_TABLE_PAGINATION}
              rowKey="signature"
              size="small"
            />
          ) : null}
          {ingestionPlan ? (
            <>
              <Paragraph type="secondary">{t("dataIngestion.sources.scanPlanHint")}</Paragraph>
              <pre>{JSON.stringify(ingestionPlan, null, 2)}</pre>
            </>
          ) : null}
        </Space>
      )}
    </Card>
  );
}
