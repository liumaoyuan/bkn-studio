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
  Input,
  InputNumber,
  Modal,
  Progress,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type {
  ReportExportTask,
  ReportVersionSummary,
} from "@/modules/report-graph/types/report-graph";

const { Text } = Typography;

export type ReportExportSelection = {
  id: string;
  title?: string;
  versions?: ReportVersionSummary[];
};

const EMPTY_REPORT_IDS: string[] = [];
const EMPTY_REPORT_SELECTIONS: ReportExportSelection[] = [];

interface ReportExportModalProps {
  graphId?: string;
  initialReports?: ReportExportSelection[];
  initialReportIds?: string[];
  onClose: () => void;
  open: boolean;
}

function formatBytes(value: number) {
  if (!value) return "-";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function ReportExportModal({
  graphId = "",
  initialReports = EMPTY_REPORT_SELECTIONS,
  initialReportIds = EMPTY_REPORT_IDS,
  onClose,
  open,
}: ReportExportModalProps) {
  const { t } = useTranslation();
  const [scope, setScope] = useState<"selected" | "graph">("selected");
  const [versionMode, setVersionMode] = useState<"current" | "selected" | "all">("current");
  const [selectedVersionIds, setSelectedVersionIds] = useState<string[]>([]);
  const [versionOptions, setVersionOptions] = useState<
    Array<{
      reportId: string;
      reportTitle: string;
      versionId: string;
      versionNumber: number;
      isCurrent: boolean;
      originalName: string;
    }>
  >([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [format, setFormat] = useState<ReportExportTask["format"]>("zip");
  const [includeSource, setIncludeSource] = useState(true);
  const [includeText, setIncludeText] = useState(true);
  const [includeEvidence, setIncludeEvidence] = useState(true);
  const [includeReview, setIncludeReview] = useState(false);
  const [entityTypes, setEntityTypes] = useState<string[]>([]);
  const [relationTypes, setRelationTypes] = useState<string[]>([]);
  const [reviewStatus, setReviewStatus] = useState("");
  const [confidenceMin, setConfidenceMin] = useState<number | null>(null);
  const [issuedAfter, setIssuedAfter] = useState("");
  const [issuedBefore, setIssuedBefore] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [tasks, setTasks] = useState<ReportExportTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [taskPage, setTaskPage] = useState(1);
  const [taskTotal, setTaskTotal] = useState(0);
  const selectedIdsRef = useRef<string[]>([]);

  const loadTasks = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const result = await reportGraphService.listReportExports({
          graphId: graphId || undefined,
          page,
          pageSize: 10,
        });
        setTasks(result.items);
        setTaskTotal(result.total);
        setTaskPage(result.page || page);
      } catch (loadError) {
        setError(extractRequestErrorMessage(loadError));
      } finally {
        setLoading(false);
      }
    },
    [graphId],
  );

  useEffect(() => {
    if (!open) return;
    selectedIdsRef.current = initialReportIds;
    setScope(initialReportIds.length ? "selected" : "graph");
    setVersionMode("current");
    setSelectedVersionIds([]);
    setTaskPage(1);
    setError("");
    void loadTasks(1);
  }, [initialReportIds, loadTasks, open]);

  useEffect(() => {
    if (!open) return;
    const reportIds = initialReportIds;
    const seeded = new Map(
      initialReports.filter((item) => reportIds.includes(item.id)).map((item) => [item.id, item]),
    );
    const missingIds = reportIds.filter((reportId) => !seeded.has(reportId));
    let cancelled = false;
    setVersionsLoading(missingIds.length > 0);
    const buildOptions = (selections: ReportExportSelection[]) =>
      selections.flatMap((selection) =>
        (selection.versions ?? []).map((version) => ({
          reportId: selection.id,
          reportTitle: selection.title || selection.id,
          versionId: version.id,
          versionNumber: version.version_number,
          isCurrent: version.is_current,
          originalName: version.original_name || "",
        })),
      );

    if (!missingIds.length) {
      setVersionOptions(buildOptions(Array.from(seeded.values())));
      setVersionsLoading(false);
      return;
    }
    void (async () => {
      const loaded: ReportExportSelection[] = [];
      for (let start = 0; start < missingIds.length; start += 10) {
        const batch = missingIds.slice(start, start + 10);
        const results = await Promise.allSettled(
          batch.map((reportId) => reportGraphService.getReport(reportId)),
        );
        results.forEach((result, index) => {
          if (result.status !== "fulfilled") return;
          loaded.push({
            id: batch[index],
            title: result.value.title,
            versions: result.value.versions,
          });
        });
        if (cancelled) return;
      }
      setVersionOptions(buildOptions([...Array.from(seeded.values()), ...loaded]));
      setVersionsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [initialReportIds, initialReports, open]);

  useEffect(() => {
    if (!open) return;
    const active = tasks.filter((task) => ["queued", "running"].includes(task.status));
    if (!active.length) return;
    const timer = window.setInterval(() => {
      void Promise.all(
        active.map((task) =>
          reportGraphService
            .getReportExport(task.id)
            .then((next) => ({ id: task.id, next }))
            .catch(() => null),
        ),
      ).then((updates) => {
        setTasks((current) =>
          current.map((item) => {
            const update = updates.find((entry) => entry?.id === item.id);
            return update ? update.next : item;
          }),
        );
      });
    }, 1200);
    return () => window.clearInterval(timer);
  }, [open, tasks]);

  async function startExport() {
    if (versionMode === "selected" && selectedVersionIds.length === 0) {
      setError(t("reportGraph.export.versionsRequired"));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const task = await reportGraphService.createReportExport({
        report_ids: scope === "selected" ? selectedIdsRef.current : [],
        graph_id: graphId,
        version_mode: versionMode,
        version_ids: versionMode === "selected" ? selectedVersionIds : [],
        format,
        include_source: includeSource,
        include_text: includeText,
        include_evidence: includeEvidence,
        include_review: includeReview,
        entity_types: entityTypes,
        relation_types: relationTypes,
        review_status: reviewStatus,
        confidence_min: confidenceMin,
        issued_after: issuedAfter,
        issued_before: issuedBefore,
      });
      setTasks((current) => [task, ...current.filter((item) => item.id !== task.id)]);
      setTaskTotal((current) => current + 1);
    } catch (submitError) {
      setError(extractRequestErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  async function retryTask(task: ReportExportTask) {
    try {
      const next = await reportGraphService.retryReportExport(task.id);
      setTasks((current) => current.map((item) => (item.id === next.id ? next : item)));
    } catch (retryError) {
      setError(extractRequestErrorMessage(retryError));
    }
  }

  async function cancelTask(task: ReportExportTask) {
    try {
      const next = await reportGraphService.cancelReportExport(task.id);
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
      title={t("reportGraph.export.title")}
      width="min(960px, 96vw)"
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        {error ? <Alert message={error} showIcon type="error" /> : null}
        {selectedIdsRef.current.length ? (
          <Radio.Group
            onChange={(event) => {
              const nextScope = event.target.value as "selected" | "graph";
              setScope(nextScope);
              if (nextScope === "graph" && versionMode === "selected") {
                setVersionMode("current");
                setSelectedVersionIds([]);
              }
            }}
            value={scope}
          >
            <Radio value="selected">
              {t("reportGraph.export.selectedReports", {
                count: selectedIdsRef.current.length,
              })}
            </Radio>
            <Radio value="graph">{t("reportGraph.export.allReports")}</Radio>
          </Radio.Group>
        ) : null}
        <Form layout="vertical">
          <Space wrap size={20}>
            <Form.Item label={t("reportGraph.export.versionMode")}>
              <Select
                onChange={(value) => setVersionMode(value)}
                options={[
                  {
                    label: t("reportGraph.export.currentVersion"),
                    value: "current",
                  },
                  {
                    disabled:
                      scope !== "selected" || versionsLoading || versionOptions.length === 0,
                    label: t("reportGraph.export.selectedVersion"),
                    value: "selected",
                  },
                  {
                    label: t("reportGraph.export.allVersions"),
                    value: "all",
                  },
                ]}
                style={{ width: 180 }}
                value={versionMode}
              />
            </Form.Item>
            <Form.Item label={t("reportGraph.export.format")}>
              <Select
                onChange={(value) => setFormat(value)}
                options={[
                  { label: "ZIP", value: "zip" },
                  { label: "JSON", value: "json" },
                  { label: "JSONL", value: "jsonl" },
                  { label: "XLSX", value: "xlsx" },
                  { label: "CSV ZIP", value: "csv_zip" },
                ]}
                style={{ width: 150 }}
                value={format}
              />
            </Form.Item>
            <Form.Item label={t("reportGraph.export.confidenceMin")}>
              <InputNumber
                max={1}
                min={0}
                onChange={setConfidenceMin}
                step={0.1}
                value={confidenceMin}
              />
            </Form.Item>
          </Space>
          {versionMode === "selected" ? (
            <Form.Item label={t("reportGraph.export.versions")}>
              <Select
                loading={versionsLoading}
                mode="multiple"
                onChange={(values) => setSelectedVersionIds(values.map(String))}
                options={versionOptions.map((item) => ({
                  label: `${item.reportTitle} · v${item.versionNumber}${
                    item.isCurrent ? ` · ${t("reportGraph.export.currentBadge")}` : ""
                  }${item.originalName ? ` · ${item.originalName}` : ""}`,
                  value: item.versionId,
                }))}
                placeholder={t("reportGraph.export.versionsPlaceholder")}
                style={{ width: "100%" }}
                value={selectedVersionIds}
              />
            </Form.Item>
          ) : null}
          <Form.Item label={t("reportGraph.export.contents")}>
            <Space wrap>
              <Checkbox
                checked={includeSource}
                onChange={(event) => setIncludeSource(event.target.checked)}
              >
                {t("reportGraph.export.includeSource")}
              </Checkbox>
              <Checkbox
                checked={includeText}
                onChange={(event) => setIncludeText(event.target.checked)}
              >
                {t("reportGraph.export.includeText")}
              </Checkbox>
              <Checkbox
                checked={includeEvidence}
                onChange={(event) => setIncludeEvidence(event.target.checked)}
              >
                {t("reportGraph.export.includeEvidence")}
              </Checkbox>
              <Checkbox
                checked={includeReview}
                onChange={(event) => setIncludeReview(event.target.checked)}
              >
                {t("reportGraph.export.includeReview")}
              </Checkbox>
            </Space>
          </Form.Item>
          <Space wrap size={12}>
            <Select
              mode="tags"
              onChange={setEntityTypes}
              placeholder={t("reportGraph.export.entityTypes")}
              style={{ minWidth: 220 }}
              value={entityTypes}
            />
            <Select
              mode="tags"
              onChange={setRelationTypes}
              placeholder={t("reportGraph.export.relationTypes")}
              style={{ minWidth: 220 }}
              value={relationTypes}
            />
            <Select
              allowClear
              onChange={(value) => setReviewStatus(String(value || ""))}
              options={["pending", "approved", "rejected"].map((value) => ({
                label: t(`reportGraph.status.${value}`, { defaultValue: value }),
                value,
              }))}
              placeholder={t("reportGraph.export.reviewStatus")}
              style={{ width: 160 }}
              value={reviewStatus || undefined}
            />
            <Input
              onChange={(event) => setIssuedAfter(event.target.value)}
              placeholder={t("reportGraph.export.issuedAfter")}
              type="datetime-local"
              value={issuedAfter}
            />
            <Input
              onChange={(event) => setIssuedBefore(event.target.value)}
              placeholder={t("reportGraph.export.issuedBefore")}
              type="datetime-local"
              value={issuedBefore}
            />
          </Space>
          <Button
            loading={submitting}
            onClick={() => void startExport()}
            style={{ marginTop: 16 }}
            type="primary"
          >
            {t("reportGraph.export.start")}
          </Button>
        </Form>
        <Table<ReportExportTask>
          columns={[
            {
              title: t("reportGraph.export.format"),
              dataIndex: "format",
              width: 90,
              render: (value: string) => <Tag>{value.toUpperCase()}</Tag>,
            },
            {
              title: t("reportGraph.export.status"),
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
                      {t(`reportGraph.export.statuses.${task.status}`, {
                        defaultValue: task.status,
                      })}
                    </Tag>
                    <Text type="secondary">
                      {task.exported_report_count}/{task.report_count}
                    </Text>
                  </Space>
                  <Progress percent={task.progress} size="small" />
                </Space>
              ),
            },
            {
              title: t("reportGraph.export.file"),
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
              key: "actions",
              width: 190,
              render: (_, task) => (
                <Space>
                  {task.status === "completed" ? (
                    <Button
                      icon={<DownloadOutlined />}
                      onClick={() =>
                        void reportGraphService.downloadReportExport(task.id, task.file_name)
                      }
                      size="small"
                      type="link"
                    >
                      {t("reportGraph.export.download")}
                    </Button>
                  ) : null}
                  {["queued", "running"].includes(task.status) ? (
                    <Button onClick={() => void cancelTask(task)} size="small" type="link">
                      {t("reportGraph.actions.cancel")}
                    </Button>
                  ) : null}
                  {["failed", "cancelled", "expired"].includes(task.status) ? (
                    <Button
                      icon={<ReloadOutlined />}
                      onClick={() => void retryTask(task)}
                      size="small"
                      type="link"
                    >
                      {t("reportGraph.actions.retry")}
                    </Button>
                  ) : null}
                </Space>
              ),
            },
          ]}
          dataSource={tasks}
          loading={loading}
          pagination={{
            current: taskPage,
            pageSize: 10,
            showSizeChanger: false,
            total: taskTotal,
            onChange: (page) => void loadTasks(page),
          }}
          rowKey="id"
          size="small"
        />
      </Space>
    </Modal>
  );
}
