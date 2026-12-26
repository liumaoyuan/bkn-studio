/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  ApartmentOutlined,
  CloudUploadOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EllipsisOutlined,
  FileTextOutlined,
  HistoryOutlined,
  LockOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  SearchOutlined,
  StarOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Descriptions,
  Divider,
  Drawer,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Progress,
  Row,
  Select,
  Segmented,
  Skeleton,
  Space,
  Statistic,
  Steps,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
  Spin,
  Tooltip,
  type MenuProps,
  type TabsProps,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { useRuntimeConfig } from "@/framework/context/use-runtime-config";
import { formatDateTimeYmdHms as formatTime } from "@/framework/i18n/format";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { DatabaseConnectionPicker } from "@/modules/data-ingestion/components/DatabaseConnectionPicker";
import {
  DatasetDetailDrawer,
  type DatasetDetailTab,
} from "@/modules/data-ingestion/components/DatasetDetailDrawer";
import { DatasetProvenanceDrawer } from "@/modules/data-ingestion/components/DatasetProvenanceDrawer";
import { IngestionAgentPanel } from "@/modules/data-ingestion/components/IngestionAgentPanel";
import { SourceRoutingPanel } from "@/modules/data-ingestion/components/SourceRoutingPanel";
import {
  StructuredParseProfilePanel,
  type AppliedStructuredProfile,
} from "@/modules/data-ingestion/components/StructuredParseProfilePanel";
import { VersionManagementHub } from "@/modules/data-ingestion/components/VersionManagementHub";
import { ReportExtractionImportPanel } from "@/modules/report-graph/components/ReportExtractionImportPanel";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { DataIngestionWorkbenchSceneProps } from "@/modules/data-ingestion/contracts/scenes";
import {
  buildControlDatabaseConnectionUrl,
  controlDatabaseEngineForConnectorType,
  createDataSpaceSlug,
  DEFAULT_MYSQL_PORT,
  normalizeMysqlHost,
  defaultControlDatabasePort,
  type ControlDatabaseEngine,
} from "@/modules/data-ingestion/lib/mysql-connection-url";
import { classifySourceConnectionError } from "@/modules/data-ingestion/lib/source-connection-error";
import { isTemplateDataset } from "@/modules/data-ingestion/lib/dataset-role";
import {
  DATASET_DATA_TYPES,
  datasetSupportsInspection,
  datasetSupportsInspections,
  datasetSupportsPipeline,
  datasetSupportsType,
  isTemplateCompatibleWithInspections,
  requiredDatasetTypeForInspections,
} from "@/modules/data-ingestion/lib/dataset-type-compatibility";
import {
  persistStoredDatasetSelection,
  readRequestedSpaceId,
  readStoredDatasetSelection,
  reconcileDatasetSelections,
  resolveDataSpaceSelection,
  resolveDatasetSelection,
} from "@/modules/data-ingestion/lib/dataset-selection";
import {
  pathWithSearchParams,
  updateDrawerSearchParams,
} from "@/modules/data-ingestion/lib/drawer-url-state";
import {
  importPurposeFromSearchParams,
  importPurposeFromValue,
  type ImportPurpose,
} from "@/modules/data-ingestion/lib/import-purpose";
import { mediaRuntimeStatus, mediaStatusColor } from "@/modules/data-ingestion/lib/media-status";
import {
  UniformZipError,
  expandUniformZip,
  isZipFile,
} from "@/modules/data-ingestion/lib/uniform-zip";
import {
  clearDataIngestionSpace,
  dataIngestionService,
  setDataIngestionGraph,
  setDataIngestionSpace,
} from "@/modules/data-ingestion/services/data-ingestion.service";
import { bulkBatchService } from "@/modules/data-ingestion/services/bulk-batch.service";
import type { BulkBatchItem } from "@/modules/data-ingestion/types/bulk-batch";
import type {
  DataIngestionAutoScanJob,
  DataIngestionControlDatabaseStatus,
  DataIngestionDataAsset,
  DataIngestionDatabaseCatalog,
  DataIngestionDataSource,
  DataIngestionDataset,
  DataIngestionDatasetContract,
  DataIngestionDatasetFieldSchema,
  DataIngestionDatasetRecord,
  DataIngestionDatasetTable,
  DataIngestionInspection,
  DataIngestionOverview,
  DataIngestionPipelineTemplate,
  DataIngestionQualityCheck,
  DataIngestionRun,
  DataIngestionRunListItem,
  DataIngestionScanEvent,
  DataIngestionScanRun,
  DataIngestionScanSchedulerStatus,
  DataIngestionSheetParsePlan,
  DataIngestionSpace,
  DataIngestionStage,
  DataIngestionStorageInfo,
  DataIngestionStructuredProfile,
  DataIngestionTableMatchPreview,
  DataIngestionStructuredProfileConfig,
} from "@/modules/data-ingestion/types/data-ingestion";

import styles from "./DataIngestionWorkbenchScene.module.css";

const { Paragraph, Text, Title } = Typography;
const CLIENT_TABLE_PAGINATION = {
  pageSize: 10,
  showSizeChanger: false,
  hideOnSinglePage: true,
};
const DATABASE_NAME_PATTERN = /^[^\s/?#]+$/;
const UPLOAD_INSPECTION_CONCURRENCY = 3;
const REPORT_GRAPH_PIPELINE_CODE = "report_graph_standard";

interface DataSpaceFormValues {
  database_name: string;
  database_type: ControlDatabaseEngine;
  host: string;
  name: string;
  password: string;
  port: number;
  username: string;
}

type ImportMode = "files" | "source";

type UploadQueueStatus =
  "inspecting" | "ready" | "error" | "queued" | "running" | "success" | "failed" | "duplicate";

interface UploadQueueItem {
  id: string;
  file: File;
  status: UploadQueueStatus;
  inspection?: DataIngestionInspection;
  error?: string;
  run?: DataIngestionRun;
  runs?: DataIngestionRun[];
  datasetIds?: string[];
  selectedSheetNames?: string[];
  sheetPlans?: DataIngestionSheetParsePlan[];
  headerConfirmed?: boolean;
  structuredProfile?: DataIngestionStructuredProfileConfig;
  structuredProfileId?: string;
  structuredProfileVersion?: number;
  structuredProfileName?: string;
}

function formatBytes(value: number) {
  if (!value) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${(value / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}

function uploadRunTotals(item: UploadQueueItem) {
  const runs = item.runs?.length ? item.runs : item.run ? [item.run] : [];
  return runs.reduce(
    (totals, run) => ({
      duplicates: totals.duplicates + run.duplicate_count,
      inserted: totals.inserted + run.inserted_count,
      updated: totals.updated + run.updated_count,
    }),
    { duplicates: 0, inserted: 0, updated: 0 },
  );
}

function displayValue(value: unknown) {
  if (value === null || value === undefined) {
    return "-";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? "-";
  } catch {
    return "-";
  }
}

interface DocumentTablePreview {
  column_count: number;
  index: number;
  page?: number;
  row_count: number;
  rows: string[][];
}

function documentTablePreviews(metadata: Record<string, unknown>) {
  if (!Array.isArray(metadata.tables)) {
    return [];
  }
  return metadata.tables.flatMap((value, index): DocumentTablePreview[] => {
    if (!value || typeof value !== "object" || !("rows" in value)) {
      return [];
    }
    const table = value as Record<string, unknown>;
    if (!Array.isArray(table.rows)) {
      return [];
    }
    const rows = table.rows
      .filter((row): row is unknown[] => Array.isArray(row))
      .map((row) => row.map((cell) => displayValue(cell)));
    return [
      {
        column_count:
          typeof table.column_count === "number"
            ? table.column_count
            : Math.max(...rows.map((row) => row.length), 0),
        index: typeof table.index === "number" ? table.index : index + 1,
        page: typeof table.page === "number" ? table.page : undefined,
        row_count: typeof table.row_count === "number" ? table.row_count : rows.length,
        rows,
      },
    ];
  });
}

function documentTableRows(table: DocumentTablePreview) {
  return table.rows.slice(1).map((row, rowIndex) => ({
    key: `${table.index}-${rowIndex}`,
    ...Object.fromEntries(row.map((value, columnIndex) => [String(columnIndex), value])),
  }));
}

function stageStatus(stage: DataIngestionStage) {
  if (stage.status === "success") {
    return "finish" as const;
  }
  if (stage.status === "failed") {
    return "error" as const;
  }
  if (stage.status === "running") {
    return "process" as const;
  }
  return "wait" as const;
}

function statusColor(status: string) {
  if (status === "duplicate") {
    return "orange";
  }
  if (status === "deleted") {
    return "red";
  }
  if (["success", "ready", "active"].includes(status)) {
    return "green";
  }
  if (["failed", "error"].includes(status)) {
    return "red";
  }
  if (["running", "queued", "pending", "awaiting_approval"].includes(status)) {
    return "blue";
  }
  return "default";
}

function scanTypeForSource(source?: DataIngestionDataSource) {
  if (!source || ["upload", "local_dir"].includes(source.source_type)) {
    return "local";
  }
  if (["mysql", "postgres", "postgresql"].includes(source.source_type)) {
    return "database";
  }
  return source.source_type;
}

function emptyScanForm() {
  return {
    name: "",
    source_id: "",
    dataset_id: "",
    target_table_id: "",
    routing_mode: "single" as "single" | "routes",
    template_code: "auto",
    structured_profile_id: "",
    structured_profile_version: 0,
    scan_type: "local",
    path: "",
    recursive: true,
    file_pattern: "*",
    interval_seconds: 300,
    schedule_type: "interval",
    schedule_time: "02:00",
    weekdays: [] as number[],
    cron_expression: "",
    timezone: "Asia/Shanghai",
    enabled: true,
  };
}

function emptySourceForm() {
  return {
    body: "{}",
    headers: "{}",
    name: "",
    source_type: "upload",
    method: "GET",
    pagination_type: "none",
    page_param: "page",
    page_size: "100",
    max_pages: "10",
    next_url_path: "",
    host: "",
    port: "",
    path: "",
    username: "",
    password: "",
    database: "",
    private_key: "",
    query_mode: "table" as "table" | "custom",
    sync_mode: "full" as "full" | "incremental",
    table_name: "",
    table_names: [] as string[],
    primary_keys: [] as string[],
    schema_name: "",
    initial_cursor: "",
    record_path: "",
    use_tls: false,
    watermark_column: "",
  };
}

function scanFormFromJob(job: DataIngestionAutoScanJob) {
  return {
    name: job.name,
    source_id: job.source_id,
    dataset_id: job.dataset_id || "",
    target_table_id: job.target_table_id || "",
    routing_mode: job.routing_mode,
    template_code: job.template_code,
    structured_profile_id: job.structured_profile_id || "",
    structured_profile_version: job.structured_profile_version || 0,
    scan_type: job.scan_type,
    path: job.path,
    recursive: job.recursive,
    file_pattern: job.file_pattern,
    interval_seconds: job.interval_seconds,
    schedule_type: job.schedule_type,
    schedule_time: job.schedule_time,
    weekdays: job.weekdays,
    cron_expression: job.cron_expression,
    timezone: job.timezone,
    enabled: job.enabled,
  };
}

function StageDetail({
  run,
  template,
}: {
  run: DataIngestionRun;
  template?: DataIngestionPipelineTemplate;
}) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [activeStage, setActiveStage] = useState<DataIngestionStage | null>(run.stages[0] ?? null);
  const [downloadingRejected, setDownloadingRejected] = useState(false);

  useEffect(() => {
    setActiveStage((current) => {
      if (current && run.stages.some((stage) => stage.id === current.id)) {
        return run.stages.find((stage) => stage.id === current.id) ?? current;
      }
      return run.stages[0] ?? null;
    });
  }, [run.stages]);

  const activeSummary = (activeStage?.summary ?? {}) as Record<string, unknown>;
  const cleaningSummary =
    activeSummary.cleaning && typeof activeSummary.cleaning === "object"
      ? (activeSummary.cleaning as Record<string, unknown>)
      : {};
  const changeSamples = Array.isArray(cleaningSummary.change_samples)
    ? cleaningSummary.change_samples
    : [];
  const rejectedPreview = Array.isArray(cleaningSummary.rejected_preview)
    ? cleaningSummary.rejected_preview
    : Array.isArray(activeSummary.rejected_preview)
      ? activeSummary.rejected_preview
      : [];
  const rejectedArtifactPath =
    typeof activeSummary.rejected_artifact_path === "string"
      ? activeSummary.rejected_artifact_path
      : "";

  return (
    <Row gutter={[20, 16]}>
      <Col md={10} xs={24}>
        <Steps
          direction="vertical"
          items={run.stages.map((stage) => ({
            title: stage.name,
            status: stageStatus(stage),
            description: (
              <Button onClick={() => setActiveStage(stage)} size="small" type="link">
                {stage.input_count} → {stage.output_count} · {stage.duration_ms} ms
              </Button>
            ),
          }))}
          size="small"
        />
      </Col>
      <Col md={14} xs={24}>
        {activeStage ? (
          <Card className={styles.stageCard} size="small" title={activeStage.name}>
            {template?.steps.find((step) => step.key === activeStage.stage_key) ? (
              <>
                <Descriptions column={{ md: 2, xs: 1 }} size="small">
                  <Descriptions.Item label={t("dataIngestion.pipelines.stepKind")}>
                    {template.steps.find((step) => step.key === activeStage.stage_key)?.kind}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("dataIngestion.pipelines.stepImplementation")}>
                    {
                      template.steps.find((step) => step.key === activeStage.stage_key)
                        ?.implementation
                    }
                  </Descriptions.Item>
                  <Descriptions.Item label={t("dataIngestion.pipelines.stepInput")}>
                    {template.steps.find((step) => step.key === activeStage.stage_key)?.input}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("dataIngestion.pipelines.stepOutput")}>
                    {template.steps.find((step) => step.key === activeStage.stage_key)?.output}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("dataIngestion.pipelines.stepArtifact")}>
                    {template.steps.find((step) => step.key === activeStage.stage_key)?.artifact ||
                      "-"}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("dataIngestion.pipelines.stepRetryable")}>
                    {template.steps.find((step) => step.key === activeStage.stage_key)?.retryable
                      ? t("dataIngestion.contract.yes")
                      : t("dataIngestion.contract.no")}
                  </Descriptions.Item>
                </Descriptions>
                <Paragraph>
                  {template.steps.find((step) => step.key === activeStage.stage_key)?.description}
                </Paragraph>
                <Divider />
              </>
            ) : null}
            <Descriptions column={2} size="small">
              <Descriptions.Item label={t("dataIngestion.runs.status")}>
                <Tag color={statusColor(activeStage.status)}>
                  {t(`dataIngestion.status.${activeStage.status}`)}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.pipelines.stepDuration")}>
                {activeStage.duration_ms} ms
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.pipelines.stepInput")}>
                {activeStage.input_count}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.pipelines.stepOutput")}>
                {activeStage.output_count}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.cleaning.changed")}>
                {activeStage.changed_count ?? 0}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.cleaning.warnings")}>
                {activeStage.warning_count ?? 0}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.cleaning.rejected")}>
                {activeStage.rejected_count ?? 0}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.cleaning.ruleVersion")}>
                <Text code>{activeStage.rule_version || "-"}</Text>
              </Descriptions.Item>
            </Descriptions>
            {run.template_code === "media_standard" ? (
              <Alert
                message={t("dataIngestion.cleaning.mediaNonContent")}
                showIcon
                style={{ marginBottom: 12 }}
                type="info"
              />
            ) : null}
            {activeStage.error_message ? (
              <Alert
                message={activeStage.error_message}
                showIcon
                style={{ marginBottom: 12 }}
                type="error"
              />
            ) : null}
            {changeSamples.length ? (
              <details style={{ marginBottom: 12 }}>
                <summary>{t("dataIngestion.cleaning.changeSamples")}</summary>
                <pre className={styles.codeBlock}>
                  {JSON.stringify(changeSamples.slice(0, 10), null, 2)}
                </pre>
              </details>
            ) : null}
            {rejectedPreview.length ? (
              <details style={{ marginBottom: 12 }}>
                <summary>{t("dataIngestion.cleaning.rejectedRows")}</summary>
                {rejectedArtifactPath ? (
                  <Button
                    icon={<DownloadOutlined />}
                    loading={downloadingRejected}
                    onClick={() => {
                      setDownloadingRejected(true);
                      const stem = run.original_name.replace(/\.[^.]+$/, "") || run.id;
                      void dataIngestionService
                        .downloadRunCleaningRejected(run.id, `${stem}-cleaning-rejected.jsonl`)
                        .catch((error) => {
                          message.error(extractRequestErrorMessage(error));
                        })
                        .finally(() => setDownloadingRejected(false));
                    }}
                    size="small"
                  >
                    {t("dataIngestion.cleaning.downloadRejected")}
                  </Button>
                ) : null}
                <pre className={styles.codeBlock}>
                  {JSON.stringify(rejectedPreview.slice(0, 20), null, 2)}
                </pre>
              </details>
            ) : null}
            <Divider />
            <pre className={styles.codeBlock}>{JSON.stringify(activeStage.summary, null, 2)}</pre>
            {activeStage.logs.length ? (
              <ul>
                {activeStage.logs.map((log, index) => (
                  <li key={`${activeStage.id}-log-${index}`}>{log}</li>
                ))}
              </ul>
            ) : null}
          </Card>
        ) : (
          <Empty />
        )}
      </Col>
    </Row>
  );
}

function RunDetailCard({
  run,
  template,
  onBack,
  onRetry,
  onCancel,
  onDownload,
  onOpenVersions,
  canRetry,
}: {
  run: DataIngestionRun;
  template?: DataIngestionPipelineTemplate;
  onBack?: () => void;
  onRetry?: () => void;
  onCancel?: () => void;
  onDownload?: () => void;
  onOpenVersions?: () => void;
  canRetry: boolean;
}) {
  const { t } = useTranslation();
  const completed = run.stages.filter((stage) => stage.status === "success").length;
  const progress = run.stages.length ? Math.round((completed / run.stages.length) * 100) : 0;
  const qualityWarnings = Array.isArray(run.quality_metadata?.warnings)
    ? run.quality_metadata.warnings.filter((value): value is string => typeof value === "string")
    : [];
  const [assetPreviewUrl, setAssetPreviewUrl] = useState("");
  const [assetPreviewError, setAssetPreviewError] = useState("");
  const mediaStatus = mediaRuntimeStatus(run);
  const mediaValidationFailed = ["failed", "invalid"].includes(mediaStatus.validationStatus);

  useEffect(() => {
    if (
      !["image", "video"].includes(run.file_type) ||
      run.status !== "success" ||
      mediaValidationFailed
    ) {
      setAssetPreviewUrl("");
      setAssetPreviewError("");
      return;
    }
    let cancelled = false;
    let objectUrl = "";
    setAssetPreviewError("");
    const request =
      run.file_type === "video"
        ? dataIngestionService.getRunVideoPreview(run.id)
        : dataIngestionService.getRunAssetPreview(run.id);
    void request
      .then((blob) => {
        if (cancelled) {
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setAssetPreviewUrl(objectUrl);
      })
      .catch((error) => {
        if (!cancelled) {
          setAssetPreviewUrl("");
          setAssetPreviewError(extractRequestErrorMessage(error));
        }
      });
    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [mediaValidationFailed, run.file_type, run.id, run.status]);

  return (
    <Card
      className={styles.detailCard}
      extra={
        <Space>
          {onOpenVersions ? (
            <Button icon={<HistoryOutlined />} onClick={onOpenVersions}>
              {t("dataIngestion.versions.openPage")}
            </Button>
          ) : null}
          {onDownload ? (
            <Button icon={<DownloadOutlined />} onClick={onDownload}>
              {t("dataIngestion.actions.download")}
            </Button>
          ) : null}
          {onBack ? <Button onClick={onBack}>{t("dataIngestion.actions.close")}</Button> : null}
          <Tag color={statusColor(run.status)}>{t(`dataIngestion.status.${run.status}`)}</Tag>
          {canRetry && ["queued", "running"].includes(run.status) ? (
            <Button danger icon={<LockOutlined />} onClick={onCancel}>
              {t("dataIngestion.actions.cancelRun")}
            </Button>
          ) : null}
          {canRetry && run.status === "failed" ? (
            <Button icon={<ReloadOutlined />} onClick={onRetry}>
              {t("dataIngestion.actions.retry")}
            </Button>
          ) : null}
        </Space>
      }
      title={`${t("dataIngestion.runs.detail")} · ${run.original_name}`}
    >
      <Descriptions column={{ lg: 4, md: 2, xs: 1 }} size="small">
        <Descriptions.Item label={t("dataIngestion.runs.runId")}>
          <Text code>{run.id}</Text>
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.inserted")}>
          {run.inserted_count}
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.duplicates")}>
          {run.duplicate_count}
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.size")}>
          {formatBytes(run.file_size)}
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.createdAt")}>
          {formatTime(run.created_at)}
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.version")}>
          {run.version_number ? `v${run.version_number}` : "—"}
          {run.is_current ? (
            <Tag color="green" style={{ marginInlineStart: 8 }}>
              {t("dataIngestion.runs.currentVersion")}
            </Tag>
          ) : run.status === "success" && (run.version_number ?? 0) > 0 ? (
            <Tag style={{ marginInlineStart: 8 }}>{t("dataIngestion.runs.historicalVersion")}</Tag>
          ) : null}
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.dataset")}>
          <Text code>{run.dataset_id}</Text>
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.detail.tableName")}>
          {run.table_name || run.table_id || "-"}
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.batch")}>
          <Text code>{run.batch_id || "-"}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="SHA-256">
          <Text copyable ellipsis={{ tooltip: run.fingerprint }}>
            {run.fingerprint || "-"}
          </Text>
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.template")}>
          <Text code>{run.template_code}</Text>
        </Descriptions.Item>
        {run.restored_from_run_id ? (
          <Descriptions.Item label={t("dataIngestion.versions.restoredFrom")}>
            <Text code>{run.restored_from_run_id}</Text>
          </Descriptions.Item>
        ) : null}
        {run.pipeline_signature ? (
          <Descriptions.Item label={t("dataIngestion.versions.pipelineSignature")}>
            <Text code ellipsis={{ tooltip: run.pipeline_signature }}>
              {run.pipeline_signature}
            </Text>
          </Descriptions.Item>
        ) : null}
        <Descriptions.Item label={t("dataIngestion.import.extractionStatus")}>
          {run.extraction_status ? (
            <Tag
              color={
                run.extraction_status === "failed"
                  ? "red"
                  : ["warning", "ocr_required"].includes(run.extraction_status)
                    ? "orange"
                    : "green"
              }
            >
              {t(`dataIngestion.import.extractionStatuses.${run.extraction_status}`, {
                defaultValue: run.extraction_status,
              })}
            </Tag>
          ) : (
            "-"
          )}
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.contract.source")}>
          <Text ellipsis={{ tooltip: run.source_object }}>
            {run.source_object || run.original_name}
          </Text>
        </Descriptions.Item>
        {["image", "video"].includes(run.file_type) ? (
          <>
            <Descriptions.Item label={t("dataIngestion.provenance.validationStatus")}>
              <Tag color={mediaStatusColor(mediaStatus.validationStatus)}>
                {mediaStatus.validationStatus || "-"}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.provenance.previewStatus")}>
              <Tag color={mediaStatusColor(mediaStatus.previewStatus)}>
                {mediaStatus.previewStatus || "-"}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.provenance.transcodeStatus")}>
              <Tag color={mediaStatusColor(mediaStatus.transcodeStatus)}>
                {mediaStatus.transcodeStatus || "-"}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.provenance.mediaDetails")}>
              {mediaStatus.width && mediaStatus.height
                ? `${mediaStatus.width} × ${mediaStatus.height}`
                : "-"}
              {mediaStatus.durationSeconds ? ` · ${mediaStatus.durationSeconds}s` : ""}
              {mediaStatus.codec ? ` · ${mediaStatus.codec}` : ""}
            </Descriptions.Item>
          </>
        ) : null}
        <Descriptions.Item label={t("dataIngestion.runs.cursorBefore")}>
          <Text code>{run.incremental_cursor_before || "-"}</Text>
        </Descriptions.Item>
        <Descriptions.Item label={t("dataIngestion.runs.cursorAfter")}>
          <Text code>{run.incremental_cursor_after || "-"}</Text>
        </Descriptions.Item>
      </Descriptions>
      <Progress
        percent={progress}
        size="small"
        status={run.status === "failed" ? "exception" : undefined}
      />
      {run.error_message ? (
        <Alert
          description={run.error_message}
          message={t("dataIngestion.runs.error")}
          showIcon
          style={{ marginBottom: 16 }}
          type="error"
        />
      ) : null}
      {qualityWarnings.length ? (
        <Alert
          description={qualityWarnings.join("; ")}
          message={t("dataIngestion.import.warnings")}
          showIcon
          style={{ marginBottom: 16 }}
          type="warning"
        />
      ) : null}
      {assetPreviewError ? (
        <Alert
          message={t("dataIngestion.provenance.mediaValidationFailed")}
          description={assetPreviewError}
          showIcon
          style={{ marginBottom: 16 }}
          type="error"
        />
      ) : null}
      {assetPreviewUrl ? (
        run.file_type === "video" ? (
          <video
            controls
            src={assetPreviewUrl}
            style={{ display: "block", margin: "0 auto 16px", maxWidth: "100%" }}
          />
        ) : (
          <img
            alt={run.original_name}
            src={assetPreviewUrl}
            style={{
              display: "block",
              margin: "0 auto 16px",
              maxHeight: 420,
              maxWidth: "100%",
              objectFit: "contain",
            }}
          />
        )
      ) : null}
      <StageDetail run={run} template={template} />
    </Card>
  );
}

export function DataIngestionWorkbenchScene({
  activeView,
  onViewChange,
  onOpenRun,
  onOpenCatalogResource,
  standaloneVersionManagement = false,
}: DataIngestionWorkbenchSceneProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { message } = useAppServices();
  const runtimeConfig = useRuntimeConfig();
  const [searchParams] = useSearchParams();
  const requestedDatasetId = searchParams.get("dataset")?.trim() || "";
  const requestedTableId = searchParams.get("table")?.trim() || "";
  const requestedTab = (searchParams.get("tab")?.trim() || "") as DatasetDetailTab | "";
  const requestedDrawer = searchParams.get("drawer")?.trim() || "";
  const requestedSpaceId = readRequestedSpaceId(searchParams);
  const can = useCallback(
    (permission: string) => runtimeConfig.currentUser.permissions.includes(permission),
    [runtimeConfig.currentUser.permissions],
  );

  const [overview, setOverview] = useState<DataIngestionOverview | null>(null);
  const [storageInfo, setStorageInfo] = useState<DataIngestionStorageInfo | null>(null);
  const [sources, setSources] = useState<DataIngestionDataSource[]>([]);
  const [datasets, setDatasets] = useState<DataIngestionDataset[]>([]);
  const [datasetsLoaded, setDatasetsLoaded] = useState(false);
  const [templates, setTemplates] = useState<DataIngestionPipelineTemplate[]>([]);
  const [scanJobs, setScanJobs] = useState<DataIngestionAutoScanJob[]>([]);
  const [scanRuns, setScanRuns] = useState<DataIngestionScanRun[]>([]);
  const [scanRunDetail, setScanRunDetail] = useState<DataIngestionScanRun | null>(null);
  const [scanRunDetailOpen, setScanRunDetailOpen] = useState(false);
  const [scanRunDetailId, setScanRunDetailId] = useState("");
  const [scanRunDetailLoading, setScanRunDetailLoading] = useState(false);
  const [scanRunDetailError, setScanRunDetailError] = useState("");
  const [scanSchedulerStatus, setScanSchedulerStatus] =
    useState<DataIngestionScanSchedulerStatus | null>(null);
  const [scanConcurrency, setScanConcurrency] = useState(3);
  const [retryHeaderRows, setRetryHeaderRows] = useState<Record<string, number>>({});
  const [controlDatabaseStatus, setControlDatabaseStatus] =
    useState<DataIngestionControlDatabaseStatus | null>(null);
  const [controlDatabaseLoading, setControlDatabaseLoading] = useState(true);
  const [controlDatabaseError, setControlDatabaseError] = useState("");
  const [spaces, setSpaces] = useState<DataIngestionSpace[]>([]);
  const [activeSpaceId, setActiveSpaceId] = useState("");
  const [spacesReady, setSpacesReady] = useState(false);
  const [spaceModalOpen, setSpaceModalOpen] = useState(false);
  const [creatingSpace, setCreatingSpace] = useState(false);
  const [testingSpaceConnection, setTestingSpaceConnection] = useState(false);
  const [testingActiveSpace, setTestingActiveSpace] = useState(false);
  const [deletingSpace, setDeletingSpace] = useState(false);
  const [settingDefaultSpace, setSettingDefaultSpace] = useState(false);
  const [spaceForm] = Form.useForm<DataSpaceFormValues>();
  const spaceDatabaseType =
    (Form.useWatch("database_type", spaceForm) as ControlDatabaseEngine | undefined) ?? "mysql";
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [sourceForm, setSourceForm] = useState(emptySourceForm);
  const [sourceCatalog, setSourceCatalog] = useState<DataIngestionDatabaseCatalog | null>(null);
  const [sourceCatalogLoading, setSourceCatalogLoading] = useState(false);
  const [sourceCatalogError, setSourceCatalogError] = useState("");

  const [datasetModalOpen, setDatasetModalOpen] = useState(false);
  const [editingDatasetId, setEditingDatasetId] = useState<string | null>(null);
  const [deleteDatasetTarget, setDeleteDatasetTarget] = useState<DataIngestionDataset | null>(null);
  const [deleteDatasetReason, setDeleteDatasetReason] = useState("");
  const [deleteDatasetPermanent, setDeleteDatasetPermanent] = useState(false);
  const [deleteDatasetConfirmName, setDeleteDatasetConfirmName] = useState("");
  const [deletingDataset, setDeletingDataset] = useState(false);
  const [datasetForm, setDatasetForm] = useState({
    name: "",
    description: "",
    data_type: "tabular",
    storage_mode: "dedicated" as "auto" | "shared" | "dedicated",
    upsert_keys: "",
  });

  const [importPurpose, setImportPurpose] = useState<ImportPurpose>(() =>
    importPurposeFromSearchParams(searchParams),
  );
  const [importMode, setImportMode] = useState<ImportMode>("files");
  const [catalogView, setCatalogView] = useState<"assets" | "datasets">("assets");
  const [dataAssets, setDataAssets] = useState<DataIngestionDataAsset[]>([]);
  const [dataAssetsLoading, setDataAssetsLoading] = useState(false);
  const [dataAssetsPage, setDataAssetsPage] = useState(1);
  const [dataAssetsPageSize, setDataAssetsPageSize] = useState(20);
  const [dataAssetsTotal, setDataAssetsTotal] = useState(0);
  const [dataAssetsIncludeDeleted, setDataAssetsIncludeDeleted] = useState(false);
  const [deleteGraphTarget, setDeleteGraphTarget] = useState<DataIngestionDataAsset | null>(null);
  const [deleteGraphReason, setDeleteGraphReason] = useState("");
  const [deleteGraphPermanent, setDeleteGraphPermanent] = useState(false);
  const [deleteGraphConfirmName, setDeleteGraphConfirmName] = useState("");
  const [deletingGraph, setDeletingGraph] = useState(false);
  const [restoreGraphTarget, setRestoreGraphTarget] = useState<DataIngestionDataAsset | null>(null);
  const [restoreGraphReason, setRestoreGraphReason] = useState("");
  const [restoringGraph, setRestoringGraph] = useState(false);
  const [uploadItems, setUploadItems] = useState<UploadQueueItem[]>([]);
  const [activeUploadId, setActiveUploadId] = useState("");
  const [uploadPreviewOpen, setUploadPreviewOpen] = useState(false);
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [browserPreviewUrl, setBrowserPreviewUrl] = useState("");
  const uploadSequenceRef = useRef(0);
  const uploadKeysRef = useRef(new Set<string>());
  const inspectedUploadCountRef = useRef(0);
  const [selectedDatasetId, setSelectedDatasetId] = useState(
    () =>
      requestedDatasetId ||
      (typeof window !== "undefined" ? readStoredDatasetSelection(window.localStorage) : ""),
  );
  const selectedDatasetIdRef = useRef(selectedDatasetId);
  useEffect(() => {
    selectedDatasetIdRef.current = selectedDatasetId;
  }, [selectedDatasetId]);
  useEffect(() => {
    if (requestedDatasetId) {
      setSelectedDatasetId(requestedDatasetId);
    }
  }, [requestedDatasetId]);
  useEffect(() => {
    if (typeof window !== "undefined") {
      persistStoredDatasetSelection(selectedDatasetId, window.localStorage);
    }
  }, [selectedDatasetId]);
  const [selectedTemplateCode, setSelectedTemplateCode] = useState("tabular_standard");
  const [sourceStructuredProfileId, setSourceStructuredProfileId] = useState("");
  const [selectedSourceId, setSelectedSourceId] = useState("");
  const [sourceIngestionSourceId, setSourceIngestionSourceId] = useState("");
  const [ingesting, setIngesting] = useState(false);
  const [sourceIngesting, setSourceIngesting] = useState(false);
  const [sourceIngestionRun, setSourceIngestionRun] = useState<DataIngestionRun | null>(null);
  const [sourceIngestionError, setSourceIngestionError] = useState("");
  const [runDetailOpen, setRunDetailOpen] = useState(false);
  const [drawerRun, setDrawerRun] = useState<DataIngestionRun | null>(null);
  const [drawerRunId, setDrawerRunId] = useState("");
  const [drawerRunLoading, setDrawerRunLoading] = useState(false);
  const [drawerRunError, setDrawerRunError] = useState("");
  const [pipelineDrawer, setPipelineDrawer] = useState<DataIngestionPipelineTemplate | null>(null);
  const overviewPollInFlightRef = useRef(false);
  const scanJobsPollInFlightRef = useRef(false);
  const liveDataPollInFlightRef = useRef(false);
  const previousActiveScanJobsRef = useRef(false);
  const drawerPollInFlightRef = useRef(false);
  const qualityCheckPollInFlightRef = useRef(false);
  const dataAssetsRequestIdRef = useRef(0);
  const coreRequestIdRef = useRef(0);
  const scanJobsRequestIdRef = useRef(0);
  const liveDataRequestIdRef = useRef(0);
  const runDetailRequestIdRef = useRef(0);
  const autoOpenedDrawerRef = useRef("");

  const [selectedCatalogDatasetId, setSelectedCatalogDatasetId] = useState("");
  const [datasetSearch, setDatasetSearch] = useState("");
  const [catalogDatasetPage, setCatalogDatasetPage] = useState(1);
  const [contractDataset, setContractDataset] = useState<DataIngestionDataset | null>(null);
  const [datasetContract, setDatasetContract] = useState<DataIngestionDatasetContract | null>(null);
  const [contractLoading] = useState(false);
  const [contractError, setContractError] = useState("");
  const [publishingDataset, setPublishingDataset] = useState(false);
  const [fullQualityCheck, setFullQualityCheck] = useState<DataIngestionQualityCheck | null>(null);
  const [startingQualityCheck, setStartingQualityCheck] = useState(false);
  const [backfillingProvenance, setBackfillingProvenance] = useState(false);
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [provenanceRecord, setProvenanceRecord] = useState<DataIngestionDatasetRecord | null>(null);
  const [provenanceTableId, setProvenanceTableId] = useState("");
  const [provenanceTableName, setProvenanceTableName] = useState("");
  const [datasetDetailOpen, setDatasetDetailOpen] = useState(false);
  const [datasetDetailDataset, setDatasetDetailDataset] = useState<DataIngestionDataset | null>(
    null,
  );
  const [datasetDetailTableId, setDatasetDetailTableId] = useState("");
  const [datasetDetailTab, setDatasetDetailTab] = useState<DatasetDetailTab>("records");
  const provenanceReturnDetailRef = useRef(false);
  const [tableMatchPreviews, setTableMatchPreviews] = useState<DataIngestionTableMatchPreview[]>(
    [],
  );
  const [tableMatchLoading, setTableMatchLoading] = useState(false);
  const [tableMatchError, setTableMatchError] = useState("");
  const tableMatchRequestRef = useRef(0);
  const tableMatchSignatureRef = useRef("");

  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [editingScanId, setEditingScanId] = useState<string | null>(null);
  const [scanForm, setScanForm] = useState(emptyScanForm);
  const [structuredProfiles, setStructuredProfiles] = useState<DataIngestionStructuredProfile[]>(
    [],
  );

  const activeUploadItem = uploadItems.find((item) => item.id === activeUploadId);
  const activeUploadFile = activeUploadItem?.file;
  const inspection = activeUploadItem?.inspection ?? null;
  const documentTables = useMemo(
    () => (inspection ? documentTablePreviews(inspection.metadata) : []),
    [inspection],
  );
  const ingestionSources = sources.filter((source) => source.source_type !== "upload");
  const selectedIngestionSource = ingestionSources.find(
    (source) => source.id === sourceIngestionSourceId,
  );
  const dataIngestionTemplates = useMemo(
    () => templates.filter((template) => template.code !== REPORT_GRAPH_PIPELINE_CODE),
    [templates],
  );
  const selectedTemplate = dataIngestionTemplates.find(
    (template) => template.code === selectedTemplateCode,
  );
  const selectedDataset = datasets.find((dataset) => dataset.id === selectedDatasetId);
  const uploadInspections = useMemo(
    () => uploadItems.map((item) => item.inspection),
    [uploadItems],
  );
  const requiredUploadDatasetType = useMemo(
    () => requiredDatasetTypeForInspections(uploadInspections),
    [uploadInspections],
  );
  const compatibleUploadDatasets = useMemo(
    () =>
      datasets.filter((dataset) =>
        datasetSupportsInspections(dataset, uploadInspections, selectedTemplate),
      ),
    [datasets, selectedTemplate, uploadInspections],
  );
  const selectedDatasetCompatibleWithFiles =
    importMode !== "files" ||
    !selectedDataset ||
    datasetSupportsInspections(selectedDataset, uploadInspections);
  const selectedDatasetCompatibleWithPipeline =
    importMode !== "files" || datasetSupportsPipeline(selectedDataset, selectedTemplate);
  const selectedDatasetCompatible =
    selectedDatasetCompatibleWithFiles && selectedDatasetCompatibleWithPipeline;
  const allUploadsInspected =
    uploadItems.length > 0 && uploadItems.every((item) => Boolean(item.inspection));
  const allUploadsSupportedByTemplate =
    allUploadsInspected && isTemplateCompatibleWithInspections(selectedTemplate, uploadInspections);
  const activeSheet = useMemo(
    () =>
      inspection?.sheets[activeSheetIndex] ??
      (inspection
        ? {
            name: "default",
            index: 0,
            state: "visible",
            is_active: true,
            columns: inspection.columns,
            rows: inspection.rows,
            metadata: inspection.metadata,
            warnings: inspection.warnings,
            header_mode: inspection.header_mode,
            header_row: inspection.header_row,
            data_start_row: inspection.data_start_row,
            sheet_title: inspection.sheet_title,
            preamble_text: inspection.preamble_text,
            header_candidates: inspection.header_candidates,
            recommended_header_row: inspection.recommended_header_row,
            header_confidence: inspection.header_confidence,
            requires_header_confirmation: inspection.requires_header_confirmation,
            parse_plan: inspection.parse_plan,
          }
        : null),
    [activeSheetIndex, inspection],
  );

  const selectedCatalogDataset = datasets.find(
    (dataset) => dataset.id === selectedCatalogDatasetId,
  );
  const activeSpace = spaces.find((space) => space.id === activeSpaceId);
  const activeSpaceReady = activeSpace?.status === "ready";
  const hasActiveScanJobs = scanJobs.some((job) => ["queued", "running"].includes(job.status));
  const visibleDatasets = useMemo(() => {
    const keyword = datasetSearch.trim().toLowerCase();
    if (!keyword) {
      return datasets;
    }
    return datasets.filter((dataset) =>
      `${dataset.name} ${dataset.description}`.toLowerCase().includes(keyword),
    );
  }, [datasetSearch, datasets]);

  useEffect(() => {
    if (
      importMode !== "files" ||
      !selectedDatasetId ||
      !activeUploadItem?.inspection ||
      !selectedTemplateCode ||
      !activeSheet
    ) {
      tableMatchSignatureRef.current = "";
      setTableMatchPreviews([]);
      setTableMatchError("");
      setTableMatchLoading(false);
      return;
    }
    const currentInspection = activeUploadItem.inspection;
    const sheetNames =
      currentInspection.file_type === "excel" ? (activeUploadItem.selectedSheetNames ?? []) : [""];
    const targetSheets =
      currentInspection.file_type === "excel"
        ? currentInspection.sheets.filter((sheet) => sheetNames.includes(sheet.name))
        : [activeSheet];
    if (!targetSheets.length) {
      tableMatchSignatureRef.current = "";
      setTableMatchPreviews([]);
      return;
    }
    const signature = JSON.stringify({
      columns: activeSheet.columns.join("\u0000"),
      dataStartRow: activeSheet.data_start_row,
      fileType: currentInspection.file_type,
      filename: currentInspection.filename || activeUploadItem.file.name,
      headerRow: activeSheet.header_row,
      rowCount: activeSheet.metadata.row_count ?? activeSheet.rows.length,
      selectedDatasetId,
      selectedSourceId: selectedSourceId || "",
      selectedTemplateCode,
      uploadId: activeUploadItem.id,
    });
    if (tableMatchSignatureRef.current === signature) {
      return;
    }
    tableMatchSignatureRef.current = signature;
    const requestId = ++tableMatchRequestRef.current;
    setTableMatchLoading(true);
    setTableMatchError("");
    void Promise.all(
      targetSheets.map((sheet) =>
        dataIngestionService.previewDatasetTableMatch(selectedDatasetId, {
          filename: currentInspection.filename || activeUploadItem.file.name,
          template_code: selectedTemplateCode,
          source_object: currentInspection.filename || activeUploadItem.file.name,
          source_id: selectedSourceId || null,
          sheet_name: currentInspection.file_type === "excel" ? sheet.name : "",
          inspection: {
            file_type: currentInspection.file_type,
            media_type: currentInspection.media_type,
            columns: sheet.columns,
            rows: sheet.rows,
            metadata: sheet.metadata,
          },
        }),
      ),
    )
      .then((results) => {
        if (requestId === tableMatchRequestRef.current) {
          setTableMatchPreviews(results);
        }
      })
      .catch((error) => {
        if (requestId === tableMatchRequestRef.current) {
          setTableMatchPreviews([]);
          setTableMatchError(extractRequestErrorMessage(error));
        }
      })
      .finally(() => {
        if (requestId === tableMatchRequestRef.current) {
          setTableMatchLoading(false);
        }
      });
  }, [
    activeSheet,
    activeSheetIndex,
    activeUploadItem?.file.name,
    activeUploadItem?.id,
    activeUploadItem?.inspection,
    activeUploadItem?.selectedSheetNames,
    importMode,
    selectedDatasetId,
    selectedSourceId,
    selectedTemplateCode,
  ]);
  const loadDataAssets = useCallback(
    async (assetPage = 1, assetPageSize = 20, silent = false) => {
      if (!activeSpaceId) {
        setDataAssets([]);
        return;
      }
      const requestId = ++dataAssetsRequestIdRef.current;
      if (!silent) {
        setDataAssetsLoading(true);
      }
      try {
        const assets = await dataIngestionService.listDataAssets({
          q: datasetSearch.trim() || undefined,
          includeDeleted: dataAssetsIncludeDeleted || undefined,
          page: assetPage,
          pageSize: assetPageSize,
        });
        if (requestId !== dataAssetsRequestIdRef.current) {
          return;
        }
        setDataAssets(assets.items);
        setDataAssetsTotal(assets.total);
        setDataAssetsPage(assets.page);
        setDataAssetsPageSize(assets.page_size);
      } catch (error) {
        if (!silent && requestId === dataAssetsRequestIdRef.current) {
          message.error(
            t("dataIngestion.errors.load", {
              message: extractRequestErrorMessage(error),
            }),
          );
        }
      } finally {
        if (!silent && requestId === dataAssetsRequestIdRef.current) {
          setDataAssetsLoading(false);
        }
      }
    },
    [activeSpaceId, dataAssetsIncludeDeleted, datasetSearch, message, t],
  );

  useEffect(() => {
    if (spacesReady && activeSpaceId && activeView === "catalog") {
      void loadDataAssets(dataAssetsPage, dataAssetsPageSize);
    }
  }, [activeSpaceId, activeView, dataAssetsPage, dataAssetsPageSize, loadDataAssets, spacesReady]);

  useEffect(() => {
    setDataAssetsPage(1);
  }, [activeSpaceId]);

  useEffect(() => {
    setDataAssetsPage(1);
  }, [datasetSearch]);

  useEffect(() => {
    setDataAssetsPage(1);
  }, [dataAssetsIncludeDeleted]);

  useEffect(() => {
    setCatalogDatasetPage(1);
  }, [datasetSearch]);

  const requestedImportPurpose = searchParams.get("purpose");
  useEffect(() => {
    setImportPurpose(importPurposeFromValue(requestedImportPurpose));
  }, [requestedImportPurpose]);

  useEffect(() => {
    if (importMode !== "files" || !requiredUploadDatasetType || selectedDatasetCompatible) {
      return;
    }
    const compatibleDatasetId = compatibleUploadDatasets[0]?.id || "";
    if (compatibleDatasetId && compatibleDatasetId !== selectedDatasetId) {
      setSelectedDatasetId(compatibleDatasetId);
    }
  }, [
    compatibleUploadDatasets,
    importMode,
    requiredUploadDatasetType,
    selectedDatasetCompatible,
    selectedDatasetId,
  ]);

  useEffect(() => {
    if (importMode !== "files" || !allUploadsInspected || allUploadsSupportedByTemplate) {
      return;
    }
    const commonTemplate = dataIngestionTemplates.find((template) =>
      isTemplateCompatibleWithInspections(template, uploadInspections),
    );
    if (commonTemplate && commonTemplate.code !== selectedTemplateCode) {
      setSelectedTemplateCode(commonTemplate.code);
    }
  }, [
    allUploadsInspected,
    allUploadsSupportedByTemplate,
    dataIngestionTemplates,
    importMode,
    selectedTemplateCode,
    uploadInspections,
  ]);

  useEffect(() => {
    if (
      !activeUploadFile ||
      !(
        activeUploadFile.type.startsWith("image/") ||
        activeUploadFile.type.startsWith("video/") ||
        activeUploadFile.type === "application/pdf"
      )
    ) {
      setBrowserPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(activeUploadFile);
    setBrowserPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [activeUploadFile]);

  const loadCore = useCallback(
    async (silent = false) => {
      if (!activeSpaceId) {
        return;
      }
      const requestId = ++coreRequestIdRef.current;
      if (!silent) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      try {
        const results = await Promise.allSettled([
          dataIngestionService.overview(),
          dataIngestionService.getStorageInfo(),
          dataIngestionService.listSources(),
          dataIngestionService.listDatasets(),
          dataIngestionService.listTemplates(),
        ]);
        const [overviewResult, storageResult, sourcesResult, datasetsResult, templatesResult] =
          results;
        if (requestId !== coreRequestIdRef.current) {
          return;
        }
        if (overviewResult.status === "fulfilled") {
          setOverview(overviewResult.value);
        }
        if (storageResult.status === "fulfilled") {
          setStorageInfo(storageResult.value);
        }
        if (sourcesResult.status === "fulfilled") {
          const nextSources = sourcesResult.value;
          setSources(nextSources);
          setSelectedSourceId(
            (current) =>
              (nextSources.some(
                (source) => source.id === current && source.source_type === "upload",
              )
                ? current
                : "") ||
              nextSources.find((source) => source.source_type === "upload")?.id ||
              "",
          );
          setSourceIngestionSourceId(
            (current) =>
              (nextSources.some(
                (source) => source.id === current && source.source_type !== "upload",
              )
                ? current
                : "") ||
              nextSources.find((source) => source.source_type !== "upload")?.id ||
              "",
          );
        }
        if (datasetsResult.status === "fulfilled") {
          const nextDatasets = datasetsResult.value;
          setDatasets(nextDatasets);
          setDatasetsLoaded(true);
          setSelectedDatasetId((current) => resolveDatasetSelection(current, nextDatasets));
          setSelectedCatalogDatasetId((current) => resolveDatasetSelection(current, nextDatasets));
        }
        if (templatesResult.status === "fulfilled") {
          setTemplates(templatesResult.value);
        }
        const failed = results.find((result) => result.status === "rejected");
        if (failed && results.every((result) => result.status === "rejected")) {
          throw failed.reason;
        }
      } catch (error) {
        if (requestId === coreRequestIdRef.current) {
          message.error(
            t("dataIngestion.errors.load", {
              message: extractRequestErrorMessage(error),
            }),
          );
        }
      } finally {
        if (requestId === coreRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeSpaceId, message, t],
  );

  const loadScanJobs = useCallback(
    async (silent = false) => {
      if (!activeSpaceId) {
        setScanJobs([]);
        setScanRuns([]);
        return;
      }
      if (silent && scanJobsPollInFlightRef.current) {
        return;
      }
      const requestId = ++scanJobsRequestIdRef.current;
      scanJobsPollInFlightRef.current = true;
      try {
        const [next, nextRuns, nextStatus] = await Promise.all([
          dataIngestionService.listScanJobs(),
          dataIngestionService.listScanRuns({ limit: 50 }),
          dataIngestionService.getScanStatus(),
        ]);
        if (requestId !== scanJobsRequestIdRef.current) {
          return;
        }
        setScanJobs(next);
        setScanRuns(nextRuns);
        setScanSchedulerStatus(nextStatus);
        setScanConcurrency(nextStatus.max_concurrency);
      } catch (error) {
        if (!silent && requestId === scanJobsRequestIdRef.current) {
          message.error(
            t("dataIngestion.errors.load", {
              message: extractRequestErrorMessage(error),
            }),
          );
        }
      } finally {
        if (requestId === scanJobsRequestIdRef.current) {
          scanJobsPollInFlightRef.current = false;
        }
      }
    },
    [activeSpaceId, message, t],
  );

  const loadLiveIngestionData = useCallback(
    async (silent = false, includeDatasets = true, includeOverview = true) => {
      if (!activeSpaceId) {
        return;
      }
      if (!includeOverview && !includeDatasets) {
        return;
      }
      if (silent && liveDataPollInFlightRef.current) {
        return;
      }
      const requestId = ++liveDataRequestIdRef.current;
      liveDataPollInFlightRef.current = true;
      try {
        const [nextOverview, nextDatasets] = await Promise.all([
          includeOverview ? dataIngestionService.overview() : Promise.resolve(null),
          includeDatasets ? dataIngestionService.listDatasets() : Promise.resolve(null),
        ]);
        if (requestId !== liveDataRequestIdRef.current) {
          return;
        }
        if (nextOverview !== null) {
          setOverview(nextOverview);
        }
        if (nextDatasets !== null) {
          setDatasets(nextDatasets);
        }
      } catch {
        // A later poll retries transient failures while the task is active.
      } finally {
        if (requestId === liveDataRequestIdRef.current) {
          liveDataPollInFlightRef.current = false;
        }
      }
    },
    [activeSpaceId],
  );

  const loadDataSpaces = useCallback(async () => {
    try {
      const nextSpaces = await dataIngestionService.listDataSpaces();
      const storedSpaceId = window.localStorage.getItem("data-ingestion.active-space");
      const selectedId = resolveDataSpaceSelection(
        nextSpaces,
        requestedSpaceId,
        storedSpaceId ?? "",
      );
      const selected = nextSpaces.find((space) => space.id === selectedId);
      if (selected) {
        setDataIngestionSpace(selected.id);
        setActiveSpaceId(selected.id);
      }
      setSpaces(nextSpaces);
      setSpacesReady(true);
      setControlDatabaseError("");
    } catch (error) {
      setSpacesReady(true);
      throw error;
    }
  }, [requestedSpaceId]);

  useEffect(() => {
    let cancelled = false;
    setControlDatabaseLoading(true);
    void dataIngestionService
      .getControlDatabaseStatus()
      .then(async (status) => {
        if (cancelled) {
          return;
        }
        setControlDatabaseStatus(status);
        if (!status.initialized) {
          setControlDatabaseError("");
          return;
        }
        await loadDataSpaces();
      })
      .catch((error) => {
        if (!cancelled) {
          setSpacesReady(true);
          setControlDatabaseError(
            t("dataIngestion.errors.load", {
              message: extractRequestErrorMessage(error),
            }),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setControlDatabaseLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadDataSpaces, message, t]);

  useEffect(() => {
    if (spacesReady && activeSpaceId) {
      void loadCore();
    }
  }, [activeSpaceId, loadCore, spacesReady]);

  useEffect(() => {
    if (
      (!scanModalOpen &&
        !(importMode === "source" && selectedTemplateCode === "structured_standard")) ||
      !activeSpaceId
    ) {
      return;
    }
    let cancelled = false;
    dataIngestionService
      .listStructuredProfiles()
      .then((items) => {
        if (!cancelled) {
          setStructuredProfiles(items);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeSpaceId, importMode, scanModalOpen, selectedTemplateCode]);

  useEffect(() => {
    if (!spacesReady || !activeSpaceId || !datasetsLoaded) {
      return;
    }
    const reconciled = reconcileDatasetSelections(
      {
        catalogDatasetId: selectedCatalogDatasetId,
        uploadDatasetId: selectedDatasetId,
      },
      datasets,
    );
    if (reconciled.recordsShouldReset) {
      setSelectedCatalogDatasetId(reconciled.catalogDatasetId);
    }
    if (reconciled.uploadDatasetId !== selectedDatasetId) {
      setSelectedDatasetId(reconciled.uploadDatasetId);
    }
  }, [
    activeSpaceId,
    datasets,
    datasetsLoaded,
    selectedCatalogDatasetId,
    selectedDatasetId,
    spacesReady,
  ]);

  useEffect(() => {
    if (!spacesReady || !activeSpaceId || !activeSpaceReady) {
      return;
    }
    void loadScanJobs(true);
    const timer = window.setInterval(() => {
      void loadScanJobs(true);
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [activeSpaceId, activeSpaceReady, loadScanJobs, spacesReady]);

  useEffect(() => {
    const wasActive = previousActiveScanJobsRef.current;
    previousActiveScanJobsRef.current = hasActiveScanJobs;
    if (!activeSpaceReady || (!hasActiveScanJobs && !wasActive)) {
      return;
    }
    void loadLiveIngestionData();
    if (!hasActiveScanJobs) {
      return;
    }
    const timer = window.setInterval(() => {
      void loadLiveIngestionData(true, false, true);
    }, 1_500);
    return () => window.clearInterval(timer);
  }, [activeSpaceReady, hasActiveScanJobs, loadLiveIngestionData]);

  useEffect(() => {
    if (
      activeView !== "catalog" ||
      datasets.length === 0 ||
      !requestedDatasetId ||
      (!requestedDrawer && !requestedTab)
    ) {
      return;
    }
    const requestKey = `${requestedDatasetId}:${requestedTableId}:${requestedTab}:${requestedDrawer}`;
    if (autoOpenedDrawerRef.current === requestKey) {
      return;
    }

    function reveal(dataset: DataIngestionDataset) {
      setSelectedCatalogDatasetId(dataset.id);
      if (requestedDrawer === "provenance" && !requestedTab) {
        const table =
          dataset.tables?.find((item) => item.id === requestedTableId) ??
          dataset.tables?.find((item) => item.is_default) ??
          dataset.tables?.[0];
        setProvenanceTableId(table?.id || requestedTableId);
        setProvenanceTableName(table?.display_name || "");
        setProvenanceRecord(null);
        setProvenanceOpen(true);
        return;
      }
      setDatasetDetailDataset(dataset);
      setDatasetDetailTableId(requestedTableId);
      setDatasetDetailTab(
        requestedTab || (requestedDrawer === "contract" ? "contract" : "records"),
      );
      setDatasetDetailOpen(true);
    }

    const dataset = datasets.find((item) => item.id === requestedDatasetId);
    if (dataset) {
      autoOpenedDrawerRef.current = requestKey;
      reveal(dataset);
      return;
    }

    autoOpenedDrawerRef.current = requestKey;
    void dataIngestionService
      .getDataset(requestedDatasetId)
      .then((resolved) => {
        if (autoOpenedDrawerRef.current === requestKey) {
          reveal(resolved);
        }
      })
      .catch(() => {
        if (autoOpenedDrawerRef.current === requestKey) {
          autoOpenedDrawerRef.current = "";
        }
      });
  }, [activeView, datasets, requestedDatasetId, requestedDrawer, requestedTab, requestedTableId]);

  useEffect(() => {
    if (activeView !== "catalog") return;
    if (requestedDrawer !== "provenance" && provenanceOpen) {
      setProvenanceOpen(false);
      setProvenanceRecord(null);
      setProvenanceTableId("");
      setProvenanceTableName("");
      autoOpenedDrawerRef.current = "";
    }
    if (!requestedDrawer && !requestedTab && datasetDetailOpen) {
      setDatasetDetailOpen(false);
      setDatasetDetailTableId("");
      setDatasetDetailTab("records");
      provenanceReturnDetailRef.current = false;
      autoOpenedDrawerRef.current = "";
    }
  }, [activeView, datasetDetailOpen, provenanceOpen, requestedDrawer, requestedTab]);

  useEffect(() => {
    if (!activeSpaceReady || activeView !== "overview" || !overview?.active_runs) {
      return;
    }
    const timer = window.setInterval(() => {
      if (overviewPollInFlightRef.current) {
        return;
      }
      overviewPollInFlightRef.current = true;
      void dataIngestionService
        .overview()
        .then(setOverview)
        .catch(() => {
          // Background refresh failures are retried on the next interval.
        })
        .finally(() => {
          overviewPollInFlightRef.current = false;
        });
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [activeSpaceReady, activeView, overview?.active_runs]);

  useEffect(() => {
    if (
      !activeSpaceReady ||
      !runDetailOpen ||
      !drawerRun ||
      !["queued", "running"].includes(drawerRun.status)
    ) {
      return;
    }
    let cancelled = false;
    const timer = window.setInterval(() => {
      if (drawerPollInFlightRef.current) {
        return;
      }
      drawerPollInFlightRef.current = true;
      void dataIngestionService
        .getRun(drawerRun.id)
        .then((next) => {
          if (!cancelled) {
            setDrawerRun(next);
          }
        })
        .catch(() => {
          // Keep the last visible snapshot while the service is retried.
        })
        .finally(() => {
          drawerPollInFlightRef.current = false;
        });
    }, 2_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeSpaceReady, drawerRun, runDetailOpen]);

  useEffect(() => {
    if (
      !activeSpaceReady ||
      !contractDataset ||
      !fullQualityCheck ||
      !["queued", "running"].includes(fullQualityCheck.status)
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (qualityCheckPollInFlightRef.current) {
        return;
      }
      qualityCheckPollInFlightRef.current = true;
      void dataIngestionService
        .getLatestFullDatasetQualityCheck(contractDataset.id)
        .then(setFullQualityCheck)
        .catch(() => {
          // Keep the current status and retry on the next interval.
        })
        .finally(() => {
          qualityCheckPollInFlightRef.current = false;
        });
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [activeSpaceReady, contractDataset, fullQualityCheck]);

  async function saveSource() {
    if (!sourceForm.name.trim()) {
      message.error(t("dataIngestion.sources.nameRequired"));
      return;
    }
    const sourceIsDatabase = ["mysql", "postgres", "postgresql"].includes(sourceForm.source_type);
    if (sourceIsDatabase) {
      if (!sourceForm.table_names.length) {
        message.error(t("dataIngestion.sources.tableNameRequired"));
        return;
      }
      if (
        sourceForm.table_names.length === 1 &&
        sourceForm.sync_mode === "incremental" &&
        !sourceForm.watermark_column
      ) {
        message.error(t("dataIngestion.sources.changeFieldRequired"));
        return;
      }
    }
    try {
      let headers: Record<string, string> = {};
      let body: Record<string, unknown> = {};
      if (sourceForm.source_type === "api") {
        try {
          headers = JSON.parse(sourceForm.headers || "{}") as Record<string, string>;
          body = sourceForm.body.trim()
            ? (JSON.parse(sourceForm.body) as Record<string, unknown>)
            : {};
        } catch {
          message.error(t("dataIngestion.sources.invalidJson"));
          return;
        }
      }
      const payload = {
        name: sourceForm.name.trim(),
        source_type: sourceForm.source_type,
        config: {
          body: sourceForm.source_type === "api" ? body : undefined,
          headers: sourceForm.source_type === "api" ? headers : undefined,
          host: sourceForm.source_type === "api" ? undefined : sourceForm.host || undefined,
          method: sourceForm.source_type === "api" ? sourceForm.method : undefined,
          pagination_type:
            sourceForm.source_type === "api" ? sourceForm.pagination_type : undefined,
          page_param: sourceForm.source_type === "api" ? sourceForm.page_param : undefined,
          page_size: sourceForm.source_type === "api" ? Number(sourceForm.page_size) : undefined,
          max_pages: sourceForm.source_type === "api" ? Number(sourceForm.max_pages) : undefined,
          next_url_path:
            sourceForm.source_type === "api" ? sourceForm.next_url_path || undefined : undefined,
          url: sourceForm.source_type === "api" ? sourceForm.host || undefined : undefined,
          port: sourceForm.port || undefined,
          path: sourceForm.path || undefined,
          username: sourceForm.username || undefined,
          password: sourceForm.password || undefined,
          database: sourceForm.database || undefined,
          private_key: sourceForm.private_key || undefined,
          query_mode: sourceIsDatabase ? "table" : undefined,
          sync_mode:
            sourceIsDatabase && sourceForm.table_names.length === 1
              ? sourceForm.sync_mode
              : sourceIsDatabase
                ? "full"
                : undefined,
          table_name:
            sourceIsDatabase && sourceForm.table_names.length === 1
              ? sourceForm.table_names[0]
              : undefined,
          table_names: sourceIsDatabase ? sourceForm.table_names : undefined,
          primary_keys: sourceIsDatabase ? sourceForm.primary_keys : undefined,
          schema_name: sourceIsDatabase ? sourceForm.schema_name || undefined : undefined,
          record_path:
            sourceForm.source_type === "api" ? sourceForm.record_path || undefined : undefined,
          use_tls: sourceForm.source_type === "ftp" ? sourceForm.use_tls : undefined,
          watermark_column:
            sourceIsDatabase && sourceForm.table_names.length === 1
              ? sourceForm.watermark_column || undefined
              : undefined,
          initial_cursor:
            sourceIsDatabase && sourceForm.table_names.length === 1
              ? sourceForm.initial_cursor || undefined
              : undefined,
        },
      };
      if (editingSourceId) {
        await dataIngestionService.updateSource(editingSourceId, payload);
      } else {
        await dataIngestionService.createSource(payload);
      }
      setSourceModalOpen(false);
      setEditingSourceId(null);
      setSourceForm(emptySourceForm());
      setSourceCatalog(null);
      setSourceCatalogError("");
      message.success(t("dataIngestion.sources.saved"));
      await loadCore(true);
    } catch (error) {
      message.error(
        t("dataIngestion.errors.save", {
          message: extractRequestErrorMessage(error),
        }),
      );
    }
  }

  async function loadDatabaseCatalog(tableName = "") {
    setSourceCatalogLoading(true);
    setSourceCatalogError("");
    try {
      const catalog = await dataIngestionService.inspectSourceDatabase({
        source_id: editingSourceId ?? undefined,
        source_type: sourceForm.source_type,
        table_name: tableName || undefined,
        config: {
          host: sourceForm.host || undefined,
          port: sourceForm.port ? Number(sourceForm.port) : undefined,
          database: sourceForm.database || undefined,
          username: sourceForm.username || undefined,
          password: sourceForm.password || undefined,
          schema_name: sourceForm.schema_name || undefined,
        },
      });
      setSourceCatalog(catalog);
      if (tableName) {
        setSourceForm((current) => ({
          ...current,
          table_name: catalog.table_name || current.table_name || "",
          table_names: catalog.table_name ? [catalog.table_name] : current.table_names.slice(0, 1),
          primary_keys: catalog.primary_keys,
          schema_name: catalog.schema_name,
          sync_mode: catalog.recommended_sync_mode,
          watermark_column: catalog.recommended_watermark,
          initial_cursor: catalog.recommended_initial_cursor,
        }));
      }
    } catch (error) {
      const detail = extractRequestErrorMessage(error);
      const errorKind = classifySourceConnectionError(detail);
      const title = t(`dataIngestion.sources.connectionErrorTitles.${errorKind}`);
      const hint = t(`dataIngestion.sources.connectionErrorHints.${errorKind}`);
      setSourceCatalogError(detail);
      message.error(
        <div>
          <div>{title}</div>
          <div>{hint}</div>
          <div>{detail}</div>
        </div>,
        10,
      );
    } finally {
      setSourceCatalogLoading(false);
    }
  }

  function openDatasetContract(dataset: DataIngestionDataset) {
    openDatasetDetail(
      dataset,
      dataset.default_table_id || dataset.tables?.[0]?.id || "",
      "contract",
    );
  }

  function openDatasetDetail(
    dataset: DataIngestionDataset,
    tableId = "",
    tab: DatasetDetailTab = "records",
  ) {
    setDatasetDetailDataset(dataset);
    setDatasetDetailTableId(tableId);
    setDatasetDetailTab(tab);
    setDatasetDetailOpen(true);
    setSelectedCatalogDatasetId(dataset.id);
    setSelectedDatasetId(dataset.id);
    const params = updateDrawerSearchParams(
      searchParams,
      {
        dataset: dataset.id,
        table: tableId || undefined,
        tab,
        drawer: undefined,
      },
      ["drawer"],
    );
    void navigate(pathWithSearchParams("/data-ingestion/catalog", params), {
      replace: true,
    });
  }

  function closeDatasetDetail() {
    provenanceReturnDetailRef.current = false;
    autoOpenedDrawerRef.current = "";
    setDatasetDetailOpen(false);
    setDatasetDetailTableId("");
    setDatasetDetailTab("records");
    const params = updateDrawerSearchParams(
      searchParams,
      {
        table: undefined,
        tab: undefined,
        drawer: undefined,
      },
      ["table", "tab", "drawer"],
    );
    void navigate(pathWithSearchParams("/data-ingestion/catalog", params), {
      replace: true,
    });
  }

  function openDatasetProvenance(
    record: DataIngestionDatasetRecord | null = null,
    table?: DataIngestionDatasetTable | null,
  ) {
    if (!selectedCatalogDataset && !datasetDetailDataset) {
      return;
    }
    const fallbackTable =
      selectedCatalogDataset?.tables?.find((item) => item.is_default) ||
      selectedCatalogDataset?.tables?.[0] ||
      datasetDetailDataset?.tables?.find((item) => item.is_default) ||
      datasetDetailDataset?.tables?.[0];
    setProvenanceTableId(
      table?.id || record?.table_id || datasetDetailTableId || fallbackTable?.id || "",
    );
    setProvenanceTableName(
      table?.display_name || record?.table_name || fallbackTable?.display_name || "",
    );
    if (table && datasetDetailOpen) {
      provenanceReturnDetailRef.current = true;
      setDatasetDetailOpen(false);
    }
    setProvenanceRecord(record);
    setProvenanceOpen(true);
    const activeDataset = selectedCatalogDataset ?? datasetDetailDataset;
    const activeTableId =
      table?.id || record?.table_id || datasetDetailTableId || fallbackTable?.id || "";
    const params = updateDrawerSearchParams(
      searchParams,
      {
        dataset: activeDataset?.id,
        table: activeTableId || undefined,
        tab: undefined,
        drawer: "provenance",
      },
      ["tab"],
    );
    void navigate(pathWithSearchParams("/data-ingestion/catalog", params), {
      replace: true,
    });
  }

  function closeDatasetProvenance() {
    setProvenanceOpen(false);
    setProvenanceRecord(null);
    autoOpenedDrawerRef.current = "";
    const activeDataset = selectedCatalogDataset ?? datasetDetailDataset;
    if (provenanceReturnDetailRef.current && datasetDetailDataset) {
      provenanceReturnDetailRef.current = false;
      setDatasetDetailOpen(true);
      setDatasetDetailTab("records");
      const params = updateDrawerSearchParams(
        searchParams,
        {
          dataset: datasetDetailDataset.id,
          table: provenanceTableId || datasetDetailTableId || undefined,
          tab: "records",
          drawer: undefined,
        },
        ["drawer"],
      );
      void navigate(pathWithSearchParams("/data-ingestion/catalog", params), {
        replace: true,
      });
      return;
    }
    setProvenanceTableId("");
    setProvenanceTableName("");
    const params = updateDrawerSearchParams(
      searchParams,
      {
        dataset: activeDataset?.id,
        table: provenanceTableId || undefined,
        drawer: undefined,
      },
      ["drawer"],
    );
    void navigate(pathWithSearchParams("/data-ingestion/catalog", params), {
      replace: true,
    });
  }

  function openVersionManagementFromDetail(datasetId: string, tableId?: string) {
    setDatasetDetailOpen(false);
    provenanceReturnDetailRef.current = false;
    autoOpenedDrawerRef.current = "";
    const params = updateDrawerSearchParams(
      searchParams,
      {
        dataset: datasetId,
        table: tableId || undefined,
        tab: undefined,
        drawer: undefined,
      },
      ["tab", "drawer"],
    );
    params.set("type", "dataset");
    void navigate(pathWithSearchParams("/version-management", params));
  }

  async function startFullQualityCheck() {
    if (!contractDataset) {
      return;
    }
    setStartingQualityCheck(true);
    try {
      setFullQualityCheck(
        await dataIngestionService.startFullDatasetQualityCheck(contractDataset.id),
      );
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setStartingQualityCheck(false);
    }
  }

  async function backfillProvenance() {
    if (!contractDataset) {
      return;
    }
    setBackfillingProvenance(true);
    try {
      const result = await dataIngestionService.backfillDatasetProvenance(contractDataset.id);
      message.success(
        t("dataIngestion.contract.provenanceBackfilled", {
          count: result.updated_records,
        }),
      );
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setBackfillingProvenance(false);
    }
  }

  async function publishDatasetContract() {
    if (!contractDataset) {
      return;
    }
    setPublishingDataset(true);
    try {
      const publication = await dataIngestionService.publishDataset(contractDataset.id);
      setDatasetContract((current) => (current ? { ...current, publication } : current));
      message.success(t("dataIngestion.contract.published"));
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
      setDatasetContract((current) =>
        current
          ? {
              ...current,
              publication: {
                ...current.publication,
                status: "failed",
                last_error: extractRequestErrorMessage(error),
              },
            }
          : current,
      );
    } finally {
      setPublishingDataset(false);
    }
  }

  function changeSpace(spaceId: string) {
    dataAssetsRequestIdRef.current += 1;
    coreRequestIdRef.current += 1;
    scanJobsRequestIdRef.current += 1;
    liveDataRequestIdRef.current += 1;
    scanJobsPollInFlightRef.current = false;
    liveDataPollInFlightRef.current = false;
    setDataIngestionSpace(spaceId);
    setActiveSpaceId(spaceId);
    window.localStorage.setItem("data-ingestion.active-space", spaceId);
    setOverview(null);
    setStorageInfo(null);
    setSources([]);
    setDatasets([]);
    setDatasetsLoaded(false);
    setTemplates([]);
    setScanJobs([]);
    setSelectedDatasetId("");
    setSelectedCatalogDatasetId("");
    setSelectedSourceId("");
    setSourceIngestionSourceId("");
    setSourceIngestionRun(null);
    setSourceIngestionError("");
    setUploadItems([]);
    setActiveUploadId("");
    setActiveSheetIndex(0);
    uploadKeysRef.current.clear();
    inspectedUploadCountRef.current = 0;
    runDetailRequestIdRef.current += 1;
    setDrawerRun(null);
    setDrawerRunId("");
    setDrawerRunLoading(false);
    setDrawerRunError("");
  }

  function dataSpaceDatabaseUrl(values: DataSpaceFormValues) {
    return buildControlDatabaseConnectionUrl(
      {
        databaseName: values.database_name,
        host: values.host,
        password: values.password || "",
        port: values.port,
        username: values.username,
      },
      values.database_type,
    );
  }

  async function testSpaceConnectionBeforeCreate() {
    setTestingSpaceConnection(true);
    try {
      const values = await spaceForm.validateFields([
        "database_type",
        "database_name",
        "host",
        "password",
        "port",
        "username",
      ]);
      const result = await dataIngestionService.testDataSpaceConnection(
        dataSpaceDatabaseUrl(values),
      );
      message.success(
        t("dataIngestion.spaces.testSuccess", {
          database: result.database_label,
        }),
      );
    } catch (error) {
      if (typeof error === "object" && error !== null && "errorFields" in error) {
        return;
      }
      message.error(extractRequestErrorMessage(error));
    } finally {
      setTestingSpaceConnection(false);
    }
  }

  async function saveDataSpace(values: DataSpaceFormValues) {
    setCreatingSpace(true);
    try {
      const databaseUrl = dataSpaceDatabaseUrl(values);
      const created = await dataIngestionService.createDataSpace({
        name: values.name.trim(),
        slug: createDataSpaceSlug(values.name, values.database_name),
        database_url: databaseUrl,
      });
      try {
        await dataIngestionService.syncDataSpaceCatalog(created.id);
      } catch (error) {
        message.warning(
          t("dataIngestion.spaces.catalogSyncWarning", {
            message: extractRequestErrorMessage(error),
          }),
        );
      }
      setSpaces((current) => [...current, created]);
      spaceForm.resetFields();
      setSpaceModalOpen(false);
      changeSpace(created.id);
      message.success(t("dataIngestion.spaces.created"));
    } catch (error) {
      message.error(
        t("dataIngestion.errors.save", {
          message: extractRequestErrorMessage(error),
        }),
      );
    } finally {
      setCreatingSpace(false);
    }
  }

  async function deleteActiveSpace() {
    if (!activeSpace) {
      return;
    }
    setDeletingSpace(true);
    try {
      await dataIngestionService.deleteDataSpace(activeSpace.id);
      let remaining = spaces.filter((space) => space.id !== activeSpace.id);
      try {
        remaining = await dataIngestionService.listDataSpaces();
      } catch {
        // The delete already succeeded; the local list remains usable if refresh fails.
      }
      setSpaces(remaining);
      const nextSpace =
        remaining.find((space) => space.is_default) ??
        remaining.find((space) => space.status === "ready") ??
        remaining[0];
      if (nextSpace) {
        changeSpace(nextSpace.id);
      } else {
        clearDataIngestionSpace();
        changeSpace("");
      }
      message.success(t("dataIngestion.spaces.deleted"));
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setDeletingSpace(false);
    }
  }

  async function testActiveSpaceConnection() {
    if (!activeSpace) {
      return;
    }
    setTestingActiveSpace(true);
    try {
      const result = await dataIngestionService.testDataSpace(activeSpace.id);
      setSpaces((current) =>
        current.map((space) =>
          space.id === activeSpace.id ? { ...space, status: result.status, last_error: "" } : space,
        ),
      );
      message.success(
        t("dataIngestion.spaces.testExistingSuccess", {
          name: activeSpace.name,
        }),
      );
      const refreshTasks: Array<Promise<unknown>> = [loadCore(true), loadScanJobs(true)];
      if (activeView === "catalog") {
        refreshTasks.push(loadDataAssets(dataAssetsPage, dataAssetsPageSize, true));
      }
      void Promise.allSettled(refreshTasks);
    } catch (error) {
      try {
        setSpaces(await dataIngestionService.listDataSpaces());
      } catch {
        // Preserve the original connection error for the user.
      }
      message.error(extractRequestErrorMessage(error));
    } finally {
      setTestingActiveSpace(false);
    }
  }

  async function setActiveSpaceAsDefault() {
    if (!activeSpace || activeSpace.is_default) {
      return;
    }
    setSettingDefaultSpace(true);
    try {
      const updated = await dataIngestionService.setDefaultDataSpace(activeSpace.id);
      setSpaces((current) =>
        current.map((space) => ({
          ...space,
          is_default: space.id === updated.id,
        })),
      );
      message.success(
        t("dataIngestion.spaces.setDefaultSuccess", {
          name: updated.name,
        }),
      );
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setSettingDefaultSpace(false);
    }
  }

  async function testSource(sourceId: string) {
    try {
      await dataIngestionService.testSource(sourceId);
      message.success(t("dataIngestion.sources.passed"));
      await loadCore(true);
    } catch (error) {
      const detail = extractRequestErrorMessage(error);
      const errorKind = classifySourceConnectionError(detail);
      message.error(
        <div>
          <div>{t(`dataIngestion.sources.connectionErrorTitles.${errorKind}`)}</div>
          <div>{t(`dataIngestion.sources.connectionErrorHints.${errorKind}`)}</div>
          <div>{detail}</div>
        </div>,
        10,
      );
    }
  }

  function openSourceEditor(source: DataIngestionDataSource) {
    const config = source.config;
    setEditingSourceId(source.id);
    setSourceForm({
      body: JSON.stringify(config.body ?? {}, null, 2),
      headers: JSON.stringify(config.headers ?? {}, null, 2),
      name: source.name,
      source_type: source.source_type,
      method: typeof config.method === "string" ? config.method : "GET",
      pagination_type: typeof config.pagination_type === "string" ? config.pagination_type : "none",
      page_param: typeof config.page_param === "string" ? config.page_param : "page",
      page_size: displayValue(config.page_size ?? "100"),
      max_pages: displayValue(config.max_pages ?? "10"),
      next_url_path: typeof config.next_url_path === "string" ? config.next_url_path : "",
      host:
        source.source_type === "api"
          ? typeof config.url === "string"
            ? config.url
            : ""
          : typeof config.host === "string"
            ? config.host
            : "",
      port: config.port === undefined || config.port === null ? "" : displayValue(config.port),
      path: typeof config.path === "string" ? config.path : "",
      username: typeof config.username === "string" ? config.username : "",
      password: "",
      database: typeof config.database === "string" ? config.database : "",
      private_key: "",
      query_mode: "table",
      sync_mode: config.sync_mode === "incremental" ? "incremental" : "full",
      table_name:
        typeof config.table_name === "string"
          ? config.table_name
          : Array.isArray(config.table_names)
            ? config.table_names.find((value): value is string => typeof value === "string") || ""
            : "",
      table_names: [
        ...(typeof config.table_name === "string" ? [config.table_name] : []),
        ...(Array.isArray(config.table_names)
          ? config.table_names.filter((value): value is string => typeof value === "string")
          : []),
      ].filter((value, index, values) => Boolean(value) && values.indexOf(value) === index),
      primary_keys: Array.isArray(config.primary_keys)
        ? config.primary_keys.filter((value): value is string => typeof value === "string")
        : [],
      schema_name: typeof config.schema_name === "string" ? config.schema_name : "",
      initial_cursor: typeof config.initial_cursor === "string" ? config.initial_cursor : "",
      record_path: typeof config.record_path === "string" ? config.record_path : "",
      use_tls: config.use_tls === true,
      watermark_column: typeof config.watermark_column === "string" ? config.watermark_column : "",
    });
    setSourceCatalog(null);
    setSourceCatalogError("");
    setSourceModalOpen(true);
  }

  async function saveDataset() {
    if (!datasetForm.name.trim()) {
      return;
    }
    try {
      const wasEditing = Boolean(editingDatasetId);
      const payload = {
        name: datasetForm.name.trim(),
        description: datasetForm.description.trim(),
        data_type: datasetForm.data_type,
        upsert_keys: datasetForm.upsert_keys
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      };
      const validation = await dataIngestionService.validateDatasetName(
        payload.name,
        editingDatasetId ?? "",
      );
      if (!validation.valid) {
        message.error(t("dataIngestion.catalog.nameInvalid"));
        return;
      }
      if (!validation.available) {
        message.error(t("dataIngestion.catalog.nameUnavailable"));
        return;
      }
      const dataset = editingDatasetId
        ? await dataIngestionService.updateDataset(editingDatasetId, payload)
        : await dataIngestionService.createDataset({
            ...payload,
            storage_mode: datasetForm.storage_mode,
          });
      setDatasetModalOpen(false);
      setEditingDatasetId(null);
      setDatasetForm({
        name: "",
        description: "",
        data_type: "tabular",
        storage_mode: "dedicated",
        upsert_keys: "",
      });
      setDatasets((current) =>
        current.some((item) => item.id === dataset.id)
          ? current.map((item) => (item.id === dataset.id ? dataset : item))
          : [...current, dataset],
      );
      setSelectedDatasetId(dataset.id);
      setSelectedCatalogDatasetId(dataset.id);
      if (typeof window !== "undefined") {
        persistStoredDatasetSelection(dataset.id, window.localStorage);
      }
      message.success(
        t(wasEditing ? "dataIngestion.catalog.updated" : "dataIngestion.catalog.created"),
      );
      await loadCore(true);
      setSelectedDatasetId(dataset.id);
      setSelectedCatalogDatasetId(dataset.id);
    } catch (error) {
      message.error(
        t("dataIngestion.errors.save", {
          message: extractRequestErrorMessage(error),
        }),
      );
    }
  }

  function updateUploadItem(id: string, update: Partial<UploadQueueItem>) {
    setUploadItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...update } : item)),
    );
  }

  async function queueUploadFiles(files: File[]) {
    const expandedFiles: File[] = [];
    for (const file of files) {
      if (!isZipFile(file)) {
        expandedFiles.push(file);
        continue;
      }
      try {
        expandedFiles.push(...(await expandUniformZip(file)));
      } catch (error) {
        const detail =
          error instanceof UniformZipError
            ? t(`dataIngestion.import.uniformZip.${error.code}`, {
                detail: error.detail,
                count: error.detail,
              })
            : extractRequestErrorMessage(error);
        message.error(`${file.name}: ${detail}`, 8);
      }
    }
    const nextItems = expandedFiles
      .filter((file) => {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (uploadKeysRef.current.has(key)) {
          return false;
        }
        uploadKeysRef.current.add(key);
        return true;
      })
      .map((file) => ({
        id: `upload-${++uploadSequenceRef.current}`,
        file,
        status: "inspecting" as const,
      }));
    if (!nextItems.length) {
      return;
    }
    setUploadItems((current) => [...current, ...nextItems]);
    setActiveUploadId(nextItems[0].id);
    setActiveSheetIndex(0);
    void inspectUploadItems(nextItems);
  }

  async function inspectUploadItems(items: UploadQueueItem[]) {
    const queue = [...items];
    const workers = Array.from(
      { length: Math.min(UPLOAD_INSPECTION_CONCURRENCY, queue.length) },
      async () => {
        for (;;) {
          const item = queue.shift();
          if (!item) {
            return;
          }
          await inspectUploadItem(item);
        }
      },
    );
    await Promise.all(workers);
  }

  async function inspectUploadItem(item: UploadQueueItem) {
    try {
      const inspectionResult = await dataIngestionService.inspectUpload(item.file);
      const selectedSheetNames =
        inspectionResult.file_type === "excel"
          ? inspectionResult.sheets.map((sheet) => sheet.name)
          : undefined;
      const sheetPlans = inspectionResult.sheets.map((sheet) => ({
        ...sheet.parse_plan,
        sheet_name: sheet.name,
      }));
      updateUploadItem(item.id, {
        error: "",
        headerConfirmed: !(
          inspectionResult.requires_header_confirmation ||
          inspectionResult.sheets.some((sheet) => sheet.requires_header_confirmation)
        ),
        inspection: inspectionResult,
        selectedSheetNames,
        sheetPlans,
        structuredProfile:
          inspectionResult.file_type === "structured"
            ? inspectionResult.parse_plan?.structured_profile
            : undefined,
        status: "ready",
      });
      if (activeUploadId === item.id || !activeUploadId) {
        setActiveSheetIndex(
          Math.max(
            0,
            inspectionResult.sheets.findIndex((sheet) => sheet.is_active),
          ),
        );
      }
      if (inspectedUploadCountRef.current === 0) {
        if (inspectionResult.recommended_pipeline === REPORT_GRAPH_PIPELINE_CODE) {
          setSelectedTemplateCode("");
          message.info(t("dataIngestion.import.reportGraphAgentOnly"));
        } else {
          const currentDataset = datasets.find(
            (candidate) => candidate.id === selectedDatasetIdRef.current,
          );
          const datasetTemplate = currentDataset
            ? dataIngestionTemplates.find((template) =>
                datasetSupportsInspection(currentDataset, inspectionResult, template),
              )
            : undefined;
          setSelectedTemplateCode(datasetTemplate?.code || inspectionResult.recommended_pipeline);
        }
      }
      inspectedUploadCountRef.current += 1;
    } catch (error) {
      const detail = extractRequestErrorMessage(error);
      updateUploadItem(item.id, {
        error: detail,
        status: "error",
      });
      message.error(`${item.file.name}: ${detail}`, 8);
    }
  }

  async function updateSheetHeaderPlan(
    item: UploadQueueItem,
    sheetName: string,
    plan: DataIngestionSheetParsePlan,
  ) {
    const plans = (
      item.sheetPlans ??
      item.inspection?.sheets.map((sheet) => sheet.parse_plan) ??
      []
    )
      .map((candidate) => ({
        ...candidate,
        sheet_name: candidate.sheet_name || sheetName,
      }))
      .filter((candidate) => candidate.sheet_name !== sheetName);
    plans.push({ ...plan, sheet_name: sheetName });
    updateUploadItem(item.id, { headerConfirmed: true, sheetPlans: plans, status: "inspecting" });
    try {
      const updated = await dataIngestionService.inspectUpload(
        item.file,
        plans,
        item.structuredProfile,
      );
      updateUploadItem(item.id, {
        error: "",
        headerConfirmed: true,
        inspection: updated,
        selectedSheetNames: (item.selectedSheetNames ?? []).filter((name) =>
          updated.sheets.some((sheet) => sheet.name === name),
        ),
        sheetPlans: updated.sheets.map((sheet) => ({
          ...sheet.parse_plan,
          sheet_name: sheet.name,
        })),
        status: "ready",
      });
    } catch (error) {
      updateUploadItem(item.id, {
        error: extractRequestErrorMessage(error),
        status: "error",
      });
    }
  }

  function removeUploadItem(id: string) {
    const item = uploadItems.find((candidate) => candidate.id === id);
    if (item && !ingesting) {
      uploadKeysRef.current.delete(`${item.file.name}:${item.file.size}:${item.file.lastModified}`);
      if (item.inspection) {
        inspectedUploadCountRef.current = Math.max(0, inspectedUploadCountRef.current - 1);
      }
      setUploadItems((current) => current.filter((candidate) => candidate.id !== id));
      if (activeUploadId === id) {
        setUploadPreviewOpen(false);
        const remaining = uploadItems.filter((candidate) => candidate.id !== id);
        setActiveUploadId(remaining[0]?.id ?? "");
        setActiveSheetIndex(0);
      }
    }
  }

  function updateStructuredProfile(item: UploadQueueItem, applied: AppliedStructuredProfile) {
    updateUploadItem(item.id, {
      error: "",
      inspection: applied.inspection,
      status: "ready",
      structuredProfile: applied.config,
      structuredProfileId: applied.profileId,
      structuredProfileVersion: applied.profileVersion,
      structuredProfileName: applied.profileName,
    });
  }

  function waitForRetry(ms: number) {
    return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
  }

  async function retryTransient<T>(action: () => Promise<T>, maxAttempts = 4): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        return await action();
      } catch (error) {
        lastError = error;
        const status = (error as { response?: { status?: number } } | null)?.response?.status;
        if (
          typeof status === "number" &&
          status >= 400 &&
          status < 500 &&
          ![408, 422, 429].includes(status)
        ) {
          throw error;
        }
        if (attempt + 1 < maxAttempts) {
          await waitForRetry(Math.min(10_000, 1500 * 2 ** attempt));
        }
      }
    }
    throw lastError;
  }

  async function waitForBulkBatchCompletion(batchId: string) {
    let delay = 1000;
    let consecutiveFailures = 0;
    while (true) {
      try {
        const current = await bulkBatchService.get(batchId);
        consecutiveFailures = 0;
        if (["completed", "completed_with_errors", "cancelled"].includes(current.status)) {
          return current;
        }
      } catch (error) {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 10) {
          throw error;
        }
      }
      await waitForRetry(delay);
      delay = Math.min(5000, Math.round(delay * 1.25));
    }
  }

  async function listBulkBatchItems(batchId: string): Promise<BulkBatchItem[]> {
    const items: BulkBatchItem[] = [];
    let page = 1;
    while (true) {
      const result = await retryTransient(() =>
        bulkBatchService.items(batchId, {
          page,
          pageSize: 500,
        }),
      );
      items.push(...result.items);
      if (!result.items.length || items.length >= result.total) {
        return items;
      }
      page += 1;
    }
  }

  async function startFileIngestion() {
    if (!uploadItems.length) {
      message.warning(t("dataIngestion.errors.selectFile"));
      return;
    }
    if (!selectedDatasetId) {
      message.warning(t("dataIngestion.errors.selectDataset"));
      return;
    }
    if (!selectedTemplateCode) {
      message.warning(t("dataIngestion.errors.selectTemplate"));
      return;
    }
    if (!selectedDatasetCompatible) {
      message.warning(
        t("dataIngestion.import.datasetTypeIncompatible", {
          type:
            requiredUploadDatasetType === "mixed"
              ? t("dataIngestion.import.datasetTypeMixed")
              : requiredUploadDatasetType,
        }),
      );
      return;
    }
    if (allUploadsInspected && !allUploadsSupportedByTemplate) {
      message.warning(t("dataIngestion.import.pipelineUnsupportedFiles"));
      return;
    }
    setIngesting(true);
    let succeeded = 0;
    let duplicated = 0;
    let failed = 0;
    const completedUploadItemIds = new Set<string>();
    try {
      const bulkConfig = await bulkBatchService.config().catch(() => null);
      const requestFileLimit = Math.max(1, bulkConfig?.request_file_limit ?? 20);
      const operationBatch = await bulkBatchService.create({
        type: "file_ingestion",
        source_type: "upload_operation",
        target_type: "dataset",
        target_id: selectedDatasetId,
        config: {
          item_kind: "file_ingestion",
          append_open: true,
        },
      });
      const operationBatchId = operationBatch.id;
      const trackedUploads: Array<{
        item: (typeof uploadItems)[number];
        bulkItemId: string;
      }> = [];
      const itemsById = new Map(uploadItems.map((item) => [item.id, item]));
      for (let start = 0; start < uploadItems.length; start += requestFileLimit) {
        const chunk = uploadItems.slice(start, start + requestFileLimit);
        for (const item of chunk) {
          updateUploadItem(item.id, {
            datasetIds: [],
            error: "",
            run: undefined,
            runs: [],
            status: "queued",
          });
        }
        const assignments = chunk.map((item) => {
          const isExcelSplit = item.inspection?.file_type === "excel";
          return {
            kind: isExcelSplit ? "excel_workbook" : "file_ingestion",
            idempotency_key: `upload:${item.id}`,
            target_dataset_id: selectedDatasetId,
            template_code: selectedTemplateCode,
            source_id: selectedSourceId || undefined,
            source_kind: "upload",
            metadata: {
              source_kind: "file",
              parse_plan: item.inspection?.parse_plan,
              sheet_names: isExcelSplit ? (item.selectedSheetNames ?? []) : undefined,
              sheet_plans: isExcelSplit ? item.sheetPlans : undefined,
              structured_profile: item.structuredProfile
                ? {
                    profile_id: item.structuredProfileId || "",
                    profile_version: item.structuredProfileVersion || 0,
                    config: item.structuredProfile,
                  }
                : undefined,
            },
            structured_profile_id: item.structuredProfileId,
            structured_profile_version: item.structuredProfileVersion,
          };
        });
        try {
          const appended = await retryTransient(() =>
            bulkBatchService.appendFiles(
              operationBatchId,
              chunk.map((item) => item.file),
              assignments,
              `${operationBatchId}:${start + 1}`,
            ),
          );
          appended.items.forEach((bulkItem, index) => {
            const item = chunk[index];
            if (!item) return;
            trackedUploads.push({
              item,
              bulkItemId: bulkItem.id,
            });
            updateUploadItem(item.id, { status: "queued" });
          });
        } catch (error) {
          for (const item of chunk) {
            failed += 1;
            updateUploadItem(item.id, {
              error: extractRequestErrorMessage(error),
              status: "failed",
            });
          }
        }
      }
      if (!trackedUploads.length) {
        await bulkBatchService.cancel(operationBatchId, t("dataIngestion.errors.noNewUploadTasks"));
      } else {
        await bulkBatchService.seal(operationBatchId);
        for (const tracked of trackedUploads) {
          updateUploadItem(tracked.item.id, { status: "running" });
        }
      }
      if (trackedUploads.length) {
        await waitForBulkBatchCompletion(operationBatchId);
      }
      const completedItems = trackedUploads.length
        ? await listBulkBatchItems(operationBatchId)
        : [];
      const completedById = new Map(completedItems.map((item) => [item.id, item]));
      for (const tracked of trackedUploads) {
        const parent = completedById.get(tracked.bulkItemId);
        const children = completedItems.filter(
          (item) => item.parent_item_id === tracked.bulkItemId,
        );
        const related = children.length ? children : parent ? [parent] : [];
        const itemFailed =
          !parent ||
          parent?.status === "failed" ||
          parent?.status === "cancelled" ||
          related.some((item) => item.status === "failed" || item.status === "cancelled");
        const allDuplicate =
          related.length > 0 &&
          related.every((item) => item.metadata?.duplicate === true || item.status === "skipped");
        const error = related.find(
          (item) => item.status === "failed" || item.status === "cancelled",
        )?.error;
        const item = itemsById.get(tracked.item.id) || tracked.item;
        updateUploadItem(item.id, {
          datasetIds: [selectedDatasetId],
          error: itemFailed ? error || parent?.error || t("dataIngestion.status.failed") : "",
          status: itemFailed ? "failed" : allDuplicate ? "duplicate" : "success",
        });
        if (itemFailed) {
          failed += 1;
        } else if (allDuplicate) {
          duplicated += 1;
          completedUploadItemIds.add(item.id);
        } else {
          succeeded += 1;
          completedUploadItemIds.add(item.id);
        }
      }
      if (completedUploadItemIds.size > 0) {
        const completedItems = uploadItems.filter((item) => completedUploadItemIds.has(item.id));
        const remainingItems = uploadItems.filter((item) => !completedUploadItemIds.has(item.id));
        for (const item of completedItems) {
          uploadKeysRef.current.delete(
            `${item.file.name}:${item.file.size}:${item.file.lastModified}`,
          );
          if (item.inspection) {
            inspectedUploadCountRef.current = Math.max(0, inspectedUploadCountRef.current - 1);
          }
        }
        setUploadItems((current) => current.filter((item) => !completedUploadItemIds.has(item.id)));
        if (completedUploadItemIds.has(activeUploadId)) {
          setUploadPreviewOpen(false);
          setActiveUploadId(remainingItems[0]?.id ?? "");
          setActiveSheetIndex(0);
        }
      }
      if (duplicated > 0) {
        message.info(
          t("dataIngestion.import.batchDuplicates", {
            count: duplicated,
          }),
        );
      }
      if (failed === 0) {
        if (succeeded > 0) {
          message.success(
            t("dataIngestion.import.batchSucceeded", {
              count: succeeded,
            }),
          );
        }
      } else {
        message.warning(
          t("dataIngestion.import.batchPartial", {
            failed,
            succeeded,
          }),
        );
      }
      await loadCore(true);
    } finally {
      setIngesting(false);
    }
  }

  function requestFileIngestion() {
    if (!uploadItems.length) {
      message.warning(t("dataIngestion.errors.selectFile"));
      return;
    }
    if (!selectedDatasetId) {
      message.warning(t("dataIngestion.errors.selectDataset"));
      return;
    }
    if (!selectedTemplateCode) {
      message.warning(t("dataIngestion.errors.selectTemplate"));
      return;
    }
    if (allUploadsInspected) {
      void startFileIngestion();
      return;
    }
    Modal.confirm({
      cancelText: t("dataIngestion.actions.cancel"),
      content: t("dataIngestion.import.previewConfirmContent"),
      okText: t("dataIngestion.import.previewConfirmOk"),
      onOk: () => {
        void startFileIngestion();
      },
      title: t("dataIngestion.import.previewConfirmTitle"),
    });
  }

  async function startSourceIngestion() {
    if (!selectedIngestionSource) {
      message.warning(t("dataIngestion.import.selectSource"));
      return;
    }
    if (!selectedDatasetId) {
      message.warning(t("dataIngestion.errors.selectDataset"));
      return;
    }
    if (!selectedTemplateCode) {
      message.warning(t("dataIngestion.errors.selectTemplate"));
      return;
    }
    setSourceIngesting(true);
    setSourceIngestionRun(null);
    setSourceIngestionError("");
    try {
      const databaseSource = ["mysql", "postgres", "postgresql"].includes(
        selectedIngestionSource.source_type,
      );
      if (databaseSource) {
        const primaryKeys = Array.isArray(selectedIngestionSource.config.primary_keys)
          ? selectedIngestionSource.config.primary_keys.filter(
              (value): value is string => typeof value === "string" && value.trim().length > 0,
            )
          : [];
        const targetDataset = datasets.find((item) => item.id === selectedDatasetId);
        if (primaryKeys.length && !targetDataset?.upsert_keys?.length) {
          await dataIngestionService.updateDataset(selectedDatasetId, {
            upsert_keys: primaryKeys,
          });
        }
      }
      const result = await dataIngestionService.runSourceIngestion({
        datasetId: selectedDatasetId,
        name: t("dataIngestion.import.sourceRunName", {
          source:
            databaseSource && typeof selectedIngestionSource.config.table_name === "string"
              ? `${selectedIngestionSource.name} / ${selectedIngestionSource.config.table_name}`
              : selectedIngestionSource.name,
        }),
        path:
          typeof selectedIngestionSource.config.path === "string"
            ? selectedIngestionSource.config.path
            : "",
        scanType: scanTypeForSource(selectedIngestionSource),
        sourceId: selectedIngestionSource.id,
        templateCode: databaseSource ? "tabular_standard" : selectedTemplateCode,
        structuredProfileId:
          !databaseSource && selectedTemplateCode === "structured_standard"
            ? sourceStructuredProfileId
            : undefined,
        structuredProfileVersion:
          !databaseSource && selectedTemplateCode === "structured_standard"
            ? structuredProfiles.find((profile) => profile.id === sourceStructuredProfileId)
                ?.active_version || 0
            : 0,
      });
      setSourceIngestionRun(result.run);
      if (result.job.last_error) {
        setSourceIngestionError(result.job.last_error);
        message.error(
          t("dataIngestion.import.failedDetail", {
            message: result.job.last_error,
          }),
          8,
        );
      } else if (result.unchanged) {
        message.info(t("dataIngestion.import.sourceUnchanged"));
      } else if (!result.run) {
        message.warning(t("dataIngestion.import.noSourceData"));
      } else if (result.run.status === "success") {
        message.success(
          t("dataIngestion.import.saved", {
            duplicates: result.run.duplicate_count,
            inserted: result.run.inserted_count,
            updated: result.run.updated_count,
          }),
        );
      } else {
        setSourceIngestionError(result.run.error_message || t("dataIngestion.import.failed"));
        message.error(
          t("dataIngestion.import.failedDetail", {
            message: result.run.error_message || t("dataIngestion.import.failed"),
          }),
          8,
        );
      }
      await loadCore(true);
    } catch (error) {
      const detail = extractRequestErrorMessage(error);
      setSourceIngestionError(detail);
      message.error(detail, 8);
    } finally {
      setSourceIngesting(false);
    }
  }

  async function openRunById(runId: string, initialRun: DataIngestionRun | null = null) {
    const requestId = ++runDetailRequestIdRef.current;
    const openedImmediately = initialRun !== null;
    setDrawerRunId(runId);
    setDrawerRun(initialRun);
    setDrawerRunError("");
    setDrawerRunLoading(!openedImmediately);
    setRunDetailOpen(true);
    try {
      const next = await dataIngestionService.getRun(runId);
      if (requestId !== runDetailRequestIdRef.current) {
        return;
      }
      setDrawerRun(next);
    } catch (error) {
      if (requestId !== runDetailRequestIdRef.current) {
        return;
      }
      if (openedImmediately) {
        message.error(extractRequestErrorMessage(error));
      } else {
        setDrawerRunError(extractRequestErrorMessage(error));
      }
    } finally {
      if (requestId === runDetailRequestIdRef.current) {
        setDrawerRunLoading(false);
      }
    }
  }

  async function openRun(run: DataIngestionRun | DataIngestionRunListItem) {
    await openRunById(run.id, "stages" in run ? run : null);
  }

  async function retryRun(runToRetry: DataIngestionRun) {
    try {
      const next = await dataIngestionService.retryRun(runToRetry.id);
      if (onOpenRun) {
        onOpenRun(next.id);
      }
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function cancelRun(runToCancel: DataIngestionRun) {
    try {
      const next = await dataIngestionService.cancelRun(runToCancel.id);
      setDrawerRun(next);
      message.success(t("dataIngestion.runs.cancelRequested"));
      await loadLiveIngestionData();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function downloadRunAsset(runToDownload: DataIngestionRun) {
    try {
      await dataIngestionService.downloadRunAsset(runToDownload.id, runToDownload.original_name);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function saveScanJob() {
    if (!scanForm.name.trim()) {
      message.error(t("dataIngestion.autoScan.nameRequired"));
      return;
    }
    if (!scanForm.source_id) {
      message.error(t("dataIngestion.import.selectSource"));
      return;
    }
    if (scanForm.routing_mode === "single" && !scanForm.dataset_id) {
      message.error(t("dataIngestion.errors.selectDataset"));
      return;
    }
    try {
      const wasEditing = Boolean(editingScanId);
      if (editingScanId) {
        await dataIngestionService.updateScanJob(editingScanId, scanForm);
      } else {
        await dataIngestionService.createScanJob(scanForm);
      }
      setScanModalOpen(false);
      setEditingScanId(null);
      setScanForm(emptyScanForm());
      message.success(
        t(wasEditing ? "dataIngestion.autoScan.updated" : "dataIngestion.autoScan.created"),
      );
      await loadScanJobs();
    } catch (error) {
      message.error(
        t("dataIngestion.errors.save", {
          message: extractRequestErrorMessage(error),
        }),
      );
    }
  }

  async function runScanJob(jobId: string) {
    try {
      await dataIngestionService.runScanJob(jobId);
      message.success(t("dataIngestion.autoScan.triggered"));
      await loadScanJobs();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function toggleScanJobPause(job: DataIngestionAutoScanJob) {
    try {
      if (job.status === "paused") {
        await dataIngestionService.resumeScanJob(job.id);
        message.success(t("dataIngestion.autoScan.resumed"));
      } else {
        await dataIngestionService.pauseScanJob(job.id);
        message.success(t("dataIngestion.autoScan.paused"));
      }
      await loadScanJobs();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function saveScanConcurrency() {
    try {
      const result = await dataIngestionService.updateScanConcurrency(scanConcurrency);
      setScanConcurrency(result.max_concurrency);
      setScanSchedulerStatus((current) =>
        current ? { ...current, max_concurrency: result.max_concurrency } : current,
      );
      message.success(
        t("dataIngestion.autoScan.concurrencyUpdated", {
          count: result.max_concurrency,
        }),
      );
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function retryScanEvent(scanRun: DataIngestionScanRun, event: DataIngestionScanEvent) {
    try {
      const headerRow = retryHeaderRows[event.id];
      const requiresConfirmation = event.status === "requires_confirmation";
      if (requiresConfirmation && (!headerRow || headerRow < 1)) {
        message.error(t("dataIngestion.scanRuns.headerRowRequired"));
        return;
      }
      await dataIngestionService.retryScanEvent(scanRun.id, event.id, {
        parse_plan: requiresConfirmation
          ? {
              sheet_name: event.item_name,
              header_mode: "manual",
              header_row: headerRow,
            }
          : undefined,
      });
      message.success(t("dataIngestion.scanRuns.retried"));
      setScanRunDetail(await dataIngestionService.getScanRun(scanRun.id));
      await loadScanJobs();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function openScanRunDetail(scanRunId: string) {
    setScanRunDetailId(scanRunId);
    setScanRunDetail(null);
    setScanRunDetailError("");
    setScanRunDetailOpen(true);
    setScanRunDetailLoading(true);
    try {
      setScanRunDetail(await dataIngestionService.getScanRun(scanRunId));
    } catch (error) {
      setScanRunDetailError(extractRequestErrorMessage(error));
    } finally {
      setScanRunDetailLoading(false);
    }
  }

  async function deleteScanJob(jobId: string) {
    try {
      await dataIngestionService.deleteScanJob(jobId);
      message.success(t("dataIngestion.autoScan.deleted"));
      await loadScanJobs();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function deleteSource(sourceId: string) {
    try {
      await dataIngestionService.deleteSource(sourceId);
      message.success(t("dataIngestion.sources.deleted"));
      await loadCore(true);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function deleteDataset(datasetId: string, options: { reason: string; permanent: boolean }) {
    try {
      await dataIngestionService.deleteDataset(datasetId, {
        permanent: options.permanent,
        reason: options.reason,
        confirm: true,
      });
      setDatasets((current) => current.filter((dataset) => dataset.id !== datasetId));
      if (selectedDatasetId === datasetId) {
        setSelectedDatasetId("");
      }
      if (selectedCatalogDatasetId === datasetId) {
        setSelectedCatalogDatasetId("");
      }
      message.success(
        options.permanent
          ? t("dataIngestion.catalog.permanentlyDeleted")
          : t("dataIngestion.catalog.deleted"),
      );
      await loadCore(true);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  function prepareDeleteGraph(asset: DataIngestionDataAsset, permanent = false) {
    setDeleteGraphTarget(asset);
    setDeleteGraphReason("");
    setDeleteGraphPermanent(permanent || asset.status === "deleted");
    setDeleteGraphConfirmName("");
  }

  async function deleteReportGraphCollection(asset: DataIngestionDataAsset) {
    setDeletingGraph(true);
    try {
      await dataIngestionService.deleteReportGraphCollection(asset.id, {
        permanent: deleteGraphPermanent,
        reason: deleteGraphReason.trim(),
      });
      reportGraphService.setActiveGraph("");
      setDataIngestionGraph("");
      setDeleteGraphTarget(null);
      message.success(
        deleteGraphPermanent
          ? t("dataIngestion.assets.deleteGraphPermanentlyDeleted")
          : t("dataIngestion.assets.deleteGraphSuccess"),
      );
      if (activeView === "catalog") {
        await loadDataAssets(dataAssetsPage, dataAssetsPageSize, true);
      } else {
        await loadCore(true);
      }
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setDeletingGraph(false);
    }
  }

  async function restoreReportGraphCollection() {
    if (!restoreGraphTarget) return;
    setRestoringGraph(true);
    try {
      await dataIngestionService.restoreReportGraphCollection(
        restoreGraphTarget.id,
        restoreGraphReason.trim(),
      );
      setRestoreGraphTarget(null);
      setRestoreGraphReason("");
      message.success(t("dataIngestion.assets.restoreGraphSuccess"));
      if (activeView === "catalog") {
        await loadDataAssets(dataAssetsPage, dataAssetsPageSize, true);
      } else {
        await loadCore(true);
      }
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setRestoringGraph(false);
    }
  }

  function confirmDeleteDataset(dataset: DataIngestionDataset) {
    setDeleteDatasetTarget(dataset);
    setDeleteDatasetReason("");
    setDeleteDatasetPermanent(false);
    setDeleteDatasetConfirmName("");
  }

  function openDatasetEditor(dataset: DataIngestionDataset) {
    setEditingDatasetId(dataset.id);
    setDatasetForm({
      name: dataset.name,
      description: dataset.description,
      data_type: dataset.data_type,
      storage_mode: dataset.storage_mode ?? "dedicated",
      upsert_keys: (dataset.upsert_keys ?? []).join(", "),
    });
    setDatasetModalOpen(true);
  }

  function openDatasetCreator() {
    setEditingDatasetId(null);
    setDatasetForm({
      name: "",
      description: "",
      data_type: "tabular",
      storage_mode: "dedicated",
      upsert_keys: "",
    });
    setDatasetModalOpen(true);
  }

  async function deleteRun(runId: string) {
    try {
      await dataIngestionService.deleteRun(runId);
      message.success(t("dataIngestion.runs.deleted"));
      await loadCore(true);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function setScanEnabled(job: DataIngestionAutoScanJob, enabled: boolean) {
    try {
      await dataIngestionService.updateScanJob(job.id, { enabled });
      await loadScanJobs();
    } catch (error) {
      message.error(
        t("dataIngestion.errors.save", {
          message: extractRequestErrorMessage(error),
        }),
      );
    }
  }

  const sourceColumns: ColumnsType<DataIngestionDataSource> = [
    {
      title: t("dataIngestion.sources.name"),
      dataIndex: "name",
      key: "name",
    },
    {
      title: t("dataIngestion.sources.type"),
      dataIndex: "source_type",
      key: "type",
      render: (value: string) => t(`dataIngestion.sourceTypes.${value}`, { defaultValue: value }),
    },
    {
      title: t("dataIngestion.sources.location"),
      key: "location",
      render: (_, item) => displayValue(item.config.path || item.config.host || item.config.url),
    },
    {
      title: t("dataIngestion.sources.status"),
      dataIndex: "status",
      key: "status",
      render: (value: string) => (
        <Tag color={statusColor(value)}>
          {t(`dataIngestion.status.${value}`, { defaultValue: value })}
        </Tag>
      ),
    },
    {
      title: t("dataIngestion.sources.lastChecked"),
      dataIndex: "last_checked_at",
      key: "lastChecked",
      render: formatTime,
    },
    {
      key: "actions",
      render: (_, item) => (
        <Space>
          <Button
            disabled={!can("data_ingestion:modify")}
            onClick={() => openSourceEditor(item)}
            type="link"
          >
            {t("dataIngestion.agent.edit")}
          </Button>
          <Button
            disabled={!can("data_ingestion:modify")}
            onClick={() => void testSource(item.id)}
            type="link"
          >
            {t("dataIngestion.actions.test")}
          </Button>
          <Popconfirm
            onConfirm={() => void deleteSource(item.id)}
            title={t("dataIngestion.actions.delete")}
          >
            <Button danger disabled={!can("data_ingestion:delete")} type="link">
              {t("dataIngestion.actions.delete")}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const runColumns: ColumnsType<DataIngestionRunListItem> = [
    {
      title: t("dataIngestion.runs.fileName"),
      key: "file",
      width: 200,
      render: (_, item) => (
        <Space direction="vertical" size={0}>
          <Text strong>{item.original_name}</Text>
          {typeof item.source_context?.sheet_name === "string" ? (
            <Tag color="blue">{item.source_context.sheet_name}</Tag>
          ) : null}
          <Text code>{item.id}</Text>
        </Space>
      ),
    },
    {
      title: t("dataIngestion.runs.dataset"),
      key: "dataset",
      width: 220,
      ellipsis: true,
      render: (_, item) =>
        datasets.find((dataset) => dataset.id === item.dataset_id)?.name || item.dataset_id,
    },
    {
      title: t("dataIngestion.detail.tableName"),
      key: "table",
      width: 150,
      ellipsis: true,
      render: (_, item) => item.table_name || item.table_id || "-",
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
      title: t("dataIngestion.runs.version"),
      key: "version",
      width: 155,
      render: (_, item) =>
        item.version_number ? (
          <Space>
            <span>v{item.version_number}</span>
            {item.is_current ? (
              <Tag color="green">{t("dataIngestion.runs.currentVersion")}</Tag>
            ) : item.status === "success" && (item.version_number ?? 0) > 0 ? (
              <Tag>{t("dataIngestion.runs.historicalVersion")}</Tag>
            ) : null}
          </Space>
        ) : (
          "—"
        ),
    },
    {
      title: t("dataIngestion.runs.inserted"),
      dataIndex: "inserted_count",
      key: "inserted",
      width: 72,
    },
    {
      title: t("dataIngestion.runs.updated"),
      dataIndex: "updated_count",
      key: "updated",
      width: 72,
    },
    {
      title: t("dataIngestion.runs.duplicates"),
      dataIndex: "duplicate_count",
      key: "duplicates",
      width: 72,
    },
    {
      title: t("dataIngestion.runs.size"),
      dataIndex: "file_size",
      key: "size",
      width: 90,
      render: formatBytes,
    },
    {
      title: t("dataIngestion.runs.createdAt"),
      dataIndex: "created_at",
      key: "createdAt",
      width: 170,
      render: formatTime,
    },
    {
      key: "actions",
      width: 120,
      render: (_, item) => (
        <Space>
          <Button onClick={() => void openRun(item)} type="link">
            {t("dataIngestion.actions.open")}
          </Button>
          <Popconfirm
            disabled={["queued", "running"].includes(item.status)}
            onConfirm={() => void deleteRun(item.id)}
            title={t("dataIngestion.actions.delete")}
          >
            <Button
              danger
              disabled={
                !can("data_ingestion:delete") || ["queued", "running"].includes(item.status)
              }
              type="link"
            >
              {t("dataIngestion.actions.delete")}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  function datasetActionMenuItems(item: DataIngestionDataset): NonNullable<MenuProps["items"]> {
    const resourceId = `data-ingestion:dataset:${encodeURIComponent(activeSpaceId)}:${encodeURIComponent(item.id)}`;
    const defaultTable = item.tables?.find((table) => table.is_default) || item.tables?.[0];
    const items: NonNullable<MenuProps["items"]> = [
      {
        icon: <ApartmentOutlined />,
        key: "provenance",
        label: t("dataIngestion.provenance.title"),
        onClick: () => {
          setSelectedCatalogDatasetId(item.id);
          setProvenanceTableId(defaultTable?.id || item.default_table_id || "");
          setProvenanceTableName(defaultTable?.display_name || "");
          setProvenanceRecord(null);
          setProvenanceOpen(true);
        },
      },
      {
        disabled: !can("data_ingestion:modify"),
        icon: <EditOutlined />,
        key: "edit",
        label: t("dataIngestion.agent.edit"),
        onClick: () => openDatasetEditor(item),
      },
      {
        icon: <FileTextOutlined />,
        key: "contract",
        label: t("dataIngestion.contract.title"),
        onClick: () => void openDatasetContract(item),
      },
    ];
    if (onOpenCatalogResource) {
      items.push(
        {
          icon: <DatabaseOutlined />,
          key: "catalog",
          label: t("dataIngestion.actions.openCatalog"),
          onClick: () => onOpenCatalogResource(resourceId, "detail"),
        },
        {
          icon: <ThunderboltOutlined />,
          key: "index",
          label: t("dataIngestion.actions.openIndex"),
          onClick: () => onOpenCatalogResource(resourceId, "index"),
        },
      );
    }
    items.push(
      { type: "divider" },
      {
        danger: true,
        icon: <DeleteOutlined />,
        key: "delete",
        label: t("dataIngestion.actions.delete"),
        onClick: () => confirmDeleteDataset(item),
      },
    );
    return items;
  }

  const datasetColumns: ColumnsType<DataIngestionDataset> = [
    {
      title: t("dataIngestion.catalog.datasetName"),
      key: "name",
      width: 240,
      render: (_, item) => (
        <Space direction="vertical" size={4} style={{ width: "100%" }}>
          <Text
            ellipsis={{ tooltip: item.name }}
            strong
            style={{ display: "block", maxWidth: 220 }}
          >
            {item.name}
          </Text>
          {item.source_metadata?.kind === "excel_sheet" ? (
            <Space size={4} wrap>
              <Tag color="blue">{t("dataIngestion.catalog.excelSheetBadge")}</Tag>
              <Text
                ellipsis={{
                  tooltip: `${displayValue(item.source_metadata.workbook_name)} / ${displayValue(item.source_metadata.sheet_name)}`,
                }}
                style={{ maxWidth: 150 }}
                type="secondary"
              >
                {displayValue(item.source_metadata.workbook_name)} /{" "}
                {displayValue(item.source_metadata.sheet_name)}
              </Text>
            </Space>
          ) : null}
          {item.source_metadata?.kind === "database_table" ? (
            <Tag color="cyan" style={{ marginInlineEnd: 0, width: "fit-content" }}>
              {t("dataIngestion.catalog.databaseTableBadge")}
            </Tag>
          ) : null}
          {isTemplateDataset(item) ? (
            <Tag style={{ marginInlineEnd: 0, width: "fit-content" }}>
              {t("dataIngestion.catalog.templateDatasetBadge")}
            </Tag>
          ) : null}
          {item.publication_status === "pending" ? (
            <Tag color="gold" style={{ marginInlineEnd: 0, width: "fit-content" }}>
              {t("dataIngestion.catalog.publicationPending")}
            </Tag>
          ) : null}
          <Text
            ellipsis={{ tooltip: item.description || "-" }}
            style={{ display: "block", maxWidth: 220 }}
            type="secondary"
          >
            {item.description || "-"}
          </Text>
        </Space>
      ),
    },
    {
      title: t("dataIngestion.catalog.dataType"),
      dataIndex: "data_type",
      key: "dataType",
      width: 144,
      render: (value: string) => (
        <Tag style={{ marginInlineEnd: 0 }}>
          {t(`dataIngestion.dataTypes.${value}`, { defaultValue: value })}
        </Tag>
      ),
    },
    {
      title: t("dataIngestion.detail.tables"),
      key: "tableCount",
      width: 180,
      render: (_, item) => {
        const tableId =
          item.default_table_id ||
          item.tables?.find((table) => table.is_default)?.id ||
          item.tables?.[0]?.id ||
          "";
        return (
          <Space size={2} wrap>
            <Button
              onClick={() => {
                setSelectedCatalogDatasetId(item.id);
                openDatasetDetail(item, tableId, "records");
              }}
              size="small"
              type="link"
            >
              {t("dataIngestion.detail.tableCount", {
                count: item.table_count ?? item.tables?.length ?? 0,
              })}
            </Button>
            <Button
              onClick={() =>
                void navigate(
                  `/version-management?type=dataset&dataset=${encodeURIComponent(item.id)}`,
                )
              }
              size="small"
              type="link"
            >
              {t("dataIngestion.versions.shortTitle")}
            </Button>
          </Space>
        );
      },
    },
    {
      title: t("dataIngestion.catalog.storageMode"),
      key: "storageMode",
      width: 236,
      render: (_, item) => (
        <Space direction="vertical" size={4} style={{ width: "100%" }}>
          <Tag
            color={item.storage_mode === "dedicated" ? "blue" : "default"}
            style={{ marginInlineEnd: 0, width: "fit-content" }}
          >
            {t(`dataIngestion.catalog.storageModes.${item.storage_mode}`, {
              defaultValue: item.storage_mode,
            })}
          </Tag>
          {item.physical_table ? (
            <Text
              code
              ellipsis={{ tooltip: item.physical_table }}
              style={{ display: "block", maxWidth: 214 }}
            >
              {item.physical_table}
            </Text>
          ) : null}
        </Space>
      ),
    },
    {
      align: "right",
      title: t("dataIngestion.catalog.records"),
      dataIndex: "record_count",
      key: "records",
      width: 84,
    },
    {
      title: t("dataIngestion.catalog.upsertKeys"),
      key: "upsertKeys",
      width: 140,
      render: (_, item) => (
        <Space wrap size={4}>
          {(item.upsert_keys ?? []).length
            ? item.upsert_keys?.map((key) => <Tag key={key}>{key}</Tag>)
            : "-"}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.catalog.lastIngested"),
      dataIndex: "last_ingested_at",
      key: "lastIngested",
      width: 160,
      render: (value: string | null) => (
        <span style={{ whiteSpace: "nowrap" }}>{formatTime(value)}</span>
      ),
    },
    {
      fixed: "right",
      key: "actions",
      title: t("dataIngestion.catalog.actions"),
      width: 124,
      render: (_, item) => (
        <Space size={2} wrap={false}>
          <Button
            onClick={() => {
              setSelectedCatalogDatasetId(item.id);
              setProvenanceRecord(null);
              openDatasetDetail(
                item,
                item.default_table_id || item.tables?.[0]?.id || "",
                "records",
              );
            }}
            size="small"
            type="link"
          >
            {t("dataIngestion.catalog.viewData")}
          </Button>
          <Tooltip title={t("dataIngestion.actions.more")}>
            <Dropdown
              menu={{ items: datasetActionMenuItems(item) }}
              placement="bottomRight"
              trigger={["click"]}
            >
              <Button
                aria-label={t("dataIngestion.actions.more")}
                icon={<EllipsisOutlined />}
                size="small"
                type="text"
              />
            </Dropdown>
          </Tooltip>
        </Space>
      ),
    },
  ];

  const dataAssetColumns: ColumnsType<DataIngestionDataAsset> = [
    {
      title: t("dataIngestion.assets.name"),
      key: "name",
      render: (_, item) => (
        <Space direction="vertical" size={2}>
          <Space wrap>
            <Text strong>{item.name}</Text>
            <Tag color={item.asset_type === "dataset" ? "blue" : "purple"}>
              {t(`dataIngestion.assets.types.${item.asset_type}`)}
            </Tag>
          </Space>
          <Text type="secondary">{item.description || "-"}</Text>
        </Space>
      ),
    },
    {
      title: t("dataIngestion.assets.status"),
      dataIndex: "status",
      key: "status",
      width: 150,
      render: (value: string, item) => (
        <Space size={4} wrap>
          <Tag color={statusColor(value)}>
            {t(`dataIngestion.assets.statuses.${value}`, { defaultValue: value })}
          </Tag>
          {item.asset_type === "report_graph_collection" && item.current_version_number ? (
            <Tag>v{item.current_version_number}</Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.assets.metrics"),
      key: "metrics",
      width: 260,
      render: (_, item) => (
        <Space size={[4, 4]} wrap>
          {item.asset_type === "dataset" ? (
            <Tag>{t("dataIngestion.assets.records", { count: item.metrics.records })}</Tag>
          ) : (
            <>
              <Tag>{t("dataIngestion.assets.reports", { count: item.metrics.reports })}</Tag>
              <Tag>{t("dataIngestion.assets.entities", { count: item.metrics.entities })}</Tag>
              <Tag>{t("dataIngestion.assets.relations", { count: item.metrics.relations })}</Tag>
              <Tag>{t("dataIngestion.assets.events", { count: item.metrics.events })}</Tag>
            </>
          )}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.assets.storage"),
      dataIndex: "storage_location",
      key: "storage",
      ellipsis: true,
    },
    {
      title: t("dataIngestion.assets.space"),
      dataIndex: "space_name",
      key: "space",
      width: 150,
    },
    {
      title: t("dataIngestion.assets.updatedAt"),
      dataIndex: "updated_at",
      key: "updatedAt",
      width: 170,
      render: formatTime,
    },
    {
      key: "actions",
      width: 300,
      render: (_, item) =>
        item.asset_type === "report_graph_collection" ? (
          <Space size={2} wrap>
            {item.status !== "deleted" ? (
              <Button
                onClick={() => {
                  reportGraphService.setActiveSpace(activeSpaceId);
                  reportGraphService.setActiveGraph(item.id);
                  setDataIngestionGraph(item.id);
                  void navigate("/report-graph");
                }}
                type="link"
              >
                {t("dataIngestion.assets.open")}
              </Button>
            ) : item.can_restore ? (
              <Button
                onClick={() => {
                  setRestoreGraphTarget(item);
                  setRestoreGraphReason("");
                }}
                type="link"
              >
                {t("dataIngestion.assets.restoreGraph")}
              </Button>
            ) : null}
            <Button
              onClick={() =>
                void navigate(
                  `/version-management?type=report_graph&graph=${encodeURIComponent(item.id)}`,
                )
              }
              type="link"
            >
              {t("dataIngestion.assets.graphVersions")}
            </Button>
            {item.can_delete ? (
              <Button
                danger
                onClick={() => prepareDeleteGraph(item, item.status === "deleted")}
                type="link"
              >
                {item.status === "deleted"
                  ? t("dataIngestion.assets.deleteGraphPermanently")
                  : t("dataIngestion.assets.deleteGraph")}
              </Button>
            ) : null}
          </Space>
        ) : (
          <Space size={2} wrap>
            <Button
              onClick={() => {
                setSelectedCatalogDatasetId(item.id);
                setProvenanceRecord(null);
                const dataset = datasets.find((candidate) => candidate.id === item.id);
                if (dataset) {
                  openDatasetDetail(
                    dataset,
                    dataset.default_table_id || dataset.tables?.[0]?.id || "",
                    "records",
                  );
                } else {
                  setCatalogView("datasets");
                }
              }}
              type="link"
            >
              {t("dataIngestion.assets.openRecords")}
            </Button>
            <Button
              onClick={() => {
                setSelectedCatalogDatasetId(item.id);
                setCatalogView("datasets");
                setDatasetSearch(item.name);
              }}
              type="link"
            >
              {t("dataIngestion.assets.manageDataset")}
            </Button>
          </Space>
        ),
    },
  ];

  const contractFieldColumns = useMemo<ColumnsType<DataIngestionDatasetFieldSchema>>(
    () => [
      {
        title: t("dataIngestion.contract.field"),
        dataIndex: "name",
        key: "name",
        render: (value: string, item) => (
          <Space size={4}>
            <Text strong>{value}</Text>
            {item.primary_key ? (
              <Tag color="blue">{t("dataIngestion.contract.primaryKey")}</Tag>
            ) : null}
          </Space>
        ),
      },
      {
        title: t("dataIngestion.contract.type"),
        dataIndex: "data_type",
        key: "type",
      },
      {
        title: t("dataIngestion.contract.nullable"),
        dataIndex: "nullable",
        key: "nullable",
        render: (value: boolean) =>
          value ? t("dataIngestion.contract.yes") : t("dataIngestion.contract.no"),
      },
      {
        title: t("dataIngestion.contract.completeness"),
        dataIndex: "completeness",
        key: "completeness",
        render: (value: number) => `${Math.round(value * 1000) / 10}%`,
      },
      {
        title: t("dataIngestion.contract.samples"),
        dataIndex: "sample_values",
        key: "samples",
        render: (values: unknown[]) => values.map(displayValue).join(", ") || "-",
      },
    ],
    [t],
  );

  const scanColumns: ColumnsType<DataIngestionAutoScanJob> = [
    {
      title: t("dataIngestion.autoScan.name"),
      key: "name",
      width: 320,
      render: (_, item) => (
        <Space direction="vertical" size={0}>
          <Text strong>{item.name}</Text>
          <Text type="secondary">
            {item.source_name} → {item.dataset_name}
          </Text>
          {item.queue?.discovered ? (
            <Space size={[4, 4]} wrap>
              <Tag>
                {t("dataIngestion.scanRuns.processed", { count: item.queue.processed ?? 0 })}
              </Tag>
              <Tag color={item.queue.failed ? "red" : undefined}>
                {t("dataIngestion.scanRuns.failed", { count: item.queue.failed ?? 0 })}
              </Tag>
              <Tag color={item.queue.remaining ? "orange" : undefined}>
                {t("dataIngestion.scanRuns.remaining", { count: item.queue.remaining ?? 0 })}
              </Tag>
              {item.pending_confirmation_count ? (
                <Tag color="gold">
                  {t("dataIngestion.autoScan.pendingConfirmations", {
                    count: item.pending_confirmation_count,
                  })}
                </Tag>
              ) : null}
            </Space>
          ) : null}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.autoScan.schedule"),
      key: "schedule",
      width: 130,
      render: (_, item) => (
        <Space direction="vertical" size={0}>
          <Text>
            {t(`dataIngestion.autoScan.types.${item.schedule_type}`, {
              defaultValue: item.schedule_type,
            })}
          </Text>
          <Text code style={{ whiteSpace: "nowrap" }}>
            {item.schedule_type === "cron"
              ? item.cron_expression
              : item.schedule_type === "interval"
                ? `${item.interval_seconds}s`
                : item.schedule_time}
          </Text>
        </Space>
      ),
    },
    {
      title: t("dataIngestion.autoScan.nextRun"),
      dataIndex: "next_scan_at",
      key: "nextRun",
      width: 180,
      render: formatTime,
    },
    {
      title: t("dataIngestion.autoScan.status"),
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
      title: t("dataIngestion.autoScan.enabled"),
      dataIndex: "enabled",
      key: "enabled",
      width: 90,
      render: (enabled: boolean, item) => (
        <Switch
          checked={enabled}
          disabled={!can("data_ingestion:task_manage")}
          onChange={(checked) => void setScanEnabled(item, checked)}
          size="small"
        />
      ),
    },
    {
      key: "actions",
      width: 300,
      render: (_, item) => (
        <Space>
          <Button
            disabled={!can("data_ingestion:task_manage")}
            onClick={() => {
              setEditingScanId(item.id);
              setScanForm(scanFormFromJob(item));
              setScanModalOpen(true);
            }}
            type="link"
          >
            {t("dataIngestion.autoScan.edit")}
          </Button>
          <Button
            disabled={!item.enabled || !can("data_ingestion:task_manage")}
            onClick={() => void runScanJob(item.id)}
            type="link"
          >
            {t("dataIngestion.actions.runNow")}
          </Button>
          <Button
            disabled={!can("data_ingestion:task_manage")}
            onClick={() => void toggleScanJobPause(item)}
            type="link"
          >
            {item.status === "paused"
              ? t("dataIngestion.autoScan.resume")
              : t("dataIngestion.autoScan.pause")}
          </Button>
          <Popconfirm
            onConfirm={() => void deleteScanJob(item.id)}
            title={t("dataIngestion.actions.delete")}
          >
            <Button danger disabled={!can("data_ingestion:delete")} type="link">
              {t("dataIngestion.actions.delete")}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const scanRunColumns: ColumnsType<DataIngestionScanRun> = [
    {
      title: t("dataIngestion.scanRuns.scope"),
      dataIndex: "scope",
      ellipsis: true,
      key: "scope",
    },
    {
      title: t("dataIngestion.scanRuns.status"),
      dataIndex: "status",
      key: "status",
      width: 120,
      render: (value: string) => (
        <Tag color={statusColor(value)}>
          {t(`dataIngestion.status.${value}`, { defaultValue: value })}
        </Tag>
      ),
    },
    {
      title: t("dataIngestion.scanRuns.counts"),
      key: "counts",
      render: (_, item) => (
        <Space size={[4, 4]} wrap>
          <Tag>{t("dataIngestion.scanRuns.added", { count: item.added_count })}</Tag>
          <Tag>{t("dataIngestion.scanRuns.modified", { count: item.modified_count })}</Tag>
          <Tag>{t("dataIngestion.scanRuns.deleted", { count: item.deleted_count })}</Tag>
          <Tag>{t("dataIngestion.scanRuns.renamed", { count: item.renamed_count })}</Tag>
          <Tag>{t("dataIngestion.scanRuns.skipped", { count: item.skipped_count })}</Tag>
          <Tag color={item.failed_count ? "red" : undefined}>
            {t("dataIngestion.scanRuns.failed", { count: item.failed_count })}
          </Tag>
          {item.remaining_count ? (
            <Tag color="orange">
              {t("dataIngestion.scanRuns.remaining", { count: item.remaining_count })}
            </Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.scanRuns.startedAt"),
      dataIndex: "started_at",
      key: "startedAt",
      render: formatTime,
    },
    {
      key: "actions",
      render: (_, item) => (
        <Button onClick={() => void openScanRunDetail(item.id)} type="link">
          {t("dataIngestion.scanRuns.details")}
        </Button>
      ),
    },
  ];

  const pipelineStepColumns: ColumnsType<DataIngestionPipelineTemplate["steps"][number]> = [
    {
      title: t("dataIngestion.pipelines.stepSequence"),
      key: "sequence",
      width: 70,
      render: (_, __, index) => index + 1,
    },
    {
      title: t("dataIngestion.pipelines.stepName"),
      dataIndex: "name",
      key: "name",
      width: 150,
    },
    {
      title: t("dataIngestion.pipelines.stepDescription"),
      dataIndex: "description",
      key: "description",
      width: 320,
    },
    {
      title: t("dataIngestion.pipelines.stepKind"),
      dataIndex: "kind",
      key: "kind",
      width: 120,
    },
    {
      title: "MCP",
      dataIndex: "tool_name",
      key: "toolName",
      render: (value: string | undefined) => (value ? <Text code>{value}</Text> : "-"),
      width: 190,
    },
    {
      title: t("dataIngestion.pipelines.stepInput"),
      dataIndex: "input",
      key: "input",
    },
    {
      title: t("dataIngestion.pipelines.stepOutput"),
      dataIndex: "output",
      key: "output",
    },
    {
      title: t("dataIngestion.pipelines.stepImplementation"),
      dataIndex: "implementation",
      key: "implementation",
    },
    {
      title: t("dataIngestion.pipelines.stepParameters"),
      dataIndex: "parameters",
      key: "parameters",
      render: (value: unknown) => <Text code>{displayValue(value)}</Text>,
    },
    {
      title: t("dataIngestion.pipelines.stepArtifact"),
      dataIndex: "artifact",
      key: "artifact",
      render: (value: string) => value || "-",
    },
    {
      title: t("dataIngestion.pipelines.stepRetryable"),
      dataIndex: "retryable",
      key: "retryable",
      render: (value: boolean) =>
        value ? t("dataIngestion.contract.yes") : t("dataIngestion.contract.no"),
    },
  ];

  const tabs: NonNullable<TabsProps["items"]> = [
    { key: "overview", label: t("dataIngestion.tabs.overview") },
    { key: "import", label: t("dataIngestion.tabs.import") },
    { key: "pipelines", label: t("dataIngestion.tabs.pipelines") },
    { key: "sources", label: t("dataIngestion.tabs.sources") },
    { key: "catalog", label: t("dataIngestion.tabs.catalog") },
    { key: "auto-scan", label: t("dataIngestion.tabs.autoScan") },
    ...(can("data_ingestion:agent_use")
      ? [{ key: "agent", label: t("dataIngestion.tabs.agent") }]
      : []),
  ];

  function renderOverview() {
    return (
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Row gutter={[16, 16]}>
          {[
            {
              key: "datasets",
              value: overview?.datasets ?? 0,
              icon: <DatabaseOutlined />,
              span: 4,
            },
            {
              key: "records",
              value: overview?.records ?? 0,
              icon: <FileTextOutlined />,
              span: 4,
            },
            {
              key: "runs",
              value: overview?.runs ?? 0,
              icon: <CloudUploadOutlined />,
              span: 4,
            },
            {
              key: "successRate",
              value: `${overview?.success_rate ?? 0}%`,
              icon: <ThunderboltOutlined />,
              span: 8,
            },
            {
              key: "activeRuns",
              value: overview?.active_runs ?? 0,
              icon: <PlayCircleOutlined />,
              span: 4,
            },
          ].map(({ key, value, icon, span }) => (
            <Col key={key} lg={span} xs={12}>
              <Card>
                <Statistic prefix={icon} title={t(`dataIngestion.overview.${key}`)} value={value} />
              </Card>
            </Col>
          ))}
        </Row>
        <Card
          extra={
            <Button onClick={() => void navigate("/version-management?type=dataset")} type="link">
              {t("dataIngestion.versions.openPage")}
            </Button>
          }
          title={t("dataIngestion.overview.recentRuns")}
        >
          <Table
            columns={runColumns}
            dataSource={overview?.recent_runs ?? []}
            locale={{ emptyText: t("dataIngestion.overview.empty") }}
            pagination={CLIENT_TABLE_PAGINATION}
            rowKey="id"
            scroll={{ x: 1520 }}
          />
        </Card>
      </Space>
    );
  }

  function renderImport() {
    const previewableUploads = uploadItems.filter((item) => item.inspection);
    const startedUploads = uploadItems.filter((item) => item.run || item.error);
    const selectedUploadDatasetName = selectedDataset?.name || "";
    const uploadPreviewIsBrowserNative =
      activeUploadFile &&
      (activeUploadFile.type.startsWith("image/") ||
        activeUploadFile.type.startsWith("video/") ||
        activeUploadFile.type === "application/pdf");
    const purposePicker = (
      <Card title={t("dataIngestion.import.purposeTitle")}>
        <Space direction="vertical" size={10} style={{ width: "100%" }}>
          <Segmented
            block
            onChange={(value) => {
              setUploadPreviewOpen(false);
              setImportPurpose(value as ImportPurpose);
            }}
            options={[
              {
                label: t("dataIngestion.import.purposeData"),
                value: "ingestion",
              },
              {
                label: t("dataIngestion.import.purposeReport"),
                value: "report_extraction",
              },
            ]}
            value={importPurpose}
          />
          <Text type="secondary">{t("dataIngestion.import.purposeHint")}</Text>
        </Space>
      </Card>
    );
    if (importPurpose === "report_extraction") {
      return (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          {purposePicker}
          <ReportExtractionImportPanel
            canUseAgent={can("data_ingestion:agent_use")}
            onOpenAgent={() => void navigate("/report-graph/agent")}
            onOpenReportGraph={(graphId, reportId) => {
              reportGraphService.setActiveSpace(activeSpaceId);
              reportGraphService.setActiveGraph(graphId);
              setDataIngestionGraph(graphId);
              void navigate("/report-graph", {
                state: { graphId, reportId, spaceId: activeSpaceId },
              });
            }}
            spaceId={activeSpaceId}
            spaceName={activeSpace?.name || activeSpaceId}
          />
        </Space>
      );
    }
    return (
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        {purposePicker}
        <Card
          extra={
            <Segmented
              onChange={(value) => {
                const nextMode = value as ImportMode;
                if (nextMode === "source") {
                  setUploadPreviewOpen(false);
                }
                setImportMode(nextMode);
              }}
              options={[
                {
                  label: t("dataIngestion.import.modeFiles"),
                  value: "files",
                },
                {
                  label: t("dataIngestion.import.modeSource"),
                  value: "source",
                },
              ]}
              value={importMode}
            />
          }
          title={t("dataIngestion.import.title")}
        >
          {importMode === "files" ? (
            <>
              <Upload.Dragger
                beforeUpload={(file, fileList) => {
                  const batch = fileList?.length ? fileList : [file];
                  if (batch[0]?.uid === file.uid) {
                    void queueUploadFiles(batch);
                  }
                  return Upload.LIST_IGNORE;
                }}
                disabled={ingesting}
                multiple
                showUploadList={false}
              >
                <p className="ant-upload-drag-icon">
                  <CloudUploadOutlined />
                </p>
                <p className="ant-upload-text">{t("dataIngestion.import.uploadHint")}</p>
                <p className="ant-upload-hint">{t("dataIngestion.import.uploadFormats")}</p>
              </Upload.Dragger>
              {uploadItems.length ? (
                <Table<UploadQueueItem>
                  columns={[
                    {
                      title: t("dataIngestion.import.fileName"),
                      dataIndex: "file",
                      key: "file",
                      render: (_value, item) => (
                        <Space direction="vertical" size={0}>
                          <Text>{item.file.name}</Text>
                          <Text type="secondary">
                            {`${formatBytes(item.file.size)}${
                              item.inspection ? ` · ${item.inspection.file_type}` : ""
                            }`}
                          </Text>
                        </Space>
                      ),
                    },
                    {
                      title: t("dataIngestion.import.previewStatus"),
                      key: "status",
                      width: 150,
                      render: (_value, item) => (
                        <Tag color={statusColor(item.status)} title={item.error}>
                          {t(`dataIngestion.import.uploadStatus.${item.status}`)}
                        </Tag>
                      ),
                    },
                    {
                      title: t("dataIngestion.actions.preview"),
                      key: "actions",
                      width: 180,
                      render: (_value, item) => (
                        <Space>
                          <Button
                            disabled={!item.inspection}
                            onClick={() => {
                              setActiveUploadId(item.id);
                              setActiveSheetIndex(0);
                              setUploadPreviewOpen(true);
                            }}
                            size="small"
                            type="link"
                          >
                            {t("dataIngestion.actions.preview")}
                          </Button>
                          <Button
                            danger
                            disabled={ingesting}
                            onClick={() => removeUploadItem(item.id)}
                            size="small"
                            type="link"
                          >
                            {t("dataIngestion.actions.remove")}
                          </Button>
                        </Space>
                      ),
                    },
                  ]}
                  dataSource={uploadItems}
                  locale={{ emptyText: t("dataIngestion.import.noFiles") }}
                  pagination={CLIENT_TABLE_PAGINATION}
                  rowKey="id"
                  size="small"
                  style={{ marginTop: 16 }}
                />
              ) : (
                <Empty
                  description={t("dataIngestion.import.noFiles")}
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  style={{ marginTop: 16 }}
                />
              )}
              {uploadItems.some((item) => item.error) ? (
                <Alert
                  description={uploadItems
                    .filter((item) => item.error)
                    .map((item) => `${item.file.name}: ${item.error}`)
                    .join("\n")}
                  message={t("dataIngestion.import.previewErrors")}
                  showIcon
                  style={{ marginTop: 12, whiteSpace: "pre-line" }}
                  type="error"
                />
              ) : null}
            </>
          ) : (
            <>
              <Alert
                description={t("dataIngestion.import.sourceModeDescription")}
                message={t("dataIngestion.import.sourceModeTitle")}
                showIcon
                type="info"
              />
              {!ingestionSources.length ? (
                <Alert
                  action={
                    <Button onClick={() => onViewChange("sources")} type="primary">
                      {t("dataIngestion.import.goToSources")}
                    </Button>
                  }
                  message={t("dataIngestion.import.noSources")}
                  showIcon
                  style={{ marginTop: 12 }}
                  type="warning"
                />
              ) : null}
            </>
          )}
          <Form layout="vertical" style={{ marginTop: 16 }}>
            <Row gutter={16}>
              <Col md={importMode === "source" ? 8 : 12} xs={24}>
                <Form.Item
                  label={
                    importMode === "files" &&
                    uploadItems.some((item) => item.inspection?.file_type === "excel")
                      ? t("dataIngestion.import.excelDatasetBasis")
                      : t("dataIngestion.import.dataset")
                  }
                >
                  <Space.Compact block>
                    <Select
                      onChange={(datasetId) => {
                        const dataset = datasets.find((item) => item.id === datasetId);
                        if (dataset && !datasetSupportsType(dataset, requiredUploadDatasetType)) {
                          message.warning(
                            t("dataIngestion.import.datasetTypeIncompatible", {
                              type:
                                requiredUploadDatasetType === "mixed"
                                  ? t("dataIngestion.import.datasetTypeMixed")
                                  : requiredUploadDatasetType,
                            }),
                          );
                          return;
                        }
                        setSelectedDatasetId(datasetId);
                      }}
                      options={datasets.map((item) => {
                        const compatible = datasetSupportsType(item, requiredUploadDatasetType);
                        return {
                          label: compatible
                            ? item.name
                            : `${item.name} · ${t("dataIngestion.import.datasetTypeDisabled")}`,
                          value: item.id,
                          disabled: importMode === "files" && !compatible,
                        };
                      })}
                      placeholder={t("dataIngestion.import.noDatasets")}
                      style={{ flex: 1 }}
                      value={selectedDatasetId || undefined}
                    />
                    <Button
                      disabled={!can("data_ingestion:create")}
                      icon={<PlusOutlined />}
                      onClick={openDatasetCreator}
                    >
                      {t("dataIngestion.actions.createDataset")}
                    </Button>
                  </Space.Compact>
                </Form.Item>
              </Col>
              <Col md={importMode === "source" ? 8 : 12} xs={24}>
                <Form.Item label={t("dataIngestion.import.template")}>
                  <Select
                    disabled={
                      importMode === "source" &&
                      Boolean(
                        selectedIngestionSource &&
                        ["mysql", "postgres", "postgresql"].includes(
                          selectedIngestionSource.source_type,
                        ),
                      )
                    }
                    onChange={(templateCode) => {
                      const template = dataIngestionTemplates.find(
                        (item) => item.code === templateCode,
                      );
                      if (
                        importMode === "files" &&
                        template &&
                        selectedDataset &&
                        !datasetSupportsPipeline(selectedDataset, template)
                      ) {
                        message.warning(t("dataIngestion.import.pipelineDatasetIncompatible"));
                        return;
                      }
                      if (
                        importMode === "files" &&
                        template &&
                        uploadItems.some(
                          (uploadItem) =>
                            uploadItem.inspection &&
                            !template.supported_types.includes(uploadItem.inspection.file_type),
                        )
                      ) {
                        message.warning(t("dataIngestion.import.pipelineUnsupportedFiles"));
                        return;
                      }
                      setSelectedTemplateCode(templateCode);
                      if (templateCode !== "structured_standard") {
                        setSourceStructuredProfileId("");
                      }
                    }}
                    options={dataIngestionTemplates.map((item) => {
                      const incompatibleWithFiles =
                        importMode === "files" &&
                        uploadItems.some(
                          (uploadItem) =>
                            uploadItem.inspection &&
                            !item.supported_types.includes(uploadItem.inspection.file_type),
                        );
                      const incompatibleWithDataset =
                        importMode === "files" &&
                        Boolean(selectedDataset) &&
                        !datasetSupportsPipeline(selectedDataset, item);
                      const disabledReason = incompatibleWithFiles
                        ? t("dataIngestion.import.pipelineFileTypeDisabled")
                        : incompatibleWithDataset
                          ? t("dataIngestion.import.pipelineDatasetDisabled")
                          : "";
                      return {
                        label: disabledReason ? `${item.name} · ${disabledReason}` : item.name,
                        value: item.code,
                        disabled: Boolean(disabledReason),
                      };
                    })}
                    value={selectedTemplateCode}
                  />
                </Form.Item>
              </Col>
            </Row>
            {importMode === "source" ? (
              <>
                <Form.Item
                  extra={t("dataIngestion.import.sourceHint")}
                  label={t("dataIngestion.import.source")}
                >
                  <Select
                    onChange={(sourceId) => {
                      const source = ingestionSources.find((item) => item.id === sourceId);
                      setSourceIngestionError("");
                      setSourceIngestionRun(null);
                      setSourceIngestionSourceId(sourceId);
                      if (
                        source &&
                        ["mysql", "postgres", "postgresql"].includes(source.source_type)
                      ) {
                        setSelectedTemplateCode("tabular_standard");
                      }
                    }}
                    optionFilterProp="label"
                    options={ingestionSources.map((item) => ({
                      label: item.name,
                      value: item.id,
                    }))}
                    placeholder={t("dataIngestion.import.selectSource")}
                    showSearch
                    value={sourceIngestionSourceId || undefined}
                  />
                </Form.Item>
                {selectedIngestionSource &&
                ["upload", "local_dir", "ftp", "sftp"].includes(
                  selectedIngestionSource.source_type,
                ) ? (
                  <Alert
                    description={t("dataIngestion.import.sourceExcelSheetHint")}
                    message={t("dataIngestion.import.excelSheetSplitTitle")}
                    showIcon
                    style={{ marginBottom: 16 }}
                    type="info"
                  />
                ) : null}
                {selectedIngestionSource && selectedTemplateCode === "structured_standard" ? (
                  <Form.Item label={t("dataIngestion.structuredProfile.selectProfile")}>
                    <Select
                      allowClear
                      onChange={(value) => setSourceStructuredProfileId(String(value || ""))}
                      options={structuredProfiles.map((profile) => ({
                        label: `${profile.name} · v${profile.active_version}`,
                        value: profile.id,
                      }))}
                      placeholder={t("dataIngestion.structuredProfile.selectProfile")}
                      showSearch
                      value={sourceStructuredProfileId || undefined}
                    />
                  </Form.Item>
                ) : null}
              </>
            ) : null}
            {importMode === "files" && allUploadsInspected && !allUploadsSupportedByTemplate ? (
              <Alert
                message={t("dataIngestion.import.pipelineUnsupportedFiles")}
                showIcon
                style={{ marginBottom: 16 }}
                type="warning"
              />
            ) : null}
            {importMode === "files" &&
            selectedDataset &&
            selectedTemplate &&
            !selectedDatasetCompatibleWithPipeline ? (
              <Alert
                message={t("dataIngestion.import.pipelineDatasetIncompatible")}
                showIcon
                style={{ marginBottom: 16 }}
                type="warning"
              />
            ) : null}
            {importMode === "files" && !selectedDatasetCompatible ? (
              <Alert
                message={t("dataIngestion.import.datasetTypeIncompatible", {
                  type:
                    requiredUploadDatasetType === "mixed"
                      ? t("dataIngestion.import.datasetTypeMixed")
                      : requiredUploadDatasetType,
                })}
                showIcon
                style={{ marginBottom: 16 }}
                type="warning"
              />
            ) : null}
            <Space>
              <Button
                disabled={
                  !can("data_ingestion:create") ||
                  (importMode === "files"
                    ? ingesting || !selectedDatasetCompatible
                    : sourceIngesting ||
                      !selectedIngestionSource ||
                      !selectedDatasetId ||
                      !selectedTemplateCode)
                }
                loading={importMode === "files" ? ingesting : sourceIngesting}
                onClick={() =>
                  importMode === "files" ? requestFileIngestion() : void startSourceIngestion()
                }
                type="primary"
              >
                {importMode === "files"
                  ? t("dataIngestion.actions.startBatchIngestion")
                  : t("dataIngestion.actions.startSourceIngestion")}
              </Button>
            </Space>
          </Form>
        </Card>

        {importMode === "files" ? (
          <Drawer
            destroyOnClose
            onClose={() => setUploadPreviewOpen(false)}
            open={uploadPreviewOpen}
            title={
              activeUploadItem
                ? t("dataIngestion.import.activeFilePreview", {
                    file: activeUploadItem.file.name,
                  })
                : t("dataIngestion.import.preview")
            }
            width="min(1380px, 96vw)"
          >
            {!inspection ? (
              <Empty description={t("dataIngestion.import.noPreview")} />
            ) : (
              <>
                {previewableUploads.length > 1 ? (
                  <Tabs
                    activeKey={activeUploadId}
                    items={previewableUploads.map((item) => ({
                      key: item.id,
                      label: item.file.name,
                    }))}
                    onChange={(key) => {
                      setActiveUploadId(key);
                      setActiveSheetIndex(0);
                    }}
                    size="small"
                    type="card"
                  />
                ) : null}
                {inspection.sheets.length > 1 ? (
                  <Tabs
                    activeKey={String(activeSheetIndex)}
                    items={inspection.sheets.map((sheet, index) => ({
                      key: String(index),
                      label: `${sheet.name} (${displayValue(
                        sheet.metadata.row_count ?? sheet.rows.length,
                      )})`,
                    }))}
                    onChange={(key) => setActiveSheetIndex(Number(key))}
                    size="small"
                  />
                ) : null}
                <Card
                  loading={tableMatchLoading}
                  size="small"
                  style={{ marginBottom: 12 }}
                  title={
                    selectedUploadDatasetName
                      ? `${t("dataIngestion.import.writeTargetTitle")} · ${selectedUploadDatasetName}`
                      : t("dataIngestion.import.writeTargetTitle")
                  }
                >
                  {tableMatchError ? (
                    <Alert message={tableMatchError} showIcon type="warning" />
                  ) : tableMatchPreviews.length ? (
                    <Space direction="vertical" size={6} style={{ width: "100%" }}>
                      {tableMatchPreviews.map((preview, index) => (
                        <Space key={`${preview.sheet_name}-${index}`} wrap>
                          <Text strong>
                            {preview.sheet_name
                              ? `${inspection.filename} / ${preview.sheet_name}`
                              : inspection.filename}
                          </Text>
                          <Text>→</Text>
                          <Tag color={preview.table_action === "reuse" ? "blue" : "green"}>
                            {preview.display_name ||
                              t(`dataIngestion.import.tableActions.${preview.table_action}`, {
                                defaultValue: preview.table_action,
                              })}
                          </Tag>
                          <Tag>
                            {t(`dataIngestion.import.tableActions.${preview.table_action}`)}
                          </Tag>
                          <Text type="secondary">{preview.reason}</Text>
                        </Space>
                      ))}
                    </Space>
                  ) : (
                    <Text type="secondary">{t("dataIngestion.import.writeTargetEmpty")}</Text>
                  )}
                </Card>
                {inspection.file_type === "structured" && activeUploadItem ? (
                  <Card
                    size="small"
                    style={{ marginBottom: 12 }}
                    title={t("dataIngestion.structuredProfile.title")}
                  >
                    <StructuredParseProfilePanel
                      config={activeUploadItem.structuredProfile}
                      file={activeUploadItem.file}
                      inspection={inspection}
                      key={activeUploadItem.id}
                      onApplied={(applied) => updateStructuredProfile(activeUploadItem, applied)}
                      profileId={activeUploadItem.structuredProfileId}
                      profileName={activeUploadItem.structuredProfileName}
                      profileVersion={activeUploadItem.structuredProfileVersion}
                    />
                  </Card>
                ) : null}
                {inspection.preview_type === "table" &&
                activeSheet &&
                activeUploadItem &&
                inspection.file_type !== "structured" ? (
                  <Card
                    size="small"
                    style={{ marginBottom: 12 }}
                    title={t("dataIngestion.import.headerRecognition")}
                  >
                    <Space align="center" wrap>
                      <Text>{t("dataIngestion.import.headerMode")}</Text>
                      <Select
                        disabled={ingesting}
                        onChange={(mode: "auto" | "manual" | "none") => {
                          const headerRow =
                            mode === "manual"
                              ? (activeSheet.header_row ?? activeSheet.recommended_header_row ?? 1)
                              : mode === "auto"
                                ? activeSheet.recommended_header_row
                                : null;
                          void updateSheetHeaderPlan(activeUploadItem, activeSheet.name, {
                            header_mode: mode,
                            header_row: headerRow,
                            sheet_name: activeSheet.name,
                          });
                        }}
                        options={[
                          { label: t("dataIngestion.import.headerModeAuto"), value: "auto" },
                          { label: t("dataIngestion.import.headerModeManual"), value: "manual" },
                          { label: t("dataIngestion.import.headerModeNone"), value: "none" },
                        ]}
                        style={{ width: 140 }}
                        value={activeSheet.header_mode}
                      />
                      <Text>{t("dataIngestion.import.headerRow")}</Text>
                      <InputNumber
                        disabled={ingesting || activeSheet.header_mode !== "manual"}
                        min={1}
                        onChange={(value) => {
                          if (!value) {
                            return;
                          }
                          void updateSheetHeaderPlan(activeUploadItem, activeSheet.name, {
                            header_mode: "manual",
                            header_row: Number(value),
                            sheet_name: activeSheet.name,
                          });
                        }}
                        value={activeSheet.header_row ?? activeSheet.recommended_header_row ?? 1}
                      />
                      {activeSheet.header_candidates.length > 1 ? (
                        <Select
                          allowClear
                          disabled={ingesting}
                          onChange={(row: number | undefined) => {
                            if (!row) {
                              return;
                            }
                            void updateSheetHeaderPlan(activeUploadItem, activeSheet.name, {
                              header_mode: "manual",
                              header_row: row,
                              sheet_name: activeSheet.name,
                            });
                          }}
                          options={activeSheet.header_candidates.map((candidate) => ({
                            label: t("dataIngestion.import.headerCandidate", {
                              row: candidate.row_number,
                              values: candidate.values.slice(0, 4).join(" | "),
                            }),
                            value: candidate.row_number,
                          }))}
                          placeholder={t("dataIngestion.import.headerCandidates")}
                          style={{ minWidth: 220 }}
                        />
                      ) : null}
                      {activeSheet.requires_header_confirmation ? (
                        <Button
                          onClick={() =>
                            void updateSheetHeaderPlan(activeUploadItem, activeSheet.name, {
                              ...activeSheet.parse_plan,
                              header_mode: "manual",
                              header_row:
                                activeSheet.recommended_header_row ?? activeSheet.header_row ?? 1,
                              sheet_name: activeSheet.name,
                            })
                          }
                        >
                          {t("dataIngestion.import.confirmHeader")}
                        </Button>
                      ) : null}
                      {activeSheet.recommended_header_row ? (
                        <Tag color="blue">
                          {t("dataIngestion.import.recommendedHeader", {
                            row: activeSheet.recommended_header_row,
                          })}
                        </Tag>
                      ) : null}
                      <Tag>
                        {t("dataIngestion.import.headerConfidence", {
                          value: Math.round((activeSheet.header_confidence || 0) * 100),
                        })}
                      </Tag>
                    </Space>
                    {activeSheet.sheet_title || activeSheet.preamble_text.length ? (
                      <Paragraph style={{ margin: "8px 0 0" }} type="secondary">
                        {activeSheet.sheet_title ? `${activeSheet.sheet_title} · ` : ""}
                        {activeSheet.preamble_text.join(" | ")}
                      </Paragraph>
                    ) : null}
                  </Card>
                ) : null}
                {inspection.file_type === "excel" ? (
                  <Alert
                    description={t("dataIngestion.import.excelSheetSplitHint", {
                      dataset:
                        datasets.find((dataset) => dataset.id === selectedDatasetId)?.name ||
                        t("dataIngestion.import.noDatasets"),
                    })}
                    message={t("dataIngestion.import.excelSheetSplitTitle")}
                    showIcon
                    type="info"
                  />
                ) : null}
                {inspection.file_type === "excel" ? (
                  <Card size="small" title={t("dataIngestion.import.sheetSelection")}>
                    <Checkbox.Group
                      disabled={ingesting}
                      onChange={(values) =>
                        activeUploadItem &&
                        updateUploadItem(activeUploadItem.id, {
                          selectedSheetNames: values.map(String),
                        })
                      }
                      value={activeUploadItem?.selectedSheetNames ?? []}
                    >
                      <Space direction="vertical">
                        {inspection.sheets.map((sheet) => (
                          <Checkbox key={sheet.name} value={sheet.name}>
                            <Space wrap>
                              <Text>{sheet.name}</Text>
                              <Tag>
                                {t("dataIngestion.import.sheetRows", {
                                  count: sheet.metadata.row_count ?? sheet.rows.length,
                                })}
                              </Tag>
                              <Tag>
                                {t("dataIngestion.import.sheetColumns", {
                                  count: sheet.columns.length,
                                })}
                              </Tag>
                              {sheet.state !== "visible" ? (
                                <Tag color="warning">{t("dataIngestion.import.hiddenSheet")}</Tag>
                              ) : null}
                            </Space>
                          </Checkbox>
                        ))}
                      </Space>
                    </Checkbox.Group>
                    <Paragraph style={{ marginBottom: 0, marginTop: 12 }} type="secondary">
                      {t("dataIngestion.import.sheetDatasetPreview", {
                        base:
                          datasets.find((dataset) => dataset.id === selectedDatasetId)?.name ||
                          t("dataIngestion.import.noDatasets"),
                        sheets: (activeUploadItem?.selectedSheetNames ?? []).join(", ") || "-",
                      })}
                    </Paragraph>
                  </Card>
                ) : null}
                {activeSheet?.warnings.length ? (
                  <Alert
                    description={activeSheet.warnings.join("; ")}
                    message={t("dataIngestion.import.warnings")}
                    showIcon
                    style={{ marginBottom: 12 }}
                    type="warning"
                  />
                ) : null}
                <Descriptions column={{ md: 4, xs: 1 }} size="small">
                  {inspection.preview_type === "table" ? (
                    <>
                      <Descriptions.Item label={t("dataIngestion.import.rows")}>
                        {activeSheet?.rows.length ?? 0}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.import.columns")}>
                        {activeSheet?.columns.length ?? 0}
                      </Descriptions.Item>
                    </>
                  ) : null}
                  <Descriptions.Item label={t("dataIngestion.import.previewFileType")}>
                    {inspection.file_type}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("dataIngestion.import.previewFileSize")}>
                    {formatBytes(inspection.size)}
                  </Descriptions.Item>
                  {typeof inspection.metadata.extraction_status === "string" ? (
                    <Descriptions.Item label={t("dataIngestion.import.extractionStatus")}>
                      <Tag
                        color={
                          inspection.metadata.extraction_status === "failed"
                            ? "red"
                            : inspection.metadata.extraction_status === "ocr_required" ||
                                inspection.metadata.extraction_status === "warning"
                              ? "orange"
                              : "green"
                        }
                      >
                        {t(
                          `dataIngestion.import.extractionStatuses.${inspection.metadata.extraction_status}`,
                          { defaultValue: inspection.metadata.extraction_status },
                        )}
                      </Tag>
                    </Descriptions.Item>
                  ) : null}
                  {typeof inspection.metadata.table_count === "number" ? (
                    <Descriptions.Item label={t("dataIngestion.import.tables")}>
                      {inspection.metadata.table_count}
                    </Descriptions.Item>
                  ) : null}
                  {typeof inspection.metadata.record_path === "string" &&
                  inspection.metadata.record_path ? (
                    <Descriptions.Item label={t("dataIngestion.import.recordPath")}>
                      <Text code>{inspection.metadata.record_path}</Text>
                    </Descriptions.Item>
                  ) : null}
                  {Array.isArray(inspection.metadata.nested_fields) &&
                  inspection.metadata.nested_fields.length ? (
                    <Descriptions.Item label={t("dataIngestion.import.nestedFields")}>
                      {inspection.metadata.nested_fields.map(String).join(", ")}
                    </Descriptions.Item>
                  ) : null}
                  {typeof inspection.metadata.validation_status === "string" ? (
                    <Descriptions.Item label={t("dataIngestion.import.validationStatus")}>
                      <Tag
                        color={
                          inspection.metadata.validation_status === "failed"
                            ? "red"
                            : inspection.metadata.validation_status === "warning"
                              ? "orange"
                              : "green"
                        }
                      >
                        {inspection.metadata.validation_status}
                      </Tag>
                    </Descriptions.Item>
                  ) : null}
                  {typeof inspection.metadata.page_count === "number" ? (
                    <Descriptions.Item label={t("dataIngestion.import.pages")}>
                      {inspection.metadata.page_count}
                    </Descriptions.Item>
                  ) : null}
                  {Array.isArray(inspection.metadata.failed_pages) &&
                  inspection.metadata.failed_pages.length ? (
                    <Descriptions.Item label={t("dataIngestion.import.failedPages")}>
                      {inspection.metadata.failed_pages.join(", ")}
                    </Descriptions.Item>
                  ) : null}
                  {inspection.preview_type === "media" ? (
                    <>
                      <Descriptions.Item label={t("dataIngestion.import.dimensions")}>
                        {inspection.metadata.width && inspection.metadata.height
                          ? `${displayValue(inspection.metadata.width)} × ${displayValue(
                              inspection.metadata.height,
                            )}`
                          : "-"}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.import.duration")}>
                        {inspection.metadata.duration_seconds
                          ? `${displayValue(inspection.metadata.duration_seconds)}s`
                          : "-"}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.import.codec")}>
                        {displayValue(inspection.metadata.codec || inspection.metadata.format)}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.import.previewCompatibility")}>
                        <Tag
                          color={
                            inspection.metadata.browser_preview_supported === false
                              ? "orange"
                              : "green"
                          }
                        >
                          {t(
                            inspection.metadata.browser_preview_supported === false
                              ? "dataIngestion.import.previewUnsupported"
                              : "dataIngestion.import.previewSupported",
                          )}
                        </Tag>
                      </Descriptions.Item>
                    </>
                  ) : null}
                </Descriptions>
                {browserPreviewUrl && uploadPreviewIsBrowserNative ? (
                  activeUploadFile?.type.startsWith("image/") ? (
                    <img
                      alt={activeUploadFile.name}
                      src={browserPreviewUrl}
                      style={{
                        display: "block",
                        margin: "16px auto",
                        maxHeight: 560,
                        maxWidth: "100%",
                        objectFit: "contain",
                      }}
                    />
                  ) : activeUploadFile?.type.startsWith("video/") ? (
                    <video
                      controls
                      src={browserPreviewUrl}
                      style={{ display: "block", margin: "16px auto", maxWidth: "100%" }}
                    />
                  ) : (
                    <iframe
                      src={browserPreviewUrl}
                      style={{ border: 0, height: 560, marginTop: 16, width: "100%" }}
                      title={activeUploadFile?.name}
                    />
                  )
                ) : null}
                {inspection.preview_type === "table" ? (
                  <Table
                    columns={activeSheet?.columns.map((column) => ({
                      title: column,
                      dataIndex: column,
                      key: column,
                      render: (value: unknown) => displayValue(value),
                    }))}
                    dataSource={activeSheet?.rows ?? []}
                    pagination={CLIENT_TABLE_PAGINATION}
                    rowKey={(row) => JSON.stringify(row).slice(0, 64)}
                    scroll={{ x: "max-content", y: 360 }}
                    size="small"
                  />
                ) : !browserPreviewUrl ? (
                  <pre className={styles.codeBlock}>
                    {displayValue(inspection.metadata.excerpt || inspection.metadata)}
                  </pre>
                ) : inspection.metadata.excerpt ? (
                  <pre className={styles.codeBlock}>
                    {displayValue(inspection.metadata.excerpt)}
                  </pre>
                ) : null}
                {documentTables.length ? (
                  <>
                    <Divider />
                    <Space align="center" wrap>
                      <Title level={5} style={{ margin: 0 }}>
                        {t("dataIngestion.import.extractedTables")}
                      </Title>
                      <Tag color="blue">
                        {t("dataIngestion.import.tableCount", {
                          count: inspection.metadata.table_count ?? documentTables.length,
                        })}
                      </Tag>
                      {inspection.metadata.table_preview_truncated ? (
                        <Text type="secondary">{t("dataIngestion.import.tablePreviewHint")}</Text>
                      ) : null}
                    </Space>
                    {documentTables.map((table) => {
                      const header = table.rows[0] ?? [];
                      const columnCount = Math.max(header.length, table.column_count);
                      return (
                        <Card
                          key={table.index}
                          size="small"
                          style={{ marginTop: 12 }}
                          title={t("dataIngestion.import.tableTitle", {
                            index: table.index,
                            page:
                              table.page === undefined
                                ? ""
                                : t("dataIngestion.import.tablePage", {
                                    page: table.page,
                                  }),
                          })}
                        >
                          <Table
                            columns={Array.from({ length: columnCount }, (_, index) => ({
                              dataIndex: String(index),
                              key: String(index),
                              render: (value: unknown) => displayValue(value),
                              title:
                                header[index] ||
                                t("dataIngestion.import.columnNumber", {
                                  index: index + 1,
                                }),
                            }))}
                            dataSource={documentTableRows(table)}
                            pagination={CLIENT_TABLE_PAGINATION}
                            rowKey="key"
                            scroll={{ x: "max-content" }}
                            size="small"
                          />
                        </Card>
                      );
                    })}
                  </>
                ) : null}
              </>
            )}
          </Drawer>
        ) : selectedIngestionSource ? (
          <Card title={t("dataIngestion.import.selectedSource")}>
            <Descriptions column={{ md: 3, xs: 1 }} size="small">
              <Descriptions.Item label={t("dataIngestion.sources.name")}>
                {selectedIngestionSource.name}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.sources.type")}>
                {t(`dataIngestion.sourceTypes.${selectedIngestionSource.source_type}`)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.sources.status")}>
                {t(`dataIngestion.status.${selectedIngestionSource.status}`)}
              </Descriptions.Item>
              {typeof selectedIngestionSource.config.table_name === "string" ? (
                <Descriptions.Item label={t("dataIngestion.sources.tableName")}>
                  <Text code>{selectedIngestionSource.config.table_name}</Text>
                </Descriptions.Item>
              ) : null}
            </Descriptions>
          </Card>
        ) : null}

        {importMode === "files" && startedUploads.length ? (
          <Card title={t("dataIngestion.import.batchRuntime")}>
            <Table<UploadQueueItem>
              columns={[
                {
                  title: t("dataIngestion.import.fileName"),
                  dataIndex: "file",
                  key: "file",
                  render: (_value, item) => (
                    <Space direction="vertical" size={0}>
                      <Text>{item.file.name}</Text>
                      {item.runs?.length ? (
                        <Text type="secondary">
                          {t("dataIngestion.import.sheetRunCount", {
                            count: item.runs.length,
                          })}
                        </Text>
                      ) : null}
                    </Space>
                  ),
                },
                {
                  title: t("dataIngestion.sources.status"),
                  key: "status",
                  render: (_value, item) => (
                    <Tag color={statusColor(item.status)}>
                      {t(`dataIngestion.import.uploadStatus.${item.status}`)}
                    </Tag>
                  ),
                },
                {
                  title: t("dataIngestion.detail.tableName"),
                  key: "table",
                  render: (_value, item) => {
                    const runs = item.runs?.length ? item.runs : item.run ? [item.run] : [];
                    return runs.length ? (
                      <Space wrap size={4}>
                        {runs.map((run) => (
                          <Tag key={run.id}>
                            {run.table_name || run.table_id || "-"}
                            {run.version_number ? ` · v${run.version_number}` : ""}
                          </Tag>
                        ))}
                      </Space>
                    ) : (
                      "-"
                    );
                  },
                },
                {
                  title: t("dataIngestion.runs.inserted"),
                  key: "inserted",
                  render: (_value, item) =>
                    item.runs?.length || item.run ? uploadRunTotals(item).inserted : "-",
                },
                {
                  title: t("dataIngestion.runs.updated"),
                  key: "updated",
                  render: (_value, item) =>
                    item.runs?.length || item.run ? uploadRunTotals(item).updated : "-",
                },
                {
                  title: t("dataIngestion.runs.duplicates"),
                  key: "duplicates",
                  render: (_value, item) =>
                    item.runs?.length || item.run ? uploadRunTotals(item).duplicates : "-",
                },
                {
                  title: t("dataIngestion.import.error"),
                  key: "error",
                  render: (_value, item) => item.error || item.run?.error_message || "-",
                },
                {
                  title: t("dataIngestion.actions.view"),
                  key: "actions",
                  render: (_value, item) =>
                    item.runs?.length ? (
                      <Space direction="vertical" size={0}>
                        {item.runs.map((run) => (
                          <Button
                            key={run.id}
                            onClick={() => void openRun(run)}
                            size="small"
                            type="link"
                          >
                            {typeof run.source_context?.sheet_name === "string"
                              ? run.source_context.sheet_name
                              : run.original_name}
                          </Button>
                        ))}
                      </Space>
                    ) : item.run ? (
                      <Button onClick={() => void openRun(item.run!)} size="small" type="link">
                        {t("dataIngestion.runs.detail")}
                      </Button>
                    ) : (
                      "-"
                    ),
                },
              ]}
              dataSource={uploadItems}
              pagination={CLIENT_TABLE_PAGINATION}
              rowKey="id"
              scroll={{ x: 900 }}
              size="small"
            />
          </Card>
        ) : null}

        {importMode === "source" ? (
          <Card title={t("dataIngestion.import.sourceRuntime")}>
            {sourceIngestionError ? (
              <Alert
                description={sourceIngestionError}
                message={t("dataIngestion.import.failed")}
                showIcon
                type="error"
              />
            ) : !sourceIngestionRun ? (
              <Empty description={t("dataIngestion.import.notStarted")} />
            ) : (
              <>
                <Alert
                  message={
                    sourceIngestionRun.status === "success"
                      ? t("dataIngestion.import.success")
                      : t("dataIngestion.import.failed")
                  }
                  showIcon
                  type={sourceIngestionRun.status === "success" ? "success" : "error"}
                />
                <Space style={{ margin: "12px 0" }} wrap>
                  <Tag color={statusColor(sourceIngestionRun.status)}>
                    {t(`dataIngestion.status.${sourceIngestionRun.status}`)}
                  </Tag>
                  <Text>
                    {t("dataIngestion.import.inserted", {
                      count: sourceIngestionRun.inserted_count,
                    })}
                  </Text>
                  <Text>
                    {t("dataIngestion.import.duplicates", {
                      count: sourceIngestionRun.duplicate_count,
                    })}
                  </Text>
                  <Button onClick={() => void openRun(sourceIngestionRun)} type="link">
                    {t("dataIngestion.runs.detail")}
                  </Button>
                </Space>
                <StageDetail
                  run={sourceIngestionRun}
                  template={templates.find(
                    (template) => template.code === sourceIngestionRun.template_code,
                  )}
                />
              </>
            )}
          </Card>
        ) : null}
      </Space>
    );
  }

  function renderPipelines() {
    return (
      <Card title={t("dataIngestion.pipelines.title")}>
        <Paragraph type="secondary">{t("dataIngestion.pipelines.description")}</Paragraph>
        {dataIngestionTemplates.length ? (
          <Row gutter={[16, 16]}>
            {dataIngestionTemplates.map((template) => (
              <Col key={template.code} lg={8} xs={24}>
                <Card
                  className={styles.pipelineCard}
                  actions={[
                    <Button key="detail" onClick={() => setPipelineDrawer(template)} type="link">
                      {t("dataIngestion.pipelines.steps")}
                    </Button>,
                    ...(template.code === REPORT_GRAPH_PIPELINE_CODE
                      ? [
                          <Button
                            key="agent"
                            onClick={() => {
                              void navigate("/report-graph/agent");
                            }}
                            type="link"
                          >
                            {t("dataIngestion.pipelines.goToReportAgent")}
                          </Button>,
                          <Tag key="agent-only" color="blue">
                            {t("dataIngestion.pipelines.reportGraphAgentOnly")}
                          </Tag>,
                        ]
                      : [
                          <Button
                            key="use"
                            onClick={() => {
                              setSelectedTemplateCode(template.code);
                              onViewChange("import");
                            }}
                            type="link"
                          >
                            {t("dataIngestion.pipelines.useTemplate")}
                          </Button>,
                          <Tag key="builtin" color="gold">
                            {t("dataIngestion.pipelines.builtInLocked")}
                          </Tag>,
                        ]),
                  ]}
                  size="small"
                >
                  <Title level={4}>{template.name}</Title>
                  <Paragraph type="secondary">{template.description}</Paragraph>
                  <Space wrap>
                    {template.supported_types.map((type) => (
                      <Tag key={type}>{type.toUpperCase()}</Tag>
                    ))}
                  </Space>
                  <Divider />
                  <span className={styles.pipelineStepCount}>
                    {template.steps.length} {t("dataIngestion.pipelines.steps")}
                  </span>
                </Card>
              </Col>
            ))}
          </Row>
        ) : (
          <Empty description={t("dataIngestion.pipelines.empty")} />
        )}
      </Card>
    );
  }

  function renderSources() {
    return (
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Card
          extra={
            <Button
              disabled={!can("data_ingestion:create")}
              icon={<PlusOutlined />}
              onClick={() => {
                setEditingSourceId(null);
                setSourceForm(emptySourceForm());
                setSourceCatalog(null);
                setSourceCatalogError("");
                setSourceModalOpen(true);
              }}
              type="primary"
            >
              {t("dataIngestion.actions.createSource")}
            </Button>
          }
          title={t("dataIngestion.sources.title")}
        >
          <Paragraph type="secondary">{t("dataIngestion.sources.description")}</Paragraph>
          <Table
            columns={sourceColumns}
            dataSource={sources}
            locale={{ emptyText: t("dataIngestion.sources.empty") }}
            rowKey="id"
            scroll={{ x: 900 }}
          />
        </Card>
        <SourceRoutingPanel
          canManage={can("data_ingestion:modify")}
          datasets={datasets}
          sources={sources}
        />
        <Card className={styles.storageCard} title={t("dataIngestion.sources.storageLanding")}>
          <Row gutter={[16, 16]}>
            <Col md={8} xs={24}>
              <Descriptions
                column={1}
                size="small"
                title={t("dataIngestion.sources.storageDatabase")}
              >
                <Descriptions.Item label={t("dataIngestion.sources.storageBackend")}>
                  {storageInfo?.database_backend || "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.spaces.database")}>
                  {storageInfo?.database_label || "-"}
                </Descriptions.Item>
              </Descriptions>
            </Col>
            <Col md={8} xs={24}>
              <Descriptions column={1} size="small" title={t("dataIngestion.sources.storageRaw")}>
                <Descriptions.Item label={t("dataIngestion.sources.storageBackend")}>
                  {storageInfo?.backend || "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.sources.storagePath")}>
                  {storageInfo?.raw_storage || "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.sources.storageBucket")}>
                  {storageInfo?.bucket || "-"}
                </Descriptions.Item>
              </Descriptions>
            </Col>
            <Col md={8} xs={24}>
              <Descriptions
                column={1}
                size="small"
                title={t("dataIngestion.sources.storageArtifact")}
              >
                <Descriptions.Item label={t("dataIngestion.sources.storagePath")}>
                  {storageInfo?.artifact_storage || "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.sources.storageEndpoint")}>
                  {storageInfo?.endpoint || storageInfo?.root || "-"}
                </Descriptions.Item>
              </Descriptions>
            </Col>
          </Row>
        </Card>
      </Space>
    );
  }

  function renderCatalog() {
    return (
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Space wrap>
          <Segmented
            options={[
              { label: t("dataIngestion.assets.title"), value: "assets" },
              { label: t("dataIngestion.catalog.title"), value: "datasets" },
            ]}
            value={catalogView}
            onChange={(value) => setCatalogView(value as "assets" | "datasets")}
          />
          <Button
            icon={<ApartmentOutlined />}
            onClick={() => void navigate("/task-management?tab=data-ingestion")}
          >
            {t("dataIngestion.assets.openTasks")}
          </Button>
        </Space>
        <Alert message={t("dataIngestion.assets.tasksMovedHint")} showIcon type="info" />
        {catalogView === "assets" ? (
          <Card
            extra={
              <Space wrap>
                <Button
                  disabled={!can("data_ingestion:create")}
                  icon={<PlusOutlined />}
                  onClick={openDatasetCreator}
                >
                  {t("dataIngestion.actions.createDataset")}
                </Button>
                <Button
                  icon={<ReloadOutlined spin={dataAssetsLoading} />}
                  loading={dataAssetsLoading}
                  onClick={() => void loadDataAssets(dataAssetsPage, dataAssetsPageSize, true)}
                >
                  {t("dataIngestion.actions.refresh")}
                </Button>
              </Space>
            }
            title={t("dataIngestion.assets.title")}
          >
            <Paragraph type="secondary">{t("dataIngestion.assets.description")}</Paragraph>
            <Space wrap style={{ marginBottom: 16 }}>
              <Input
                allowClear
                onChange={(event) => setDatasetSearch(event.target.value)}
                placeholder={t("dataIngestion.catalog.search")}
                prefix={<SearchOutlined />}
                style={{ width: 420 }}
                value={datasetSearch}
              />
              <Checkbox
                checked={dataAssetsIncludeDeleted}
                onChange={(event) => setDataAssetsIncludeDeleted(event.target.checked)}
              >
                {t("dataIngestion.assets.showDeletedGraphs")}
              </Checkbox>
            </Space>
            <Table
              columns={dataAssetColumns}
              dataSource={dataAssets}
              loading={dataAssetsLoading}
              locale={{ emptyText: t("dataIngestion.assets.empty") }}
              pagination={{
                current: dataAssetsPage,
                pageSize: dataAssetsPageSize,
                total: dataAssetsTotal,
                showSizeChanger: true,
                pageSizeOptions: [20, 50, 100],
                onChange: (page, pageSize) => {
                  setDataAssetsPage(page);
                  setDataAssetsPageSize(pageSize);
                },
              }}
              rowKey="asset_key"
              scroll={{ x: 1450 }}
            />
          </Card>
        ) : null}
        {catalogView === "datasets" ? (
          <Card
            extra={
              <Space wrap>
                <Button
                  disabled={!selectedCatalogDataset}
                  icon={<FileTextOutlined />}
                  onClick={() => {
                    if (selectedCatalogDataset) {
                      void openDatasetContract(selectedCatalogDataset);
                    }
                  }}
                >
                  {t("dataIngestion.contract.title")}
                </Button>
                <Button
                  disabled={!selectedCatalogDataset}
                  icon={<ApartmentOutlined />}
                  onClick={() => openDatasetProvenance()}
                >
                  {t("dataIngestion.provenance.title")}
                </Button>
                <Button
                  disabled={!can("data_ingestion:create")}
                  icon={<PlusOutlined />}
                  onClick={openDatasetCreator}
                  type="primary"
                >
                  {t("dataIngestion.actions.createDataset")}
                </Button>
              </Space>
            }
            title={t("dataIngestion.catalog.title")}
          >
            <Paragraph type="secondary">{t("dataIngestion.catalog.description")}</Paragraph>
            <Input
              allowClear
              onChange={(event) => setDatasetSearch(event.target.value)}
              placeholder={t("dataIngestion.catalog.search")}
              prefix={<SearchOutlined />}
              style={{ marginBottom: 16, maxWidth: 420 }}
              value={datasetSearch}
            />
            <Table
              className={styles.datasetTable}
              columns={datasetColumns}
              dataSource={visibleDatasets}
              locale={{ emptyText: t("dataIngestion.catalog.emptyDatasets") }}
              pagination={{
                ...CLIENT_TABLE_PAGINATION,
                current: catalogDatasetPage,
                total: visibleDatasets.length,
                onChange: setCatalogDatasetPage,
              }}
              rowKey="id"
              scroll={{ x: 1308 }}
              size="middle"
              tableLayout="fixed"
            />
          </Card>
        ) : null}
      </Space>
    );
  }

  function renderAutoScan() {
    return (
      <Card
        extra={
          <Button
            disabled={!can("data_ingestion:task_manage")}
            icon={<PlusOutlined />}
            onClick={() => {
              const defaultSource = sources[0];
              setEditingScanId(null);
              setScanForm({
                ...emptyScanForm(),
                source_id: defaultSource?.id || "",
                dataset_id: datasets[0]?.id || "",
                scan_type: scanTypeForSource(defaultSource),
                path:
                  defaultSource?.source_type === "local_dir"
                    ? typeof defaultSource.config.path === "string"
                      ? defaultSource.config.path
                      : ""
                    : "",
              });
              setScanModalOpen(true);
            }}
            type="primary"
          >
            {t("dataIngestion.actions.createScanJob")}
          </Button>
        }
        title={t("dataIngestion.autoScan.title")}
      >
        <Paragraph type="secondary">{t("dataIngestion.autoScan.description")}</Paragraph>
        <Space align="center" wrap style={{ marginBottom: 16 }}>
          <Tag color={scanSchedulerStatus?.scheduler_enabled ? "green" : "default"}>
            {t("dataIngestion.autoScan.schedulerRunning", {
              active: scanSchedulerStatus?.active_jobs ?? 0,
              max: scanSchedulerStatus?.max_concurrency ?? scanConcurrency,
            })}
          </Tag>
          <Text>{t("dataIngestion.autoScan.concurrency")}</Text>
          <InputNumber
            disabled={!can("data_ingestion:task_manage")}
            max={32}
            min={1}
            onChange={(value) => setScanConcurrency(Number(value ?? 1))}
            value={scanConcurrency}
          />
          <Button
            disabled={!can("data_ingestion:task_manage")}
            onClick={() => void saveScanConcurrency()}
            size="small"
          >
            {t("dataIngestion.autoScan.applyConcurrency")}
          </Button>
        </Space>
        <Table
          columns={scanColumns}
          dataSource={scanJobs}
          locale={{ emptyText: t("dataIngestion.autoScan.empty") }}
          rowKey="id"
          scroll={{ x: 1180 }}
        />
        <Divider />
        <Space align="center" style={{ marginBottom: 12 }} wrap>
          <Title level={5} style={{ margin: 0 }}>
            {t("dataIngestion.scanRuns.title")}
          </Title>
          <Tag>{scanRuns.length}</Tag>
          <Button icon={<ReloadOutlined />} onClick={() => void loadScanJobs()} size="small">
            {t("dataIngestion.actions.refresh")}
          </Button>
        </Space>
        <Table
          columns={scanRunColumns}
          dataSource={scanRuns}
          locale={{ emptyText: t("dataIngestion.scanRuns.empty") }}
          rowKey="id"
          scroll={{ x: 1100 }}
          size="small"
        />
      </Card>
    );
  }

  const sourceNeedsEndpoint = ["ftp", "sftp", "mysql", "postgres"].includes(sourceForm.source_type);
  const sourceNeedsCredentials = ["ftp", "sftp", "mysql", "postgres"].includes(
    sourceForm.source_type,
  );
  const sourceNeedsDirectory = ["local_dir", "ftp", "sftp"].includes(sourceForm.source_type);
  const sourceIsDatabase = ["mysql", "postgres", "postgresql"].includes(sourceForm.source_type);
  const sourceIsApi = sourceForm.source_type === "api";
  const scanUsesFiles = ["local", "ftp", "sftp"].includes(scanForm.scan_type);
  const selectedScanSource = sources.find((source) => source.id === scanForm.source_id);
  const scanTargetDataset = datasets.find((dataset) => dataset.id === scanForm.dataset_id);
  const databaseTableOptions = (sourceCatalog?.tables ?? []).map((table) => ({
    value: table.name,
    label:
      table.kind === "view"
        ? `${table.name} · ${t("dataIngestion.sources.databaseView")}`
        : table.name,
  }));
  const viewContent = {
    overview: renderOverview,
    import: renderImport,
    pipelines: renderPipelines,
    sources: renderSources,
    catalog: renderCatalog,
    versions: () => (
      <VersionManagementHub
        datasets={datasets}
        initialDatasetId={searchParams.get("dataset")?.trim() || ""}
        initialSourceType={searchParams.get("source")?.trim() || ""}
        onDataChanged={() => void loadCore(true)}
        onOpenDataset={(datasetId, tableId) => {
          const dataset = datasets.find((item) => item.id === datasetId);
          if (dataset) {
            openDatasetDetail(dataset, tableId || "", "versions");
          } else {
            void navigate(`/data-ingestion/catalog?dataset=${encodeURIComponent(datasetId)}`);
          }
        }}
        onOpenGraph={(graphId) => {
          reportGraphService.setActiveSpace(activeSpaceId);
          reportGraphService.setActiveGraph(graphId);
          void navigate("/report-graph?tab=graph");
        }}
        spaceId={activeSpaceId}
        templates={templates}
      />
    ),
    "auto-scan": renderAutoScan,
    agent: () =>
      can("data_ingestion:agent_use") ? (
        <IngestionAgentPanel
          canCreate={can("data_ingestion:create")}
          canManage={can("data_ingestion:task_manage")}
          onDataChanged={() => loadCore(true)}
        />
      ) : (
        <Alert message={t("dataIngestion.errors.noPermission")} showIcon type="error" />
      ),
  } as const;

  if (controlDatabaseLoading) {
    return (
      <Card loading>
        <Title level={2}>{t("dataIngestion.controlDatabase.checking")}</Title>
      </Card>
    );
  }

  if (!controlDatabaseStatus) {
    return (
      <Card>
        <Alert
          action={
            <Button onClick={() => window.location.reload()}>
              {t("dataIngestion.actions.refresh")}
            </Button>
          }
          description={controlDatabaseError}
          message={t("dataIngestion.controlDatabase.statusUnavailable")}
          showIcon
          type="error"
        />
      </Card>
    );
  }

  if (!controlDatabaseStatus.initialized) {
    return (
      <Card>
        <Alert
          action={
            <Button onClick={() => window.location.reload()}>
              {t("dataIngestion.actions.refresh")}
            </Button>
          }
          description={
            controlDatabaseError ||
            t("dataIngestion.controlDatabase.autoInitializeFailedDescription")
          }
          message={t("dataIngestion.controlDatabase.autoInitializeFailed")}
          showIcon
          type="error"
        />
      </Card>
    );
  }

  return (
    <div className={styles.workbench} data-loading={loading || undefined}>
      <div className={styles.header}>
        <div>
          <Title level={2}>
            {standaloneVersionManagement
              ? t("dataIngestion.versionManagement.title")
              : t("dataIngestion.title")}
          </Title>
          <Paragraph type="secondary">
            {standaloneVersionManagement
              ? t("dataIngestion.versionManagement.description")
              : t("dataIngestion.description")}
          </Paragraph>
        </div>
        <Space align="center" wrap>
          <div className={styles.spacePicker}>
            <DatabaseOutlined />
            <Select
              aria-label={t("dataIngestion.spaces.current")}
              loading={!spacesReady}
              onChange={changeSpace}
              options={spaces.map((space) => ({
                label: space.is_default
                  ? `${space.name} · ${t("dataIngestion.spaces.defaultTag")}`
                  : space.name,
                value: space.id,
              }))}
              placeholder={t("dataIngestion.spaces.selectPlaceholder")}
              value={activeSpaceId}
            />
            <Button
              aria-label={t("dataIngestion.spaces.create")}
              disabled={!can("data_ingestion:task_manage")}
              icon={<PlusOutlined />}
              onClick={() => setSpaceModalOpen(true)}
            >
              {t("dataIngestion.spaces.create")}
            </Button>
          </div>
          {activeSpace ? (
            <Tag color={activeSpace.status === "ready" ? "green" : "orange"}>
              {activeSpace.database_label}
            </Tag>
          ) : null}
          {activeSpace?.is_default ? (
            <Tag color="gold">{t("dataIngestion.spaces.defaultWorkingArea")}</Tag>
          ) : activeSpace ? (
            <Button
              disabled={activeSpace.status !== "ready"}
              icon={<StarOutlined />}
              loading={settingDefaultSpace}
              onClick={() => void setActiveSpaceAsDefault()}
            >
              {t("dataIngestion.spaces.setDefault")}
            </Button>
          ) : null}
          {activeSpace ? (
            <Button
              disabled={!can("data_ingestion:task_manage")}
              icon={<DatabaseOutlined />}
              loading={testingActiveSpace}
              onClick={() => void testActiveSpaceConnection()}
            >
              {t("dataIngestion.spaces.testConnection")}
            </Button>
          ) : null}
          {activeSpace ? (
            <Popconfirm
              cancelText={t("dataIngestion.actions.cancel")}
              description={t("dataIngestion.spaces.deleteDescription")}
              okButtonProps={{ danger: true }}
              okText={t("dataIngestion.spaces.deleteConfirm")}
              onConfirm={() => void deleteActiveSpace()}
              title={t("dataIngestion.spaces.deleteTitle", {
                name: activeSpace.name,
              })}
            >
              <Button
                danger
                disabled={!can("data_ingestion:delete")}
                icon={<DeleteOutlined />}
                loading={deletingSpace}
              >
                {t("dataIngestion.spaces.delete")}
              </Button>
            </Popconfirm>
          ) : null}
          <Tag icon={<LockOutlined />}>{t("dataIngestion.controlDatabase.readOnly")}</Tag>
          <Tag icon={<RobotOutlined />} color="blue">
            MCP
          </Tag>
          <Button
            disabled={!activeSpaceId}
            icon={<ReloadOutlined spin={refreshing} />}
            loading={refreshing}
            onClick={() => void loadCore(true)}
          >
            {t("dataIngestion.actions.refresh")}
          </Button>
        </Space>
      </div>

      {spacesReady && !activeSpaceId ? (
        <Alert
          action={
            <Button
              disabled={!can("data_ingestion:task_manage")}
              onClick={() => setSpaceModalOpen(true)}
              type="primary"
            >
              {t("dataIngestion.spaces.create")}
            </Button>
          }
          description={t("dataIngestion.spaces.emptyHint")}
          message={t("dataIngestion.spaces.required")}
          showIcon
          type="warning"
        />
      ) : null}
      {activeSpace && activeSpace.status !== "ready" ? (
        <Alert
          action={
            <Button
              disabled={!can("data_ingestion:task_manage")}
              loading={testingActiveSpace}
              onClick={() => void testActiveSpaceConnection()}
            >
              {t("dataIngestion.spaces.retest")}
            </Button>
          }
          description={activeSpace.last_error || t("dataIngestion.spaces.unavailableHint")}
          message={t("dataIngestion.spaces.unavailable", {
            name: activeSpace.name,
          })}
          showIcon
          type="error"
        />
      ) : null}
      {controlDatabaseError ? (
        <Alert
          closable
          message={controlDatabaseError}
          onClose={() => setControlDatabaseError("")}
          showIcon
          style={{ marginBottom: 16 }}
          type="warning"
        />
      ) : null}

      {!standaloneVersionManagement ? (
        <Tabs
          activeKey={activeView}
          items={tabs.map((tab) => ({ ...tab, disabled: !activeSpaceId }))}
          onChange={(key) => onViewChange(key as typeof activeView)}
          type="card"
        />
      ) : null}

      <div className={styles.content}>
        {spacesReady && !activeSpaceId ? (
          <Card>
            <Empty description={t("dataIngestion.spaces.emptyHint")} />
          </Card>
        ) : (
          viewContent[activeView]()
        )}
      </div>

      <Drawer
        destroyOnClose
        onClose={() => {
          runDetailRequestIdRef.current += 1;
          setRunDetailOpen(false);
          setDrawerRunLoading(false);
        }}
        open={runDetailOpen}
        title={t("dataIngestion.runs.detail")}
        width="min(1000px, 94vw)"
      >
        {drawerRunLoading ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : drawerRunError ? (
          <Alert
            action={
              <Button
                onClick={() => {
                  if (drawerRunId) void openRunById(drawerRunId);
                }}
              >
                {t("dataIngestion.actions.retry")}
              </Button>
            }
            message={drawerRunError}
            showIcon
            type="error"
          />
        ) : drawerRun ? (
          <RunDetailCard
            canRetry={can("data_ingestion:task_manage")}
            onCancel={() => void cancelRun(drawerRun)}
            onDownload={() => void downloadRunAsset(drawerRun)}
            onOpenVersions={
              drawerRun.table_id
                ? () => {
                    runDetailRequestIdRef.current += 1;
                    setRunDetailOpen(false);
                    setDrawerRunLoading(false);
                    void navigate(
                      `/version-management?type=dataset&dataset=${encodeURIComponent(drawerRun.dataset_id)}&table=${encodeURIComponent(drawerRun.table_id || "")}`,
                    );
                  }
                : undefined
            }
            onRetry={() => void retryRun(drawerRun)}
            run={drawerRun}
            template={templates.find((template) => template.code === drawerRun.template_code)}
          />
        ) : null}
      </Drawer>

      <Drawer
        destroyOnClose
        onClose={() => {
          setScanRunDetailOpen(false);
          setScanRunDetail(null);
          setScanRunDetailError("");
        }}
        open={scanRunDetailOpen}
        title={t("dataIngestion.scanRuns.detailTitle")}
        width="min(1100px, 96vw)"
      >
        {scanRunDetailLoading ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : scanRunDetailError ? (
          <Alert
            action={
              <Button onClick={() => void openScanRunDetail(scanRunDetailId)}>
                {t("dataIngestion.actions.retry")}
              </Button>
            }
            message={scanRunDetailError}
            showIcon
            type="error"
          />
        ) : scanRunDetail ? (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Descriptions bordered column={3} size="small">
              <Descriptions.Item label={t("dataIngestion.scanRuns.scope")}>
                {scanRunDetail.scope}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.scanRuns.status")}>
                <Tag color={statusColor(scanRunDetail.status)}>
                  {t(`dataIngestion.status.${scanRunDetail.status}`, {
                    defaultValue: scanRunDetail.status,
                  })}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.scanRuns.discovered")}>
                {scanRunDetail.discovered_count}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.scanRuns.startedAt")}>
                {formatTime(scanRunDetail.started_at)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.scanRuns.finishedAt")}>
                {formatTime(scanRunDetail.finished_at)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.scanRuns.remaining")}>
                {scanRunDetail.remaining_count}
              </Descriptions.Item>
            </Descriptions>
            {scanRunDetail.error_message ? (
              <Alert message={scanRunDetail.error_message} showIcon type="error" />
            ) : null}
            <Table
              columns={[
                {
                  title: t("dataIngestion.scanRuns.item"),
                  dataIndex: "item_name",
                  key: "item",
                  ellipsis: true,
                },
                {
                  title: t("dataIngestion.detail.tableName"),
                  key: "table",
                  width: 190,
                  render: (_, event) =>
                    event.table_name ? (
                      <Space size={4}>
                        <Text>{event.table_name}</Text>
                        {event.table_action ? <Tag>{event.table_action}</Tag> : null}
                        {event.table_id ? (
                          <Button
                            onClick={() => {
                              const job = scanJobs.find(
                                (candidate) => candidate.id === scanRunDetail.job_id,
                              );
                              if (!job?.dataset_id) return;
                              setScanRunDetailOpen(false);
                              setScanRunDetail(null);
                              setScanRunDetailError("");
                              const params = new URLSearchParams({
                                type: "dataset",
                                dataset: job.dataset_id,
                                table: event.table_id || "",
                              });
                              void navigate(`/version-management?${params.toString()}`);
                            }}
                            size="small"
                            type="link"
                          >
                            {t("dataIngestion.versions.shortTitle")}
                          </Button>
                        ) : null}
                      </Space>
                    ) : (
                      "-"
                    ),
                },
                {
                  title: t("dataIngestion.scanRuns.change"),
                  dataIndex: "change_type",
                  key: "change",
                  render: (value: string) => <Tag>{value}</Tag>,
                },
                {
                  title: t("dataIngestion.scanRuns.status"),
                  dataIndex: "status",
                  key: "status",
                  render: (value: string) => <Tag>{value}</Tag>,
                },
                {
                  title: t("dataIngestion.scanRuns.message"),
                  dataIndex: "message",
                  key: "message",
                  ellipsis: true,
                },
                {
                  key: "run",
                  render: (_, event) => (
                    <Space wrap>
                      {event.ingestion_run_id ? (
                        <Button
                          onClick={() => {
                            setScanRunDetailOpen(false);
                            void openRunById(event.ingestion_run_id as string);
                          }}
                          type="link"
                        >
                          {t("dataIngestion.scanRuns.openRun")}
                        </Button>
                      ) : null}
                      {["failed", "requires_confirmation"].includes(event.status) &&
                      event.item_type === "file" ? (
                        <>
                          {event.status === "requires_confirmation" ? (
                            <InputNumber
                              min={1}
                              onChange={(value) =>
                                setRetryHeaderRows((current) => ({
                                  ...current,
                                  [event.id]: Number(value ?? 0),
                                }))
                              }
                              placeholder={t("dataIngestion.scanRuns.headerRow")}
                              size="small"
                              style={{ width: 96 }}
                              value={retryHeaderRows[event.id]}
                            />
                          ) : null}
                          <Button
                            disabled={!can("data_ingestion:task_manage")}
                            onClick={() => void retryScanEvent(scanRunDetail, event)}
                            size="small"
                            type="link"
                          >
                            {t("dataIngestion.actions.retry")}
                          </Button>
                        </>
                      ) : null}
                    </Space>
                  ),
                },
              ]}
              dataSource={scanRunDetail.events ?? []}
              locale={{ emptyText: t("dataIngestion.scanRuns.emptyEvents") }}
              pagination={CLIENT_TABLE_PAGINATION}
              rowKey="id"
              scroll={{ x: 900 }}
              size="small"
            />
          </Space>
        ) : null}
      </Drawer>

      <Drawer
        destroyOnClose
        onClose={() => setPipelineDrawer(null)}
        open={Boolean(pipelineDrawer)}
        title={pipelineDrawer?.name}
        width="min(1100px, 96vw)"
      >
        {pipelineDrawer ? (
          <>
            <Paragraph type="secondary">{pipelineDrawer.description}</Paragraph>
            <Space wrap>
              {pipelineDrawer.supported_types.map((type) => (
                <Tag key={type}>{type.toUpperCase()}</Tag>
              ))}
            </Space>
            <Divider />
            <Table
              columns={pipelineStepColumns}
              dataSource={pipelineDrawer.steps}
              pagination={false}
              rowKey="key"
              scroll={{ x: 1820 }}
              size="small"
            />
          </>
        ) : null}
      </Drawer>

      <Drawer
        destroyOnClose
        onClose={() => {
          setContractDataset(null);
          setDatasetContract(null);
          setContractError("");
        }}
        open={Boolean(contractDataset)}
        title={`${t("dataIngestion.contract.title")} · ${contractDataset?.name ?? ""}`}
        width="min(1180px, 96vw)"
      >
        {contractLoading ? (
          <div style={{ display: "grid", placeItems: "center", minHeight: 240 }}>
            <Spin />
          </div>
        ) : contractError ? (
          <Alert message={contractError} showIcon type="error" />
        ) : datasetContract ? (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Descriptions bordered column={3} size="small">
              <Descriptions.Item label={t("dataIngestion.contract.schemaVersion")}>
                <Text code>{datasetContract.schema.schema_version}</Text>
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.contract.sampleCount")}>
                {datasetContract.schema.sampled_records} / {datasetContract.schema.total_records}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.contract.stableKey")}>
                {datasetContract.schema.stable_key_strategy === "business_key"
                  ? t("dataIngestion.contract.businessKey")
                  : t("dataIngestion.contract.contentFingerprint")}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.contract.primaryKeys")}>
                {datasetContract.schema.primary_key_fields.length
                  ? datasetContract.schema.primary_key_fields.join(", ")
                  : "-"}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.contract.qualityScore")}>
                <Tag color={datasetContract.quality.status === "passed" ? "green" : "red"}>
                  {datasetContract.quality.score}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.contract.completeness")}>
                {Math.round(datasetContract.quality.completeness * 1000) / 10}%
              </Descriptions.Item>
            </Descriptions>

            <Card
              extra={
                <Button loading={backfillingProvenance} onClick={() => void backfillProvenance()}>
                  {t("dataIngestion.contract.backfillProvenance")}
                </Button>
              }
              title={t("dataIngestion.contract.fieldsTitle")}
            >
              <Table
                columns={contractFieldColumns}
                dataSource={datasetContract.schema.fields}
                pagination={CLIENT_TABLE_PAGINATION}
                rowKey="name"
                scroll={{ x: 900 }}
                size="small"
              />
            </Card>

            <Card
              extra={
                <Button
                  loading={startingQualityCheck}
                  onClick={() => void startFullQualityCheck()}
                  type="primary"
                >
                  {t("dataIngestion.contract.startFullCheck")}
                </Button>
              }
              title={t("dataIngestion.contract.fullQualityTitle")}
            >
              <Descriptions bordered column={3} size="small">
                <Descriptions.Item label={t("dataIngestion.contract.qualityCheckStatusLabel")}>
                  <Tag
                    color={
                      fullQualityCheck?.status === "completed"
                        ? "green"
                        : fullQualityCheck?.status === "failed"
                          ? "red"
                          : fullQualityCheck &&
                              ["queued", "running"].includes(fullQualityCheck.status)
                            ? "blue"
                            : "default"
                    }
                  >
                    {t(
                      `dataIngestion.contract.qualityCheckStatus.${fullQualityCheck?.status ?? "not_started"}`,
                    )}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.contract.totalRecords")}>
                  {fullQualityCheck?.total_records ?? 0}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.contract.qualityScore")}>
                  {"score" in (fullQualityCheck?.report ?? {})
                    ? String(fullQualityCheck?.report.score)
                    : "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.contract.completeness")}>
                  {"completeness" in (fullQualityCheck?.report ?? {})
                    ? `${
                        Math.round(Number(fullQualityCheck?.report.completeness ?? 0) * 1000) / 10
                      }%`
                    : "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.contract.startedAt")}>
                  {formatTime(fullQualityCheck?.started_at)}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.contract.finishedAt")}>
                  {formatTime(fullQualityCheck?.finished_at)}
                </Descriptions.Item>
              </Descriptions>
              {fullQualityCheck?.error_message ? (
                <Alert
                  message={fullQualityCheck.error_message}
                  showIcon
                  style={{ marginTop: 12 }}
                  type="error"
                />
              ) : null}
            </Card>

            <Card
              title={t("dataIngestion.contract.qualityTitle")}
              extra={
                <Tag color={datasetContract.quality.status === "passed" ? "green" : "red"}>
                  {t(`dataIngestion.contract.qualityStatus.${datasetContract.quality.status}`)}
                </Tag>
              }
            >
              {datasetContract.quality.issues.length ? (
                <Table
                  columns={[
                    {
                      title: t("dataIngestion.contract.severity"),
                      dataIndex: "severity",
                      key: "severity",
                      render: (value: "warning" | "error") => (
                        <Tag color={value === "error" ? "red" : "gold"}>
                          {t(`dataIngestion.contract.severityLevels.${value}`)}
                        </Tag>
                      ),
                      width: 100,
                    },
                    {
                      title: t("dataIngestion.contract.field"),
                      dataIndex: "field",
                      key: "field",
                      render: (value?: string) => value || "-",
                      width: 180,
                    },
                    {
                      title: t("dataIngestion.contract.message"),
                      dataIndex: "message",
                      key: "message",
                    },
                  ]}
                  dataSource={datasetContract.quality.issues}
                  pagination={CLIENT_TABLE_PAGINATION}
                  rowKey={(item) => `${item.code}:${item.field ?? ""}:${item.message}`}
                  size="small"
                />
              ) : (
                <Alert message={t("dataIngestion.contract.noIssues")} showIcon type="success" />
              )}
            </Card>

            <Card
              extra={
                <Button
                  loading={publishingDataset}
                  onClick={() => void publishDatasetContract()}
                  type="primary"
                >
                  {t("dataIngestion.contract.publish")}
                </Button>
              }
              title={t("dataIngestion.contract.publicationTitle")}
            >
              <Descriptions bordered column={2} size="small">
                <Descriptions.Item label={t("dataIngestion.contract.status")}>
                  <Tag
                    color={
                      datasetContract.publication.status === "failed"
                        ? "red"
                        : datasetContract.publication.status === "not_published"
                          ? "default"
                          : "blue"
                    }
                  >
                    {t(
                      `dataIngestion.contract.publicationStatus.${datasetContract.publication.status}`,
                      { defaultValue: datasetContract.publication.status },
                    )}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.contract.catalogId")}>
                  <Text code>{datasetContract.publication.catalog_id || "-"}</Text>
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.contract.resourceId")}>
                  <Text code>{datasetContract.publication.resource_id || "-"}</Text>
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.contract.lastPublished")}>
                  {formatTime(datasetContract.publication.last_published_at)}
                </Descriptions.Item>
              </Descriptions>
              {datasetContract.publication.last_error ? (
                <Alert
                  message={datasetContract.publication.last_error}
                  showIcon
                  style={{ marginTop: 12 }}
                  type="error"
                />
              ) : null}
            </Card>
          </Space>
        ) : null}
      </Drawer>

      <DatasetDetailDrawer
        canManage={can("data_ingestion:task_manage")}
        dataset={
          datasets.find((item) => item.id === datasetDetailDataset?.id) ?? datasetDetailDataset
        }
        initialTableId={datasetDetailTableId}
        initialTab={datasetDetailTab}
        onChanged={() => void loadCore(true)}
        onClose={closeDatasetDetail}
        onOpenProvenance={(record, table) => openDatasetProvenance(record, table)}
        onOpenVersions={openVersionManagementFromDetail}
        open={datasetDetailOpen}
        spaceId={activeSpaceId}
        spaceName={activeSpace?.name ?? ""}
      />

      <DatasetProvenanceDrawer
        dataset={selectedCatalogDataset ?? datasetDetailDataset}
        initialRecord={provenanceRecord}
        onClose={closeDatasetProvenance}
        open={provenanceOpen}
        sources={sources}
        spaceId={activeSpaceId}
        spaceName={activeSpace?.name ?? ""}
        tableId={provenanceTableId}
        tableName={provenanceTableName}
      />

      <Modal
        destroyOnClose
        footer={[
          <Button key="cancel" onClick={() => setSpaceModalOpen(false)}>
            {t("dataIngestion.actions.cancel")}
          </Button>,
          <Button
            key="test"
            loading={testingSpaceConnection}
            onClick={() => void testSpaceConnectionBeforeCreate()}
          >
            {t("dataIngestion.spaces.testConnection")}
          </Button>,
          <Button
            key="save"
            disabled={testingSpaceConnection}
            loading={creatingSpace}
            onClick={() => spaceForm.submit()}
            type="primary"
          >
            {t("dataIngestion.spaces.createAction")}
          </Button>,
        ]}
        onCancel={() => {
          spaceForm.resetFields();
          setSpaceModalOpen(false);
        }}
        open={spaceModalOpen}
        title={t("dataIngestion.spaces.create")}
        width={760}
      >
        <Alert
          description={t("dataIngestion.spaces.databaseHint")}
          message={t("dataIngestion.spaces.isolationHint")}
          showIcon
          style={{ marginBottom: 16 }}
          type="info"
        />
        <Form
          form={spaceForm}
          initialValues={{ database_type: "mysql", port: DEFAULT_MYSQL_PORT }}
          layout="vertical"
          onFinish={(values) => void saveDataSpace(values)}
          requiredMark="optional"
        >
          <Form.Item
            extra={t("dataIngestion.spaces.autoIdentifierHint")}
            label={t("dataIngestion.spaces.name")}
            name="name"
            rules={[
              {
                required: true,
                whitespace: true,
                message: t("dataIngestion.spaces.nameRequired"),
              },
              {
                max: 120,
                message: t("dataIngestion.spaces.nameTooLong"),
              },
            ]}
          >
            <Input autoComplete="off" placeholder={t("dataIngestion.spaces.namePlaceholder")} />
          </Form.Item>

          <Form.Item
            extra={t("dataIngestion.spaces.databaseTypeHint")}
            label={t("dataIngestion.spaces.databaseType")}
            name="database_type"
            rules={[
              {
                required: true,
                message: t("dataIngestion.spaces.databaseTypeRequired"),
              },
            ]}
          >
            <Select
              onChange={(value: ControlDatabaseEngine) => {
                spaceForm.setFieldValue("port", defaultControlDatabasePort(value));
              }}
              options={[
                {
                  label: t("dataIngestion.spaces.databaseTypes.mysql"),
                  value: "mysql",
                },
                {
                  label: t("dataIngestion.spaces.databaseTypes.postgresql"),
                  value: "postgresql",
                },
              ]}
            />
          </Form.Item>

          <DatabaseConnectionPicker
            form={spaceForm}
            onConnectorTypeChange={(connectorType) => {
              const databaseType = controlDatabaseEngineForConnectorType(connectorType);
              spaceForm.setFieldsValue({
                database_type: databaseType,
                port: defaultControlDatabasePort(databaseType),
              });
            }}
          />

          <Row gutter={16}>
            <Col sm={17} xs={24}>
              <Form.Item
                extra={t("dataIngestion.spaces.hostHint")}
                label={t("dataIngestion.spaces.host")}
                name="host"
                rules={[
                  {
                    validator: (_rule: unknown, value?: string) => {
                      const host = normalizeMysqlHost(value || "");
                      if (!host) {
                        return Promise.reject(new Error(t("dataIngestion.spaces.hostRequired")));
                      }
                      if (/[\s/?#@]/.test(host)) {
                        return Promise.reject(new Error(t("dataIngestion.spaces.hostInvalid")));
                      }
                      return Promise.resolve();
                    },
                  },
                ]}
              >
                <Input autoComplete="off" placeholder={t("dataIngestion.spaces.hostPlaceholder")} />
              </Form.Item>
            </Col>
            <Col sm={7} xs={24}>
              <Form.Item
                extra={t(
                  spaceDatabaseType === "postgresql"
                    ? "dataIngestion.spaces.postgresqlPortHint"
                    : "dataIngestion.spaces.mysqlPortHint",
                )}
                label={t("dataIngestion.spaces.port")}
                name="port"
                rules={[
                  {
                    required: true,
                    message: t("dataIngestion.spaces.portInvalid"),
                  },
                ]}
              >
                <InputNumber
                  className={styles.fullWidth}
                  controls={false}
                  max={65535}
                  min={1}
                  precision={0}
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col sm={12} xs={24}>
              <Form.Item
                extra={t("dataIngestion.spaces.databaseNameHint")}
                label={t("dataIngestion.spaces.databaseName")}
                name="database_name"
                rules={[
                  {
                    required: true,
                    message: t("dataIngestion.spaces.databaseNameRequired"),
                  },
                  {
                    pattern: DATABASE_NAME_PATTERN,
                    message: t("dataIngestion.spaces.databaseNameInvalid"),
                  },
                ]}
              >
                <Input
                  autoComplete="off"
                  placeholder={t("dataIngestion.spaces.databaseNamePlaceholder")}
                />
              </Form.Item>
            </Col>
            <Col sm={12} xs={24}>
              <Form.Item
                extra={t("dataIngestion.spaces.usernameHint")}
                label={t("dataIngestion.spaces.username")}
                name="username"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: t("dataIngestion.spaces.usernameRequired"),
                  },
                ]}
              >
                <Input
                  autoComplete="off"
                  placeholder={t("dataIngestion.spaces.usernamePlaceholder")}
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            extra={t("dataIngestion.spaces.passwordHint")}
            label={t("dataIngestion.spaces.password")}
            name="password"
          >
            <Input.Password
              autoComplete="new-password"
              placeholder={t("dataIngestion.spaces.passwordPlaceholder")}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        confirmLoading={deletingDataset}
        okButtonProps={{
          danger: true,
          disabled:
            !deleteDatasetReason.trim() ||
            (deleteDatasetPermanent &&
              deleteDatasetConfirmName.trim() !== deleteDatasetTarget?.name),
        }}
        okText={
          deleteDatasetPermanent
            ? t("dataIngestion.catalog.permanentDelete")
            : t("dataIngestion.actions.delete")
        }
        onCancel={() => {
          setDeleteDatasetTarget(null);
          setDeleteDatasetReason("");
          setDeleteDatasetPermanent(false);
          setDeleteDatasetConfirmName("");
        }}
        onOk={() => {
          if (!deleteDatasetTarget || !deleteDatasetReason.trim()) return;
          if (
            deleteDatasetPermanent &&
            deleteDatasetConfirmName.trim() !== deleteDatasetTarget.name
          ) {
            return;
          }
          setDeletingDataset(true);
          void deleteDataset(deleteDatasetTarget.id, {
            reason: deleteDatasetReason.trim(),
            permanent: deleteDatasetPermanent,
          }).finally(() => {
            setDeletingDataset(false);
            setDeleteDatasetTarget(null);
          });
        }}
        open={Boolean(deleteDatasetTarget)}
        title={`${t("dataIngestion.actions.delete")} · ${deleteDatasetTarget?.name || ""}`}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert
            message={
              deleteDatasetPermanent
                ? t("dataIngestion.catalog.permanentDeleteHint")
                : t("dataIngestion.catalog.deleteHint")
            }
            showIcon
            type={deleteDatasetPermanent ? "error" : "warning"}
          />
          <Checkbox
            checked={deleteDatasetPermanent}
            onChange={(event) => setDeleteDatasetPermanent(event.target.checked)}
          >
            {t("dataIngestion.catalog.permanentDeleteOption")}
          </Checkbox>
          <Input
            onChange={(event) => setDeleteDatasetReason(event.target.value)}
            placeholder={t("dataIngestion.catalog.deleteReason")}
            value={deleteDatasetReason}
          />
          {deleteDatasetPermanent ? (
            <Input
              aria-label={t("dataIngestion.catalog.permanentDeleteConfirmLabel", {
                name: deleteDatasetTarget?.name || "",
              })}
              onChange={(event) => setDeleteDatasetConfirmName(event.target.value)}
              placeholder={t("dataIngestion.catalog.permanentDeleteConfirmLabel", {
                name: deleteDatasetTarget?.name || "",
              })}
              status={
                deleteDatasetConfirmName.trim() &&
                deleteDatasetConfirmName.trim() !== deleteDatasetTarget?.name
                  ? "error"
                  : undefined
              }
              value={deleteDatasetConfirmName}
            />
          ) : null}
        </Space>
      </Modal>

      <Modal
        confirmLoading={deletingGraph}
        okButtonProps={{
          danger: true,
          disabled:
            !deleteGraphReason.trim() ||
            (deleteGraphPermanent && deleteGraphConfirmName.trim() !== deleteGraphTarget?.name),
        }}
        okText={
          deleteGraphPermanent
            ? t("dataIngestion.assets.deleteGraphPermanently")
            : t("dataIngestion.assets.deleteGraph")
        }
        onCancel={() => {
          if (!deletingGraph) {
            setDeleteGraphTarget(null);
            setDeleteGraphReason("");
            setDeleteGraphPermanent(false);
            setDeleteGraphConfirmName("");
          }
        }}
        onOk={() => {
          if (!deleteGraphTarget) return;
          if (!deleteGraphReason.trim()) return;
          if (deleteGraphPermanent && deleteGraphConfirmName.trim() !== deleteGraphTarget.name) {
            return;
          }
          void deleteReportGraphCollection(deleteGraphTarget);
        }}
        open={Boolean(deleteGraphTarget)}
        title={t(
          deleteGraphPermanent
            ? "dataIngestion.assets.deleteGraphPermanentTitle"
            : "dataIngestion.assets.deleteGraphTitle",
          {
            name: deleteGraphTarget?.name || "",
          },
        )}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert
            message={
              deleteGraphPermanent
                ? t("dataIngestion.assets.deleteGraphPermanentHint", {
                    reports: deleteGraphTarget?.metrics.reports ?? 0,
                  })
                : t("dataIngestion.assets.deleteGraphSoftHint")
            }
            showIcon
            type={deleteGraphPermanent ? "error" : "warning"}
          />
          {deleteGraphTarget?.status !== "deleted" ? (
            <Checkbox
              checked={deleteGraphPermanent}
              onChange={(event) => {
                setDeleteGraphPermanent(event.target.checked);
                setDeleteGraphConfirmName("");
              }}
            >
              {t("dataIngestion.assets.deleteGraphPermanentOption")}
            </Checkbox>
          ) : null}
          <Input
            onChange={(event) => setDeleteGraphReason(event.target.value)}
            placeholder={t("dataIngestion.assets.deleteGraphReason")}
            value={deleteGraphReason}
          />
          {deleteGraphPermanent ? (
            <Input
              aria-label={t("dataIngestion.assets.deleteGraphConfirmLabel", {
                name: deleteGraphTarget?.name || "",
              })}
              onChange={(event) => setDeleteGraphConfirmName(event.target.value)}
              placeholder={t("dataIngestion.assets.deleteGraphConfirmLabel", {
                name: deleteGraphTarget?.name || "",
              })}
              status={
                deleteGraphConfirmName.trim() &&
                deleteGraphConfirmName.trim() !== deleteGraphTarget?.name
                  ? "error"
                  : undefined
              }
              value={deleteGraphConfirmName}
            />
          ) : null}
        </Space>
      </Modal>

      <Modal
        confirmLoading={restoringGraph}
        okText={t("dataIngestion.assets.restoreGraph")}
        onCancel={() => {
          if (!restoringGraph) {
            setRestoreGraphTarget(null);
            setRestoreGraphReason("");
          }
        }}
        onOk={() => void restoreReportGraphCollection()}
        open={Boolean(restoreGraphTarget)}
        title={t("dataIngestion.assets.restoreGraphTitle", {
          name: restoreGraphTarget?.name || "",
        })}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert message={t("dataIngestion.assets.restoreGraphHint")} showIcon type="info" />
          <Input
            onChange={(event) => setRestoreGraphReason(event.target.value)}
            placeholder={t("dataIngestion.assets.restoreGraphReason")}
            value={restoreGraphReason}
          />
        </Space>
      </Modal>

      <Modal
        footer={[
          <Button
            key="cancel"
            onClick={() => {
              setEditingSourceId(null);
              setSourceModalOpen(false);
            }}
          >
            {t("dataIngestion.actions.cancel")}
          </Button>,
          <Button key="save" onClick={() => void saveSource()} type="primary">
            {t("dataIngestion.actions.save")}
          </Button>,
        ]}
        onCancel={() => {
          setEditingSourceId(null);
          setSourceModalOpen(false);
        }}
        open={sourceModalOpen}
        title={
          editingSourceId
            ? t("dataIngestion.sources.editTitle")
            : t("dataIngestion.actions.createSource")
        }
      >
        <Form layout="vertical">
          {sourceCatalogError ? (
            <Alert
              closable
              description={
                <>
                  <div>
                    {t(
                      `dataIngestion.sources.connectionErrorHints.${classifySourceConnectionError(
                        sourceCatalogError,
                      )}`,
                    )}
                  </div>
                  <Text code>{sourceCatalogError}</Text>
                </>
              }
              message={t(
                `dataIngestion.sources.connectionErrorTitles.${classifySourceConnectionError(
                  sourceCatalogError,
                )}`,
              )}
              onClose={() => setSourceCatalogError("")}
              showIcon
              style={{ marginBottom: 16 }}
              type="error"
            />
          ) : null}
          <Form.Item label={t("dataIngestion.sources.name")} required>
            <Input
              onChange={(event) =>
                setSourceForm((current) => ({ ...current, name: event.target.value }))
              }
              placeholder={t("dataIngestion.sources.namePlaceholder")}
              value={sourceForm.name}
            />
          </Form.Item>
          <Form.Item label={t("dataIngestion.sources.type")}>
            <Select
              onChange={(source_type) => {
                setSourceForm((current) => ({
                  ...current,
                  source_type,
                  query_mode: "table",
                  table_name: "",
                  schema_name: "",
                  watermark_column: "",
                  initial_cursor: "",
                }));
                setSourceCatalog(null);
                setSourceCatalogError("");
              }}
              options={["upload", "local_dir", "ftp", "sftp", "mysql", "postgres", "api"].map(
                (value) => ({
                  value,
                  label: t(`dataIngestion.sourceTypes.${value}`),
                }),
              )}
              value={sourceForm.source_type}
            />
          </Form.Item>
          {sourceIsApi ? (
            <>
              <Row gutter={12}>
                <Col span={7}>
                  <Form.Item label={t("dataIngestion.sources.method")}>
                    <Select
                      onChange={(method) => setSourceForm((current) => ({ ...current, method }))}
                      options={["GET", "POST", "PUT", "PATCH"].map((method) => ({
                        label: method,
                        value: method,
                      }))}
                      value={sourceForm.method}
                    />
                  </Form.Item>
                </Col>
                <Col span={17}>
                  <Form.Item label={t("dataIngestion.sources.url")}>
                    <Input
                      onChange={(event) =>
                        setSourceForm((current) => ({
                          ...current,
                          host: event.target.value,
                        }))
                      }
                      placeholder="https://api.example.com/data"
                      value={sourceForm.host}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item
                extra={t("dataIngestion.sources.headersHint")}
                label={t("dataIngestion.sources.headers")}
              >
                <Input.TextArea
                  autoSize={{ minRows: 3, maxRows: 8 }}
                  onChange={(event) =>
                    setSourceForm((current) => ({
                      ...current,
                      headers: event.target.value,
                    }))
                  }
                  value={sourceForm.headers}
                />
              </Form.Item>
              <Form.Item
                extra={t("dataIngestion.sources.bodyHint")}
                label={t("dataIngestion.sources.body")}
              >
                <Input.TextArea
                  autoSize={{ minRows: 3, maxRows: 8 }}
                  onChange={(event) =>
                    setSourceForm((current) => ({
                      ...current,
                      body: event.target.value,
                    }))
                  }
                  value={sourceForm.body}
                />
              </Form.Item>
              <Form.Item
                extra={t("dataIngestion.sources.recordPathHint")}
                label={t("dataIngestion.sources.recordPath")}
              >
                <Input
                  onChange={(event) =>
                    setSourceForm((current) => ({
                      ...current,
                      record_path: event.target.value,
                    }))
                  }
                  placeholder="data.items"
                  value={sourceForm.record_path}
                />
              </Form.Item>
              <Row gutter={12}>
                <Col span={8}>
                  <Form.Item label={t("dataIngestion.sources.paginationType")}>
                    <Select
                      onChange={(pagination_type) =>
                        setSourceForm((current) => ({
                          ...current,
                          pagination_type,
                        }))
                      }
                      options={[
                        {
                          label: t("dataIngestion.sources.paginationNone"),
                          value: "none",
                        },
                        {
                          label: t("dataIngestion.sources.paginationPage"),
                          value: "page",
                        },
                        {
                          label: t("dataIngestion.sources.paginationNext"),
                          value: "next_url",
                        },
                      ]}
                      value={sourceForm.pagination_type}
                    />
                  </Form.Item>
                </Col>
                {sourceForm.pagination_type === "page" ? (
                  <>
                    <Col span={8}>
                      <Form.Item label={t("dataIngestion.sources.pageParam")}>
                        <Input
                          onChange={(event) =>
                            setSourceForm((current) => ({
                              ...current,
                              page_param: event.target.value,
                            }))
                          }
                          value={sourceForm.page_param}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label={t("dataIngestion.sources.pageSize")}>
                        <Input
                          onChange={(event) =>
                            setSourceForm((current) => ({
                              ...current,
                              page_size: event.target.value,
                            }))
                          }
                          value={sourceForm.page_size}
                        />
                      </Form.Item>
                    </Col>
                  </>
                ) : null}
                {sourceForm.pagination_type === "next_url" ? (
                  <Col span={16}>
                    <Form.Item label={t("dataIngestion.sources.nextUrlPath")}>
                      <Input
                        onChange={(event) =>
                          setSourceForm((current) => ({
                            ...current,
                            next_url_path: event.target.value,
                          }))
                        }
                        placeholder="links.next"
                        value={sourceForm.next_url_path}
                      />
                    </Form.Item>
                  </Col>
                ) : null}
                {sourceForm.pagination_type !== "none" ? (
                  <Col span={8}>
                    <Form.Item label={t("dataIngestion.sources.maxPages")}>
                      <Input
                        onChange={(event) =>
                          setSourceForm((current) => ({
                            ...current,
                            max_pages: event.target.value,
                          }))
                        }
                        value={sourceForm.max_pages}
                      />
                    </Form.Item>
                  </Col>
                ) : null}
              </Row>
            </>
          ) : null}
          {sourceNeedsEndpoint ? (
            <Row gutter={12}>
              <Col span={16}>
                <Form.Item label={t("dataIngestion.sources.host")}>
                  <Input
                    onChange={(event) =>
                      setSourceForm((current) => ({
                        ...current,
                        host: event.target.value,
                      }))
                    }
                    value={sourceForm.host}
                  />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label={t("dataIngestion.sources.port")}>
                  <Input
                    onChange={(event) =>
                      setSourceForm((current) => ({
                        ...current,
                        port: event.target.value,
                      }))
                    }
                    value={sourceForm.port}
                  />
                </Form.Item>
              </Col>
            </Row>
          ) : null}
          {sourceNeedsCredentials ? (
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label={t("dataIngestion.sources.username")}>
                  <Input
                    autoComplete="off"
                    onChange={(event) =>
                      setSourceForm((current) => ({
                        ...current,
                        username: event.target.value,
                      }))
                    }
                    value={sourceForm.username}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  help={
                    sourceCatalogError &&
                    classifySourceConnectionError(sourceCatalogError) === "auth"
                      ? t("dataIngestion.sources.passwordRejected")
                      : undefined
                  }
                  label={t("dataIngestion.sources.password")}
                  validateStatus={
                    sourceCatalogError &&
                    classifySourceConnectionError(sourceCatalogError) === "auth"
                      ? "error"
                      : undefined
                  }
                >
                  <Input.Password
                    autoComplete="new-password"
                    onChange={(event) => {
                      setSourceCatalogError("");
                      setSourceForm((current) => ({
                        ...current,
                        password: event.target.value,
                      }));
                    }}
                    placeholder={
                      editingSourceId ? t("dataIngestion.sources.passwordKeep") : undefined
                    }
                    value={sourceForm.password}
                  />
                </Form.Item>
              </Col>
            </Row>
          ) : null}
          {sourceForm.source_type === "sftp" ? (
            <Form.Item
              extra={t("dataIngestion.sources.privateKeyHint")}
              label={t("dataIngestion.sources.privateKey")}
            >
              <Input.TextArea
                autoSize={{ minRows: 3, maxRows: 8 }}
                onChange={(event) =>
                  setSourceForm((current) => ({
                    ...current,
                    private_key: event.target.value,
                  }))
                }
                placeholder={
                  editingSourceId ? t("dataIngestion.sources.privateKeyKeep") : undefined
                }
                value={sourceForm.private_key}
              />
            </Form.Item>
          ) : null}
          {sourceForm.source_type === "ftp" ? (
            <Form.Item label={t("dataIngestion.sources.ftpTls")}>
              <Switch
                checked={sourceForm.use_tls}
                onChange={(use_tls) => setSourceForm((current) => ({ ...current, use_tls }))}
              />
            </Form.Item>
          ) : null}
          {sourceNeedsDirectory ? (
            <Form.Item label={t("dataIngestion.sources.path")}>
              <Input
                onChange={(event) =>
                  setSourceForm((current) => ({
                    ...current,
                    path: event.target.value,
                  }))
                }
                value={sourceForm.path}
              />
            </Form.Item>
          ) : null}
          {sourceIsDatabase ? (
            <>
              <Form.Item label={t("dataIngestion.sources.database")}>
                <Input
                  onChange={(event) =>
                    setSourceForm((current) => ({
                      ...current,
                      database: event.target.value,
                    }))
                  }
                  value={sourceForm.database}
                />
              </Form.Item>
              <Form.Item
                extra={t("dataIngestion.sources.tableNameHint")}
                label={t("dataIngestion.sources.tableName")}
              >
                <Space.Compact block>
                  <Select
                    loading={sourceCatalogLoading}
                    mode="multiple"
                    onChange={(tableNames: string[]) => {
                      const normalized = [...new Set(tableNames.filter(Boolean))];
                      setSourceForm((current) => ({
                        ...current,
                        table_name: normalized.length === 1 ? normalized[0] : "",
                        table_names: normalized,
                        primary_keys: [],
                      }));
                      if (normalized.length === 1) {
                        void loadDatabaseCatalog(normalized[0]);
                      }
                    }}
                    options={
                      databaseTableOptions.length || !sourceForm.table_name
                        ? databaseTableOptions
                        : sourceForm.table_names.map((tableName) => ({
                            value: tableName,
                            label: tableName,
                          }))
                    }
                    placeholder={t("dataIngestion.sources.tableNamePlaceholder")}
                    showSearch
                    style={{ width: "100%" }}
                    value={sourceForm.table_names}
                  />
                  <Button
                    icon={<ReloadOutlined />}
                    loading={sourceCatalogLoading}
                    onClick={() => void loadDatabaseCatalog()}
                  >
                    {t("dataIngestion.sources.loadTables")}
                  </Button>
                </Space.Compact>
              </Form.Item>
              {sourceCatalog && sourceForm.table_names.length === 1 ? (
                <>
                  <Form.Item label={t("dataIngestion.sources.syncMode")}>
                    <Segmented
                      onChange={(value) =>
                        setSourceForm((current) => ({
                          ...current,
                          sync_mode: value as "full" | "incremental",
                        }))
                      }
                      options={[
                        {
                          label: t("dataIngestion.sources.syncModes.full"),
                          value: "full",
                        },
                        {
                          label: t("dataIngestion.sources.syncModes.incremental"),
                          value: "incremental",
                        },
                      ]}
                      value={sourceForm.sync_mode}
                    />
                  </Form.Item>
                  {sourceForm.sync_mode === "incremental" ? (
                    <>
                      <Form.Item
                        extra={t("dataIngestion.sources.changeFieldHint")}
                        label={t("dataIngestion.sources.changeField")}
                      >
                        <Select
                          onChange={(watermark_column) =>
                            setSourceForm((current) => ({
                              ...current,
                              watermark_column,
                            }))
                          }
                          options={sourceCatalog.columns.map((column) => ({
                            label: `${column.name} · ${column.type}`,
                            value: column.name,
                          }))}
                          placeholder={t("dataIngestion.sources.changeFieldPlaceholder")}
                          value={sourceForm.watermark_column || undefined}
                        />
                      </Form.Item>
                      <Form.Item
                        extra={t("dataIngestion.sources.initialCursorHint")}
                        label={t("dataIngestion.sources.initialCursor")}
                      >
                        <Input
                          onChange={(event) =>
                            setSourceForm((current) => ({
                              ...current,
                              initial_cursor: event.target.value,
                            }))
                          }
                          value={sourceForm.initial_cursor}
                        />
                      </Form.Item>
                    </>
                  ) : null}
                </>
              ) : null}
              {sourceCatalog ? (
                <Alert
                  description={t("dataIngestion.sources.autoQueryFull", {
                    count: sourceForm.table_names.length,
                  })}
                  message={t("dataIngestion.sources.autoQueryReady")}
                  showIcon
                  style={{ marginBottom: 16 }}
                  type="success"
                />
              ) : (
                <Alert
                  message={t("dataIngestion.sources.loadTablesFirst")}
                  showIcon
                  style={{ marginBottom: 16 }}
                  type="info"
                />
              )}
            </>
          ) : null}
        </Form>
      </Modal>

      <Modal
        footer={[
          <Button
            key="cancel"
            onClick={() => {
              setEditingDatasetId(null);
              setDatasetModalOpen(false);
            }}
          >
            {t("dataIngestion.actions.cancel")}
          </Button>,
          <Button key="save" onClick={() => void saveDataset()} type="primary">
            {t("dataIngestion.actions.save")}
          </Button>,
        ]}
        onCancel={() => {
          setEditingDatasetId(null);
          setDatasetModalOpen(false);
        }}
        open={datasetModalOpen}
        title={
          editingDatasetId
            ? t("dataIngestion.catalog.editTitle")
            : t("dataIngestion.actions.createDataset")
        }
      >
        <Form layout="vertical">
          <Form.Item label={t("dataIngestion.catalog.datasetName")} required>
            <Input
              onChange={(event) =>
                setDatasetForm((current) => ({ ...current, name: event.target.value }))
              }
              value={datasetForm.name}
            />
          </Form.Item>
          <Form.Item
            extra={t("dataIngestion.catalog.dataTypeHint")}
            label={t("dataIngestion.catalog.dataType")}
          >
            <Select
              onChange={(data_type) => setDatasetForm((current) => ({ ...current, data_type }))}
              options={DATASET_DATA_TYPES.map((value) => ({
                value,
                label: `${t(`dataIngestion.dataTypes.${value}`)}：${t(
                  `dataIngestion.catalog.dataTypeExamples.${value}`,
                )}`,
              }))}
              value={datasetForm.data_type}
            />
          </Form.Item>
          <Alert
            message={t("dataIngestion.catalog.oneDatasetOneTable")}
            showIcon
            style={{ marginBottom: 16 }}
            type="info"
          />
          <Form.Item
            extra={t("dataIngestion.catalog.upsertKeysHint")}
            label={t("dataIngestion.catalog.upsertKeys")}
          >
            <Input
              onChange={(event) =>
                setDatasetForm((current) => ({
                  ...current,
                  upsert_keys: event.target.value,
                }))
              }
              placeholder="id, tenant_id"
              value={datasetForm.upsert_keys}
            />
          </Form.Item>
          <Form.Item label={t("dataIngestion.catalog.descriptionLabel")}>
            <Input.TextArea
              onChange={(event) =>
                setDatasetForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              rows={3}
              value={datasetForm.description}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        footer={[
          <Button key="cancel" onClick={() => setScanModalOpen(false)}>
            {t("dataIngestion.actions.cancel")}
          </Button>,
          <Button key="save" onClick={() => void saveScanJob()} type="primary">
            {t("dataIngestion.actions.save")}
          </Button>,
        ]}
        onCancel={() => setScanModalOpen(false)}
        open={scanModalOpen}
        title={
          editingScanId
            ? t("dataIngestion.autoScan.edit")
            : t("dataIngestion.actions.createScanJob")
        }
      >
        <Form layout="vertical">
          <Form.Item label={t("dataIngestion.autoScan.name")} required>
            <Input
              onChange={(event) =>
                setScanForm((current) => ({ ...current, name: event.target.value }))
              }
              value={scanForm.name}
            />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item label={t("dataIngestion.autoScan.source")}>
                <Select
                  onChange={(source_id) => {
                    const source = sources.find((item) => item.id === source_id);
                    setScanForm((current) => ({
                      ...current,
                      source_id,
                      scan_type: scanTypeForSource(source),
                      path:
                        source?.source_type === "local_dir"
                          ? typeof source.config.path === "string"
                            ? source.config.path
                            : ""
                          : current.path,
                      recursive: ["local_dir", "ftp", "sftp"].includes(source?.source_type ?? ""),
                    }));
                  }}
                  options={sources.map((item) => ({
                    value: item.id,
                    label: item.name,
                  }))}
                  value={scanForm.source_id || undefined}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label={t("dataIngestion.autoScan.dataset")}>
                <Select
                  disabled={scanForm.routing_mode === "routes"}
                  onChange={(dataset_id) =>
                    setScanForm((current) => ({
                      ...current,
                      dataset_id,
                      target_table_id: "",
                    }))
                  }
                  options={datasets.map((item) => ({
                    value: item.id,
                    label: item.name,
                  }))}
                  value={scanForm.dataset_id || undefined}
                />
              </Form.Item>
              <Form.Item label={t("dataIngestion.autoScan.targetTable")}>
                <Select
                  allowClear
                  disabled={scanForm.routing_mode === "routes" || !scanForm.dataset_id}
                  onChange={(target_table_id) =>
                    setScanForm((current) => ({
                      ...current,
                      target_table_id: String(target_table_id || ""),
                    }))
                  }
                  options={(scanTargetDataset?.tables ?? []).map((table) => ({
                    label: `${table.display_name} (${table.record_count})`,
                    value: table.id,
                  }))}
                  placeholder={t("dataIngestion.autoScan.autoMatchTable")}
                  value={scanForm.target_table_id || undefined}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label={t("dataIngestion.autoScan.routingMode")}>
                <Select
                  onChange={(routing_mode: "single" | "routes") =>
                    setScanForm((current) => ({
                      ...current,
                      routing_mode,
                      dataset_id: routing_mode === "routes" ? "" : current.dataset_id,
                      target_table_id: routing_mode === "routes" ? "" : current.target_table_id,
                    }))
                  }
                  options={[
                    {
                      value: "single",
                      label: t("dataIngestion.autoScan.singleDatasetMode"),
                    },
                    {
                      value: "routes",
                      label: t("dataIngestion.autoScan.routeMode"),
                    },
                  ]}
                  value={scanForm.routing_mode}
                />
              </Form.Item>
            </Col>
          </Row>
          {scanForm.routing_mode === "routes" ? (
            <Alert
              message={t("dataIngestion.autoScan.routeModeHint")}
              showIcon
              style={{ marginBottom: 16 }}
              type="info"
            />
          ) : null}
          {scanForm.scan_type === "database" && selectedScanSource ? (
            <Alert
              message={t("dataIngestion.autoScan.databaseSettingsFromSource")}
              description={
                selectedScanSource.config.query_mode === "table"
                  ? t("dataIngestion.autoScan.databaseFullCheck")
                  : t("dataIngestion.autoScan.databaseCustomSql")
              }
              showIcon
              style={{ marginBottom: 16 }}
              type="info"
            />
          ) : null}
          <Form.Item label={t("dataIngestion.autoScan.template")}>
            <Select
              onChange={(template_code) =>
                setScanForm((current) => ({
                  ...current,
                  structured_profile_id:
                    template_code === "structured_standard" ? current.structured_profile_id : "",
                  structured_profile_version:
                    template_code === "structured_standard"
                      ? current.structured_profile_version
                      : 0,
                  template_code,
                }))
              }
              options={[
                {
                  value: "auto",
                  label: t("dataIngestion.autoScan.autoTemplate"),
                },
                ...dataIngestionTemplates.map((template) => ({
                  value: template.code,
                  label: template.name,
                })),
              ]}
              value={scanForm.template_code}
            />
          </Form.Item>
          {scanForm.routing_mode === "single" &&
          scanForm.template_code === "structured_standard" ? (
            <Form.Item label={t("dataIngestion.structuredProfile.selectProfile")}>
              <Select
                allowClear
                onChange={(profileId) => {
                  const selected = structuredProfiles.find(
                    (profile) => profile.id === String(profileId || ""),
                  );
                  setScanForm((current) => ({
                    ...current,
                    structured_profile_id: selected?.id || "",
                    structured_profile_version: selected?.active_version || 0,
                  }));
                }}
                options={structuredProfiles.map((profile) => ({
                  label: `${profile.name} · v${profile.active_version}`,
                  value: profile.id,
                }))}
                placeholder={t("dataIngestion.structuredProfile.selectProfile")}
                showSearch
                value={scanForm.structured_profile_id || undefined}
              />
            </Form.Item>
          ) : null}
          {scanForm.schedule_type === "weekly" ? (
            <Form.Item label={t("dataIngestion.autoScan.weekdays")}>
              <Select
                mode="multiple"
                onChange={(weekdays: number[]) =>
                  setScanForm((current) => ({ ...current, weekdays }))
                }
                options={["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((label, value) => ({
                  value,
                  label: t(`dataIngestion.autoScan.weekdayOptions.${label}`),
                }))}
                value={scanForm.weekdays}
              />
            </Form.Item>
          ) : null}
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label={t("dataIngestion.autoScan.scheduleType")}>
                <Select
                  onChange={(schedule_type) =>
                    setScanForm((current) => ({ ...current, schedule_type }))
                  }
                  options={["interval", "daily", "weekly", "cron"].map((value) => ({
                    value,
                    label: t(`dataIngestion.autoScan.types.${value}`),
                  }))}
                  value={scanForm.schedule_type}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              {scanForm.schedule_type === "interval" ? (
                <Form.Item label={t("dataIngestion.autoScan.intervalSeconds")}>
                  <InputNumber
                    min={30}
                    onChange={(value) =>
                      setScanForm((current) => ({
                        ...current,
                        interval_seconds: Number(value ?? 300),
                      }))
                    }
                    style={{ width: "100%" }}
                    value={scanForm.interval_seconds}
                  />
                </Form.Item>
              ) : scanForm.schedule_type === "cron" ? (
                <Form.Item label={t("dataIngestion.autoScan.cron")}>
                  <Input
                    onChange={(event) =>
                      setScanForm((current) => ({
                        ...current,
                        cron_expression: event.target.value,
                      }))
                    }
                    placeholder="0 2 * * *"
                    value={scanForm.cron_expression}
                  />
                </Form.Item>
              ) : (
                <Form.Item label={t("dataIngestion.autoScan.scheduleTime")}>
                  <Input
                    onChange={(event) =>
                      setScanForm((current) => ({
                        ...current,
                        schedule_time: event.target.value,
                      }))
                    }
                    placeholder="02:00"
                    value={scanForm.schedule_time}
                  />
                </Form.Item>
              )}
            </Col>
          </Row>
          {scanUsesFiles ? (
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label={t("dataIngestion.autoScan.filePattern")}>
                  <Input
                    onChange={(event) =>
                      setScanForm((current) => ({
                        ...current,
                        file_pattern: event.target.value,
                      }))
                    }
                    value={scanForm.file_pattern}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label={t("dataIngestion.autoScan.recursive")}>
                  <Switch
                    checked={scanForm.recursive}
                    onChange={(recursive) => setScanForm((current) => ({ ...current, recursive }))}
                  />
                </Form.Item>
              </Col>
            </Row>
          ) : null}
          <Row gutter={12}>
            {scanUsesFiles ? (
              <Col span={18}>
                <Form.Item label={t("dataIngestion.autoScan.scanPath")}>
                  <Input
                    onChange={(event) =>
                      setScanForm((current) => ({ ...current, path: event.target.value }))
                    }
                    value={scanForm.path}
                  />
                </Form.Item>
              </Col>
            ) : null}
            <Col span={scanUsesFiles ? 6 : 24}>
              <Form.Item label={t("dataIngestion.autoScan.timezone")}>
                <Input
                  onChange={(event) =>
                    setScanForm((current) => ({
                      ...current,
                      timezone: event.target.value,
                    }))
                  }
                  value={scanForm.timezone}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
}
