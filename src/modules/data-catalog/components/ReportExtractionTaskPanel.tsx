/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ReloadOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Input,
  Progress,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { formatDateTimeYmdHms } from "@/framework/i18n/format";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDataTaskQueue,
  DataIngestionSpace,
  DataIngestionUnifiedTask,
} from "@/modules/data-ingestion/types/data-ingestion";
import { ReportWarningDetails } from "@/modules/report-graph/components/ReportWarningDetails";
import { warningTitleKey } from "@/modules/report-graph/components/warning-details";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";

const PAGE_SIZE = 20;
const BATCH_RETRY_CONCURRENCY = 2;

function taskMode(task: DataIngestionUnifiedTask) {
  if (task.execution_mode) {
    return task.execution_mode;
  }
  return task.model_name || task.rule_source === "user" ? "agent" : "no_agent";
}

function taskStatusColor(status: string) {
  if (status === "success" || status === "completed") return "green";
  if (status === "success_with_warnings") return "gold";
  if (status === "running" || status === "cancelling") return "processing";
  if (status === "failed" || status === "failure") return "red";
  if (status === "ocr_required") return "orange";
  if (status === "queued") return "blue";
  if (status === "cancelled") return "default";
  return "default";
}

export function ReportExtractionTaskPanel() {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const navigate = useNavigate();
  const [spaces, setSpaces] = useState<DataIngestionSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [items, setItems] = useState<DataIngestionUnifiedTask[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [queue, setQueue] = useState<DataIngestionDataTaskQueue | null>(null);
  const [detail, setDetail] = useState<DataIngestionUnifiedTask | null>(null);
  const [selectedTaskKeys, setSelectedTaskKeys] = useState<string[]>([]);
  const [batchRetrying, setBatchRetrying] = useState(false);
  const [retryingTaskKeys, setRetryingTaskKeys] = useState<string[]>([]);
  const [retrySubmittedKeys, setRetrySubmittedKeys] = useState<string[]>([]);
  const requestRef = useRef(false);
  const requestIdRef = useRef(0);
  const pageRef = useRef(1);
  const hasActiveTasks = items.some((item) =>
    ["queued", "running", "cancelling"].includes(item.status),
  );
  const retryableTasks = items.filter((item) => item.can_requeue);
  const retryInFlight =
    batchRetrying || retryingTaskKeys.length > 0 || retrySubmittedKeys.length > 0;

  useEffect(() => {
    const retryableKeys = new Set(
      items.filter((task) => task.can_requeue).map((task) => task.task_key),
    );
    setSelectedTaskKeys((current) => current.filter((key) => retryableKeys.has(key)));
  }, [items]);

  useEffect(() => {
    const refreshedKeys = new Set(
      items
        .filter(
          (task) =>
            ["queued", "running", "success", "success_with_warnings"].includes(task.status) ||
            !task.can_requeue,
        )
        .map((task) => task.task_key),
    );
    setRetrySubmittedKeys((current) => current.filter((key) => !refreshedKeys.has(key)));
  }, [items]);

  useEffect(() => {
    void dataIngestionService
      .listDataSpaces()
      .then((nextSpaces) => {
        setSpaces(nextSpaces);
        setSpaceId((current) => {
          if (current && nextSpaces.some((space) => space.id === current)) return current;
          return (
            window.localStorage.getItem("data-ingestion.active-space") ||
            nextSpaces.find((space) => space.is_default)?.id ||
            nextSpaces[0]?.id ||
            ""
          );
        });
      })
      .catch((error) => {
        message.error(extractRequestErrorMessage(error));
      });
  }, [message]);

  const load = useCallback(
    async (silent = false, nextPage = pageRef.current) => {
      if (!spaceId || (silent && requestRef.current)) return;
      const requestId = ++requestIdRef.current;
      requestRef.current = true;
      if (!silent) setLoading(true);
      try {
        const result = await dataIngestionService.listDataAssetTasksForSpace(spaceId, {
          taskType: "report_extraction",
          status: status || undefined,
          q: query || undefined,
          page: nextPage,
          pageSize: PAGE_SIZE,
        });
        if (requestId !== requestIdRef.current) {
          return;
        }
        setItems(result.items);
        setTotal(result.total);
        setPage(result.page);
        pageRef.current = result.page;
        setQueue(result.queue);
        setDetail((current) =>
          current
            ? (result.items.find((item) => item.task_key === current.task_key) ?? current)
            : null,
        );
      } catch (error) {
        if (!silent && requestId === requestIdRef.current) {
          message.error(extractRequestErrorMessage(error));
        }
      } finally {
        if (requestId === requestIdRef.current) {
          requestRef.current = false;
          if (!silent) setLoading(false);
        }
      }
    },
    [message, query, spaceId, status],
  );

  useEffect(() => {
    pageRef.current = 1;
    setPage(1);
    void load(false, 1);
  }, [load]);

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) {
        void load(true);
      }
    };
    const timer = window.setInterval(refresh, hasActiveTasks || retryInFlight ? 2_000 : 15_000);
    const refreshWhenVisible = () => {
      if (!document.hidden) {
        refresh();
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [hasActiveTasks, load, retryInFlight]);

  async function cancelTask(task: DataIngestionUnifiedTask) {
    try {
      await dataIngestionService.cancelReportExtractionTaskForSpace(
        spaceId,
        task.asset_id,
        task.id,
      );
      message.success(t("dataCatalog.taskManagement.reportExtraction.cancelled"));
      await load(false);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function retryTask(task: DataIngestionUnifiedTask) {
    await dataIngestionService.retryReportExtractionTaskForSpace(spaceId, task.asset_id, task.id);
  }

  async function requeueTask(task: DataIngestionUnifiedTask) {
    setRetryingTaskKeys((current) =>
      current.includes(task.task_key) ? current : [...current, task.task_key],
    );
    try {
      await retryTask(task);
      message.success(t("dataIngestion.assets.taskRetried"));
      setRetrySubmittedKeys((current) =>
        current.includes(task.task_key) ? current : [...current, task.task_key],
      );
      await load(false);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setRetryingTaskKeys((current) => current.filter((key) => key !== task.task_key));
    }
  }

  async function openSource(task: DataIngestionUnifiedTask) {
    if (!task.report_id) {
      message.warning(t("dataIngestion.assets.sourceUnavailable"));
      return;
    }
    const popup = window.open("", "_blank");
    reportGraphService.setActiveSpace(spaceId);
    reportGraphService.setActiveGraph(task.asset_id);
    try {
      const blob = await reportGraphService.getReportSourceBlob(task.report_id);
      const objectUrl = URL.createObjectURL(blob);
      if (popup) {
        popup.location.href = objectUrl;
      } else {
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = task.filename || "report-source";
        link.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error) {
      popup?.close();
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function retrySelectedTasks() {
    const selected = retryableTasks.filter((task) => selectedTaskKeys.includes(task.task_key));
    if (!selected.length || batchRetrying) {
      return;
    }
    setBatchRetrying(true);
    setRetryingTaskKeys(selected.map((task) => task.task_key));
    const queueToRetry = [...selected];
    let succeeded = 0;
    let failed = 0;
    const workers = Array.from(
      { length: Math.min(BATCH_RETRY_CONCURRENCY, queueToRetry.length) },
      async () => {
        for (;;) {
          const task = queueToRetry.shift();
          if (!task) {
            return;
          }
          try {
            await retryTask(task);
            succeeded += 1;
            setRetrySubmittedKeys((current) =>
              current.includes(task.task_key) ? current : [...current, task.task_key],
            );
          } catch {
            failed += 1;
          }
          setRetryingTaskKeys((current) => current.filter((key) => key !== task.task_key));
          void load(true);
        }
      },
    );
    await Promise.all(workers);
    setBatchRetrying(false);
    setRetryingTaskKeys([]);
    setSelectedTaskKeys([]);
    await load(false);
    if (succeeded) {
      message.success(
        t("dataIngestion.assets.retrySelectedSuccess", {
          count: succeeded,
        }),
      );
    }
    if (failed) {
      message.warning(
        t("dataIngestion.assets.retrySelectedPartial", {
          count: failed,
        }),
      );
    }
  }

  function openResult(task: DataIngestionUnifiedTask, tab = "reports") {
    reportGraphService.setActiveSpace(spaceId);
    reportGraphService.setActiveGraph(task.asset_id);
    void navigate(`/report-graph?tab=${encodeURIComponent(tab)}`);
  }

  const columns: ColumnsType<DataIngestionUnifiedTask> = [
    {
      title: t("dataIngestion.assets.taskFile"),
      key: "file",
      render: (_, item) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{item.filename}</Typography.Text>
          <Typography.Text code>{item.id}</Typography.Text>
        </Space>
      ),
    },
    {
      title: t("dataIngestion.reportExtractionModes.title"),
      key: "mode",
      width: 150,
      render: (_, item) => (
        <Tag color={taskMode(item) === "agent" ? "blue" : "green"}>
          {t(
            taskMode(item) === "agent"
              ? "dataIngestion.reportExtractionModes.agent.title"
              : "dataIngestion.reportExtractionModes.noAgent.title",
          )}
        </Tag>
      ),
    },
    {
      title: t("dataIngestion.assets.taskTarget"),
      dataIndex: "asset_name",
      key: "target",
    },
    {
      title: t("dataIngestion.assets.taskStatus"),
      key: "status",
      width: 190,
      render: (_, item) => {
        return (
          <Space direction="vertical" size={0}>
            <Tag color={taskStatusColor(item.status)}>
              {t(`reportGraph.status.${item.status}`, { defaultValue: item.status })}
            </Tag>
            <Typography.Text type="secondary">{item.current_stage || "-"}</Typography.Text>
            <Progress percent={item.progress} showInfo={false} size="small" />
            {retrySubmittedKeys.includes(item.task_key) ? (
              <Typography.Text type="secondary">
                {t("dataIngestion.assets.retrySubmittedHint")}
              </Typography.Text>
            ) : null}
            {item.warnings?.length ? (
              <>
                <Typography.Text
                  type={item.warnings[0].severity === "info" ? "secondary" : "warning"}
                >
                  {t(warningTitleKey(item.warnings[0].code))}
                </Typography.Text>
                <Button onClick={() => setDetail(item)} size="small" type="link">
                  {t("reportGraph.warnings.openDetails", {
                    count: item.warnings.length,
                  })}
                </Button>
              </>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: t("dataIngestion.assets.taskRule"),
      key: "rule",
      ellipsis: true,
      render: (_, item) =>
        [item.rule_source, item.rule_version, item.model_name].filter(Boolean).join(" · ") || "-",
    },
    {
      title: t("dataIngestion.assets.taskCreatedAt"),
      dataIndex: "created_at",
      key: "created",
      width: 170,
      render: (value: string | null) => formatDateTimeYmdHms(value),
    },
    {
      title: t("dataIngestion.assets.taskActions"),
      key: "actions",
      width: 260,
      render: (_, item) => (
        <Space wrap size={4}>
          <Button onClick={() => setDetail(item)} size="small" type="link">
            {t("dataIngestion.runs.detail")}
          </Button>
          {item.can_cancel ? (
            <Button onClick={() => void cancelTask(item)} size="small" type="link">
              {t("dataIngestion.assets.cancelTask")}
            </Button>
          ) : null}
          {item.can_requeue ? (
            <Button
              loading={retryingTaskKeys.includes(item.task_key)}
              onClick={() => void requeueTask(item)}
              size="small"
              type="link"
            >
              {t("dataIngestion.assets.retryFailedTask")}
            </Button>
          ) : null}
          {item.report_id ? (
            <Button onClick={() => void openSource(item)} size="small" type="link">
              {t("dataIngestion.assets.viewSource")}
            </Button>
          ) : null}
          {item.asset_id ? (
            <Button onClick={() => openResult(item)} size="small" type="link">
              {t("dataCatalog.taskManagement.reportExtraction.openResult")}
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Card
      extra={
        <Space wrap>
          <Select
            onChange={(value) => {
              setSpaceId(value);
              setPage(1);
            }}
            options={spaces.map((space) => ({ label: space.name, value: space.id }))}
            placeholder={t("dataIngestion.spaces.current")}
            style={{ minWidth: 180 }}
            value={spaceId || undefined}
          />
          <Select
            allowClear
            onChange={(value) => setStatus(value ?? "")}
            options={[
              "queued",
              "running",
              "cancelling",
              "success",
              "success_with_warnings",
              "failed",
              "ocr_required",
              "cancelled",
            ].map((value) => ({
              label: t(`reportGraph.status.${value}`, { defaultValue: value }),
              value,
            }))}
            placeholder={t("dataIngestion.runs.status")}
            style={{ minWidth: 150 }}
            value={status || undefined}
          />
          <Input.Search
            allowClear
            onSearch={(value) => {
              setQuery(value.trim());
              setPage(1);
            }}
            placeholder={t("dataIngestion.runs.fileName")}
          />
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>
            {t("dataIngestion.actions.refresh")}
          </Button>
        </Space>
      }
      title={t("dataCatalog.taskManagement.reportExtraction.title")}
    >
      <Space direction="vertical" size={12} style={{ width: "100%" }}>
        {queue ? (
          <Alert
            message={t("dataCatalog.taskManagement.reportExtraction.queue", {
              workers: queue.report_extraction_workers,
              files: queue.max_report_batch_files,
            })}
            showIcon
            type="info"
          />
        ) : null}
        {retryInFlight ? (
          <Alert
            message={t("dataIngestion.assets.retryInFlight", {
              count: new Set([...retryingTaskKeys, ...retrySubmittedKeys]).size,
            })}
            showIcon
            type="info"
          />
        ) : null}
        {retryableTasks.length ? (
          <Space wrap>
            <Button
              disabled={!selectedTaskKeys.length}
              loading={batchRetrying}
              onClick={() => void retrySelectedTasks()}
              type="primary"
            >
              {t("dataIngestion.assets.retrySelectedTasks", {
                count: selectedTaskKeys.length,
              })}
            </Button>
            <Typography.Text type="secondary">
              {t("dataIngestion.assets.retrySelectedHint")}
            </Typography.Text>
          </Space>
        ) : null}
        <Table
          columns={columns}
          dataSource={items}
          loading={loading}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total,
            onChange: (nextPage) => void load(false, nextPage),
            showSizeChanger: false,
          }}
          rowSelection={{
            getCheckboxProps: (record) => ({
              disabled: !record.can_requeue || batchRetrying,
            }),
            onChange: (keys) => setSelectedTaskKeys(keys.map(String)),
            selectedRowKeys: selectedTaskKeys,
          }}
          rowKey="task_key"
          scroll={{ x: 1300 }}
          size="small"
        />
      </Space>
      <Drawer
        destroyOnHidden
        open={detail !== null}
        title={t("dataCatalog.taskManagement.reportExtraction.detailTitle")}
        width={620}
        onClose={() => setDetail(null)}
      >
        {detail ? (
          <Space direction="vertical" size={14} style={{ width: "100%" }}>
            <ReportWarningDetails
              onOpenReport={() => openResult(detail)}
              onOpenRules={() => openResult(detail, "rules")}
              onOpenEvaluation={() => openResult(detail, "sync")}
              onReview={() => openResult(detail, "review")}
              onRetry={detail.can_requeue ? () => void requeueTask(detail) : undefined}
              pendingReviewCount={Number(detail.counts.review_items ?? 0)}
              warnings={detail.warnings ?? []}
            />
            {detail.report_id ? (
              <Button onClick={() => void openSource(detail)}>
                {t("dataIngestion.assets.viewSource")}
              </Button>
            ) : null}
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Run ID">{detail.id}</Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.assets.taskFile")}>
                {detail.filename}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.assets.taskTarget")}>
                {detail.asset_name || detail.asset_id}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.reportExtractionModes.title")}>
                {t(
                  taskMode(detail) === "agent"
                    ? "dataIngestion.reportExtractionModes.agent.title"
                    : "dataIngestion.reportExtractionModes.noAgent.title",
                )}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.assets.taskRule")}>
                {[detail.rule_source, detail.rule_version, detail.model_name]
                  .filter(Boolean)
                  .join(" · ") || "-"}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.assets.taskStatus")}>
                {t(`reportGraph.status.${detail.status}`, {
                  defaultValue: detail.status,
                })}{" "}
                · {detail.current_stage || "-"}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.createdAt")}>
                {formatDateTimeYmdHms(detail.created_at)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.startedAt")}>
                {formatDateTimeYmdHms(detail.started_at)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.finishedAt")}>
                {formatDateTimeYmdHms(detail.finished_at)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.assets.taskCounts")}>
                {Object.entries(detail.counts)
                  .map(([key, value]) => `${key}: ${value}`)
                  .join(" · ") || "-"}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.assets.taskOwner")}>
                {detail.owner_subject || "-"}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.assets.taskError")}>
                {detail.error_message || "-"}
              </Descriptions.Item>
            </Descriptions>
            <Alert
              message={t("dataCatalog.taskManagement.reportExtraction.restartHint")}
              showIcon
              type="warning"
            />
          </Space>
        ) : null}
      </Drawer>
    </Card>
  );
}
