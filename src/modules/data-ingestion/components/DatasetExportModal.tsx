/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DownloadOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Modal,
  Progress,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDataset,
  DataIngestionDatasetTable,
  DataIngestionExportTask,
} from "@/modules/data-ingestion/types/data-ingestion";

const { Text } = Typography;

export type DatasetExportFormat = "csv" | "xlsx" | "json" | "jsonl" | "zip";
export type DatasetExportProfile = "clean" | "clean_with_provenance" | "archive";
const PROVENANCE_FIELDS = [
  "record_id",
  "stable_record_id",
  "fingerprint",
  "record_key",
  "run_id",
  "version_number",
  "is_current",
  "data_type",
  "source_id",
  "source_object",
  "created_at",
  "updated_at",
];

interface DatasetExportModalProps {
  dataset: DataIngestionDataset | null;
  initialTableId?: string;
  onClose: () => void;
  open: boolean;
  tables?: DataIngestionDatasetTable[];
}

function formatBytes(value: number) {
  if (!value) return "-";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function DatasetExportModal({
  dataset,
  initialTableId = "",
  onClose,
  open,
  tables = [],
}: DatasetExportModalProps) {
  const { t } = useTranslation();
  const [tableIds, setTableIds] = useState<string[]>([]);
  const [format, setFormat] = useState<DatasetExportFormat>("xlsx");
  const [profile, setProfile] = useState<DatasetExportProfile>("clean");
  const [provenanceFields, setProvenanceFields] = useState<string[]>([
    "run_id",
    "version_number",
    "created_at",
    "source_object",
  ]);
  const [includeHistory, setIncludeHistory] = useState(false);
  const [includeRaw, setIncludeRaw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [tasks, setTasks] = useState<DataIngestionExportTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);

  const datasetId = dataset?.id ?? "";
  const availableTables = useMemo(
    () => (tables.length ? tables : (dataset?.tables ?? [])),
    [dataset?.tables, tables],
  );
  const activeTask = tasks.find((item) => ["queued", "running"].includes(item.status));

  const loadTasks = useCallback(async () => {
    if (!datasetId) return;
    setLoadingTasks(true);
    try {
      const result = await dataIngestionService.listDatasetExports({
        datasetId,
        page: 1,
        pageSize: 10,
      });
      setTasks(result.items);
    } catch (loadError) {
      setError(extractRequestErrorMessage(loadError));
    } finally {
      setLoadingTasks(false);
    }
  }, [datasetId]);

  useEffect(() => {
    if (!open || !datasetId) return;
    setError("");
    setTableIds(
      initialTableId ? [initialTableId] : availableTables[0]?.id ? [availableTables[0].id] : [],
    );
    void loadTasks();
  }, [availableTables, datasetId, initialTableId, loadTasks, open]);

  useEffect(() => {
    if (!open || !datasetId || !activeTask) return;
    const timer = window.setInterval(() => {
      void dataIngestionService
        .getDatasetExport(activeTask.id)
        .then((next) =>
          setTasks((current) => current.map((item) => (item.id === next.id ? next : item))),
        )
        .catch(() => undefined);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [activeTask, datasetId, open]);

  async function startExport() {
    if (!datasetId) return;
    setSubmitting(true);
    setError("");
    try {
      const task = await dataIngestionService.createDatasetExport(datasetId, {
        table_ids: tableIds,
        export_format: format,
        profile,
        ...(profile === "clean_with_provenance" ? { provenance_fields: provenanceFields } : {}),
        include_history: includeHistory,
        include_raw: profile === "archive" ? true : includeRaw,
      });
      setTasks((current) => [task, ...current.filter((item) => item.id !== task.id)]);
    } catch (submitError) {
      setError(extractRequestErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  async function retryTask(task: DataIngestionExportTask) {
    try {
      const next = await dataIngestionService.retryDatasetExport(task.id);
      setTasks((current) => current.map((item) => (item.id === next.id ? next : item)));
    } catch (retryError) {
      setError(extractRequestErrorMessage(retryError));
    }
  }

  async function cancelTask(task: DataIngestionExportTask) {
    try {
      const next = await dataIngestionService.cancelDatasetExport(task.id);
      setTasks((current) => current.map((item) => (item.id === next.id ? next : item)));
    } catch (cancelError) {
      setError(extractRequestErrorMessage(cancelError));
    }
  }

  return (
    <Modal
      destroyOnClose
      footer={null}
      onCancel={onClose}
      open={open}
      title={t("dataIngestion.export.title", {
        name: dataset?.name || "-",
      })}
      width="min(900px, 96vw)"
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        {error ? <Alert message={error} showIcon type="error" /> : null}
        <Form layout="vertical">
          <Form.Item label={t("dataIngestion.export.tables")}>
            <Select
              allowClear
              mode="multiple"
              onChange={(values) => setTableIds(values.map(String))}
              options={availableTables.map((table) => ({
                label: `${table.display_name} (${table.record_count})`,
                value: table.id,
              }))}
              placeholder={t("dataIngestion.export.allTables")}
              value={tableIds}
            />
          </Form.Item>
          <Space align="start" size={24} wrap>
            <Form.Item label={t("dataIngestion.export.scopeLabel")}>
              <Select
                onChange={(value) => {
                  setProfile(value);
                  if (value === "archive") setIncludeRaw(true);
                  if (value === "clean") setIncludeRaw(false);
                }}
                options={[
                  {
                    label: t("dataIngestion.export.scopeClean"),
                    value: "clean",
                  },
                  {
                    label: t("dataIngestion.export.scopeCleanWithProvenance"),
                    value: "clean_with_provenance",
                  },
                  {
                    label: t("dataIngestion.export.scopeArchive"),
                    value: "archive",
                  },
                ]}
                style={{ width: 330 }}
                value={profile}
              />
            </Form.Item>
            <Form.Item label={t("dataIngestion.export.format")}>
              <Select
                onChange={(value) => setFormat(value)}
                options={[
                  { label: "XLSX", value: "xlsx" },
                  { label: "CSV", value: "csv" },
                  { label: "JSON", value: "json" },
                  { label: "JSONL", value: "jsonl" },
                  { label: "ZIP", value: "zip" },
                ]}
                style={{ width: 150 }}
                value={format}
              />
            </Form.Item>
            <Form.Item label={t("dataIngestion.export.options")}>
              <Space wrap>
                <Checkbox
                  checked={includeHistory}
                  onChange={(event) => setIncludeHistory(event.target.checked)}
                >
                  {t("dataIngestion.export.includeHistory")}
                </Checkbox>
                <Checkbox
                  checked={includeRaw}
                  disabled={profile !== "archive"}
                  onChange={(event) => setIncludeRaw(event.target.checked)}
                >
                  {t("dataIngestion.export.includeRaw")}
                </Checkbox>
              </Space>
            </Form.Item>
          </Space>
          {profile === "clean_with_provenance" ? (
            <Form.Item label={t("dataIngestion.export.provenanceFields")}>
              <Select
                mode="multiple"
                onChange={(values) => setProvenanceFields(values.map(String))}
                options={PROVENANCE_FIELDS.map((field) => ({
                  label: field,
                  value: field,
                }))}
                placeholder={t("dataIngestion.export.provenancePlaceholder")}
                value={provenanceFields}
              />
            </Form.Item>
          ) : null}
          <Button loading={submitting} onClick={() => void startExport()} type="primary">
            {t("dataIngestion.export.start")}
          </Button>
        </Form>

        <Table<DataIngestionExportTask>
          columns={[
            {
              title: t("dataIngestion.export.scope"),
              dataIndex: "profile",
              key: "profile",
              width: 180,
              render: (value: string, task) => (
                <Space direction="vertical" size={0}>
                  <Tag>{value || "legacy"}</Tag>
                  <Text type="secondary">
                    {t("dataIngestion.export.scopeSummary", {
                      count: task.business_field_count || 0,
                      metadata: task.includes_metadata
                        ? t("dataIngestion.export.includesMetadata")
                        : "",
                    })}
                  </Text>
                </Space>
              ),
            },
            {
              title: t("dataIngestion.export.format"),
              dataIndex: "format",
              key: "format",
              render: (value: string) => <Tag>{(value || "").toUpperCase()}</Tag>,
              width: 90,
            },
            {
              title: t("dataIngestion.export.status"),
              key: "status",
              width: 220,
              render: (_, task) => (
                <Space direction="vertical" size={2} style={{ width: "100%" }}>
                  <Space>
                    <Tag
                      color={
                        task.status === "completed"
                          ? "green"
                          : task.status === "failed"
                            ? "red"
                            : "blue"
                      }
                    >
                      {t(`dataIngestion.export.statuses.${task.status}`, {
                        defaultValue: task.status,
                      })}
                    </Tag>
                    <Text type="secondary">
                      {task.exported_records}/{task.total_records}
                    </Text>
                  </Space>
                  <Progress percent={task.progress} size="small" />
                </Space>
              ),
            },
            {
              title: t("dataIngestion.export.file"),
              key: "file",
              render: (_, task) =>
                task.file_name ? (
                  <Space direction="vertical" size={0}>
                    <Text>{task.file_name}</Text>
                    <Text type="secondary">{formatBytes(task.file_size)}</Text>
                  </Space>
                ) : (
                  task.error_message || "-"
                ),
            },
            {
              title: t("dataIngestion.provenance.action"),
              key: "actions",
              width: 150,
              render: (_, task) => (
                <Space wrap>
                  {task.status === "completed" ? (
                    <Button
                      icon={<DownloadOutlined />}
                      onClick={() =>
                        void dataIngestionService.downloadDatasetExport(task.id, task.file_name)
                      }
                      size="small"
                      type="link"
                    >
                      {t("dataIngestion.export.download")}
                    </Button>
                  ) : null}
                  {["queued", "running"].includes(task.status) ? (
                    <Button onClick={() => void cancelTask(task)} size="small" type="link">
                      {t("dataIngestion.actions.cancel")}
                    </Button>
                  ) : null}
                  {["failed", "cancelled", "expired"].includes(task.status) ? (
                    <Button
                      icon={<ReloadOutlined />}
                      onClick={() => void retryTask(task)}
                      size="small"
                      type="link"
                    >
                      {t("dataIngestion.actions.retry")}
                    </Button>
                  ) : null}
                </Space>
              ),
            },
          ]}
          dataSource={tasks}
          loading={loadingTasks}
          pagination={false}
          rowKey="id"
          size="small"
        />
      </Space>
    </Modal>
  );
}
