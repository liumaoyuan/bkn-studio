/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DownloadOutlined, ExportOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Input,
  Modal,
  Progress,
  Row,
  Select,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { formatDateTimeYmdHms } from "@/framework/i18n/format";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  EllipsisCodeCell,
  RecordPayloadCell,
} from "@/modules/data-ingestion/components/RecordDisplayCells";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import { VersionRecordsManager } from "@/modules/data-ingestion/components/VersionRecordsManager";
import { versionFileNames } from "@/modules/data-ingestion/lib/version-display";
import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
  DataIngestionDatasetTable,
  DataIngestionDatasetVersion,
  DataIngestionExportTask,
  DataIngestionPipelineTemplate,
} from "@/modules/data-ingestion/types/data-ingestion";

const { Text } = Typography;
type VersionExportFormat = "csv" | "xlsx" | "json" | "jsonl" | "zip";

type VersionRow = DataIngestionDatasetVersion & {
  dataset_name?: string;
  batch_id?: string;
  source_type?: string;
};
type DatasetVersionGroup = {
  key: string;
  dataset_id: string;
  dataset_name: string;
  versions: VersionRow[];
  table_count: number;
  current_dataset_version: number | null;
  latest_at: string;
};

interface VersionManagementPanelProps {
  assetType?: "dataset" | "report_graph" | "all";
  datasets: DataIngestionDataset[];
  initialDatasetId?: string;
  initialSourceType?: string;
  onDataChanged?: () => void;
  onOpenDataset: (datasetId: string, tableId?: string) => void;
  spaceId: string;
  templates: DataIngestionPipelineTemplate[];
}

function formatTime(value?: string | null) {
  return value ? formatDateTimeYmdHms(value) : "-";
}

function textValue(value: unknown, fallback = "-") {
  if (typeof value === "string") return value || fallback;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null || value === undefined) return fallback;
  try {
    return JSON.stringify(value) || fallback;
  } catch {
    return fallback;
  }
}

function numberValue(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function statusColor(status: string) {
  if (status === "success") return "green";
  if (status === "failed") return "red";
  if (["queued", "running"].includes(status)) return "blue";
  return "default";
}

export function VersionManagementPanel({
  assetType = "dataset",
  datasets,
  initialDatasetId = "",
  initialSourceType = "",
  onDataChanged,
  onOpenDataset,
  spaceId,
  templates,
}: VersionManagementPanelProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [rows, setRows] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [expandedDatasetKeys, setExpandedDatasetKeys] = useState<string[]>([]);
  const [stats, setStats] = useState({
    datasets_with_versions: 0,
    current_versions: 0,
    history_versions: 0,
    duplicate_skips: 0,
    latest_updated_at: null as string | null,
  });
  const [datasetFilter, setDatasetFilter] = useState(initialDatasetId);
  const [scopeFilter, setScopeFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState(initialSourceType);
  const [startedAfter, setStartedAfter] = useState("");
  const [startedBefore, setStartedBefore] = useState("");
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([]);
  const [detailRow, setDetailRow] = useState<VersionRow | null>(null);
  const [detailTable, setDetailTable] = useState<DataIngestionDatasetTable | null>(null);
  const [detailRecords, setDetailRecords] = useState<DataIngestionDatasetRecord[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareResult, setCompareResult] = useState<Record<string, unknown> | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<VersionRow | null>(null);
  const [restorePreview, setRestorePreview] = useState<Record<string, unknown> | null>(null);
  const [restoreReason, setRestoreReason] = useState("");
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [exportTarget, setExportTarget] = useState<VersionRow | null>(null);
  const [exportFormat, setExportFormat] = useState<VersionExportFormat>("xlsx");
  const [exportStarting, setExportStarting] = useState(false);
  const [exportTask, setExportTask] = useState<DataIngestionExportTask | null>(null);
  const detailRequestIdRef = useRef(0);

  const loadVersions = useCallback(
    async (targetPage: number) => {
      if (!spaceId) return;
      setLoading(true);
      setError("");
      try {
        const collected: VersionRow[] = [];
        let serverPage = 1;
        let serverTotal = 0;
        let nextStats: typeof stats | null = null;
        for (;;) {
          const result = await dataIngestionService.listAllVersions({
            datasetId: datasetFilter || undefined,
            assetType: assetType === "all" ? undefined : assetType,
            scope: scopeFilter || undefined,
            sourceType: sourceFilter || undefined,
            startedAfter: startedAfter || undefined,
            startedBefore: startedBefore || undefined,
            page: serverPage,
            pageSize: 1000,
          });
          collected.push(...result.items);
          serverTotal = Number(result.total || 0);
          nextStats = result.stats;
          if (!result.items.length || collected.length >= serverTotal) {
            break;
          }
          serverPage += 1;
        }
        setRows(Array.from(new Map(collected.map((item) => [item.run_id, item])).values()));
        setPage(targetPage);
        if (nextStats) {
          setStats(nextStats);
        }
      } catch (loadError) {
        setError(extractRequestErrorMessage(loadError));
      } finally {
        setLoading(false);
      }
    },
    [assetType, datasetFilter, scopeFilter, sourceFilter, spaceId, startedAfter, startedBefore],
  );

  useEffect(() => {
    if (initialDatasetId) {
      setDatasetFilter(initialDatasetId);
    }
  }, [initialDatasetId]);

  useEffect(() => {
    setSourceFilter(initialSourceType);
  }, [initialSourceType]);

  useEffect(() => {
    setSelectedRunIds([]);
    setPage(1);
  }, [datasetFilter, scopeFilter, sourceFilter, startedAfter, startedBefore]);

  useEffect(() => {
    setExpandedDatasetKeys(datasetFilter ? [`dataset:${datasetFilter}`] : []);
  }, [datasetFilter]);

  useEffect(() => {
    if (!spaceId) return;
    setPage(1);
    void loadVersions(1);
  }, [loadVersions, spaceId]);

  useEffect(() => {
    if (!exportTask || !["queued", "running"].includes(exportTask.status)) return;
    const timer = window.setInterval(() => {
      void dataIngestionService
        .getDatasetExport(exportTask.id)
        .then(setExportTask)
        .catch(() => undefined);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [exportTask]);

  async function openDetail(row: VersionRow) {
    const requestId = ++detailRequestIdRef.current;
    setDetailRow(row);
    setDetailTable(null);
    setDetailRecords([]);
    setDetailError("");
    setDetailLoading(true);
    try {
      const items: DataIngestionDatasetRecord[] = [];
      let pageNumber = 1;
      for (;;) {
        const result = await dataIngestionService.listTableVersionRecordsForSpace(
          spaceId,
          row.dataset_id,
          row.table_id,
          row.run_id,
          { page: pageNumber, pageSize: 200 },
        );
        if (requestId !== detailRequestIdRef.current) return;
        if (result.table) {
          setDetailTable(result.table);
        }
        items.push(...result.items);
        if (!result.items.length || items.length >= result.total) {
          break;
        }
        pageNumber += 1;
      }
      if (requestId !== detailRequestIdRef.current) return;
      setDetailRecords(items);
    } catch (loadError) {
      if (requestId !== detailRequestIdRef.current) return;
      setDetailError(extractRequestErrorMessage(loadError));
    } finally {
      if (requestId === detailRequestIdRef.current) {
        setDetailLoading(false);
      }
    }
  }

  function closeDetailDrawer() {
    detailRequestIdRef.current += 1;
    setDetailRow(null);
    setDetailTable(null);
    setDetailRecords([]);
    setDetailError("");
    setDetailLoading(false);
    setCompareOpen(false);
    setCompareLoading(false);
    setCompareResult(null);
    setRestoreTarget(null);
    setRestorePreview(null);
    setRestoreReason("");
    setRestoreLoading(false);
  }

  async function compareSelected() {
    if (selectedRunIds.length !== 2) return;
    const left = rows.find((item) => item.run_id === selectedRunIds[0]);
    const right = rows.find((item) => item.run_id === selectedRunIds[1]);
    if (
      !left ||
      !right ||
      left.dataset_id !== right.dataset_id ||
      left.table_id !== right.table_id
    ) {
      message.warning(t("dataIngestion.versions.compareSameTable"));
      return;
    }
    setCompareOpen(true);
    setCompareResult(null);
    setCompareLoading(true);
    try {
      setCompareResult(
        await dataIngestionService.compareTableVersionsForSpace(
          spaceId,
          left.dataset_id,
          left.table_id,
          left.run_id,
          right.run_id,
        ),
      );
    } catch (compareError) {
      message.error(extractRequestErrorMessage(compareError));
    } finally {
      setCompareLoading(false);
    }
  }

  async function openRestore(row: VersionRow) {
    setRestoreTarget(row);
    setRestorePreview(null);
    setRestoreReason("");
    setRestoreLoading(true);
    try {
      setRestorePreview(
        await dataIngestionService.restorePreviewTableVersionForSpace(
          spaceId,
          row.dataset_id,
          row.table_id,
          row.run_id,
        ),
      );
    } catch (restoreError) {
      message.error(extractRequestErrorMessage(restoreError));
      setRestoreTarget(null);
    } finally {
      setRestoreLoading(false);
    }
  }

  async function confirmRestore() {
    if (!restoreTarget || !restorePreview) return;
    setRestoreLoading(true);
    try {
      const result = await dataIngestionService.restoreTableVersionForSpace(
        spaceId,
        restoreTarget.dataset_id,
        restoreTarget.table_id,
        restoreTarget.run_id,
        {
          expected_current_run_id: textValue(restorePreview.current_run_id, ""),
          reason: restoreReason.trim(),
          confirm: true,
        },
      );
      message.success(
        result.no_change
          ? t("dataIngestion.versions.restoreNoChange")
          : t("dataIngestion.versions.restored", {
              version: result.new_version_number,
            }),
      );
      setRestoreTarget(null);
      await loadVersions(page);
      onDataChanged?.();
    } catch (restoreError) {
      message.error(extractRequestErrorMessage(restoreError));
    } finally {
      setRestoreLoading(false);
    }
  }

  function exportVersion(row: VersionRow) {
    setExportFormat("xlsx");
    setExportTarget(row);
  }

  async function startVersionExport() {
    if (!exportTarget) return;
    setExportStarting(true);
    try {
      const task = await dataIngestionService.createDatasetExport(exportTarget.dataset_id, {
        table_ids: [exportTarget.table_id],
        export_format: exportFormat,
        profile: "clean",
        include_history: true,
        include_raw: false,
        filters: { run_id: exportTarget.run_id },
      });
      setExportTarget(null);
      setExportTask(task);
    } catch (exportError) {
      message.error(extractRequestErrorMessage(exportError));
    } finally {
      setExportStarting(false);
    }
  }

  async function restoreDeletedDataset(row: VersionRow) {
    try {
      await dataIngestionService.restoreDataset(row.dataset_id, {
        reason: t("dataIngestion.versions.restoreDatasetReason"),
        confirm: true,
      });
      message.success(t("dataIngestion.versions.datasetRestored"));
      closeDetailDrawer();
      await loadVersions(1);
      onDataChanged?.();
    } catch (restoreError) {
      message.error(extractRequestErrorMessage(restoreError));
    }
  }

  async function restoreDeletedTable(row: VersionRow) {
    try {
      await dataIngestionService.restoreDatasetTable(row.dataset_id, row.table_id, {
        reason: t("dataIngestion.versions.restoreTableReason"),
        confirm: true,
      });
      message.success(t("dataIngestion.versions.tableRestored"));
      closeDetailDrawer();
      await loadVersions(1);
      onDataChanged?.();
    } catch (restoreError) {
      message.error(extractRequestErrorMessage(restoreError));
    }
  }

  async function restoreDeletedGraph(row: VersionRow) {
    if (!row.graph_id) return;
    try {
      await dataIngestionService.restoreReportGraphCollection(
        row.graph_id,
        t("dataIngestion.versions.restoreDatasetReason"),
      );
      message.success(t("dataIngestion.assets.restoreGraphSuccess"));
      await loadVersions(1);
      onDataChanged?.();
    } catch (restoreError) {
      message.error(extractRequestErrorMessage(restoreError));
    }
  }

  const templateLabel = useCallback(
    (code?: string) => templates.find((template) => template.code === code)?.name || code || "-",
    [templates],
  );

  const sourceLabel = useCallback(
    (source?: string) =>
      source
        ? t(`dataIngestion.versions.sources.${source}`, {
            defaultValue: source,
          })
        : "-",
    [t],
  );

  const versionFileLabel = useCallback(
    (row: VersionRow) => {
      const names = versionFileNames(row);
      if (!names.length) return "-";
      return names.length > 1
        ? t("dataIngestion.versions.fileGroupSummary", {
            first: names[0],
            count: names.length,
          })
        : names[0];
    },
    [t],
  );

  const datasetGroups = useMemo<DatasetVersionGroup[]>(() => {
    const grouped = new Map<string, VersionRow[]>();
    for (const row of rows) {
      const key =
        row.asset_type === "report_graph_collection"
          ? `graph:${row.graph_id || row.run_id}`
          : `dataset:${row.dataset_id}`;
      grouped.set(key, [...(grouped.get(key) ?? []), row]);
    }
    return [...grouped.entries()]
      .map(([key, versions]) => {
        const currentVersions = versions
          .filter((item) => item.is_current)
          .map((item) => Number(item.dataset_version_number || item.version_number || 0))
          .filter((item) => item > 0);
        return {
          key,
          dataset_id: versions[0]?.dataset_id || "",
          dataset_name:
            versions[0]?.dataset_name || versions[0]?.dataset_id || versions[0]?.graph_id || "-",
          versions: [...versions].sort(
            (left, right) =>
              String(left.table_name || "").localeCompare(String(right.table_name || "")) ||
              Number(right.version_number || 0) - Number(left.version_number || 0) ||
              String(right.created_at || "").localeCompare(String(left.created_at || "")),
          ),
          table_count: new Set(versions.map((item) => item.table_id).filter(Boolean)).size,
          current_dataset_version: currentVersions.length ? Math.max(...currentVersions) : null,
          latest_at:
            versions
              .map((item) => item.created_at || "")
              .sort()
              .at(-1) || "",
        };
      })
      .sort(
        (left, right) =>
          right.latest_at.localeCompare(left.latest_at) ||
          left.dataset_name.localeCompare(right.dataset_name),
      );
  }, [rows]);

  const visibleDatasetGroups = useMemo(
    () => datasetGroups.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize),
    [datasetGroups, page, pageSize],
  );

  const datasetColumns: ColumnsType<DatasetVersionGroup> = [
    {
      title: t("dataIngestion.catalog.dataset"),
      dataIndex: "dataset_name",
      key: "dataset",
      ellipsis: true,
      render: (value: string, group) => (
        <Button
          onClick={() => {
            if (group.dataset_id) {
              closeDetailDrawer();
              onOpenDataset(group.dataset_id);
            }
          }}
          type="link"
        >
          {value || group.dataset_id}
        </Button>
      ),
    },
    {
      title: t("dataIngestion.versionManagement.dataset.currentVersion"),
      key: "datasetVersion",
      width: 170,
      render: (_, group) => (
        <Space wrap>
          <Text strong>v{group.current_dataset_version ?? "-"}</Text>
          <Tag color="green">{t("dataIngestion.versions.current")}</Tag>
        </Space>
      ),
    },
    {
      title: t("dataIngestion.versionManagement.dataset.tableCount"),
      key: "tableCount",
      width: 130,
      render: (_, group) => <Tag>{group.table_count}</Tag>,
    },
    {
      title: t("dataIngestion.versionManagement.dataset.versionCount"),
      key: "versionCount",
      width: 150,
      render: (_, group) => <Tag color="blue">{group.versions.length}</Tag>,
    },
    {
      title: t("dataIngestion.versionManagement.dataset.latestAt"),
      dataIndex: "latest_at",
      key: "latestAt",
      width: 190,
      render: formatTime,
    },
  ];

  const columns: ColumnsType<VersionRow> = [
    {
      title: t("dataIngestion.detail.tableName"),
      dataIndex: "table_name",
      key: "table",
      width: 160,
      ellipsis: true,
      render: (value: string, row) =>
        row.asset_type === "report_graph_collection" ? "-" : value || "-",
    },
    {
      title: t("dataIngestion.runs.version"),
      key: "version",
      width: 140,
      render: (_, row) => (
        <Space wrap>
          {row.asset_type === "report_graph_collection" ? (
            <Text strong>v{row.version_number || "-"}</Text>
          ) : (
            <>
              <Text strong>
                {`${t("dataIngestion.versions.tableVersionShort")} ${
                  row.version_number ? `v${row.version_number}` : "-"
                }`}
              </Text>
              <Text type="secondary">
                {`${t("dataIngestion.versions.datasetVersionShort")} v${
                  row.dataset_version_number || "-"
                }`}
              </Text>
            </>
          )}
          {row.is_current ? (
            <Tag color="green">{t("dataIngestion.versions.current")}</Tag>
          ) : (
            <Tag>{t("dataIngestion.versions.history")}</Tag>
          )}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.runs.status"),
      dataIndex: "status",
      key: "status",
      width: 100,
      render: (value: string) => (
        <Tag color={statusColor(value)}>
          {t(`dataIngestion.status.${value}`, { defaultValue: value })}
        </Tag>
      ),
    },
    {
      title: t("dataIngestion.import.fileName"),
      dataIndex: "source_object",
      key: "source",
      width: 240,
      ellipsis: { showTitle: false },
      render: (value: string, row) => {
        const names = versionFileNames(row);
        return <span title={names.join("\n") || value || "-"}>{versionFileLabel(row)}</span>;
      },
    },
    {
      title: t("dataIngestion.versions.changeSummary"),
      key: "counts",
      width: 230,
      render: (_, row) => (
        <Space wrap size={4}>
          <Tag color="green">
            {t("dataIngestion.runs.inserted")} {row.inserted_count}
          </Tag>
          <Tag color="blue">
            {t("dataIngestion.runs.updated")} {row.updated_count}
          </Tag>
          {row.deleted_count ? (
            <Tag color="red">
              {t("dataIngestion.versions.deletedCount", {
                count: row.deleted_count,
              })}
            </Tag>
          ) : null}
          <Tag>
            {t("dataIngestion.runs.duplicates")} {row.duplicate_count}
          </Tag>
          {row.error_count ? (
            <Tag color="red">
              {t("dataIngestion.status.failed")} {row.error_count}
            </Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.versions.pipeline"),
      key: "pipeline",
      width: 180,
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Text>
            {row.operation_type && row.operation_type !== "ingest"
              ? t(`dataIngestion.versions.operations.${row.operation_type}`, {
                  defaultValue: row.operation_type,
                })
              : templateLabel(row.template_code)}
          </Text>
          <Text type="secondary">
            {t("dataIngestion.versions.source")}：{sourceLabel(row.source_type)}
          </Text>
          {row.change_reason ? (
            <Text ellipsis={{ tooltip: row.change_reason }} type="secondary">
              {row.change_reason}
            </Text>
          ) : null}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.runs.startedAt"),
      dataIndex: "created_at",
      key: "createdAt",
      width: 170,
      render: formatTime,
    },
    {
      title: t("dataIngestion.provenance.action"),
      key: "actions",
      fixed: "right",
      width: 280,
      render: (_, row) => (
        <Space wrap>
          {row.table_id ? (
            <Button onClick={() => void openDetail(row)} size="small" type="link">
              {t("dataIngestion.versions.detail")}
            </Button>
          ) : row.asset_type === "report_graph_collection" ? (
            <Tag color="purple">{t("dataIngestion.assets.types.report_graph_collection")}</Tag>
          ) : row.template_code === "report_graph_standard" ? (
            <Tag color="blue">{t("dataIngestion.versions.reportGraphIndependent")}</Tag>
          ) : (
            <Text type="secondary">-</Text>
          )}
          {row.asset_type !== "report_graph_collection" &&
          row.operation_type !== "delete_dataset" &&
          row.operation_type !== "delete_table" &&
          row.operation_type !== "permanent_delete_table" ? (
            <Button
              onClick={() => {
                closeDetailDrawer();
                onOpenDataset(row.dataset_id, row.table_id);
              }}
              size="small"
              type="link"
            >
              {t("dataIngestion.versions.viewCurrent")}
            </Button>
          ) : null}
          {row.can_restore &&
          (row.asset_type === "report_graph_collection" || !row.is_current) &&
          row.operation_type !== "delete_table" ? (
            <Button
              onClick={() =>
                row.asset_type === "report_graph_collection"
                  ? void restoreDeletedGraph(row)
                  : void openRestore(row)
              }
              size="small"
              type="link"
            >
              {t("dataIngestion.versions.restore")}
            </Button>
          ) : null}
          {row.operation_type === "delete_dataset" ? (
            <Button onClick={() => void restoreDeletedDataset(row)} size="small" type="link">
              {t("dataIngestion.versions.restoreDataset")}
            </Button>
          ) : null}
          {row.operation_type === "delete_table" ? (
            <Button onClick={() => void restoreDeletedTable(row)} size="small" type="link">
              {t("dataIngestion.versions.restoreTable")}
            </Button>
          ) : null}
          {row.asset_type !== "report_graph_collection" ? (
            <Button
              icon={<ExportOutlined />}
              onClick={() => exportVersion(row)}
              size="small"
              type="link"
            >
              {t("dataIngestion.export.titleShort")}
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  const detailColumns = useMemo<ColumnsType<DataIngestionDatasetRecord>>(
    () => [
      {
        title: t("dataIngestion.contract.stableRecordId"),
        dataIndex: "stable_record_id",
        key: "stable",
        width: 200,
        render: (value: string) => <EllipsisCodeCell value={value} />,
      },
      {
        title: t("dataIngestion.provenance.payload"),
        dataIndex: "payload",
        key: "payload",
        width: 680,
        render: (value: unknown) => <RecordPayloadCell value={value} />,
      },
      {
        title: t("dataIngestion.versions.changeType"),
        dataIndex: "change_type",
        key: "change",
        width: 120,
        render: (value: string) => (value ? <Tag>{value}</Tag> : "-"),
      },
    ],
    [t],
  );
  const firstSelectedVersion = rows.find((row) => row.run_id === selectedRunIds[0]);

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Row gutter={[16, 16]}>
        <Col md={4} xs={12}>
          <Card>
            <Statistic
              title={t("dataIngestion.versions.stats.datasets")}
              value={stats.datasets_with_versions}
            />
          </Card>
        </Col>
        <Col md={5} xs={12}>
          <Card>
            <Statistic
              title={t("dataIngestion.versions.stats.current")}
              value={stats.current_versions}
            />
          </Card>
        </Col>
        <Col md={5} xs={12}>
          <Card>
            <Statistic
              title={t("dataIngestion.versions.stats.history")}
              value={stats.history_versions}
            />
          </Card>
        </Col>
        <Col md={5} xs={12}>
          <Card>
            <Statistic
              title={t("dataIngestion.versions.stats.duplicates")}
              value={stats.duplicate_skips}
            />
          </Card>
        </Col>
        <Col md={5} xs={24}>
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
          <Space wrap>
            <Button
              disabled={selectedRunIds.length !== 2}
              loading={compareLoading}
              onClick={() => void compareSelected()}
            >
              {t("dataIngestion.versions.compare")}
            </Button>
            <Button
              icon={<ReloadOutlined />}
              loading={loading}
              onClick={() => void loadVersions(page)}
            >
              {t("dataIngestion.actions.refresh")}
            </Button>
          </Space>
        }
        title={t("dataIngestion.versions.title")}
      >
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          {error ? <Alert message={error} showIcon type="error" /> : null}
          {assetType === "dataset" ? (
            <Alert
              message={t("dataIngestion.versions.compareSelectionHint")}
              showIcon
              type="info"
            />
          ) : null}
          <Space wrap>
            <Select
              allowClear
              onChange={(value) => setDatasetFilter(String(value || ""))}
              options={datasets.map((dataset) => ({
                label: dataset.name,
                value: dataset.id,
              }))}
              placeholder={t("dataIngestion.catalog.dataset")}
              showSearch
              style={{ width: 220 }}
              value={datasetFilter || undefined}
            />
            <Select
              allowClear
              onChange={(value) => setScopeFilter(String(value || ""))}
              options={[
                { label: t("dataIngestion.versions.current"), value: "current" },
                { label: t("dataIngestion.versions.history"), value: "history" },
                { label: t("dataIngestion.versions.failed"), value: "failed" },
                { label: t("dataIngestion.versions.duplicate"), value: "duplicate" },
              ]}
              placeholder={t("dataIngestion.versions.scope")}
              style={{ width: 160 }}
              value={scopeFilter || undefined}
            />
            <Select
              allowClear
              onChange={(value) => setSourceFilter(String(value || ""))}
              options={[
                "upload",
                "auto_scan",
                "database",
                "api",
                "ocr",
                "structured",
                "report_graph",
                "agent",
                "version_management",
              ].map((value) => ({
                label: t(`dataIngestion.versions.sources.${value}`),
                value,
              }))}
              placeholder={t("dataIngestion.versions.source")}
              style={{ width: 160 }}
              value={sourceFilter || undefined}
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
          <Table<DatasetVersionGroup>
            columns={datasetColumns}
            dataSource={visibleDatasetGroups}
            expandable={{
              expandedRowKeys: expandedDatasetKeys,
              expandedRowRender: (group) => (
                <div style={{ padding: "4px 0 4px 12px" }}>
                  <Table<VersionRow>
                    columns={columns}
                    dataSource={group.versions}
                    pagination={{
                      pageSize: 10,
                      showSizeChanger: false,
                      hideOnSinglePage: group.versions.length <= 10,
                    }}
                    rowKey="run_id"
                    rowSelection={{
                      columnTitle: (
                        <Tooltip title={t("dataIngestion.versions.compareSelectionHint")}>
                          {t("dataIngestion.versions.select")}
                        </Tooltip>
                      ),
                      getCheckboxProps: (row) => ({
                        disabled:
                          row.asset_type === "report_graph_collection" ||
                          Boolean(
                            firstSelectedVersion &&
                            (row.dataset_id !== firstSelectedVersion.dataset_id ||
                              row.table_id !== firstSelectedVersion.table_id),
                          ),
                      }),
                      hideSelectAll: true,
                      selectedRowKeys: selectedRunIds.filter((runId) =>
                        group.versions.some((item) => item.run_id === runId),
                      ),
                      onChange: (keys) => setSelectedRunIds(keys.map(String).slice(-2)),
                    }}
                    scroll={{ x: 1540 }}
                    size="small"
                  />
                </div>
              ),
              onExpandedRowsChange: (keys) => setExpandedDatasetKeys(keys.map(String)),
              rowExpandable: (group) => group.versions.length > 0,
            }}
            loading={loading}
            pagination={{
              current: page,
              pageSize,
              total: datasetGroups.length,
              showSizeChanger: true,
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize);
              },
            }}
            rowKey="key"
            scroll={{ x: 900 }}
          />
        </Space>
      </Card>

      <Drawer
        destroyOnClose
        onClose={closeDetailDrawer}
        open={Boolean(detailRow)}
        title={t("dataIngestion.versions.detailTitle", {
          version: detailRow?.version_number ?? "-",
        })}
        width="min(1180px, 96vw)"
      >
        {detailRow ? (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Descriptions bordered column={3} size="small">
              <Descriptions.Item label={t("dataIngestion.catalog.dataset")}>
                {detailRow.dataset_name || detailRow.dataset_id}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.detail.tableName")}>
                {detailRow.table_name || detailRow.table_id}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.version")}>
                v{detailRow.version_number}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.status")}>
                <Tag color={statusColor(detailRow.status)}>
                  {t(`dataIngestion.status.${detailRow.status}`, {
                    defaultValue: detailRow.status,
                  })}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.versions.pipeline")}>
                {templateLabel(detailRow.template_code)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.createdAt")}>
                {formatTime(detailRow.created_at)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.import.fileName")} span={2}>
                {versionFileLabel(detailRow)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.versions.restoreMode")}>
                {detailRow.restore_mode || "-"}
              </Descriptions.Item>
            </Descriptions>
            {detailError ? <Alert message={detailError} showIcon type="error" /> : null}
            {detailLoading ? (
              <Skeleton active />
            ) : detailRow.is_current &&
              detailRow.table_id &&
              detailRow.operation_type !== "delete_table" ? (
              <VersionRecordsManager
                currentRunId={detailRow.run_id}
                datasetId={detailRow.dataset_id}
                error={detailError}
                loading={detailLoading}
                onChanged={async () => {
                  closeDetailDrawer();
                  setSelectedRunIds([]);
                  await loadVersions(1);
                  onDataChanged?.();
                }}
                records={detailRecords}
                spaceId={spaceId}
                fieldSchema={detailTable?.field_schema}
                tableId={detailRow.table_id}
                templateCode={detailRow.template_code}
                upsertKeys={detailTable?.upsert_keys}
              />
            ) : detailError ? (
              <Alert message={detailError} showIcon type="error" />
            ) : (
              <Table
                columns={detailColumns}
                dataSource={detailRecords}
                pagination={{ pageSize: 20 }}
                rowKey="id"
                scroll={{ x: 1000 }}
                size="small"
                tableLayout="fixed"
              />
            )}
          </Space>
        ) : null}
      </Drawer>

      <Modal
        destroyOnClose
        confirmLoading={exportStarting}
        okText={t("dataIngestion.export.start")}
        onCancel={() => setExportTarget(null)}
        onOk={() => void startVersionExport()}
        open={Boolean(exportTarget)}
        title={t("dataIngestion.export.versionExport")}
      >
        {exportTarget ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Text>
              {`${exportTarget.dataset_name || exportTarget.dataset_id}${
                exportTarget.table_name ? ` · ${exportTarget.table_name}` : ""
              } · v${exportTarget.version_number}`}
            </Text>
            <Space>
              <Text>{t("dataIngestion.export.format")}</Text>
              <Select<VersionExportFormat>
                onChange={setExportFormat}
                options={[
                  { label: "XLSX", value: "xlsx" },
                  { label: "CSV", value: "csv" },
                  { label: "JSON", value: "json" },
                  { label: "JSONL", value: "jsonl" },
                  { label: "ZIP", value: "zip" },
                ]}
                style={{ width: 160 }}
                value={exportFormat}
              />
            </Space>
          </Space>
        ) : null}
      </Modal>

      <Modal
        destroyOnClose
        footer={null}
        onCancel={() => setCompareOpen(false)}
        open={compareOpen}
        title={t("dataIngestion.versions.compareResult")}
      >
        {compareLoading ? (
          <Skeleton active />
        ) : compareResult ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Space wrap>
              <Tag color="green">
                {t("dataIngestion.versions.compareCounts.added", {
                  count: numberValue(compareResult.added_count),
                })}
              </Tag>
              <Tag color="blue">
                {t("dataIngestion.versions.compareCounts.modified", {
                  count: numberValue(compareResult.modified_count),
                })}
              </Tag>
              <Tag color="red">
                {t("dataIngestion.versions.compareCounts.deleted", {
                  count: numberValue(compareResult.deleted_count),
                })}
              </Tag>
              <Tag>
                {t("dataIngestion.versions.compareCounts.unchanged", {
                  count: numberValue(compareResult.unchanged_count),
                })}
              </Tag>
            </Space>
            <pre style={{ maxHeight: 420, overflow: "auto" }}>
              {JSON.stringify(compareResult, null, 2)}
            </pre>
          </Space>
        ) : (
          <Alert message={t("dataIngestion.versions.compareUnavailable")} showIcon type="warning" />
        )}
      </Modal>

      <Modal
        destroyOnClose
        footer={[
          <Button key="cancel" onClick={() => setRestoreTarget(null)}>
            {t("common.cancel")}
          </Button>,
          <Button
            disabled={!restorePreview || !restorePreview.can_restore}
            key="restore"
            loading={restoreLoading}
            onClick={() => void confirmRestore()}
            type="primary"
          >
            {t("dataIngestion.versions.restoreConfirm")}
          </Button>,
        ]}
        onCancel={() => setRestoreTarget(null)}
        open={Boolean(restoreTarget)}
        title={t("dataIngestion.versions.restoreTitle", {
          version: restoreTarget?.version_number ?? "-",
        })}
      >
        {restoreLoading && !restorePreview ? (
          <Skeleton active />
        ) : restorePreview ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            {!restorePreview.can_restore ? (
              <Alert
                message={textValue(
                  restorePreview.reason,
                  t("dataIngestion.versions.cannotRestore"),
                )}
                showIcon
                type="warning"
              />
            ) : null}
            <Descriptions bordered column={3} size="small">
              <Descriptions.Item label={t("dataIngestion.versions.currentVersion")}>
                v{textValue(restorePreview.current_version_number)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.versions.targetVersion")}>
                v{String(restoreTarget?.version_number || "-")}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.detail.tableName")}>
                {textValue(restorePreview.table_name, restoreTarget?.table_name || "-")}
              </Descriptions.Item>
            </Descriptions>
            <Space wrap>
              {Object.entries(
                (restorePreview.summary as Record<string, unknown> | undefined) || {},
              ).map(([key, value]) => (
                <Tag key={key}>
                  {key}: {String(value)}
                </Tag>
              ))}
            </Space>
            <Input.TextArea
              maxLength={1000}
              onChange={(event) => setRestoreReason(event.target.value)}
              placeholder={t("dataIngestion.versions.restoreReasonRequiredPlaceholder")}
              rows={3}
              value={restoreReason}
            />
          </Space>
        ) : null}
      </Modal>

      <Modal
        destroyOnClose
        footer={null}
        onCancel={() => setExportTask(null)}
        open={Boolean(exportTask)}
        title={t("dataIngestion.export.versionExport")}
      >
        {exportTask ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Progress
              percent={exportTask.progress}
              status={exportTask.status === "failed" ? "exception" : undefined}
            />
            {exportTask.error_message ? (
              <Alert message={exportTask.error_message} showIcon type="error" />
            ) : null}
            {exportTask.status === "completed" ? (
              <Button
                icon={<DownloadOutlined />}
                onClick={() =>
                  void dataIngestionService.downloadDatasetExport(
                    exportTask.id,
                    exportTask.file_name,
                  )
                }
                type="primary"
              >
                {t("dataIngestion.export.download")}
              </Button>
            ) : (
              <Text type="secondary">
                {t(`dataIngestion.export.statuses.${exportTask.status}`, {
                  defaultValue: exportTask.status,
                })}
              </Text>
            )}
          </Space>
        ) : null}
      </Modal>
    </Space>
  );
}
