/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DownloadOutlined, PartitionOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Input,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { formatDateTimeYmdHms } from "@/framework/i18n/format";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { ReportExportModal } from "@/modules/report-graph/components/ReportExportModal";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { ReportGraphCollection } from "@/modules/report-graph/types/report-graph";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type { DataIngestionDatasetVersion } from "@/modules/data-ingestion/types/data-ingestion";

const { Text } = Typography;

type GraphVersionRow = DataIngestionDatasetVersion & {
  actor?: string;
  dataset_name?: string;
  source_type?: string;
};

const GRAPH_VERSION_OPERATIONS = [
  "create_collection",
  "ingest_report",
  "ingest_retry",
  "ingest_reingest",
  "manual_entity_create",
  "manual_entity_update",
  "manual_entity_delete",
  "manual_assertion_create",
  "manual_assertion_update",
  "manual_assertion_delete",
  "delete_collection",
  "restore_collection",
];

interface ReportGraphVersionManagementPanelProps {
  initialGraphId?: string;
  onOpenGraph: (graphId: string) => void;
  spaceId: string;
}

function formatTime(value?: string | null) {
  return value ? formatDateTimeYmdHms(value) : "-";
}

export function ReportGraphVersionManagementPanel({
  initialGraphId = "",
  onOpenGraph,
  spaceId,
}: ReportGraphVersionManagementPanelProps) {
  const { t } = useTranslation();
  const [collections, setCollections] = useState<ReportGraphCollection[]>([]);
  const [rows, setRows] = useState<GraphVersionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({
    current_versions: 0,
    history_versions: 0,
    latest_updated_at: null as string | null,
    libraries: 0,
  });
  const [graphFilter, setGraphFilter] = useState(initialGraphId);
  const [scopeFilter, setScopeFilter] = useState("");
  const [operationFilter, setOperationFilter] = useState("");
  const [startedAfter, setStartedAfter] = useState("");
  const [startedBefore, setStartedBefore] = useState("");
  const [detailRow, setDetailRow] = useState<GraphVersionRow | null>(null);
  const [exportGraphId, setExportGraphId] = useState("");
  const previousGraphIdRef = useRef("");

  useEffect(() => {
    setGraphFilter(initialGraphId);
  }, [initialGraphId]);

  const loadCollections = useCallback(async () => {
    if (!spaceId) {
      setCollections([]);
      return;
    }
    reportGraphService.setActiveSpace(spaceId);
    const items = await reportGraphService.listGraphCollections({
      includeDeleted: true,
    });
    setCollections(items);
  }, [spaceId]);

  const loadVersions = useCallback(
    async (targetPage: number) => {
      if (!spaceId) {
        setRows([]);
        setTotal(0);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const result = await dataIngestionService.listAllVersions({
          assetType: "report_graph",
          graphId: graphFilter || undefined,
          scope: scopeFilter || undefined,
          operationType: operationFilter || undefined,
          startedAfter: startedAfter || undefined,
          startedBefore: startedBefore || undefined,
          page: targetPage,
          pageSize,
        });
        setRows(result.items);
        setTotal(result.total);
        setPage(result.page);
        setStats({
          current_versions: result.stats.current_versions,
          history_versions: result.stats.history_versions,
          latest_updated_at: result.stats.latest_updated_at,
          libraries: result.stats.datasets_with_versions,
        });
      } catch (loadError) {
        setError(extractRequestErrorMessage(loadError));
      } finally {
        setLoading(false);
      }
    },
    [graphFilter, operationFilter, pageSize, scopeFilter, spaceId, startedAfter, startedBefore],
  );

  useEffect(() => {
    if (!spaceId) {
      setCollections([]);
      return;
    }
    void loadCollections().catch((loadError) => {
      setError(extractRequestErrorMessage(loadError));
    });
  }, [loadCollections, spaceId]);

  useEffect(() => {
    if (!spaceId) {
      return;
    }
    setPage(1);
    void loadVersions(1);
  }, [loadVersions, spaceId]);

  const collectionById = useMemo(
    () => new Map(collections.map((item) => [item.id, item])),
    [collections],
  );

  const openExport = (row: GraphVersionRow) => {
    previousGraphIdRef.current = reportGraphService.rememberedGraphId();
    reportGraphService.setActiveSpace(spaceId);
    reportGraphService.setActiveGraph(row.graph_id || "");
    setExportGraphId(row.graph_id || "");
  };

  const closeExport = () => {
    setExportGraphId("");
    reportGraphService.setActiveGraph(previousGraphIdRef.current);
  };

  const columns: ColumnsType<GraphVersionRow> = [
    {
      title: t("dataIngestion.versionManagement.columns.graphLibrary"),
      key: "graphLibrary",
      width: 230,
      render: (_, row) => {
        const collection = collectionById.get(row.graph_id || "");
        const deleted = collection?.lifecycle_status === "deleted";
        return (
          <Space direction="vertical" size={2}>
            <Space size={6} wrap>
              <Text strong>{row.dataset_name || row.graph_id || "-"}</Text>
              <Tag color="purple">{t("dataIngestion.assets.types.report_graph_collection")}</Tag>
              {deleted ? (
                <Tag color="red">{t("dataIngestion.versionManagement.graph.deleted")}</Tag>
              ) : null}
            </Space>
            <Text type="secondary" copyable={{ text: row.graph_id || "" }}>
              {row.graph_id}
            </Text>
          </Space>
        );
      },
    },
    {
      title: t("dataIngestion.runs.version"),
      key: "version",
      width: 150,
      render: (_, row) => (
        <Space wrap>
          <Text strong>v{row.version_number || "-"}</Text>
          {row.is_current ? (
            <Tag color="green">{t("dataIngestion.versions.current")}</Tag>
          ) : (
            <Tag>{t("dataIngestion.versions.history")}</Tag>
          )}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.versionManagement.columns.operation"),
      dataIndex: "operation_type",
      key: "operation",
      width: 180,
      render: (value: string) => (
        <Tag color={value.startsWith("manual_") ? "blue" : "geekblue"}>
          {t(`dataIngestion.versions.operations.${value}`, {
            defaultValue: value,
          })}
        </Tag>
      ),
    },
    {
      title: t("dataIngestion.versionManagement.columns.changeReason"),
      dataIndex: "change_reason",
      key: "changeReason",
      ellipsis: true,
      render: (value: string) => value || "-",
    },
    {
      title: t("dataIngestion.versionManagement.columns.actor"),
      dataIndex: "actor",
      key: "actor",
      width: 150,
      ellipsis: true,
      render: (value: string) => value || "-",
    },
    {
      title: t("dataIngestion.versionManagement.columns.createdAt"),
      dataIndex: "created_at",
      key: "createdAt",
      width: 180,
      render: formatTime,
    },
    {
      title: t("dataIngestion.provenance.action"),
      key: "actions",
      fixed: "right",
      width: 300,
      render: (_, row) => {
        const collection = collectionById.get(row.graph_id || "");
        return (
          <Space wrap size={2}>
            <Button onClick={() => setDetailRow(row)} size="small" type="link">
              {t("dataIngestion.versions.detail")}
            </Button>
            {collection?.lifecycle_status !== "deleted" ? (
              <Button
                icon={<PartitionOutlined />}
                onClick={() => onOpenGraph(row.graph_id || "")}
                size="small"
                type="link"
              >
                {t("dataIngestion.versionManagement.graph.openGraph")}
              </Button>
            ) : null}
            <Button
              icon={<DownloadOutlined />}
              onClick={() => openExport(row)}
              size="small"
              type="link"
            >
              {t("dataIngestion.versionManagement.graph.exportReports")}
            </Button>
          </Space>
        );
      },
    },
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Alert
        description={t("dataIngestion.versionManagement.graph.description")}
        message={t("dataIngestion.versionManagement.graph.title")}
        showIcon
        type="info"
      />
      <Row gutter={[16, 16]}>
        <Col md={6} xs={12}>
          <Card>
            <Statistic
              title={t("dataIngestion.versionManagement.graph.stats.libraries")}
              value={stats.libraries}
            />
          </Card>
        </Col>
        <Col md={6} xs={12}>
          <Card>
            <Statistic
              title={t("dataIngestion.versions.stats.current")}
              value={stats.current_versions}
            />
          </Card>
        </Col>
        <Col md={6} xs={12}>
          <Card>
            <Statistic
              title={t("dataIngestion.versions.stats.history")}
              value={stats.history_versions}
            />
          </Card>
        </Col>
        <Col md={6} xs={12}>
          <Card>
            <Statistic
              title={t("dataIngestion.versions.stats.latest")}
              value={formatTime(stats.latest_updated_at)}
            />
          </Card>
        </Col>
      </Row>
      <Card
        extra={
          <Button
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => {
              void loadCollections();
              void loadVersions(page);
            }}
          >
            {t("dataIngestion.actions.refresh")}
          </Button>
        }
        title={t("dataIngestion.versionManagement.graph.historyTitle")}
      >
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          {error ? <Alert message={error} showIcon type="error" /> : null}
          <Space wrap>
            <Select
              allowClear
              onChange={(value) => setGraphFilter(String(value || ""))}
              options={collections.map((collection) => ({
                label: `${collection.name} · v${collection.current_version_number ?? 1}${
                  collection.lifecycle_status === "deleted"
                    ? ` · ${t("dataIngestion.versionManagement.graph.deleted")}`
                    : ""
                }`,
                value: collection.id,
              }))}
              placeholder={t("dataIngestion.versionManagement.columns.graphLibrary")}
              showSearch
              style={{ width: 260 }}
              value={graphFilter || undefined}
            />
            <Select
              allowClear
              onChange={(value) => setScopeFilter(String(value || ""))}
              options={[
                { label: t("dataIngestion.versions.current"), value: "current" },
                { label: t("dataIngestion.versions.history"), value: "history" },
              ]}
              placeholder={t("dataIngestion.versions.scope")}
              style={{ width: 150 }}
              value={scopeFilter || undefined}
            />
            <Select
              allowClear
              onChange={(value) => setOperationFilter(String(value || ""))}
              options={GRAPH_VERSION_OPERATIONS.map((value) => ({
                label: t(`dataIngestion.versions.operations.${value}`, {
                  defaultValue: value,
                }),
                value,
              }))}
              placeholder={t("dataIngestion.versionManagement.columns.operation")}
              style={{ width: 200 }}
              value={operationFilter || undefined}
            />
            <Input
              onChange={(event) => setStartedAfter(event.target.value)}
              type="datetime-local"
              value={startedAfter}
            />
            <Input
              onChange={(event) => setStartedBefore(event.target.value)}
              type="datetime-local"
              value={startedBefore}
            />
          </Space>
          <Table
            columns={columns}
            dataSource={rows}
            loading={loading}
            locale={{
              emptyText: t("dataIngestion.versionManagement.graph.empty"),
            }}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize);
              },
            }}
            rowKey={(row) => `${row.graph_id}:${row.run_id}`}
            scroll={{ x: 1320 }}
          />
        </Space>
      </Card>
      <Drawer
        destroyOnHidden
        onClose={() => setDetailRow(null)}
        open={Boolean(detailRow)}
        title={t("dataIngestion.versions.detailTitle", {
          version: detailRow?.version_number ?? "-",
        })}
        width="min(860px, 96vw)"
      >
        {detailRow ? (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label={t("dataIngestion.versionManagement.columns.graphLibrary")}>
                {detailRow.dataset_name || detailRow.graph_id}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.version")}>
                v{detailRow.version_number}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.versionManagement.columns.operation")}>
                {t(`dataIngestion.versions.operations.${detailRow.operation_type}`, {
                  defaultValue: detailRow.operation_type,
                })}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.versionManagement.columns.actor")}>
                {detailRow.actor || "-"}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.versionManagement.columns.createdAt")}>
                {formatTime(detailRow.created_at)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.versionManagement.columns.changeReason")}>
                {detailRow.change_reason || "-"}
              </Descriptions.Item>
            </Descriptions>
            <Card size="small" title={t("dataIngestion.versionManagement.graph.snapshot")}>
              <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                {JSON.stringify(detailRow.snapshot || {}, null, 2)}
              </pre>
            </Card>
          </Space>
        ) : null}
      </Drawer>
      <ReportExportModal
        graphId={exportGraphId || undefined}
        onClose={closeExport}
        open={Boolean(exportGraphId)}
      />
    </Space>
  );
}
