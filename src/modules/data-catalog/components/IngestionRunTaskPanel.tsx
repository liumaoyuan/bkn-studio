/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import { DeleteOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Descriptions,
  Drawer,
  Popconfirm,
  Select,
  Space,
  Alert,
  Table,
  Tag,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { formatDateTimeYmdHms } from "@/framework/i18n/format";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionPipelineExecution,
  DataIngestionRun,
  DataIngestionRunListItem,
  DataIngestionScanRun,
  DataIngestionSpace,
} from "@/modules/data-ingestion/types/data-ingestion";

type IngestionTaskRow = DataIngestionRunListItem & {
  dataset_name: string;
  space_id: string;
  space_name: string;
};

type ScanTaskRow = DataIngestionScanRun & {
  space_id: string;
  space_name: string;
};

const ACTIVE_RUN_STATUSES = new Set(["queued", "running"]);
const TASK_PAGE_SIZE = 200;
const SPACE_LOAD_CONCURRENCY = 2;
const CLIENT_TABLE_PAGINATION = {
  pageSize: 10,
  showSizeChanger: false,
  hideOnSinglePage: true,
};

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, () => worker()),
  );
  return results;
}

function statusColor(status: string) {
  if (status === "success" || status === "completed") return "green";
  if (status === "success_with_warnings" || status === "warning") return "gold";
  if (status === "failed" || status === "failure") return "red";
  if (status === "running") return "blue";
  if (status === "queued" || status === "pending") return "gold";
  if (status === "cancelled") return "default";
  return "default";
}

export function IngestionRunTaskPanel() {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [rows, setRows] = useState<IngestionTaskRow[]>([]);
  const [pipelineExecutions, setPipelineExecutions] = useState<DataIngestionPipelineExecution[]>(
    [],
  );
  const [scanRuns, setScanRuns] = useState<ScanTaskRow[]>([]);
  const [spaces, setSpaces] = useState<DataIngestionSpace[]>([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<DataIngestionRun | null>(null);
  const [pipelineDetail, setPipelineDetail] = useState<DataIngestionPipelineExecution | null>(null);
  const [scanDetail, setScanDetail] = useState<ScanTaskRow | null>(null);
  const loadInFlightRef = useRef(false);
  const loadRequestIdRef = useRef(0);
  const detailInFlightRef = useRef(false);
  const detailRequestIdRef = useRef(0);
  const scanDetailRequestIdRef = useRef(0);

  const load = useCallback(
    async (silent = false) => {
      if (silent && loadInFlightRef.current) {
        return;
      }
      const requestId = ++loadRequestIdRef.current;
      loadInFlightRef.current = true;
      if (!silent) {
        setLoading(true);
      }
      try {
        const nextSpaces = await dataIngestionService.listDataSpaces();
        setSpaces(nextSpaces);
        const perSpace = await mapWithConcurrency(
          nextSpaces,
          SPACE_LOAD_CONCURRENCY,
          async (space) => {
            const [recentRunPage, datasetPage, recentExecutionPage, scans] = await Promise.all([
              dataIngestionService.listRunsForSpacePage(space.id, {
                page: 1,
                pageSize: TASK_PAGE_SIZE,
                status: status || undefined,
              }),
              dataIngestionService.listDatasetsForSpacePage(space.id, 1, TASK_PAGE_SIZE),
              dataIngestionService.listPipelineExecutionsForSpacePage(space.id, 1, TASK_PAGE_SIZE),
              dataIngestionService.listScanRunsForSpace(space.id, {
                limit: 100,
              }),
            ]);
            let runs = recentRunPage.items;
            let executions = recentExecutionPage.items;
            if (!status && runs.length >= TASK_PAGE_SIZE) {
              const activeRuns = await Promise.all(
                ["queued", "running"].map((activeStatus) =>
                  dataIngestionService
                    .listRunsForSpacePage(space.id, {
                      page: 1,
                      pageSize: TASK_PAGE_SIZE,
                      status: activeStatus,
                    })
                    .then((result) => result.items),
                ),
              );
              runs = [
                ...new Map([...runs, ...activeRuns.flat()].map((run) => [run.id, run])).values(),
              ];
            }
            if (executions.length >= TASK_PAGE_SIZE) {
              const activeExecutions = await Promise.all(
                ["queued", "running"].map((activeStatus) =>
                  dataIngestionService
                    .listPipelineExecutionsForSpacePage(space.id, 1, TASK_PAGE_SIZE, activeStatus)
                    .then((result) => result.items),
                ),
              );
              executions = [
                ...new Map(
                  [...executions, ...activeExecutions.flat()].map((execution) => [
                    execution.id,
                    execution,
                  ]),
                ).values(),
              ];
            }
            const datasetNames = new Map(
              datasetPage.items.map((dataset) => [dataset.id, dataset.name]),
            );
            return {
              executions,
              scans: scans.map((scan) => ({
                ...scan,
                space_id: space.id,
                space_name: space.name,
              })),
              runs: runs.map((run) => ({
                ...run,
                dataset_name: datasetNames.get(run.dataset_id) || run.dataset_id,
                space_id: space.id,
                space_name: space.name,
              })),
            };
          },
        );
        if (requestId !== loadRequestIdRef.current) {
          return;
        }
        const freshRows = perSpace
          .flatMap((item) => item.runs)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        setRows((current) => {
          if (!silent) {
            return freshRows;
          }
          const freshIds = new Set(freshRows.map((row) => row.id));
          return [
            ...current.filter(
              (row) => !freshIds.has(row.id) && !ACTIVE_RUN_STATUSES.has(row.status),
            ),
            ...freshRows,
          ].sort((a, b) => b.created_at.localeCompare(a.created_at));
        });
        const nextExecutions = perSpace.flatMap((item) => item.executions);
        setScanRuns(
          perSpace
            .flatMap((item) => item.scans)
            .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        );
        setPipelineExecutions((current) => {
          if (!silent) {
            return nextExecutions;
          }
          const freshIds = new Set(nextExecutions.map((execution) => execution.id));
          return [
            ...current.filter(
              (execution) =>
                !freshIds.has(execution.id) && !ACTIVE_RUN_STATUSES.has(execution.status),
            ),
            ...nextExecutions,
          ].sort((a, b) => b.created_at.localeCompare(a.created_at));
        });
        setPipelineDetail((current) =>
          current
            ? (nextExecutions.find((execution) => execution.id === current.id) ?? current)
            : null,
        );
      } catch (error) {
        if (!silent && requestId === loadRequestIdRef.current) {
          message.error(extractRequestErrorMessage(error));
        }
      } finally {
        if (requestId === loadRequestIdRef.current) {
          loadInFlightRef.current = false;
        }
        if (!silent && requestId === loadRequestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [message, status],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const hasActiveTasks = useMemo(
    () =>
      rows.some((row) => ACTIVE_RUN_STATUSES.has(row.status)) ||
      pipelineExecutions.some((execution) => ACTIVE_RUN_STATUSES.has(execution.status)),
    [pipelineExecutions, rows],
  );

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) {
        void load(true);
      }
    };
    const timer = window.setInterval(refresh, hasActiveTasks ? 2_000 : 15_000);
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
  }, [hasActiveTasks, load]);

  const detailSpaceId = useMemo(
    () => rows.find((row) => row.id === detail?.id)?.space_id ?? "",
    [detail?.id, rows],
  );

  useEffect(() => {
    const detailRunId = detail?.id;
    const detailStatus = detail?.status;
    if (!detailRunId || !detailStatus || !detailSpaceId || !ACTIVE_RUN_STATUSES.has(detailStatus)) {
      return;
    }
    let cancelled = false;
    const timer = window.setInterval(() => {
      if (detailInFlightRef.current) {
        return;
      }
      detailInFlightRef.current = true;
      void dataIngestionService
        .getRunForSpace(detailSpaceId, detailRunId)
        .then((next) => {
          if (!cancelled) {
            setDetail(next);
          }
        })
        .catch(() => {
          // The task list refresh will surface a persistent failure once.
        })
        .finally(() => {
          detailInFlightRef.current = false;
        });
    }, 2_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [detail?.id, detail?.status, detailSpaceId]);

  const openDetail = useCallback(
    async (row: IngestionTaskRow) => {
      const requestId = ++detailRequestIdRef.current;
      try {
        const next = await dataIngestionService.getRunForSpace(row.space_id, row.id);
        if (requestId === detailRequestIdRef.current) {
          setDetail(next);
        }
      } catch (error) {
        if (requestId === detailRequestIdRef.current) {
          message.error(extractRequestErrorMessage(error));
        }
      }
    },
    [message],
  );

  const openScanDetail = useCallback(
    async (row: ScanTaskRow) => {
      const requestId = ++scanDetailRequestIdRef.current;
      try {
        const next = await dataIngestionService.getScanRunForSpace(row.space_id, row.id);
        if (requestId === scanDetailRequestIdRef.current) {
          setScanDetail({
            ...next,
            space_id: row.space_id,
            space_name: row.space_name,
          });
        }
      } catch (error) {
        if (requestId === scanDetailRequestIdRef.current) {
          message.error(extractRequestErrorMessage(error));
        }
      }
    },
    [message],
  );

  const removeRun = useCallback(
    async (row: IngestionTaskRow) => {
      try {
        await dataIngestionService.deleteRunForSpace(row.space_id, row.id);
        message.success(t("dataIngestion.runs.deleted"));
        await load();
      } catch (error) {
        message.error(extractRequestErrorMessage(error));
      }
    },
    [load, message, t],
  );

  const removePipelineExecution = useCallback(
    async (execution: DataIngestionPipelineExecution) => {
      try {
        await dataIngestionService.deletePipelineExecutionForSpace(
          execution.space_id,
          execution.id,
        );
        message.success(t("dataIngestion.pipelines.executionDeleted"));
        await load();
      } catch (error) {
        message.error(extractRequestErrorMessage(error));
      }
    },
    [load, message, t],
  );

  const columns = useMemo(
    () => [
      {
        key: "file",
        title: t("dataIngestion.runs.fileName"),
        render: (_: unknown, row: IngestionTaskRow) => (
          <Space direction="vertical" size={0}>
            <strong>{row.original_name}</strong>
            <code>{row.id}</code>
          </Space>
        ),
      },
      {
        dataIndex: "space_name",
        key: "space",
        title: t("dataIngestion.spaces.current"),
      },
      {
        dataIndex: "dataset_name",
        key: "dataset",
        title: t("dataIngestion.runs.dataset"),
      },
      {
        dataIndex: "status",
        key: "status",
        render: (value: string) => (
          <Tag color={statusColor(value)}>
            {t(`dataIngestion.status.${value}`, { defaultValue: value })}
          </Tag>
        ),
        title: t("dataIngestion.runs.status"),
      },
      {
        dataIndex: "inserted_count",
        key: "inserted",
        title: t("dataIngestion.runs.inserted"),
      },
      {
        dataIndex: "updated_count",
        key: "updated",
        title: t("dataIngestion.runs.updated"),
      },
      {
        dataIndex: "created_at",
        key: "created",
        render: (value: string) => formatDateTimeYmdHms(value),
        title: t("dataIngestion.runs.createdAt"),
      },
      {
        key: "actions",
        render: (_: unknown, row: IngestionTaskRow) => (
          <Space>
            <Button onClick={() => void openDetail(row)} type="link">
              {t("dataIngestion.runs.detail")}
            </Button>
            {ACTIVE_RUN_STATUSES.has(row.status) ? (
              <Tooltip title={t("dataIngestion.runs.activeDeleteBlocked")}>
                <Button danger disabled icon={<DeleteOutlined />} type="link">
                  {t("dataIngestion.actions.delete")}
                </Button>
              </Tooltip>
            ) : (
              <Popconfirm
                onConfirm={() => void removeRun(row)}
                title={t("dataIngestion.actions.delete")}
              >
                <Button danger icon={<DeleteOutlined />} type="link">
                  {t("dataIngestion.actions.delete")}
                </Button>
              </Popconfirm>
            )}
          </Space>
        ),
        title: t("dataIngestion.agent.actions"),
      },
    ],
    [openDetail, removeRun, t],
  );

  const pipelineColumns = useMemo(
    () => [
      {
        key: "pipeline",
        title: t("dataIngestion.pipelines.executionPipeline"),
        render: (_: unknown, row: DataIngestionPipelineExecution) => (
          <Space direction="vertical" size={0}>
            <strong>{row.pipeline_name}</strong>
            <code>{row.pipeline_code}</code>
          </Space>
        ),
      },
      {
        key: "space",
        title: t("dataIngestion.spaces.current"),
        render: (_: unknown, row: DataIngestionPipelineExecution) =>
          spaces.find((space) => space.id === row.space_id)?.name || row.space_id,
      },
      {
        dataIndex: "status",
        key: "status",
        title: t("dataIngestion.runs.status"),
        render: (value: string) => (
          <Tag color={statusColor(value)}>
            {t(`dataIngestion.status.${value}`, { defaultValue: value })}
          </Tag>
        ),
      },
      {
        key: "steps",
        title: t("dataIngestion.pipelines.executionSteps"),
        render: (_: unknown, row: DataIngestionPipelineExecution) => row.results.length,
      },
      {
        dataIndex: "created_at",
        key: "created",
        title: t("dataIngestion.runs.createdAt"),
        render: (value: string) => formatDateTimeYmdHms(value),
      },
      {
        key: "actions",
        title: t("dataIngestion.agent.actions"),
        render: (_: unknown, row: DataIngestionPipelineExecution) => (
          <Space>
            <Button onClick={() => setPipelineDetail(row)} type="link">
              {t("dataIngestion.runs.detail")}
            </Button>
            {ACTIVE_RUN_STATUSES.has(row.status) ? (
              <Tooltip title={t("dataIngestion.runs.activeDeleteBlocked")}>
                <Button danger disabled icon={<DeleteOutlined />} type="link">
                  {t("dataIngestion.actions.delete")}
                </Button>
              </Tooltip>
            ) : (
              <Popconfirm
                onConfirm={() => void removePipelineExecution(row)}
                title={t("dataIngestion.actions.delete")}
              >
                <Button danger icon={<DeleteOutlined />} type="link">
                  {t("dataIngestion.actions.delete")}
                </Button>
              </Popconfirm>
            )}
          </Space>
        ),
      },
    ],
    [removePipelineExecution, spaces, t],
  );

  const scanColumns = useMemo<ColumnsType<ScanTaskRow>>(
    () => [
      {
        dataIndex: "space_name",
        key: "space",
        title: t("dataIngestion.runs.space"),
      },
      {
        dataIndex: "scope",
        ellipsis: true,
        key: "scope",
        title: t("dataIngestion.scanRuns.scope"),
      },
      {
        dataIndex: "status",
        key: "status",
        title: t("dataIngestion.scanRuns.status"),
        render: (value: string) => (
          <Tag color={statusColor(value)}>
            {t(`dataIngestion.status.${value}`, { defaultValue: value })}
          </Tag>
        ),
      },
      {
        key: "counts",
        title: t("dataIngestion.scanRuns.counts"),
        render: (_: unknown, row) => (
          <Space size={[4, 4]} wrap>
            <Tag>{t("dataIngestion.scanRuns.added", { count: row.added_count })}</Tag>
            <Tag>{t("dataIngestion.scanRuns.modified", { count: row.modified_count })}</Tag>
            <Tag>{t("dataIngestion.scanRuns.deleted", { count: row.deleted_count })}</Tag>
            <Tag>{t("dataIngestion.scanRuns.skipped", { count: row.skipped_count })}</Tag>
            <Tag color={row.failed_count ? "red" : undefined}>
              {t("dataIngestion.scanRuns.failed", { count: row.failed_count })}
            </Tag>
            {row.remaining_count ? (
              <Tag color="orange">
                {t("dataIngestion.scanRuns.remaining", { count: row.remaining_count })}
              </Tag>
            ) : null}
          </Space>
        ),
      },
      {
        dataIndex: "created_at",
        key: "created",
        title: t("dataIngestion.runs.createdAt"),
        render: (value: string) => formatDateTimeYmdHms(value),
      },
      {
        key: "actions",
        title: t("dataIngestion.agent.actions"),
        render: (_: unknown, row) => (
          <Button onClick={() => void openScanDetail(row)} type="link">
            {t("dataIngestion.runs.detail")}
          </Button>
        ),
      },
    ],
    [openScanDetail, t],
  );

  return (
    <>
      <Card
        extra={
          <Space>
            <Select
              allowClear
              onChange={setStatus}
              options={["queued", "running", "success", "failed"].map((value) => ({
                label: t(`dataIngestion.status.${value}`),
                value,
              }))}
              placeholder={t("dataIngestion.runs.statusFilter")}
              style={{ width: 160 }}
              value={status || undefined}
            />
            <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
              {t("dataIngestion.actions.refresh")}
            </Button>
            {hasActiveTasks ? (
              <Tag color="processing">{t("dataIngestion.runs.autoRefreshing")}</Tag>
            ) : null}
          </Space>
        }
        title={t("dataCatalog.taskManagement.ingestionRunsTitle", {
          spaces: spaces.length,
        })}
      >
        <Alert
          message={t("dataCatalog.taskManagement.ingestionBoundedHint", {
            count: TASK_PAGE_SIZE,
          })}
          showIcon
          style={{ marginBottom: 12 }}
          type="info"
        />
        <Table
          columns={columns}
          dataSource={rows}
          loading={loading}
          locale={{ emptyText: t("dataIngestion.runs.empty") }}
          pagination={{ pageSize: 20 }}
          rowKey={(row) => `${row.space_id}:${row.id}`}
          scroll={{ x: 1000 }}
        />
      </Card>
      <Card
        style={{ marginTop: 16 }}
        title={t("dataCatalog.taskManagement.pipelineExecutionsTitle")}
      >
        <Table
          columns={pipelineColumns}
          dataSource={pipelineExecutions}
          loading={loading}
          locale={{ emptyText: t("dataIngestion.pipelines.executionEmpty") }}
          pagination={{ pageSize: 20 }}
          rowKey="id"
          scroll={{ x: 900 }}
        />
      </Card>
      <Card style={{ marginTop: 16 }} title={t("dataIngestion.scanRuns.title")}>
        <Table
          columns={scanColumns}
          dataSource={scanRuns}
          loading={loading}
          locale={{ emptyText: t("dataIngestion.scanRuns.empty") }}
          pagination={{ pageSize: 20 }}
          rowKey={(row) => `${row.space_id}:${row.id}`}
          scroll={{ x: 1000 }}
        />
      </Card>
      <Drawer
        onClose={() => setDetail(null)}
        open={Boolean(detail)}
        title={detail?.original_name}
        width="min(900px, 94vw)"
      >
        {detail ? (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label="Run ID">{detail.id}</Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.status")}>
                <Tag color={statusColor(detail.status)}>
                  {t(`dataIngestion.status.${detail.status}`, {
                    defaultValue: detail.status,
                  })}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.inserted")}>
                {detail.inserted_count}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.updated")}>
                {detail.updated_count}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.duplicates")}>
                {detail.duplicate_count}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.size")}>
                {detail.file_size}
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
            </Descriptions>
            <Table
              columns={[
                { dataIndex: "sequence", key: "sequence", title: "#", width: 60 },
                { dataIndex: "name", key: "name", title: t("dataIngestion.pipelines.stepName") },
                {
                  dataIndex: "status",
                  key: "status",
                  render: (value: string) => (
                    <Tag color={statusColor(value)}>
                      {t(`dataIngestion.status.${value}`, {
                        defaultValue: value,
                      })}
                    </Tag>
                  ),
                  title: t("dataIngestion.runs.status"),
                },
                {
                  dataIndex: "input_count",
                  key: "input",
                  title: t("dataIngestion.pipelines.stepInput"),
                },
                {
                  dataIndex: "output_count",
                  key: "output",
                  title: t("dataIngestion.pipelines.stepOutput"),
                },
                {
                  dataIndex: "duration_ms",
                  key: "duration",
                  title: "ms",
                },
              ]}
              dataSource={detail.stages}
              pagination={CLIENT_TABLE_PAGINATION}
              rowKey="id"
              size="small"
            />
          </Space>
        ) : null}
      </Drawer>
      <Drawer
        onClose={() => setScanDetail(null)}
        open={Boolean(scanDetail)}
        title={t("dataIngestion.scanRuns.detailTitle")}
        width="min(1100px, 94vw)"
      >
        {scanDetail ? (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label={t("dataIngestion.runs.space")}>
                {scanDetail.space_name}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.scanRuns.scope")}>
                {scanDetail.scope}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.scanRuns.status")}>
                <Tag color={statusColor(scanDetail.status)}>
                  {t(`dataIngestion.status.${scanDetail.status}`, {
                    defaultValue: scanDetail.status,
                  })}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.scanRuns.remaining")}>
                {scanDetail.remaining_count}
              </Descriptions.Item>
            </Descriptions>
            {scanDetail.error_message ? (
              <Card title={t("dataIngestion.runs.error")}>
                <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>{scanDetail.error_message}</pre>
              </Card>
            ) : null}
            <Table
              columns={[
                {
                  dataIndex: "item_name",
                  key: "item",
                  title: t("dataIngestion.scanRuns.item"),
                },
                {
                  dataIndex: "change_type",
                  key: "change",
                  title: t("dataIngestion.scanRuns.change"),
                  render: (value: string) => <Tag>{value}</Tag>,
                },
                {
                  dataIndex: "status",
                  key: "status",
                  title: t("dataIngestion.scanRuns.status"),
                  render: (value: string) => <Tag>{value}</Tag>,
                },
                {
                  dataIndex: "message",
                  key: "message",
                  title: t("dataIngestion.scanRuns.message"),
                },
                {
                  key: "run",
                  title: t("dataIngestion.agent.actions"),
                  render: (_: unknown, event) =>
                    event.ingestion_run_id ? (
                      <Button
                        onClick={() =>
                          void dataIngestionService
                            .getRunForSpace(scanDetail.space_id, event.ingestion_run_id as string)
                            .then((next) => {
                              detailRequestIdRef.current += 1;
                              setDetail(next);
                            })
                            .catch((error) => {
                              message.error(extractRequestErrorMessage(error));
                            })
                        }
                        type="link"
                      >
                        {t("dataIngestion.scanRuns.openRun")}
                      </Button>
                    ) : (
                      "-"
                    ),
                },
              ]}
              dataSource={scanDetail.events ?? []}
              pagination={CLIENT_TABLE_PAGINATION}
              rowKey="id"
              scroll={{ x: 900 }}
              size="small"
            />
          </Space>
        ) : null}
      </Drawer>
      <Drawer
        onClose={() => setPipelineDetail(null)}
        open={Boolean(pipelineDetail)}
        title={pipelineDetail?.pipeline_name}
        width="min(900px, 94vw)"
      >
        {pipelineDetail ? (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label="Execution ID">{pipelineDetail.id}</Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.status")}>
                <Tag color={statusColor(pipelineDetail.status)}>
                  {t(`dataIngestion.status.${pipelineDetail.status}`, {
                    defaultValue: pipelineDetail.status,
                  })}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.pipelines.executionSteps")}>
                {pipelineDetail.results.length}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.runs.createdAt")}>
                {formatDateTimeYmdHms(pipelineDetail.created_at)}
              </Descriptions.Item>
            </Descriptions>
            {pipelineDetail.error_message ? (
              <Card title={t("dataIngestion.runs.error")}>
                <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                  {pipelineDetail.error_message}
                </pre>
              </Card>
            ) : null}
            <Card title={t("dataIngestion.pipelines.executionInputs")}>
              <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                {JSON.stringify(pipelineDetail.inputs, null, 2)}
              </pre>
            </Card>
            {pipelineDetail.results.map((item) => (
              <Card key={`${item.step}-${item.key}`} title={`${item.step}. ${item.tool_name}`}>
                <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                  {JSON.stringify(item, null, 2)}
                </pre>
              </Card>
            ))}
          </Space>
        ) : null}
      </Drawer>
    </>
  );
}
