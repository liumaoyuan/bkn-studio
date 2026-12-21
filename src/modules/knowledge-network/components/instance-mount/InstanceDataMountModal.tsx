/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  Alert,
  Image,
  Input,
  Modal,
  Pagination,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
  DataIngestionSpace,
} from "@/modules/data-ingestion/types/data-ingestion";
import { isImageCapableDataset } from "@/modules/knowledge-network/services/instance-evidence-batch.service";
import { instanceMountService } from "@/modules/knowledge-network/services/instance-mount.service";
import type {
  InstanceMount,
  InstanceMountKind,
} from "@/modules/knowledge-network/types/instance-mount";

const { Text } = Typography;
const RECORD_PAGE_SIZE = 20;
const MEDIA_RECORD_PAGE_SIZE = 100;
const MAX_MEDIA_RECORD_PAGES = 20;
const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|jpe?g|png|webp)$/i;
const EVIDENCE_DATASET_PREFIX = "实例图片证据-";

interface InstanceDataMountModalProps {
  instanceDisplay: string;
  instanceIdentity?: Record<string, string | number | boolean>;
  mediaOnly?: boolean;
  networkId: string;
  objectTypeId: string;
  objectTypeName: string;
  onCancel: () => void;
  onMounted: (complete: boolean) => void;
  open: boolean;
  syncMediaEvidence?: boolean;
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

function isImageRecord(record: DataIngestionDatasetRecord) {
  const mediaType = payloadString(record, "media_type").toLowerCase();
  if (record.data_type === "image" || mediaType.startsWith("image/")) {
    return true;
  }
  return IMAGE_EXTENSION.test(payloadString(record, "filename") || record.source_object || "");
}

function formatTime(value: string) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function IngestedImageThumbnail({
  record,
  spaceId,
}: {
  record: DataIngestionDatasetRecord;
  spaceId: string;
}) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!spaceId || !record.run_id) {
      setUrl("");
      return;
    }
    let active = true;
    let objectUrl = "";
    setUrl("");
    void dataIngestionService
      .getRunAssetPreviewForSpace(spaceId, record.run_id)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) {
          setUrl(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      })
      .catch(() => {
        if (active) setUrl("");
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [record.run_id, spaceId]);

  if (!url) {
    return <div aria-hidden style={{ height: 42, width: 56 }} />;
  }
  return (
    <Image
      alt={recordTitle(record)}
      height={42}
      preview
      src={url}
      style={{ borderRadius: 6, objectFit: "cover" }}
      width={56}
    />
  );
}

export function InstanceDataMountModal({
  instanceDisplay,
  instanceIdentity,
  mediaOnly = false,
  networkId,
  objectTypeId,
  objectTypeName,
  onCancel,
  onMounted,
  open,
  syncMediaEvidence = true,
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
  const [mountKind, setMountKind] = useState<InstanceMountKind>("evidence");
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
    setRecordPage(1);
    setRecordTotal(0);
    setSelectedRecordsByKey({});
    setError("");
    void dataIngestionService
      .listDatasetsForSpace(spaceId)
      .then((items) => {
        if (!active) return;
        setDatasets(items);
        if (!mediaOnly) return;
        const mediaDatasets = items.filter(isImageCapableDataset);
        const preferredDataset =
          mediaDatasets.find((item) => item.name === `${EVIDENCE_DATASET_PREFIX}${networkId}`) ??
          (mediaDatasets.length === 1 ? mediaDatasets[0] : null);
        if (preferredDataset) {
          setDatasetId(preferredDataset.id);
          setRecordPage(1);
        }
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
  }, [mediaOnly, networkId, open, spaceId]);

  useEffect(() => {
    if (mediaOnly) return;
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
  }, [datasetId, mediaOnly, open, recordPage, recordQuery, spaceId]);

  useEffect(() => {
    if (!mediaOnly) return;
    if (!open || !spaceId || !datasetId) {
      setRecords([]);
      setRecordTotal(0);
      setLoadingRecords(false);
      return;
    }
    let active = true;
    setLoadingRecords(true);
    setRecords([]);
    setRecordTotal(0);
    setError("");
    const timer = window.setTimeout(
      () => {
        void (async () => {
          const images: DataIngestionDatasetRecord[] = [];
          for (let page = 1; page <= MAX_MEDIA_RECORD_PAGES; page += 1) {
            const result = await dataIngestionService.listRecordsForSpace(spaceId, datasetId, {
              page,
              pageSize: MEDIA_RECORD_PAGE_SIZE,
              query: recordQuery,
            });
            images.push(...result.items.filter(isImageRecord));
            if (result.items.length === 0 || page * MEDIA_RECORD_PAGE_SIZE >= result.total) {
              break;
            }
          }
          if (!active) return;
          setRecords(images);
          setRecordTotal(images.length);
        })()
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
  }, [datasetId, mediaOnly, open, recordQuery, spaceId]);

  const selectedSpace = spaces.find((item) => item.id === spaceId) ?? null;
  const selectedDataset = datasets.find((item) => item.id === datasetId) ?? null;
  const selectedRecords = useMemo(
    () => Object.values(selectedRecordsByKey),
    [selectedRecordsByKey],
  );
  const visibleDatasets = useMemo(
    () => (mediaOnly ? datasets.filter(isImageCapableDataset) : datasets),
    [datasets, mediaOnly],
  );
  const visibleRecords = useMemo(() => {
    if (!mediaOnly) return records;
    const start = (recordPage - 1) * RECORD_PAGE_SIZE;
    return records.slice(start, start + RECORD_PAGE_SIZE);
  }, [mediaOnly, recordPage, records]);

  const columns = useMemo<ColumnsType<DataIngestionDatasetRecord>>(
    () => [
      {
        dataIndex: "source_object",
        ellipsis: true,
        key: "source",
        render: (_value, record) => (
          <Space align="center" size={10}>
            {mediaOnly ? <IngestedImageThumbnail record={record} spaceId={spaceId} /> : null}
            <Space direction="vertical" size={0}>
              <Text strong ellipsis={{ tooltip: recordTitle(record) }}>
                {recordTitle(record)}
              </Text>
              <Text code type="secondary">
                {record.stable_record_id.slice(0, 16)}
              </Text>
            </Space>
          </Space>
        ),
        title: t("knowledgeNetwork.instanceMount.dataSelector.record"),
      },
      {
        dataIndex: "data_type",
        key: "type",
        render: (value: string) => <Tag>{value || "record"}</Tag>,
        title: t("knowledgeNetwork.instanceMount.dataSelector.type"),
        width: 110,
      },
      {
        key: "preview",
        render: (_value, record) => (
          <Text ellipsis={{ tooltip: recordPreview(record) }} type="secondary">
            {recordPreview(record) || "-"}
          </Text>
        ),
        title: t("knowledgeNetwork.instanceMount.dataSelector.preview"),
      },
      {
        dataIndex: "created_at",
        key: "createdAt",
        render: formatTime,
        title: t("knowledgeNetwork.instanceMount.mountedAt"),
        width: 180,
      },
    ],
    [mediaOnly, spaceId, t],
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
    const targetScope: "instance" | "object_type" = instanceIdentity ? "instance" : "object_type";
    const payloads = selectedRecords.map((record) => ({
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
      mount_kind: mediaOnly ? ("evidence" as const) : mountKind,
      origin: "manual" as const,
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
      sync_media_evidence: syncMediaEvidence,
    }));
    try {
      const batchItems = await instanceMountService.batchCreateAll(payloads);
      const mounts = batchItems.flatMap((item): InstanceMount[] =>
        item.mount ? [item.mount] : [],
      );
      const failureItems = batchItems.filter((item) => !item.mount);
      const failures = failureItems.length;
      if (mounts.length) {
        message.success(
          t("knowledgeNetwork.instanceMount.mountedCount", {
            count: mounts.length,
          }),
        );
      }
      const syncFailures = mounts.filter(
        (mount) => mount.media_sync_status === "partial" || mount.media_sync_status === "failed",
      );
      if (syncFailures.length) {
        message.warning(
          t("knowledgeNetwork.instanceMount.mediaEvidenceSyncFailed", {
            error: syncFailures
              .map((mount) => mount.media_sync_error)
              .filter(Boolean)
              .join("; "),
          }),
        );
      }
      if (failures) {
        setSelectedRecordsByKey(
          Object.fromEntries(
            failureItems.flatMap((item) => {
              const record = selectedRecords[item.index];
              return record ? [[record.id, record]] : [];
            }),
          ),
        );
        setError(
          t("knowledgeNetwork.instanceMount.partialFailure", {
            error: failureItems[0]?.error || "-",
            failed: failures,
            success: mounts.length,
          }),
        );
      }
      if (mounts.length) {
        onMounted(failures === 0);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const readySpaces = spaces.filter((item) => item.status === "ready");

  return (
    <Modal
      cancelText={t("knowledgeNetwork.instanceMount.cancel")}
      confirmLoading={submitting}
      destroyOnClose
      okButtonProps={{
        disabled: !spaceId || !datasetId || selectedRecords.length === 0,
      }}
      okText={t("knowledgeNetwork.instanceMount.dataSelector.mountSelected", {
        count: selectedRecords.length,
      })}
      onCancel={onCancel}
      onOk={() => void submit()}
      open={open}
      title={t(
        mediaOnly
          ? "knowledgeNetwork.instanceMount.mediaSelector.title"
          : "knowledgeNetwork.instanceMount.dataSelector.title",
        {
          target: instanceDisplay || objectTypeName,
        },
      )}
      width={1040}
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Alert
          description={t(
            mediaOnly
              ? "knowledgeNetwork.instanceMount.mediaSelector.description"
              : "knowledgeNetwork.instanceMount.dataSelector.description",
          )}
          message={
            instanceIdentity
              ? t("knowledgeNetwork.instanceMount.dataSelector.instanceTarget", {
                  target: instanceDisplay || "-",
                })
              : t("knowledgeNetwork.instanceMount.dataSelector.objectTypeTarget", {
                  target: objectTypeName,
                })
          }
          showIcon
          type="info"
        />
        {error ? <Alert message={error} showIcon type="error" /> : null}
        {!loadingSpaces && readySpaces.length === 0 ? (
          <Alert
            message={t("knowledgeNetwork.instanceMount.dataSelector.noReadySpace")}
            showIcon
            type="warning"
          />
        ) : null}
        {mediaOnly && spaceId && !loadingDatasets && visibleDatasets.length === 0 ? (
          <Alert
            message={t("knowledgeNetwork.instanceMount.mediaSelector.noMediaDataset")}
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
            placeholder={t("knowledgeNetwork.instanceMount.dataSelector.spacePlaceholder")}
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
            options={visibleDatasets.map((item) => ({
              label: item.name,
              value: item.id,
            }))}
            placeholder={t(
              mediaOnly
                ? "knowledgeNetwork.instanceMount.mediaSelector.datasetPlaceholder"
                : "knowledgeNetwork.instanceMount.dataSelector.datasetPlaceholder",
            )}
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
            placeholder={t("knowledgeNetwork.instanceMount.dataSelector.recordSearchPlaceholder")}
            style={{ width: 320 }}
            value={recordQuery}
          />
        </Space>

        <Table<DataIngestionDatasetRecord>
          columns={columns}
          dataSource={visibleRecords}
          loading={loadingRecords || (mediaOnly && loadingDatasets)}
          locale={{
            emptyText: t(
              mediaOnly
                ? !loadingDatasets && !datasetId
                  ? "knowledgeNetwork.instanceMount.mediaSelector.chooseDataset"
                  : "knowledgeNetwork.instanceMount.mediaSelector.emptyImages"
                : "knowledgeNetwork.instanceMount.dataSelector.emptyRecords",
            ),
          }}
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

        {selectedRecords.length > 0 && selectedDataset ? (
          <Alert
            description={
              <Space direction="vertical" size={2}>
                <span>
                  {t("knowledgeNetwork.instanceMount.previewSelectedRecords", {
                    count: selectedRecords.length,
                    records: selectedRecords.slice(0, 5).map(recordTitle).join("、"),
                  })}
                </span>
                <span>
                  {t("knowledgeNetwork.instanceMount.previewSource")}: {selectedSpace?.name} /{" "}
                  {selectedDataset.name}
                </span>
                <span>
                  {t("knowledgeNetwork.instanceMount.previewTarget")}:{" "}
                  {instanceDisplay || objectTypeName}
                </span>
                <span>
                  {t("knowledgeNetwork.instanceMount.previewRelation")}:{" "}
                  {t(`knowledgeNetwork.instanceMount.kinds.${mediaOnly ? "evidence" : mountKind}`)}
                </span>
              </Space>
            }
            message={t("knowledgeNetwork.instanceMount.previewTitle")}
            showIcon
            type="info"
          />
        ) : null}

        <Space direction="vertical" size={10} style={{ width: "100%" }}>
          {!mediaOnly ? (
            <Select<InstanceMountKind>
              onChange={setMountKind}
              options={(
                ["evidence", "supporting_data", "source_attachment", "reference"] as const
              ).map((value) => ({
                label: t(`knowledgeNetwork.instanceMount.kinds.${value}`),
                value,
              }))}
              style={{ width: "100%" }}
              value={mountKind}
            />
          ) : null}
          <Input.TextArea
            maxLength={1000}
            onChange={(event) => setMountReason(event.target.value)}
            placeholder={t("knowledgeNetwork.instanceMount.mountReasonPlaceholder")}
            rows={2}
            showCount
            value={mountReason}
          />
        </Space>
      </Space>
    </Modal>
  );
}
