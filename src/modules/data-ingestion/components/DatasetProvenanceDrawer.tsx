/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Pagination,
  Skeleton,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Timeline,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { formatDateTimeYmdHms } from "@/framework/i18n/format";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { EllipsisCodeCell } from "@/modules/data-ingestion/components/RecordDisplayCells";
import { mediaRuntimeStatus, mediaStatusColor } from "@/modules/data-ingestion/lib/media-status";
import {
  dataUsageService,
  type DataUsageTarget,
} from "@/modules/data-ingestion/services/data-usage.service";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDataSource,
  DataIngestionDataset,
  DataIngestionDatasetRecord,
  DataIngestionRun,
} from "@/modules/data-ingestion/types/data-ingestion";

import styles from "./DatasetProvenanceDrawer.module.css";

const { Text } = Typography;
const PAGE_SIZE = 10;
const USAGE_PAGE_SIZE = 10;
const TEXT_PREVIEW_MAX_CHARS = 1500;

interface DatasetProvenanceDrawerProps {
  dataset: DataIngestionDataset | null;
  initialRecord?: DataIngestionDatasetRecord | null;
  onClose: () => void;
  open: boolean;
  sources: DataIngestionDataSource[];
  spaceId: string;
  spaceName: string;
  tableId?: string;
  tableName?: string;
}

function formatTime(value?: string | null) {
  return formatDateTimeYmdHms(value);
}

function formatJson(value: unknown) {
  try {
    return JSON.stringify(value ?? {}, null, 2) ?? "[unserializable]";
  } catch {
    return "[unserializable]";
  }
}

function formatScalar(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "-";
  }
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }
  return formatJson(value);
}

export function DatasetProvenanceDrawer({
  dataset,
  initialRecord = null,
  onClose,
  open,
  sources,
  spaceId,
  spaceName,
  tableId = "",
  tableName = "",
}: DatasetProvenanceDrawerProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const navigate = useNavigate();
  const [records, setRecords] = useState<DataIngestionDatasetRecord[]>([]);
  const [recordsTotal, setRecordsTotal] = useState(0);
  const [recordsPage, setRecordsPage] = useState(1);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<DataIngestionDatasetRecord | null>(null);
  const [selectedRun, setSelectedRun] = useState<DataIngestionRun | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [runLoading, setRunLoading] = useState(false);
  const [runError, setRunError] = useState("");
  const [backfilling, setBackfilling] = useState(false);
  const [assetUrl, setAssetUrl] = useState("");
  const [assetLoading, setAssetLoading] = useState(false);
  const [assetError, setAssetError] = useState("");
  const [downloadingAsset, setDownloadingAsset] = useState(false);
  const [usageTargets, setUsageTargets] = useState<DataUsageTarget[]>([]);
  const [usagePage, setUsagePage] = useState(1);
  const [usageTotal, setUsageTotal] = useState(0);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState("");

  const datasetId = dataset?.id ?? "";
  const effectiveTableId = tableId || initialRecord?.table_id || selectedRecord?.table_id || "";
  const effectiveTableName =
    tableName ||
    initialRecord?.table_name ||
    selectedRecord?.table_name ||
    dataset?.tables?.find((item) => item.id === effectiveTableId)?.display_name ||
    "";

  const loadRecords = useCallback(
    async (page = 1) => {
      if (!datasetId) {
        setRecords([]);
        setRecordsTotal(0);
        return;
      }
      setRecordsLoading(true);
      setRecordsError("");
      try {
        const result = effectiveTableId
          ? await dataIngestionService.listTableRecordsForSpace(
              spaceId,
              datasetId,
              effectiveTableId,
              { page, pageSize: PAGE_SIZE },
            )
          : await dataIngestionService.listRecords(datasetId, {
              page,
              pageSize: PAGE_SIZE,
            });
        setRecords(result.items);
        setRecordsTotal(result.total);
        setRecordsPage(page);
      } catch (error) {
        setRecordsError(extractRequestErrorMessage(error));
      } finally {
        setRecordsLoading(false);
      }
    },
    [datasetId, effectiveTableId, spaceId],
  );

  useEffect(() => {
    if (!open || !datasetId) {
      return;
    }
    setRecordsPage(1);
    setSelectedRun(null);
    setRunError("");
    setSelectedRecord(initialRecord);
    setDetailError("");
    setDetailLoading(Boolean(initialRecord));
    setUsagePage(1);
    void loadRecords(1);
  }, [datasetId, initialRecord, loadRecords, open]);

  const loadRecordUsage = useCallback(
    async (page = usagePage) => {
      if (!open || !selectedRecord || !spaceId || !datasetId) {
        setUsageTargets([]);
        setUsageTotal(0);
        setUsageError("");
        return;
      }
      setUsageLoading(true);
      setUsageError("");
      try {
        const result = await dataUsageService.listByRecordPage({
          sourceSpaceId: spaceId,
          datasetId,
          recordId: selectedRecord.id,
          stableRecordId: selectedRecord.stable_record_id,
          includeUnhealthy: true,
          page,
          pageSize: USAGE_PAGE_SIZE,
        });
        setUsageTargets(result.items);
        setUsagePage(result.page);
        setUsageTotal(result.total);
      } catch (error) {
        setUsageError(extractRequestErrorMessage(error));
        setUsageTargets([]);
      } finally {
        setUsageLoading(false);
      }
    },
    [datasetId, open, selectedRecord, spaceId, usagePage],
  );

  useEffect(() => {
    void loadRecordUsage(usagePage);
  }, [loadRecordUsage, usagePage]);

  useEffect(() => {
    if (!selectedRecord?.run_id) {
      setSelectedRun(null);
      setRunError("");
      return;
    }
    let active = true;
    setRunLoading(true);
    setRunError("");
    void dataIngestionService
      .getRun(selectedRecord.run_id)
      .then((run) => {
        if (active) {
          setSelectedRun(run);
        }
      })
      .catch((error) => {
        if (active) {
          setSelectedRun(null);
          setRunError(extractRequestErrorMessage(error));
        }
      })
      .finally(() => {
        if (active) {
          setRunLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [selectedRecord?.run_id]);

  useEffect(() => {
    if (!open || !selectedRecord?.id || !datasetId) {
      setDetailLoading(false);
      setDetailError("");
      return;
    }
    const targetTableId = selectedRecord.table_id || effectiveTableId;
    if (!targetTableId || typeof dataIngestionService.getTableRecordDetailForSpace !== "function") {
      return;
    }
    let active = true;
    setDetailLoading(true);
    setDetailError("");
    void dataIngestionService
      .getTableRecordDetailForSpace(spaceId, datasetId, targetTableId, selectedRecord.id)
      .then((detail) => {
        if (active) {
          setSelectedRecord((current) =>
            current && current.id === detail.id ? { ...current, ...detail } : current,
          );
        }
      })
      .catch((error) => {
        if (active) {
          setDetailError(extractRequestErrorMessage(error));
        }
      })
      .finally(() => {
        if (active) {
          setDetailLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [datasetId, effectiveTableId, open, selectedRecord?.id, selectedRecord?.table_id, spaceId]);

  const locator = selectedRecord?.source_locator ?? {};
  const effectiveSourceId = selectedRecord?.source_id || selectedRun?.source_id || "";
  const effectiveSourceObject =
    selectedRecord?.source_object || selectedRun?.source_object || selectedRun?.original_name || "";
  const sheetName =
    typeof selectedRecord?.payload.__sheet_name === "string"
      ? selectedRecord.payload.__sheet_name
      : typeof locator.sheet_name === "string"
        ? locator.sheet_name
        : "";
  const selectedSource = useMemo(
    () => sources.find((source) => source.id === effectiveSourceId),
    [effectiveSourceId, sources],
  );
  const locatorRow =
    locator.row_number === null || locator.row_number === undefined
      ? null
      : formatScalar(locator.row_number);
  const hasLocator = Object.keys(locator).length > 0;
  const fileName =
    selectedRun?.original_name ||
    (typeof locator.file === "string" ? locator.file : "") ||
    (typeof selectedRecord?.payload.filename === "string"
      ? selectedRecord.payload.filename
      : effectiveSourceObject || "asset");
  const mediaType =
    selectedRun?.media_type ||
    (typeof selectedRecord?.payload.media_type === "string"
      ? selectedRecord.payload.media_type
      : "");
  const textPreview =
    typeof selectedRecord?.payload.text_preview === "string"
      ? selectedRecord.payload.text_preview.slice(0, TEXT_PREVIEW_MAX_CHARS)
      : "";
  const isImageAsset = selectedRecord?.data_type === "image";
  const isVideoAsset = selectedRecord?.data_type === "video";
  const isDocumentAsset = selectedRecord?.data_type === "document";
  const selectedRecordRunVersion = selectedRecord?.run?.version_number;
  const isPdfAsset =
    isDocumentAsset && (mediaType === "application/pdf" || /\.pdf$/i.test(fileName));
  const hasFileSource =
    locator.kind === "file" ||
    isImageAsset ||
    isVideoAsset ||
    isDocumentAsset ||
    Boolean(selectedRecord?.asset_path);
  const inlineAssetKind = !selectedRecord?.asset_path
    ? "none"
    : isImageAsset
      ? "image"
      : isPdfAsset
        ? "pdf"
        : isVideoAsset
          ? "video"
          : "none";
  const hasAssetRecord = hasFileSource;
  const canDownloadAsset = Boolean(selectedRecord?.run_id && hasAssetRecord);
  const headerRow = formatScalar(locator.header_row);
  const dataStartRow = formatScalar(locator.data_start_row);
  const mediaStatus = useMemo(
    () => (selectedRun ? mediaRuntimeStatus(selectedRun) : null),
    [selectedRun],
  );

  useEffect(() => {
    if (!open) {
      setAssetUrl("");
      setAssetError("");
      setAssetLoading(false);
      return;
    }
    if (!selectedRecord?.run_id || !selectedRecord.asset_path || inlineAssetKind === "none") {
      setAssetUrl("");
      setAssetError("");
      setAssetLoading(false);
      return;
    }
    let active = true;
    let objectUrl = "";
    setAssetUrl("");
    setAssetError("");
    setAssetLoading(true);
    const request =
      inlineAssetKind === "image"
        ? dataIngestionService.getRunAssetPreview(selectedRecord.run_id)
        : inlineAssetKind === "video"
          ? dataIngestionService.getRunVideoPreview(selectedRecord.run_id)
          : dataIngestionService.getRunAssetBlob(selectedRecord.run_id);
    void request
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) {
          setAssetUrl(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      })
      .catch((error) => {
        if (active) {
          setAssetError(extractRequestErrorMessage(error));
        }
      })
      .finally(() => {
        if (active) {
          setAssetLoading(false);
        }
      });
    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [inlineAssetKind, open, selectedRecord?.asset_path, selectedRecord?.run_id]);

  async function backfillProvenance() {
    if (!datasetId) {
      return;
    }
    setBackfilling(true);
    try {
      const result = await dataIngestionService.backfillDatasetProvenance(datasetId);
      message.success(
        t("dataIngestion.provenance.backfilled", {
          count: result.updated_records,
        }),
      );
      await loadRecords(recordsPage);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setBackfilling(false);
    }
  }

  async function downloadSelectedAsset() {
    if (!selectedRecord?.run_id) {
      return;
    }
    setDownloadingAsset(true);
    try {
      await dataIngestionService.downloadRunAsset(selectedRecord.run_id, fileName);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setDownloadingAsset(false);
    }
  }

  function openUsageTarget(target: DataUsageTarget) {
    void navigate(
      `/knowledge-network/workspace/${encodeURIComponent(
        target.target_kn_id,
      )}/object-types/${encodeURIComponent(target.target_object_type_id)}/detail`,
    );
  }

  const recordColumns = useMemo<ColumnsType<DataIngestionDatasetRecord>>(
    () => [
      {
        title: t("dataIngestion.provenance.stableRecordId"),
        dataIndex: "stable_record_id",
        key: "stableRecordId",
        width: 200,
        render: (value: string) => <EllipsisCodeCell value={value} />,
      },
      {
        title: t("dataIngestion.provenance.sourceObject"),
        dataIndex: "source_object",
        key: "sourceObject",
        ellipsis: true,
        render: (value: string) => value || "-",
      },
      {
        title: t("dataIngestion.provenance.ingestionTask"),
        dataIndex: "run_id",
        key: "runId",
        width: 200,
        render: (value: string) => <EllipsisCodeCell value={value} />,
      },
      {
        title: t("dataIngestion.provenance.ingestedAt"),
        dataIndex: "created_at",
        key: "createdAt",
        width: 180,
        render: formatTime,
      },
      {
        title: t("dataIngestion.provenance.action"),
        key: "action",
        fixed: "right",
        width: 110,
        render: (_, record) => (
          <Button
            onClick={() => {
              setSelectedRecord(record);
              setSelectedRun(null);
              setRunError("");
              setDetailError("");
              setDetailLoading(true);
              setUsageTargets([]);
              setUsageTotal(0);
              setUsagePage(1);
            }}
            type="link"
          >
            {t("dataIngestion.provenance.viewDetail")}
          </Button>
        ),
      },
    ],
    [t],
  );

  const recordDetail = selectedRecord ? (
    <Card
      extra={
        <Space wrap>
          <Button icon={<ArrowLeftOutlined />} onClick={() => setSelectedRecord(null)} size="small">
            {t("dataIngestion.provenance.backToList")}
          </Button>
          {effectiveSourceId ? (
            <Text code>{effectiveSourceId}</Text>
          ) : (
            <Tag color="default">{t("dataIngestion.provenance.noSourceId")}</Tag>
          )}
        </Space>
      }
      title={`${t("dataIngestion.provenance.recordDetail")} · ${
        selectedRecord.stable_record_id || selectedRecord.id
      }`}
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        {detailError ? (
          <Alert message={detailError} showIcon type="warning" />
        ) : detailLoading ? (
          <Skeleton active paragraph={{ rows: 2 }} />
        ) : null}
        <Descriptions bordered column={3} size="small">
          <Descriptions.Item label={t("dataIngestion.provenance.dataset")}>
            {dataset?.name || datasetId || "-"}
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.contract.table")}>
            {effectiveTableName || selectedRecord.table_name || effectiveTableId || "-"}
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.runs.version")}>
            <Space wrap>
              {selectedRun?.version_number
                ? `v${selectedRun.version_number}`
                : typeof selectedRecordRunVersion === "number" ||
                    typeof selectedRecordRunVersion === "string"
                  ? `v${selectedRecordRunVersion}`
                  : "-"}
              {selectedRecord.run?.is_current === false || selectedRun?.is_current === false ? (
                <Tag color="default">{t("dataIngestion.versions.history")}</Tag>
              ) : (
                <Tag color="green">{t("dataIngestion.versions.current")}</Tag>
              )}
            </Space>
          </Descriptions.Item>
        </Descriptions>
        {!hasLocator ? (
          <Alert
            action={
              <Button loading={backfilling} onClick={() => void backfillProvenance()}>
                {t("dataIngestion.contract.backfillProvenance")}
              </Button>
            }
            description={
              effectiveSourceObject || sheetName
                ? t("dataIngestion.provenance.recoverableHint", {
                    object: effectiveSourceObject || "-",
                    sheet: sheetName || "-",
                  })
                : undefined
            }
            message={t("dataIngestion.provenance.missingLocator")}
            showIcon
            type="warning"
          />
        ) : null}

        <Timeline
          items={[
            {
              color: "blue",
              children: (
                <Space direction="vertical" size={0}>
                  <Text strong>{t("dataIngestion.provenance.stepSpace")}</Text>
                  <Text>{spaceName || "-"}</Text>
                </Space>
              ),
            },
            {
              color: selectedSource ? "green" : "gray",
              children: (
                <Space direction="vertical" size={0}>
                  <Text strong>{t("dataIngestion.provenance.stepSource")}</Text>
                  <Text>{selectedSource?.name || effectiveSourceId || "-"}</Text>
                  {selectedSource ? <Tag>{selectedSource.source_type}</Tag> : null}
                </Space>
              ),
            },
            {
              color: effectiveSourceObject ? "green" : "gray",
              children: (
                <Space direction="vertical" size={0}>
                  <Text strong>{t("dataIngestion.provenance.stepObject")}</Text>
                  <Text copyable={Boolean(effectiveSourceObject)}>
                    {effectiveSourceObject || "-"}
                  </Text>
                </Space>
              ),
            },
            {
              color: hasLocator ? "green" : "gray",
              children: (
                <Space direction="vertical" size={0}>
                  <Text strong>{t("dataIngestion.provenance.stepRecord")}</Text>
                  <EllipsisCodeCell value={selectedRecord.stable_record_id || selectedRecord.id} />
                  <Text type="secondary">
                    {locatorRow
                      ? t("dataIngestion.provenance.rowNumber", {
                          row: locatorRow,
                        })
                      : sheetName
                        ? t("dataIngestion.provenance.sheetOnly", {
                            sheet: sheetName,
                          })
                        : t("dataIngestion.provenance.locatorRecorded")}
                  </Text>
                </Space>
              ),
            },
            {
              color: selectedRun?.status === "failed" ? "red" : "blue",
              children: (
                <Space direction="vertical" size={1}>
                  <Text strong>{t("dataIngestion.provenance.stepRun")}</Text>
                  <Text code copyable>
                    {selectedRecord.run_id}
                  </Text>
                  {runLoading ? <Spin size="small" /> : null}
                  {selectedRun ? (
                    <Space wrap>
                      <Tag color={selectedRun.status === "success" ? "green" : "blue"}>
                        {selectedRun.status}
                      </Tag>
                      <Text>{selectedRun.template_code}</Text>
                      <Text type="secondary">{formatTime(selectedRun.created_at)}</Text>
                    </Space>
                  ) : null}
                  {runError ? <Alert message={runError} showIcon type="warning" /> : null}
                </Space>
              ),
            },
            {
              color: "blue",
              children: (
                <Space direction="vertical" size={0}>
                  <Text strong>{t("dataIngestion.provenance.stepDataset")}</Text>
                  <Text>{dataset?.name || "-"}</Text>
                  {dataset?.physical_table ? <Text code>{dataset.physical_table}</Text> : null}
                </Space>
              ),
            },
          ]}
        />

        <Card
          extra={<Tag>{t("dataIngestion.dataUsage.readOnly")}</Tag>}
          size="small"
          title={t("dataIngestion.dataUsage.title")}
        >
          <Alert
            description={t("dataIngestion.dataUsage.description")}
            message={t("dataIngestion.dataUsage.managementHint")}
            showIcon
            style={{ marginBottom: 12 }}
            type="info"
          />
          {usageError ? (
            <Alert message={usageError} showIcon style={{ marginBottom: 12 }} type="error" />
          ) : null}
          {usageLoading ? (
            <div className={styles.previewLoading}>
              <Spin />
            </div>
          ) : usageTargets.length ? (
            <Space direction="vertical" size={10} style={{ width: "100%" }}>
              {usageTargets.map((target) => (
                <Card key={target.id} size="small" type="inner">
                  <Space align="start" direction="vertical" size={6} style={{ width: "100%" }}>
                    <Space wrap>
                      <Text strong>
                        {target.target_instance_display || target.target_instance_uk || "-"}
                      </Text>
                      <Tag color="green">
                        {t(`dataIngestion.dataUsage.kinds.${target.mount_kind}`)}
                      </Tag>
                      <Tag>{t(`dataIngestion.dataUsage.origins.${target.origin}`)}</Tag>
                      <Tag color={target.target_scope === "object_type" ? "blue" : "green"}>
                        {t(
                          target.target_scope === "object_type"
                            ? "dataIngestion.dataUsage.scopeObjectType"
                            : "dataIngestion.dataUsage.scopeInstance",
                        )}
                      </Tag>
                      {target.status !== "active" ? (
                        <Tag color={target.status === "orphaned" ? "error" : "warning"}>
                          {t(
                            target.status === "orphaned"
                              ? "dataIngestion.dataUsage.statusOrphaned"
                              : target.status === "asset_missing"
                                ? "dataIngestion.dataUsage.statusMissingAsset"
                                : "dataIngestion.dataUsage.statusStale",
                          )}
                        </Tag>
                      ) : null}
                    </Space>
                    {target.status !== "active" ? (
                      <Alert
                        message={t(
                          target.status === "orphaned"
                            ? "dataIngestion.dataUsage.statusOrphanedHint"
                            : target.status === "asset_missing"
                              ? "dataIngestion.dataUsage.statusMissingAssetHint"
                              : "dataIngestion.dataUsage.statusStaleHint",
                        )}
                        showIcon
                        type={target.status === "orphaned" ? "error" : "warning"}
                      />
                    ) : null}
                    <Descriptions column={2} size="small">
                      <Descriptions.Item label={t("dataIngestion.dataUsage.networkName")}>
                        {target.target_kn_name || target.target_kn_id}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.dataUsage.objectTypeName")}>
                        {target.target_object_type_name || target.target_object_type_id}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.dataUsage.mountedAt")}>
                        {formatTime(target.created_at)}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.dataUsage.identity")}>
                        <Space wrap>
                          {Object.entries(target.target_instance_key).map(([key, value]) => (
                            <Tag key={key}>
                              {key}: {String(value)}
                            </Tag>
                          ))}
                        </Space>
                      </Descriptions.Item>
                    </Descriptions>
                    <Button
                      icon={<ArrowRightOutlined />}
                      onClick={() => openUsageTarget(target)}
                      size="small"
                      type="link"
                    >
                      {t("dataIngestion.dataUsage.openInKnowledgeNetwork")}
                    </Button>
                  </Space>
                </Card>
              ))}
            </Space>
          ) : (
            <Empty
              description={t("dataIngestion.dataUsage.empty")}
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          )}
          {usageTotal > USAGE_PAGE_SIZE ? (
            <Pagination
              current={usagePage}
              pageSize={USAGE_PAGE_SIZE}
              showSizeChanger={false}
              total={usageTotal}
              onChange={(page) => setUsagePage(page)}
            />
          ) : null}
        </Card>

        {hasAssetRecord ? (
          <Card
            extra={
              <Button
                disabled={!canDownloadAsset}
                icon={<DownloadOutlined />}
                loading={downloadingAsset}
                onClick={() => void downloadSelectedAsset()}
              >
                {t("dataIngestion.provenance.downloadOriginal")}
              </Button>
            }
            size="small"
            title={t("dataIngestion.provenance.originalAsset")}
          >
            <Space direction="vertical" size={12} style={{ width: "100%" }}>
              <Descriptions bordered column={2} size="small">
                <Descriptions.Item label={t("dataIngestion.provenance.fileName")}>
                  {fileName}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.provenance.mediaType")}>
                  <Text code>{mediaType || "-"}</Text>
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.provenance.fileSize")}>
                  {selectedRun?.file_size ? `${Math.round(selectedRun.file_size / 1024)} KB` : "-"}
                </Descriptions.Item>
                <Descriptions.Item label={t("dataIngestion.provenance.sha256")}>
                  <Text code copyable={Boolean(selectedRun?.fingerprint)}>
                    {selectedRun?.fingerprint || "-"}
                  </Text>
                </Descriptions.Item>
                {locator.kind === "file" ? (
                  <>
                    <Descriptions.Item label={t("dataIngestion.provenance.sheet")}>
                      {sheetName || "-"}
                    </Descriptions.Item>
                    <Descriptions.Item label={t("dataIngestion.provenance.headerRow")}>
                      {headerRow === "-" ? "-" : headerRow}
                    </Descriptions.Item>
                    <Descriptions.Item label={t("dataIngestion.provenance.dataStartRow")}>
                      {dataStartRow === "-" ? "-" : dataStartRow}
                    </Descriptions.Item>
                    <Descriptions.Item label={t("dataIngestion.provenance.rowNumberLabel")}>
                      {locatorRow ?? "-"}
                    </Descriptions.Item>
                  </>
                ) : null}
                {(isImageAsset || isVideoAsset) && mediaStatus ? (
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
              </Descriptions>

              {!canDownloadAsset ? (
                <Alert
                  message={t("dataIngestion.provenance.assetUnavailable")}
                  showIcon
                  type="warning"
                />
              ) : mediaStatus?.validationStatus === "failed" ? (
                <Alert
                  description={
                    mediaStatus.warnings.join("; ") ||
                    t("dataIngestion.provenance.mediaValidationFailedHint")
                  }
                  message={t("dataIngestion.provenance.mediaValidationFailed")}
                  showIcon
                  type="error"
                />
              ) : assetError ? (
                <Alert message={assetError} showIcon type="error" />
              ) : assetLoading && inlineAssetKind !== "none" ? (
                <div className={styles.previewLoading}>
                  <Spin />
                </div>
              ) : inlineAssetKind === "image" && assetUrl ? (
                <img className={styles.assetImage} alt={fileName} src={assetUrl} />
              ) : inlineAssetKind === "pdf" && assetUrl ? (
                <iframe
                  className={styles.assetDocumentFrame}
                  src={assetUrl}
                  title={t("dataIngestion.provenance.pdfPreview")}
                />
              ) : inlineAssetKind === "video" && assetUrl ? (
                <>
                  <Alert
                    description={t("dataIngestion.provenance.videoPreviewHint")}
                    message={
                      mediaStatus?.browserPreviewSupported === false
                        ? t("dataIngestion.provenance.compatiblePreview")
                        : t("dataIngestion.provenance.nativePreview")
                    }
                    showIcon
                    type="info"
                  />
                  <video className={styles.assetVideo} controls src={assetUrl} />
                </>
              ) : isDocumentAsset && !isPdfAsset ? (
                <Alert
                  message={t("dataIngestion.provenance.documentPreviewHint")}
                  showIcon
                  type="info"
                />
              ) : null}

              {isDocumentAsset ? (
                <div>
                  <Text strong>{t("dataIngestion.provenance.extractedText")}</Text>
                  {textPreview ? (
                    <pre className={styles.documentText}>{textPreview}</pre>
                  ) : (
                    <Empty
                      description={t("dataIngestion.provenance.noExtractedText")}
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                    />
                  )}
                </div>
              ) : null}
            </Space>
          </Card>
        ) : null}

        <Descriptions
          bordered
          column={2}
          size="small"
          title={t("dataIngestion.provenance.evidence")}
        >
          <Descriptions.Item label={t("dataIngestion.provenance.stableRecordId")}>
            <EllipsisCodeCell copyable value={selectedRecord.stable_record_id || "-"} />
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.provenance.recordKey")}>
            <Text code>{selectedRecord.record_key || "-"}</Text>
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.provenance.sourceId")}>
            <Text code>{effectiveSourceId || "-"}</Text>
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.provenance.sourceObject")}>
            <Text copyable={Boolean(effectiveSourceObject)}>{effectiveSourceObject || "-"}</Text>
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.provenance.dataType")}>
            {selectedRecord.data_type || "-"}
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.provenance.ingestedAt")}>
            {formatTime(selectedRecord.created_at)}
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.provenance.incrementalRange")} span={2}>
            {selectedRun
              ? `${selectedRun.incremental_cursor_before || "-"} → ${
                  selectedRun.incremental_cursor_after || "-"
                }`
              : "-"}
          </Descriptions.Item>
        </Descriptions>

        <Card size="small">
          <Tabs
            items={[
              {
                key: "raw",
                label: t("dataIngestion.provenance.rawData"),
                children: Object.prototype.hasOwnProperty.call(locator, "raw_payload") ? (
                  <pre className={styles.codeBlock}>{formatJson(locator.raw_payload)}</pre>
                ) : (
                  <Alert
                    description={t("dataIngestion.provenance.rawDataMissingHint")}
                    message={t("dataIngestion.provenance.rawDataMissing")}
                    showIcon
                    type="warning"
                  />
                ),
              },
              {
                key: "clean",
                label: t("dataIngestion.provenance.cleanedData"),
                children: (
                  <pre className={styles.codeBlock}>{formatJson(selectedRecord.payload)}</pre>
                ),
              },
              {
                key: "source",
                label: t("dataIngestion.provenance.sourceAndLocator"),
                children: (
                  <>
                    {Object.keys(locator).length ? (
                      <Descriptions bordered column={2} size="small">
                        {Object.entries(locator).map(([key, value]) => (
                          <Descriptions.Item key={key} label={key}>
                            <Text code>{formatScalar(value)}</Text>
                          </Descriptions.Item>
                        ))}
                      </Descriptions>
                    ) : (
                      <Empty
                        description={t("dataIngestion.provenance.noLocator")}
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                      />
                    )}
                    <pre className={styles.codeBlock}>{formatJson(locator)}</pre>
                  </>
                ),
              },
            ]}
          />
        </Card>
      </Space>
    </Card>
  ) : null;

  return (
    <Drawer
      destroyOnClose
      onClose={onClose}
      open={open}
      title={`${t("dataIngestion.provenance.title")} · ${dataset?.name ?? ""}`}
      width="min(1180px, 96vw)"
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        {selectedRecord ? (
          recordDetail
        ) : (
          <>
            <Alert
              description={t("dataIngestion.provenance.description")}
              message={t("dataIngestion.provenance.entryHint")}
              showIcon
              type="info"
            />

            <Descriptions bordered column={3} size="small">
              <Descriptions.Item label={t("dataIngestion.provenance.space")}>
                {spaceName || "-"}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.provenance.dataset")}>
                {dataset?.name || "-"}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.provenance.storage")}>
                <Space size={6}>
                  <Tag>{dataset?.storage_mode || "-"}</Tag>
                  {effectiveTableName ? <Tag>{effectiveTableName}</Tag> : null}
                  {dataset?.physical_table ? <Text code>{dataset.physical_table}</Text> : null}
                </Space>
              </Descriptions.Item>
            </Descriptions>

            <Card
              extra={
                <Button
                  icon={<ReloadOutlined />}
                  loading={recordsLoading}
                  onClick={() => void loadRecords(recordsPage)}
                >
                  {t("dataIngestion.actions.refresh")}
                </Button>
              }
              title={t("dataIngestion.provenance.recordsTitle")}
            >
              {recordsError ? <Alert message={recordsError} showIcon type="error" /> : null}
              <Table
                columns={recordColumns}
                dataSource={records}
                loading={recordsLoading}
                locale={{ emptyText: t("dataIngestion.provenance.empty") }}
                pagination={{
                  current: recordsPage,
                  pageSize: PAGE_SIZE,
                  total: recordsTotal,
                  onChange: (page) => void loadRecords(page),
                }}
                rowKey="id"
                scroll={{ x: 1000 }}
                size="small"
                tableLayout="fixed"
              />
            </Card>
          </>
        )}
      </Space>
    </Drawer>
  );
}
