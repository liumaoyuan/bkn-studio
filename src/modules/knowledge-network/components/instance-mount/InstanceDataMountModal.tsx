/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Input, Modal, Pagination, Select, Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import { instanceMountService } from "@/modules/data-ingestion/services/instance-mount.service";
import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
  DataIngestionInstanceMount,
  DataIngestionMountKind,
  DataIngestionSpace,
} from "@/modules/data-ingestion/types/data-ingestion";

const { Text } = Typography;
const RECORD_PAGE_SIZE = 20;

interface InstanceDataMountModalProps {
  instanceDisplay: string;
  instanceIdentity?: Record<string, string | number | boolean>;
  networkId: string;
  objectTypeId: string;
  objectTypeName: string;
  onCancel: () => void;
  onMounted: () => void;
  open: boolean;
}

function payloadString(record: DataIngestionDatasetRecord, key: string) {
  const value = record.payload[key];
  return typeof value === "string" ? value : "";
}

function recordTitle(record: DataIngestionDatasetRecord) {
  return (
    payloadString(record, "filename") ||
    record.source_object ||
    record.stable_record_id ||
    record.id
  );
}

function recordPreview(record: DataIngestionDatasetRecord) {
  const textPreview =
    payloadString(record, "text_preview") || payloadString(record, "recognized_text");
  if (textPreview) {
    return textPreview.slice(0, 260);
  }
  try {
    return JSON.stringify(record.payload).slice(0, 260);
  } catch {
    return "";
  }
}

function formatTime(value: string) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

async function settleWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(items.length);
  let cursor = 0;

  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      try {
        results[index] = { status: "fulfilled", value: await worker(items[index]) };
      } catch (reason) {
        results[index] = { reason, status: "rejected" };
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(Math.max(limit, 1), items.length) }, () => run()),
  );
  return results;
}

export function InstanceDataMountModal({
  instanceDisplay,
  instanceIdentity,
  networkId,
  objectTypeId,
  objectTypeName,
  onCancel,
  onMounted,
  open,
}: InstanceDataMountModalProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [spaces, setSpaces] = useState<DataIngestionSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [datasets, setDatasets] = useState<DataIngestionDataset[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [records, setRecords] = useState<DataIngestionDatasetRecord[]>([]);
  const [recordPage, setRecordPage] = useState(1);
  const [recordTotal, setRecordTotal] = useState(0);
  const [recordQuery, setRecordQuery] = useState("");
  const [selectedRecordsByKey, setSelectedRecordsByKey] = useState<
    Record<string, DataIngestionDatasetRecord>
  >({});
  const [mountKind, setMountKind] = useState<DataIngestionMountKind>("evidence");
  const [mountReason, setMountReason] = useState("");
  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [loadingDatasets, setLoadingDatasets] = useState(false);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setSpaceId("");
    setDatasets([]);
    setDatasetId("");
    setRecords([]);
    setRecordPage(1);
    setRecordTotal(0);
    setRecordQuery("");
    setSelectedRecordsByKey({});
    setMountKind("evidence");
    setMountReason("");
    setError("");
    setLoadingSpaces(true);
    void dataIngestionService
      .listDataSpaces()
      .then((items) => {
        if (!active) return;
        setSpaces(items);
        const initialSpace = items.find((item) => item.is_default && item.status === "ready");
        if (initialSpace) {
          setSpaceId(initialSpace.id);
        }
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoadingSpaces(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !spaceId) {
      setDatasets([]);
      setDatasetId("");
      setLoadingDatasets(false);
      return;
    }
    let active = true;
    setLoadingDatasets(true);
    setDatasetId("");
    setDatasets([]);
    setRecords([]);
    setRecordTotal(0);
    setSelectedRecordsByKey({});
    setError("");
    void dataIngestionService
      .listDatasetsForSpace(spaceId)
      .then((items) => {
        if (active) setDatasets(items);
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoadingDatasets(false);
      });
    return () => {
      active = false;
    };
  }, [open, spaceId]);

  useEffect(() => {
    if (!open || !spaceId || !datasetId) {
      setRecords([]);
      setRecordTotal(0);
      setLoadingRecords(false);
      return;
    }
    let active = true;
    setLoadingRecords(true);
    setError("");
    const timer = window.setTimeout(
      () => {
        void dataIngestionService
          .listRecordsForSpace(spaceId, datasetId, {
            page: recordPage,
            pageSize: RECORD_PAGE_SIZE,
            query: recordQuery,
          })
          .then((result) => {
            if (!active) return;
            setRecords(result.items);
            setRecordTotal(result.total);
            setRecordPage(result.page);
          })
          .catch((loadError) => {
            if (active) setError(extractRequestErrorMessage(loadError));
          })
          .finally(() => {
            if (active) setLoadingRecords(false);
          });
      },
      recordQuery.trim() ? 250 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [datasetId, open, recordPage, recordQuery, spaceId]);

  const selectedSpace = spaces.find((item) => item.id === spaceId) ?? null;
  const selectedDataset = datasets.find((item) => item.id === datasetId) ?? null;
  const selectedRecords = useMemo(
    () => Object.values(selectedRecordsByKey),
    [selectedRecordsByKey],
  );

  const columns = useMemo<ColumnsType<DataIngestionDatasetRecord>>(
    () => [
      {
        dataIndex: "source_object",
        ellipsis: true,
        key: "source",
        render: (_value, record) => (
          <Space direction="vertical" size={0}>
            <Text strong ellipsis={{ tooltip: recordTitle(record) }}>
              {recordTitle(record)}
            </Text>
            <Text code type="secondary">
              {record.stable_record_id.slice(0, 16)}
            </Text>
          </Space>
        ),
        title: t("dataIngestion.instanceMount.dataSelector.record"),
      },
      {
        dataIndex: "data_type",
        key: "type",
        render: (value: string) => <Tag>{value || "record"}</Tag>,
        title: t("dataIngestion.instanceMount.dataSelector.type"),
        width: 110,
      },
      {
        key: "preview",
        render: (_value, record) => (
          <Text ellipsis={{ tooltip: recordPreview(record) }} type="secondary">
            {recordPreview(record) || "-"}
          </Text>
        ),
        title: t("dataIngestion.instanceMount.dataSelector.preview"),
      },
      {
        dataIndex: "created_at",
        key: "createdAt",
        render: formatTime,
        title: t("dataIngestion.instanceMount.mountedAt"),
        width: 180,
      },
    ],
    [t],
  );

  async function submit() {
    if (
      !spaceId ||
      !selectedSpace ||
      !datasetId ||
      !selectedDataset ||
      selectedRecords.length === 0
    ) {
      return;
    }
    setSubmitting(true);
    setError("");
    const targetScope = instanceIdentity ? "instance" : "object_type";
    const results = await settleWithConcurrency(selectedRecords, 4, (record) =>
      instanceMountService.create({
        asset_path: record.asset_path,
        content_preview: recordPreview(record),
        dataset_id: selectedDataset.id,
        dataset_name: selectedDataset.name,
        file_size:
          typeof record.payload.size === "number"
            ? record.payload.size
            : typeof record.payload.file_size === "number"
              ? record.payload.file_size
              : 0,
        media_type: payloadString(record, "media_type"),
        mount_kind: mountKind,
        origin: "manual",
        reason: mountReason.trim(),
        record_id: record.id,
        run_id: record.run_id,
        source_kind: record.data_type || "record",
        source_object: record.source_object,
        source_space_id: selectedSpace.id,
        source_space_name: selectedSpace.name,
        source_title: recordTitle(record),
        stable_record_id: record.stable_record_id,
        target_instance_display: instanceIdentity ? instanceDisplay : objectTypeName,
        target_instance_key: instanceIdentity ?? {},
        target_kn_id: networkId,
        target_object_type_id: objectTypeId,
        target_scope: targetScope,
      }),
    );
    const mounts = results.flatMap((result): DataIngestionInstanceMount[] =>
      result.status === "fulfilled" ? [result.value] : [],
    );
    const failures = results.length - mounts.length;
    try {
      if (mounts.length) {
        message.success(
          t("dataIngestion.instanceMount.mountedCount", {
            count: mounts.length,
          }),
        );
      }
      const syncFailures = mounts.filter(
        (mount) => mount.media_sync_status === "partial" || mount.media_sync_status === "failed",
      );
      if (syncFailures.length) {
        message.warning(
          t("dataIngestion.instanceMount.mediaEvidenceSyncFailed", {
            error: syncFailures
              .map((mount) => mount.media_sync_error)
              .filter(Boolean)
              .join("; "),
          }),
        );
      }
      if (failures) {
        const firstFailure = results.find(
          (result): result is PromiseRejectedResult => result.status === "rejected",
        );
        setError(
          t("dataIngestion.instanceMount.partialFailure", {
            error: extractRequestErrorMessage(firstFailure?.reason),
            failed: failures,
            success: mounts.length,
          }),
        );
      }
      if (mounts.length) {
        onMounted();
      }
    } finally {
      setSubmitting(false);
    }
  }

  const readySpaces = spaces.filter((item) => item.status === "ready");

  return (
    <Modal
      cancelText={t("dataIngestion.instanceMount.cancel")}
      confirmLoading={submitting}
      destroyOnClose
      okButtonProps={{
        disabled: !spaceId || !datasetId || selectedRecords.length === 0,
      }}
      okText={t("dataIngestion.instanceMount.dataSelector.mountSelected", {
        count: selectedRecords.length,
      })}
      onCancel={onCancel}
      onOk={() => void submit()}
      open={open}
      title={t("dataIngestion.instanceMount.dataSelector.title", {
        target: instanceDisplay || objectTypeName,
      })}
      width={1040}
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Alert
          description={t("dataIngestion.instanceMount.dataSelector.description")}
          message={
            instanceIdentity
              ? t("dataIngestion.instanceMount.dataSelector.instanceTarget", {
                  target: instanceDisplay || "-",
                })
              : t("dataIngestion.instanceMount.dataSelector.objectTypeTarget", {
                  target: objectTypeName,
                })
          }
          showIcon
          type="info"
        />
        {error ? <Alert message={error} showIcon type="error" /> : null}
        {!loadingSpaces && readySpaces.length === 0 ? (
          <Alert
            message={t("dataIngestion.instanceMount.dataSelector.noReadySpace")}
            showIcon
            type="warning"
          />
        ) : null}

        <Space align="start" size={12} style={{ width: "100%" }} wrap>
          <Select
            loading={loadingSpaces}
            onChange={setSpaceId}
            optionFilterProp="label"
            options={spaces.map((space) => ({
              disabled: space.status !== "ready",
              label: `${space.name}${space.status === "ready" ? "" : ` · ${space.status}`}`,
              value: space.id,
            }))}
            placeholder={t("dataIngestion.instanceMount.dataSelector.spacePlaceholder")}
            showSearch
            style={{ minWidth: 260 }}
            value={spaceId || undefined}
          />
          <Select
            disabled={!spaceId}
            loading={loadingDatasets}
            onChange={(value) => {
              setDatasetId(value);
              setRecordPage(1);
              setSelectedRecordsByKey({});
            }}
            optionFilterProp="label"
            options={datasets.map((item) => ({
              label: item.name,
              value: item.id,
            }))}
            placeholder={t("dataIngestion.instanceMount.dataSelector.datasetPlaceholder")}
            showSearch
            style={{ minWidth: 280 }}
            value={datasetId || undefined}
          />
          <Input.Search
            allowClear
            disabled={!datasetId}
            onChange={(event) => {
              setRecordQuery(event.target.value);
              setRecordPage(1);
            }}
            placeholder={t("dataIngestion.instanceMount.dataSelector.recordSearchPlaceholder")}
            style={{ width: 320 }}
            value={recordQuery}
          />
        </Space>

        <Table<DataIngestionDatasetRecord>
          columns={columns}
          dataSource={records}
          loading={loadingRecords}
          locale={{ emptyText: t("dataIngestion.instanceMount.dataSelector.emptyRecords") }}
          pagination={false}
          rowKey="id"
          rowSelection={{
            onSelect: (record, selected) => {
              setSelectedRecordsByKey((current) => {
                const next = { ...current };
                if (selected) next[record.id] = record;
                else delete next[record.id];
                return next;
              });
            },
            onSelectAll: (selected, _selectedRows, changedRows) => {
              setSelectedRecordsByKey((current) => {
                const next = { ...current };
                for (const record of changedRows) {
                  if (selected) next[record.id] = record;
                  else delete next[record.id];
                }
                return next;
              });
            },
            preserveSelectedRowKeys: true,
            selectedRowKeys: Object.keys(selectedRecordsByKey),
            type: "checkbox",
          }}
          scroll={{ x: 820 }}
          size="small"
        />
        <Pagination
          current={recordPage}
          pageSize={RECORD_PAGE_SIZE}
          showSizeChanger={false}
          total={recordTotal}
          onChange={setRecordPage}
        />

        <Space direction="vertical" size={10} style={{ width: "100%" }}>
          <Select<DataIngestionMountKind>
            onChange={setMountKind}
            options={(
              ["evidence", "supporting_data", "source_attachment", "reference"] as const
            ).map((value) => ({
              label: t(`dataIngestion.instanceMount.kinds.${value}`),
              value,
            }))}
            style={{ width: "100%" }}
            value={mountKind}
          />
          <Input.TextArea
            maxLength={1000}
            onChange={(event) => setMountReason(event.target.value)}
            placeholder={t("dataIngestion.instanceMount.mountReasonPlaceholder")}
            rows={2}
            showCount
            value={mountReason}
          />
        </Space>
      </Space>
    </Modal>
  );
}
