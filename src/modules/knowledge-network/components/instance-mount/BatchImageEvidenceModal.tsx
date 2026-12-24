/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  FileExcelOutlined,
  FileTextOutlined,
  LinkOutlined,
  PictureOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { Alert, Button, Image, Modal, Radio, Select, Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
  DataIngestionSpace,
} from "@/modules/data-ingestion/types/data-ingestion";
import {
  assignBatchEvidenceTarget,
  batchImageFilename,
  buildBatchEvidenceMountPayloads,
  imageFileMatchKey,
  isBatchImageRecord,
  isImageCapableDataset,
  matchBatchImageEvidence,
  parseBatchImageMappingCsv,
  type BatchEvidenceImage,
  type BatchEvidenceInstance,
  type BatchEvidenceMapping,
  type BatchEvidenceMatch,
} from "@/modules/knowledge-network/services/instance-evidence-batch.service";
import { instanceMountService } from "@/modules/knowledge-network/services/instance-mount.service";
import {
  getKnowledgeNetworkObjectTypeDetail,
  listKnowledgeNetworkObjectTypes,
  listObjectTypeInstancesForMount,
} from "@/modules/knowledge-network/services/object-type.service";
import {
  buildInstanceIdentityFromSampleRow,
  formatSampleRowLabel,
} from "@/modules/knowledge-network/lib/object-type-instance-identity";
import type { ObjectTypeDetail } from "@/modules/knowledge-network/types/object-type";

import styles from "./BatchImageEvidenceModal.module.css";

const { Text } = Typography;
const EVIDENCE_DATASET_PREFIX = "实例图片证据-";
const INSTANCE_PAGE_SIZE = 100;
const MAX_INSTANCE_ROWS = 1000;
const RECORD_PAGE_SIZE = 100;
const MAX_RECORD_PAGES = 20;
const MOUNT_PAGE_SIZE = 100;

type ObjectTypeOption = {
  id: string;
  name: string;
};

interface BatchImageEvidenceModalProps {
  initialObjectTypeId?: string;
  networkId: string;
  onCancel: () => void;
  onCompleted: (count: number) => void;
  open: boolean;
}

function identityValue(instance: BatchEvidenceInstance) {
  return JSON.stringify([instance.objectTypeId, instance.identity]);
}

function instanceKeyLabel(instance: BatchEvidenceInstance) {
  return Object.values(instance.identity).map(String).join(" / ");
}

function instanceOptions(instances: BatchEvidenceInstance[]) {
  return instances.map((item) => ({
    label: `${item.display} · ${instanceKeyLabel(item)}`,
    value: identityValue(item),
  }));
}

function BatchImageThumbnail({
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
        if (active) setUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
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
    return (
      <span className={styles.thumbnailFallback}>
        <PictureOutlined />
      </span>
    );
  }
  return (
    <Image
      alt={batchImageFilename(record)}
      height={44}
      preview
      src={url}
      style={{ borderRadius: 7, objectFit: "cover" }}
      width={52}
    />
  );
}

async function loadAllInstances(networkId: string, objectTypeId: string) {
  const rows: Array<Record<string, string | number>> = [];
  let offset = 0;
  while (offset < MAX_INSTANCE_ROWS) {
    const page = await listObjectTypeInstancesForMount(networkId, objectTypeId, {
      limit: INSTANCE_PAGE_SIZE,
      offset,
    });
    rows.push(...page.rows);
    offset += page.rows.length;
    if (
      page.rows.length === 0 ||
      page.rows.length < INSTANCE_PAGE_SIZE ||
      rows.length >= page.total
    ) {
      break;
    }
  }
  return rows.slice(0, MAX_INSTANCE_ROWS);
}

async function loadImageRecords(spaceId: string, datasetId: string) {
  const images: DataIngestionDatasetRecord[] = [];
  for (let page = 1; page <= MAX_RECORD_PAGES; page += 1) {
    const result = await dataIngestionService.listRecordsForSpace(spaceId, datasetId, {
      page,
      pageSize: RECORD_PAGE_SIZE,
    });
    images.push(...result.items.filter(isBatchImageRecord));
    if (result.items.length === 0 || page * RECORD_PAGE_SIZE >= result.total) {
      break;
    }
  }
  return images;
}

async function loadExistingMediaMounts(networkId: string) {
  const mounts: Awaited<ReturnType<typeof instanceMountService.listByObjectType>> = [];
  for (let page = 1; page <= 20; page += 1) {
    const result = await instanceMountService.listMediaEvidence({
      includeUnhealthy: true,
      page,
      pageSize: MOUNT_PAGE_SIZE,
      targetKnId: networkId,
    });
    mounts.push(...result.items);
    if (result.items.length === 0 || page * MOUNT_PAGE_SIZE >= result.total) {
      break;
    }
  }
  return mounts;
}

export function BatchImageEvidenceModal({
  initialObjectTypeId,
  networkId,
  onCancel,
  onCompleted,
  open,
}: BatchImageEvidenceModalProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const mappingInputRef = useRef<HTMLInputElement | null>(null);
  const [spaces, setSpaces] = useState<DataIngestionSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [datasets, setDatasets] = useState<DataIngestionDataset[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [objectTypes, setObjectTypes] = useState<ObjectTypeOption[]>([]);
  const [objectTypeId, setObjectTypeId] = useState("");
  const [targetDetail, setTargetDetail] = useState<ObjectTypeDetail | null>(null);
  const [matchProperty, setMatchProperty] = useState("");
  const [targetInstances, setTargetInstances] = useState<BatchEvidenceInstance[]>([]);
  const [existingMounts, setExistingMounts] = useState<
    Awaited<ReturnType<typeof instanceMountService.listByObjectType>>
  >([]);
  const [records, setRecords] = useState<DataIngestionDatasetRecord[]>([]);
  const [matchMode, setMatchMode] = useState<"filename" | "mapping">("filename");
  const [mappingRows, setMappingRows] = useState<BatchEvidenceMapping[] | null>(null);
  const [mappingFileName, setMappingFileName] = useState("");
  const [mappingError, setMappingError] = useState("");
  const [manualTargets, setManualTargets] = useState<Record<string, BatchEvidenceInstance>>({});
  const [selectedImageIds, setSelectedImageIds] = useState<Set<string>>(new Set());
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [loadingTarget, setLoadingTarget] = useState(false);
  const [loadingDatasets, setLoadingDatasets] = useState(false);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setSpaces([]);
    setSpaceId("");
    setDatasets([]);
    setDatasetId("");
    setObjectTypes([]);
    setObjectTypeId(initialObjectTypeId ?? "");
    setTargetDetail(null);
    setMatchProperty("");
    setTargetInstances([]);
    setExistingMounts([]);
    setRecords([]);
    setMatchMode("filename");
    setMappingRows(null);
    setMappingFileName("");
    setMappingError("");
    setManualTargets({});
    setSelectedImageIds(new Set());
    setError("");
    setLoadingConfig(true);
    void Promise.all([
      dataIngestionService.listDataSpaces(),
      listKnowledgeNetworkObjectTypes(networkId),
    ])
      .then(([loadedSpaces, loadedTypes]) => {
        if (!active) return;
        setSpaces(loadedSpaces);
        const initialSpace =
          loadedSpaces.find((item) => item.is_default && item.status === "ready") ??
          loadedSpaces.find((item) => item.status === "ready");
        if (initialSpace) setSpaceId(initialSpace.id);
        const nextTypes = loadedTypes.map((item) => ({ id: item.id, name: item.name }));
        setObjectTypes(nextTypes);
        if (!initialObjectTypeId && nextTypes.length === 1) {
          setObjectTypeId(nextTypes[0].id);
        }
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, [initialObjectTypeId, networkId, open]);

  useEffect(() => {
    if (!open || !spaceId) {
      setDatasets([]);
      setDatasetId("");
      return;
    }
    let active = true;
    setLoadingDatasets(true);
    setDatasets([]);
    setDatasetId("");
    setRecords([]);
    setError("");
    void dataIngestionService
      .listDatasetsForSpace(spaceId)
      .then((items) => {
        if (!active) return;
        setDatasets(items);
        const mediaDatasets = items.filter(isImageCapableDataset);
        const preferred =
          mediaDatasets.find((item) => item.name === `${EVIDENCE_DATASET_PREFIX}${networkId}`) ??
          (mediaDatasets.length === 1 ? mediaDatasets[0] : null);
        if (preferred) setDatasetId(preferred.id);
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
  }, [networkId, open, spaceId]);

  useEffect(() => {
    if (!open || !spaceId || !datasetId) {
      setRecords([]);
      setLoadingRecords(false);
      return;
    }
    let active = true;
    setLoadingRecords(true);
    setRecords([]);
    setError("");
    void loadImageRecords(spaceId, datasetId)
      .then((items) => {
        if (active) setRecords(items);
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoadingRecords(false);
      });
    return () => {
      active = false;
    };
  }, [datasetId, open, spaceId]);

  useEffect(() => {
    if (!open || !objectTypeId) {
      setTargetDetail(null);
      setMatchProperty("");
      setTargetInstances([]);
      setExistingMounts([]);
      setLoadingTarget(false);
      return;
    }
    let active = true;
    setLoadingTarget(true);
    setTargetDetail(null);
    setMatchProperty("");
    setTargetInstances([]);
    setExistingMounts([]);
    setManualTargets({});
    setSelectedImageIds(new Set());
    setError("");
    void Promise.all([
      getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId),
      loadAllInstances(networkId, objectTypeId),
      loadExistingMediaMounts(networkId).catch(() => []),
    ])
      .then(([detail, rows, mounts]) => {
        if (!active || !detail) return;
        const primaryKeys = detail.primaryKeys ?? [];
        const nextInstances = rows.flatMap((row): BatchEvidenceInstance[] => {
          const standardIdentity = buildInstanceIdentityFromSampleRow(row, primaryKeys);
          const fallbackId = row._instance_id ?? row.id;
          const identity =
            standardIdentity ??
            (primaryKeys.length === 0 && fallbackId !== undefined ? { id: fallbackId } : null);
          if (!identity) return [];
          return [
            {
              display: formatSampleRowLabel(row, primaryKeys, detail.displayKey ?? ""),
              identity,
              objectTypeId,
              objectTypeName: detail.name,
              row,
            },
          ];
        });
        setTargetDetail(detail);
        setMatchProperty(primaryKeys[0] ?? "id");
        setTargetInstances(nextInstances);
        setExistingMounts(mounts);
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoadingTarget(false);
      });
    return () => {
      active = false;
    };
  }, [networkId, objectTypeId, open]);

  const mediaDatasets = useMemo(() => datasets.filter(isImageCapableDataset), [datasets]);
  const selectedSpace = spaces.find((item) => item.id === spaceId) ?? null;
  const selectedDataset = mediaDatasets.find((item) => item.id === datasetId) ?? null;
  const images = useMemo<BatchEvidenceImage[]>(
    () => records.map((record) => ({ filename: batchImageFilename(record), record })),
    [records],
  );
  const objectTypeName =
    objectTypes.find((item) => item.id === objectTypeId)?.name ?? targetDetail?.name ?? "";

  const baseMatches = useMemo<BatchEvidenceMatch[]>(() => {
    if (!targetDetail || images.length === 0) return [];
    if (matchMode === "mapping" && mappingRows === null) {
      return images.map((image) => ({
        candidates: [],
        image,
        reason: t("knowledgeNetwork.instanceMount.batch.mappingRequired"),
        sourceKey: imageFileMatchKey(image.filename),
        status: "unmatched",
      }));
    }
    return matchBatchImageEvidence({
      existingMounts,
      images,
      instances: targetInstances,
      mappingRows: matchMode === "mapping" ? mappingRows : null,
      matchProperty: matchProperty || targetDetail.primaryKeys[0] || "id",
      targetObjectTypeId: objectTypeId,
      targetObjectTypeName: objectTypeName,
    });
  }, [
    existingMounts,
    images,
    mappingRows,
    matchMode,
    matchProperty,
    objectTypeId,
    objectTypeName,
    targetDetail,
    targetInstances,
    t,
  ]);

  useEffect(() => {
    setManualTargets({});
    setSelectedImageIds(
      new Set(
        baseMatches.filter((item) => item.status === "ready").map((item) => item.image.record.id),
      ),
    );
  }, [baseMatches]);

  const matches = useMemo<BatchEvidenceMatch[]>(
    () =>
      baseMatches.map((item) => {
        const manual = manualTargets[item.image.record.id];
        return manual ? assignBatchEvidenceTarget(item, manual, existingMounts) : item;
      }),
    [baseMatches, existingMounts, manualTargets],
  );

  const readyCount = matches.filter((item) => item.status === "ready").length;
  const attentionCount = matches.filter(
    (item) => item.status === "unmatched" || item.status === "multiple",
  ).length;
  const alreadyMountedCount = matches.filter((item) => item.status === "already_mounted").length;

  function changeManualTarget(match: BatchEvidenceMatch, targetValue?: string) {
    const imageId = match.image.record.id;
    if (!targetValue) {
      setManualTargets((current) => {
        const next = { ...current };
        delete next[imageId];
        return next;
      });
      setSelectedImageIds((current) => {
        const next = new Set(current);
        next.delete(imageId);
        return next;
      });
      return;
    }
    const target = targetInstances.find((item) => identityValue(item) === targetValue);
    if (!target) return;
    const assigned = assignBatchEvidenceTarget(match, target, existingMounts);
    setManualTargets((current) => ({ ...current, [imageId]: target }));
    setSelectedImageIds((current) => {
      const next = new Set(current);
      if (assigned.status === "ready") next.add(imageId);
      else next.delete(imageId);
      return next;
    });
  }

  async function loadMappingFile(file: File) {
    setMappingError("");
    try {
      const parsed = parseBatchImageMappingCsv(await file.text());
      setMappingRows(parsed);
      setMappingFileName(file.name);
    } catch (parseError) {
      setMappingRows(null);
      setMappingFileName("");
      setMappingError(extractRequestErrorMessage(parseError));
    }
  }

  function downloadMappingTemplate() {
    const blob = new Blob(["\uFEFF图片文件名,对象类型,实例主键\nNP001.png,商品,NP001\n"], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "批量图片关联映射模板.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function submit() {
    if (!selectedSpace || !selectedDataset) return;
    const selectedMatches = matches.filter(
      (item) =>
        item.status === "ready" && item.target && selectedImageIds.has(item.image.record.id),
    );
    const payloads = buildBatchEvidenceMountPayloads({
      dataset: selectedDataset,
      matches: selectedMatches,
      networkId,
      space: selectedSpace,
    });
    if (payloads.length === 0) return;

    setSubmitting(true);
    setError("");
    try {
      const results = await instanceMountService.batchCreateAll(payloads);
      const mounts = results.flatMap((item) => (item.mount ? [item.mount] : []));
      const failures = results.filter((item) => !item.mount);
      if (mounts.length > 0) {
        message.success(
          t("knowledgeNetwork.instanceMount.batch.success", {
            count: mounts.length,
          }),
        );
      }
      if (failures.length > 0) {
        setError(
          t("knowledgeNetwork.instanceMount.batch.partialFailure", {
            failed: failures.length,
            firstError: failures[0]?.error || "-",
            success: mounts.length,
          }),
        );
        return;
      }
      if (mounts.length > 0) {
        onCompleted(mounts.length);
      }
    } catch (submitError) {
      setError(extractRequestErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  const columns: ColumnsType<BatchEvidenceMatch> = [
    {
      key: "image",
      render: (_value, item) => (
        <Space align="center" size={10}>
          <BatchImageThumbnail record={item.image.record} spaceId={spaceId} />
          <Space direction="vertical" size={0}>
            <Text strong ellipsis={{ tooltip: item.image.filename }}>
              {item.image.filename}
            </Text>
            <Text style={{ fontSize: 11 }} type="secondary">
              {t("knowledgeNetwork.instanceMount.batch.sourceKey")}: {item.sourceKey}
            </Text>
          </Space>
        </Space>
      ),
      title: t("knowledgeNetwork.instanceMount.batch.imageColumn"),
      width: 250,
    },
    {
      key: "status",
      render: (_value, item) => {
        const label =
          item.status === "ready"
            ? t("knowledgeNetwork.instanceMount.batch.statusReady")
            : item.status === "already_mounted"
              ? t("knowledgeNetwork.instanceMount.batch.statusAlready")
              : item.status === "multiple"
                ? t("knowledgeNetwork.instanceMount.batch.statusMultiple")
                : t("knowledgeNetwork.instanceMount.batch.statusUnmatched");
        const color =
          item.status === "ready"
            ? "success"
            : item.status === "already_mounted"
              ? "default"
              : item.status === "multiple"
                ? "purple"
                : "warning";
        return (
          <Space direction="vertical" size={2}>
            <Tag color={color}>{label}</Tag>
            <Text style={{ fontSize: 11 }} type="secondary">
              {item.reason}
            </Text>
          </Space>
        );
      },
      title: t("knowledgeNetwork.instanceMount.batch.resultColumn"),
      width: 170,
    },
    {
      key: "target",
      render: (_value, item) => {
        if (item.status === "already_mounted" && item.target) {
          return (
            <Space direction="vertical" size={0}>
              <Text strong>{item.target.display}</Text>
              <Text style={{ fontSize: 11 }} type="secondary">
                {instanceKeyLabel(item.target)}
              </Text>
            </Space>
          );
        }
        return (
          <Select
            aria-label={`${t(
              "knowledgeNetwork.instanceMount.batch.chooseTarget",
            )} ${item.image.filename}`}
            filterOption={(input, option) =>
              String(option?.label ?? "")
                .toLocaleLowerCase()
                .includes(input.toLocaleLowerCase())
            }
            onChange={(value) => changeManualTarget(item, value)}
            optionFilterProp="label"
            options={instanceOptions(targetInstances)}
            placeholder={t("knowledgeNetwork.instanceMount.batch.chooseTarget")}
            showSearch
            style={{ width: "100%" }}
            value={item.target ? identityValue(item.target) : undefined}
          />
        );
      },
      title: t("knowledgeNetwork.instanceMount.batch.targetColumn"),
      width: 310,
    },
  ];

  return (
    <Modal
      cancelText={t("knowledgeNetwork.instanceMount.cancel")}
      className={styles.modal}
      footer={
        <div className={styles.footer}>
          <Text type="secondary">{t("knowledgeNetwork.instanceMount.batch.footerHint")}</Text>
          <Space>
            <Button onClick={onCancel}>{t("knowledgeNetwork.instanceMount.cancel")}</Button>
            <Button
              disabled={selectedImageIds.size === 0 || loadingTarget}
              icon={<LinkOutlined />}
              loading={submitting}
              onClick={() => void submit()}
              type="primary"
            >
              {t("knowledgeNetwork.instanceMount.batch.submit", {
                count: selectedImageIds.size,
              })}
            </Button>
          </Space>
        </div>
      }
      onCancel={onCancel}
      open={open}
      title={t("knowledgeNetwork.instanceMount.batch.title")}
      width="min(1280px, 96vw)"
    >
      <div className={styles.body}>
        <div className={styles.intro}>
          <div className={styles.introIcon}>
            <PictureOutlined />
          </div>
          <div>
            <strong>{t("knowledgeNetwork.instanceMount.batch.introTitle")}</strong>
            <p>{t("knowledgeNetwork.instanceMount.batch.description")}</p>
          </div>
        </div>

        {error ? <Alert message={error} showIcon type="error" /> : null}
        {mappingError ? <Alert message={mappingError} showIcon type="error" /> : null}

        <section className={styles.controlSection}>
          <div className={styles.sectionLabel}>
            <span>1</span>
            {t("knowledgeNetwork.instanceMount.batch.defineMatch")}
          </div>
          <div className={styles.controlGrid}>
            <label className={styles.field}>
              <span>{t("knowledgeNetwork.instanceMount.batch.targetObject")}</span>
              <Select
                aria-label={t("knowledgeNetwork.instanceMount.batch.targetObject")}
                loading={loadingConfig}
                onChange={(value) => setObjectTypeId(value)}
                options={objectTypes.map((item) => ({
                  label: item.name,
                  value: item.id,
                }))}
                placeholder={t("knowledgeNetwork.instanceMount.batch.targetPlaceholder")}
                showSearch
                value={objectTypeId || undefined}
              />
            </label>
            <label className={styles.field}>
              <span>{t("knowledgeNetwork.instanceMount.batch.matchProperty")}</span>
              <Select
                aria-label={t("knowledgeNetwork.instanceMount.batch.matchProperty")}
                disabled={!targetDetail}
                loading={loadingTarget}
                onChange={setMatchProperty}
                options={
                  targetDetail
                    ? (targetDetail.primaryKeys.length > 0 ? targetDetail.primaryKeys : ["id"]).map(
                        (key) => ({
                          label:
                            key === "id" && targetDetail.primaryKeys.length === 0
                              ? t("knowledgeNetwork.instanceMount.batch.systemInstanceId")
                              : key,
                          value: key,
                        }),
                      )
                    : []
                }
                value={matchProperty || undefined}
              />
            </label>
          </div>
          <div className={styles.modeRow}>
            <Radio.Group
              buttonStyle="solid"
              onChange={(event) => setMatchMode(event.target.value as "filename" | "mapping")}
              optionType="button"
              options={[
                {
                  label: t("knowledgeNetwork.instanceMount.batch.byFilename"),
                  value: "filename",
                },
                {
                  label: t("knowledgeNetwork.instanceMount.batch.byMapping"),
                  value: "mapping",
                },
              ]}
              value={matchMode}
            />
            <Text type="secondary">
              {matchMode === "filename"
                ? t("knowledgeNetwork.instanceMount.batch.filenameHint", {
                    field: matchProperty,
                  })
                : t("knowledgeNetwork.instanceMount.batch.mappingHint")}
            </Text>
          </div>
          {matchMode === "mapping" ? (
            <div className={styles.mappingBar}>
              <input
                accept=".csv,text/csv"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void loadMappingFile(file);
                }}
                ref={mappingInputRef}
                type="file"
              />
              <Button icon={<UploadOutlined />} onClick={() => mappingInputRef.current?.click()}>
                {t("knowledgeNetwork.instanceMount.batch.uploadMapping")}
              </Button>
              <Button icon={<FileExcelOutlined />} onClick={downloadMappingTemplate} type="link">
                {t("knowledgeNetwork.instanceMount.batch.downloadTemplate")}
              </Button>
              {mappingFileName ? (
                <Tag icon={<FileTextOutlined />} color="blue">
                  {t("knowledgeNetwork.instanceMount.batch.mappingLoaded", {
                    count: mappingRows?.length ?? 0,
                    name: mappingFileName,
                  })}
                </Tag>
              ) : null}
              <Text type="secondary">
                {t("knowledgeNetwork.instanceMount.batch.templateColumns")}
              </Text>
            </div>
          ) : null}
        </section>

        <section className={styles.controlSection}>
          <div className={styles.sectionLabel}>
            <span>2</span>
            {t("knowledgeNetwork.instanceMount.batch.chooseImages")}
          </div>
          <div className={styles.controlGrid}>
            <label className={styles.field}>
              <span>{t("knowledgeNetwork.instanceMount.batch.dataSpace")}</span>
              <Select
                aria-label={t("knowledgeNetwork.instanceMount.batch.dataSpace")}
                onChange={setSpaceId}
                options={spaces.map((item) => ({
                  disabled: item.status !== "ready",
                  label: item.name,
                  value: item.id,
                }))}
                value={spaceId || undefined}
              />
            </label>
            <label className={styles.field}>
              <span>{t("knowledgeNetwork.instanceMount.batch.mediaDataset")}</span>
              <Select
                aria-label={t("knowledgeNetwork.instanceMount.batch.mediaDataset")}
                disabled={!spaceId}
                loading={loadingDatasets}
                onChange={(value) => {
                  setDatasetId(value);
                  setRecords([]);
                  setMappingRows((current) => (matchMode === "mapping" ? current : null));
                }}
                options={mediaDatasets.map((item) => ({
                  label: item.name,
                  value: item.id,
                }))}
                placeholder={t("knowledgeNetwork.instanceMount.batch.datasetPlaceholder")}
                value={datasetId || undefined}
              />
            </label>
          </div>
          {!loadingDatasets && spaceId && mediaDatasets.length === 0 ? (
            <Alert
              message={t("knowledgeNetwork.instanceMount.batch.noMediaDataset")}
              showIcon
              type="warning"
            />
          ) : null}
        </section>

        <section className={styles.resultSection}>
          <div className={styles.resultHeader}>
            <div className={styles.sectionLabel}>
              <span>3</span>
              {t("knowledgeNetwork.instanceMount.batch.reviewMatches")}
            </div>
            <div className={styles.summaryStrip}>
              <div className={`${styles.metric} ${styles.metricImage}`}>
                <span>{t("knowledgeNetwork.instanceMount.batch.metricImages")}</span>
                <b>{images.length}</b>
              </div>
              <div className={`${styles.metric} ${styles.metricReady}`}>
                <span>{t("knowledgeNetwork.instanceMount.batch.metricReady")}</span>
                <b>{readyCount}</b>
              </div>
              <div className={`${styles.metric} ${styles.metricAttention}`}>
                <span>{t("knowledgeNetwork.instanceMount.batch.metricAttention")}</span>
                <b>{attentionCount}</b>
              </div>
              <div className={`${styles.metric} ${styles.metricMounted}`}>
                <span>{t("knowledgeNetwork.instanceMount.batch.metricLinked")}</span>
                <b>{alreadyMountedCount}</b>
              </div>
            </div>
          </div>

          {!objectTypeId ? (
            <Alert
              message={t("knowledgeNetwork.instanceMount.batch.selectTargetFirst")}
              showIcon
              type="info"
            />
          ) : null}
          {loadingTarget || loadingRecords ? (
            <div className={styles.loading}>
              <span>{t("knowledgeNetwork.instanceMount.batch.matching")}</span>
              <div className={styles.loadingBar} />
            </div>
          ) : matches.length === 0 ? (
            <Alert
              message={t("knowledgeNetwork.instanceMount.batch.noImages")}
              showIcon
              type="info"
            />
          ) : (
            <Table<BatchEvidenceMatch>
              columns={columns}
              dataSource={matches}
              pagination={{
                hideOnSinglePage: true,
                pageSize: 8,
                showSizeChanger: false,
              }}
              rowKey={(item) => item.image.record.id}
              rowSelection={{
                getCheckboxProps: (item) => ({
                  disabled: item.status !== "ready",
                }),
                onChange: (keys) => {
                  setSelectedImageIds(new Set(keys.map(String)));
                },
                preserveSelectedRowKeys: true,
                selectedRowKeys: Array.from(selectedImageIds),
              }}
              scroll={{ x: 760 }}
              size="small"
            />
          )}
        </section>
      </div>
    </Modal>
  );
}
