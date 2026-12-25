/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  PauseCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  StopOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { Alert, Button, Drawer, Progress, Select, Space, Table, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { bulkBatchService } from "@/modules/data-ingestion/services/bulk-batch.service";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  BulkBatch,
  BulkBatchConfig,
  BulkBatchItem,
  BulkBatchStatus,
} from "@/modules/data-ingestion/types/bulk-batch";

function checkpointText(value: unknown) {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null || value === undefined) {
    return "";
  }
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}
import type { DataIngestionSpace } from "@/modules/data-ingestion/types/data-ingestion";

const ACTIVE_STATUSES = new Set<BulkBatchStatus>([
  "queued",
  "running",
  "waiting_capacity",
  "waiting_approval",
  "paused",
]);

const STATUS_COLORS: Record<string, string> = {
  queued: "default",
  running: "processing",
  waiting_capacity: "orange",
  waiting_approval: "gold",
  paused: "default",
  completed: "green",
  completed_with_errors: "volcano",
  cancelled: "default",
  succeeded: "green",
  failed: "red",
  skipped: "default",
  pending_upload: "default",
  awaiting_approval: "gold",
};

function formatTime(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function BulkBatchTaskPanel() {
  const { t } = useTranslation();
  const [spaces, setSpaces] = useState<DataIngestionSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [config, setConfig] = useState<BulkBatchConfig | null>(null);
  const [batches, setBatches] = useState<BulkBatch[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [status, setStatus] = useState<BulkBatchStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detailBatch, setDetailBatch] = useState<BulkBatch | null>(null);
  const [detailItems, setDetailItems] = useState<BulkBatchItem[]>([]);
  const [detailTotal, setDetailTotal] = useState(0);
  const [detailPage, setDetailPage] = useState(1);
  const [detailLoading, setDetailLoading] = useState(false);
  const requestIdRef = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!spaceId) return;
      const requestId = ++requestIdRef.current;
      if (!quiet) setLoading(true);
      setError("");
      try {
        const result = await bulkBatchService.list({
          page,
          pageSize,
          status: status || undefined,
        });
        if (requestId !== requestIdRef.current) return;
        setBatches(result.items);
        setTotal(result.total);
      } catch (cause) {
        if (requestId === requestIdRef.current) {
          setError(extractRequestErrorMessage(cause));
        }
        throw cause;
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    },
    [page, pageSize, spaceId, status],
  );

  useEffect(() => {
    void bulkBatchService
      .config()
      .then(setConfig)
      .catch(() => setConfig(null));
  }, []);

  useEffect(() => {
    void dataIngestionService
      .listDataSpaces()
      .then((nextSpaces) => {
        setSpaces(nextSpaces);
        const nextSpaceId =
          window.localStorage.getItem("data-ingestion.active-space") ||
          nextSpaces.find((space) => space.is_default)?.id ||
          nextSpaces[0]?.id ||
          "";
        setSpaceId(nextSpaceId);
        if (nextSpaceId) {
          window.localStorage.setItem("data-ingestion.active-space", nextSpaceId);
        }
      })
      .catch((cause) => setError(extractRequestErrorMessage(cause)));
  }, []);

  useEffect(() => {
    if (!spaceId) return;
    void load().catch(() => undefined);
    return () => {
      requestIdRef.current += 1;
    };
  }, [load, spaceId]);

  useEffect(() => {
    if (!batches.some((batch) => ACTIVE_STATUSES.has(batch.status))) return;
    let cancelled = false;
    let timer = 0;
    let delay = 3000;

    const tick = async () => {
      if (cancelled) return;
      if (document.visibilityState === "visible") {
        try {
          await load(true);
          delay = 3000;
        } catch {
          delay = Math.min(30_000, delay * 2);
        }
      }
      if (!cancelled) {
        timer = window.setTimeout(() => {
          void tick();
        }, delay);
      }
    };
    timer = window.setTimeout(() => {
      void tick();
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [batches, load]);

  const loadDetail = useCallback(async (batchId: string, nextPage = 1) => {
    setDetailLoading(true);
    try {
      const result = await bulkBatchService.items(batchId, {
        page: nextPage,
        pageSize: 50,
      });
      setDetailItems(result.items);
      setDetailTotal(result.total);
      setDetailPage(nextPage);
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  async function act(
    batch: BulkBatch,
    action: "pause" | "resume" | "cancel" | "retry",
    retryItemIds: string[] = [],
  ) {
    try {
      const updated =
        action === "pause"
          ? await bulkBatchService.pause(batch.id)
          : action === "resume"
            ? await bulkBatchService.resume(batch.id)
            : action === "cancel"
              ? await bulkBatchService.cancel(batch.id)
              : await bulkBatchService.retry(batch.id, retryItemIds);
      setBatches((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      if (detailBatch?.id === updated.id) {
        setDetailBatch(updated);
        await loadDetail(updated.id, detailPage);
      }
      await load(true);
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    }
  }

  const progress = useMemo(
    () => (batch: BulkBatch) =>
      batch.total
        ? Math.round(
            ((batch.succeeded + batch.failed + batch.skipped + batch.cancelled) / batch.total) *
              100,
          )
        : 0,
    [],
  );

  const columns: ColumnsType<BulkBatch> = [
    {
      title: t("dataCatalog.taskManagement.bulk.columns.batch", {
        defaultValue: "批次",
      }),
      dataIndex: "id",
      width: 190,
      render: (value: string, batch) => (
        <Button
          icon={<UnorderedListOutlined />}
          onClick={() => {
            setDetailBatch(batch);
            setDetailPage(1);
            void loadDetail(batch.id, 1);
          }}
          type="link"
        >
          {value}
        </Button>
      ),
    },
    {
      title: t("dataCatalog.taskManagement.bulk.columns.type", {
        defaultValue: "类型",
      }),
      dataIndex: "type",
      width: 170,
    },
    {
      title: t("dataCatalog.taskManagement.bulk.columns.status", {
        defaultValue: "状态",
      }),
      dataIndex: "status",
      width: 180,
      render: (value: string, batch) => (
        <Space direction="vertical" size={0}>
          <Tag color={STATUS_COLORS[value] || "default"}>{value}</Tag>
          {batch.summary?.status_reason ? <span>{batch.summary.status_reason}</span> : null}
        </Space>
      ),
    },
    {
      title: t("dataCatalog.taskManagement.bulk.columns.progress", {
        defaultValue: "进度",
      }),
      width: 210,
      render: (_, batch) => (
        <Space direction="vertical" size={2} style={{ width: "100%" }}>
          <Progress percent={progress(batch)} size="small" />
          <span>
            {`${batch.succeeded}/${batch.total} · running ${batch.running} · waiting ${batch.waiting} · failed ${batch.failed}`}
          </span>
        </Space>
      ),
    },
    {
      title: t("dataCatalog.taskManagement.bulk.columns.created", {
        defaultValue: "创建时间",
      }),
      dataIndex: "created_at",
      width: 190,
      render: formatTime,
    },
    {
      title: t("common.actions", { defaultValue: "操作" }),
      key: "actions",
      width: 220,
      render: (_, batch) => (
        <Space wrap>
          {!batch.pause_requested && ACTIVE_STATUSES.has(batch.status) ? (
            <Button
              icon={<PauseCircleOutlined />}
              onClick={() => void act(batch, "pause")}
              size="small"
            >
              {t("common.pause", { defaultValue: "暂停" })}
            </Button>
          ) : null}
          {batch.pause_requested && batch.status !== "cancelled" ? (
            <Button
              icon={<PlayCircleOutlined />}
              onClick={() => void act(batch, "resume")}
              size="small"
            >
              {t("common.resume", { defaultValue: "继续" })}
            </Button>
          ) : null}
          {ACTIVE_STATUSES.has(batch.status) ? (
            <Button
              danger
              icon={<StopOutlined />}
              onClick={() => void act(batch, "cancel")}
              size="small"
            >
              {t("common.cancel", { defaultValue: "取消" })}
            </Button>
          ) : null}
          {batch.status === "completed_with_errors" ||
          batch.status === "cancelled" ||
          batch.failed > 0 ? (
            <Button icon={<ReloadOutlined />} onClick={() => void act(batch, "retry")} size="small">
              {t("dataCatalog.taskManagement.bulk.retryFailed", {
                defaultValue: "重试失败项",
              })}
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <section>
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        {error ? <Alert message={error} showIcon type="error" /> : null}
        <Space wrap>
          <Select
            onChange={(value) => {
              setSpaceId(value);
              window.localStorage.setItem("data-ingestion.active-space", value);
              setPage(1);
            }}
            options={spaces.map((space) => ({ label: space.name, value: space.id }))}
            placeholder={t("dataIngestion.spaces.current")}
            style={{ width: 210 }}
            value={spaceId || undefined}
          />
          <Select
            allowClear
            onChange={(value) => {
              setStatus(value || "");
              setPage(1);
            }}
            options={[
              "queued",
              "running",
              "waiting_capacity",
              "waiting_approval",
              "paused",
              "completed",
              "completed_with_errors",
              "cancelled",
            ].map((value) => ({ label: value, value }))}
            placeholder={t("dataCatalog.taskManagement.bulk.allStatuses", {
              defaultValue: "全部状态",
            })}
            style={{ width: 210 }}
            value={status || undefined}
          />
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>
            {t("common.refresh", { defaultValue: "刷新" })}
          </Button>
          {config ? (
            <span>
              {`并发 ${config.max_running_global} · 单批 ${config.max_running_per_batch} · 请求分片 ${config.request_file_limit} · 总数无上限`}
            </span>
          ) : null}
        </Space>
        <Table<BulkBatch>
          columns={columns}
          dataSource={batches}
          loading={loading}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            onChange: (nextPage, nextPageSize) => {
              setPage(nextPage);
              setPageSize(nextPageSize);
            },
          }}
          rowKey="id"
          scroll={{ x: 1180 }}
          size="small"
        />
      </Space>

      <Drawer
        destroyOnClose
        onClose={() => setDetailBatch(null)}
        open={Boolean(detailBatch)}
        title={detailBatch ? `${detailBatch.type} · ${detailBatch.id}` : ""}
        width="min(1100px, 96vw)"
      >
        {detailBatch ? (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Space direction="vertical">
              <strong>{detailBatch.summary?.status_reason || detailBatch.status}</strong>
              <span>
                {`总计 ${detailBatch.total}，等待 ${detailBatch.waiting}，运行 ${detailBatch.running}，成功 ${detailBatch.succeeded}，失败 ${detailBatch.failed}，跳过 ${detailBatch.skipped}，取消 ${detailBatch.cancelled}`}
              </span>
            </Space>
            <Table<BulkBatchItem>
              columns={[
                {
                  title: "文件 / 对象",
                  dataIndex: "filename",
                  render: (_, item) => (
                    <Space direction="vertical" size={0}>
                      <span>{item.filename || item.source_object || item.id}</span>
                      <span>{item.kind}</span>
                    </Space>
                  ),
                },
                {
                  title: "状态",
                  dataIndex: "status",
                  width: 150,
                  render: (value: string) => (
                    <Tag color={STATUS_COLORS[value] || "default"}>{value}</Tag>
                  ),
                },
                {
                  title: "重试",
                  dataIndex: "retry_count",
                  width: 80,
                },
                {
                  title: "错误",
                  dataIndex: "error",
                  render: (value: string, item) =>
                    value || checkpointText(item.checkpoint?.capacity_reason) || "-",
                },
                {
                  title: "操作",
                  key: "itemActions",
                  width: 110,
                  render: (_, item) =>
                    ["failed", "cancelled"].includes(item.status) && detailBatch ? (
                      <Button
                        icon={<ReloadOutlined />}
                        onClick={() => void act(detailBatch, "retry", [item.id])}
                        size="small"
                      >
                        重试
                      </Button>
                    ) : (
                      "-"
                    ),
                },
              ]}
              dataSource={detailItems}
              loading={detailLoading}
              pagination={{
                current: detailPage,
                pageSize: 50,
                total: detailTotal,
                showSizeChanger: false,
                onChange: (nextPage) => void loadDetail(detailBatch.id, nextPage),
              }}
              rowKey="id"
              size="small"
            />
          </Space>
        ) : null}
      </Drawer>
    </section>
  );
}
