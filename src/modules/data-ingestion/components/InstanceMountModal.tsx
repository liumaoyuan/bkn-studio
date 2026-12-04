/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  Alert,
  Descriptions,
  Input,
  Modal,
  Pagination,
  Radio,
  Select,
  Space,
  Table,
  Tag,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { instanceMountService } from "@/modules/data-ingestion/services/instance-mount.service";
import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
  DataIngestionMountKind,
} from "@/modules/data-ingestion/types/data-ingestion";
import {
  buildInstanceIdentityFromSampleRow,
  formatSampleRowLabel,
} from "@/modules/knowledge-network/lib/object-type-instance-identity";
import {
  getKnowledgeNetworkObjectTypeDetail,
  listKnowledgeNetworkObjectTypes,
  listObjectTypeInstancesForMount,
} from "@/modules/knowledge-network/services/object-type.service";
import { listKnowledgeNetworks } from "@/modules/knowledge-network/services/network.service";
import type {
  KnowledgeNetworkObjectTypeRecord,
  KnowledgeNetworkRecord,
  ObjectTypeDetail,
} from "@/modules/knowledge-network/types/knowledge-network";

const INSTANCE_PAGE_SIZE = 20;

type InstanceRow = Record<string, string | number>;

interface InstanceMountModalProps {
  dataset: DataIngestionDataset;
  onCancel: () => void;
  onMounted: (complete: boolean) => void;
  open: boolean;
  record: DataIngestionDatasetRecord | null;
  spaceId: string;
  spaceName: string;
}

function payloadString(record: DataIngestionDatasetRecord | null, key: string) {
  const value = record?.payload[key];
  return typeof value === "string" ? value : "";
}

function sourcePreview(record: DataIngestionDatasetRecord | null) {
  if (!record) {
    return "";
  }
  const textPreview = payloadString(record, "text_preview");
  if (textPreview) {
    return textPreview.slice(0, 1200);
  }
  const recognizedText = payloadString(record, "recognized_text");
  if (recognizedText) {
    return recognizedText.slice(0, 1200);
  }
  try {
    return JSON.stringify(record.payload, null, 2).slice(0, 1200);
  } catch {
    return "";
  }
}

function displayCellValue(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "-";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "-";
  }
}

function mountTargetKey(
  networkId: string,
  objectTypeId: string,
  identity: Record<string, unknown>,
  targetScope: "object_type" | "instance",
) {
  const canonical = Object.fromEntries(
    Object.entries(identity)
      .map(([key, value]) => {
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
          return [key, String(value)] as const;
        }
        try {
          return [key, value == null ? "" : (JSON.stringify(value) ?? "")] as const;
        } catch {
          return [key, ""] as const;
        }
      })
      .sort(([left], [right]) => left.localeCompare(right)),
  );
  return `${targetScope}:${networkId}:${objectTypeId}:${JSON.stringify(canonical)}`;
}

export function InstanceMountModal({
  dataset,
  onCancel,
  onMounted,
  open,
  record,
  spaceId,
  spaceName,
}: InstanceMountModalProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [networks, setNetworks] = useState<KnowledgeNetworkRecord[]>([]);
  const [objectTypes, setObjectTypes] = useState<KnowledgeNetworkObjectTypeRecord[]>([]);
  const [networkId, setNetworkId] = useState("");
  const [objectTypeId, setObjectTypeId] = useState("");
  const [objectType, setObjectType] = useState<ObjectTypeDetail | null>(null);
  const [targetScope, setTargetScope] = useState<"instance" | "object_type">("instance");
  const [instanceRows, setInstanceRows] = useState<InstanceRow[]>([]);
  const [instancePage, setInstancePage] = useState(1);
  const [instanceTotal, setInstanceTotal] = useState(0);
  const [selectedRowsByKey, setSelectedRowsByKey] = useState<Record<string, InstanceRow>>({});
  const [existingMountKeys, setExistingMountKeys] = useState<Set<string>>(new Set());
  const [keyword, setKeyword] = useState("");
  const [loadingNetworks, setLoadingNetworks] = useState(false);
  const [loadingObjectTypes, setLoadingObjectTypes] = useState(false);
  const [loadingInstances, setLoadingInstances] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [mountKind, setMountKind] = useState<DataIngestionMountKind>("evidence");
  const [mountReason, setMountReason] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }
    setNetworkId("");
    setObjectTypeId("");
    setObjectType(null);
    setTargetScope("instance");
    setObjectTypes([]);
    setInstanceRows([]);
    setInstancePage(1);
    setInstanceTotal(0);
    setSelectedRowsByKey({});
    setExistingMountKeys(new Set());
    setKeyword("");
    setError("");
    setMountKind("evidence");
    setMountReason("");
    setLoadingNetworks(true);
    let active = true;
    void listKnowledgeNetworks({
      keyword: "",
      page: 1,
      pageSize: 200,
      sortBy: "updateTime",
    })
      .then((result) => {
        if (active) setNetworks(result.items);
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoadingNetworks(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !record) {
      setExistingMountKeys(new Set());
      return;
    }
    let active = true;
    void instanceMountService
      .listByRecord({
        sourceSpaceId: spaceId,
        datasetId: dataset.id,
        recordId: record.id,
        stableRecordId: record.stable_record_id,
      })
      .then((mounts) => {
        if (!active) return;
        setExistingMountKeys(
          new Set(
            mounts.map((mount) =>
              mountTargetKey(
                mount.target_kn_id,
                mount.target_object_type_id,
                mount.target_instance_key,
                mount.target_scope,
              ),
            ),
          ),
        );
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      });
    return () => {
      active = false;
    };
  }, [dataset.id, open, record, spaceId]);

  useEffect(() => {
    if (!open || !networkId) {
      setObjectTypes([]);
      return;
    }
    setLoadingObjectTypes(true);
    setObjectTypeId("");
    setObjectType(null);
    setInstanceRows([]);
    setInstancePage(1);
    setInstanceTotal(0);
    setSelectedRowsByKey({});
    setError("");
    let active = true;
    void listKnowledgeNetworkObjectTypes(networkId, { skipErrorToast: true })
      .then((items) => {
        if (active) setObjectTypes(items);
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoadingObjectTypes(false);
      });
    return () => {
      active = false;
    };
  }, [networkId, open]);

  useEffect(() => {
    if (!open || !networkId || !objectTypeId) {
      setObjectType(null);
      setInstanceRows([]);
      setInstanceTotal(0);
      return;
    }
    setObjectType(null);
    setInstanceRows([]);
    setInstancePage(1);
    setInstanceTotal(0);
    setSelectedRowsByKey({});
    setError("");
    let active = true;
    void getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId)
      .then((detail) => {
        if (active) setObjectType(detail);
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      });
    return () => {
      active = false;
    };
  }, [networkId, objectTypeId, open]);

  const searchProperties = useMemo(() => {
    if (!objectType) {
      return [];
    }
    return Array.from(
      new Set([
        ...(objectType.displayKey ? [objectType.displayKey] : []),
        ...objectType.primaryKeys,
        ...(objectType.primaryKeys.length === 0 ? ["id"] : []),
        ...objectType.dataProperties.map((property) => property.name),
      ]),
    ).slice(0, 20);
  }, [objectType]);

  const searchFieldTypes = useMemo(
    () =>
      Object.fromEntries(
        (objectType?.dataProperties ?? []).map((property) => [property.name, property.type]),
      ),
    [objectType],
  );

  useEffect(() => {
    if (!open || !networkId || !objectTypeId || !objectType || targetScope !== "instance") {
      if (targetScope === "object_type") {
        setInstanceRows([]);
        setInstanceTotal(0);
        setLoadingInstances(false);
      }
      return;
    }
    let active = true;
    setLoadingInstances(true);
    setError("");
    const timer = window.setTimeout(
      () => {
        void listObjectTypeInstancesForMount(networkId, objectTypeId, {
          limit: INSTANCE_PAGE_SIZE,
          offset: (instancePage - 1) * INSTANCE_PAGE_SIZE,
          keyword,
          searchProperties,
          searchFieldTypes,
        })
          .then((result) => {
            if (!active) return;
            setInstanceRows(result.rows);
            setInstanceTotal(result.total);
          })
          .catch((loadError) => {
            if (active) setError(extractRequestErrorMessage(loadError));
          })
          .finally(() => {
            if (active) setLoadingInstances(false);
          });
      },
      keyword.trim() ? 250 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    instancePage,
    keyword,
    networkId,
    objectType,
    objectTypeId,
    open,
    searchProperties,
    searchFieldTypes,
    targetScope,
  ]);

  const selectedInstances = useMemo(
    () =>
      Object.entries(selectedRowsByKey).flatMap(([key, row]) => {
        if (!objectType) return [];
        const identity = buildInstanceIdentityFromSampleRow(row, objectType.primaryKeys);
        return identity ? [{ key, identity, row }] : [];
      }),
    [objectType, selectedRowsByKey],
  );

  const filteredRows = useMemo(() => {
    const normalized = keyword.trim().toLowerCase();
    if (!normalized) {
      return instanceRows;
    }
    return instanceRows.filter((row) =>
      Object.values(row).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(normalized),
      ),
    );
  }, [instanceRows, keyword]);

  const selectedNetwork = networks.find((item) => item.id === networkId) ?? null;
  const selectedObjectType = objectTypes.find((item) => item.id === objectTypeId) ?? null;
  const objectTypeAlreadyMounted =
    Boolean(networkId && objectTypeId) &&
    existingMountKeys.has(mountTargetKey(networkId, objectTypeId, {}, "object_type"));
  const previewSourceName =
    payloadString(record, "filename") || record?.source_object || dataset.name;
  const previewTargetNames =
    targetScope === "instance"
      ? selectedInstances.map((target) =>
          formatSampleRowLabel(target.row, objectType?.primaryKeys ?? [], objectType?.displayKey),
        )
      : selectedObjectType
        ? [selectedObjectType.name]
        : [];

  const isMounted = useCallback(
    (row: InstanceRow) => {
      if (!objectType || !networkId || !objectTypeId) return false;
      const identity = buildInstanceIdentityFromSampleRow(row, objectType.primaryKeys);
      if (!identity) return false;
      return existingMountKeys.has(mountTargetKey(networkId, objectTypeId, identity, "instance"));
    },
    [existingMountKeys, networkId, objectType, objectTypeId],
  );

  const columns = useMemo<ColumnsType<InstanceRow>>(() => {
    if (!objectType) {
      return [];
    }
    const fields = Array.from(
      new Set([
        ...(objectType.displayKey ? [objectType.displayKey] : []),
        ...objectType.primaryKeys,
        ...(instanceRows[0] ? Object.keys(instanceRows[0]).slice(0, 8) : []),
      ]),
    );
    return [
      ...fields.slice(0, 7).map((field) => ({
        dataIndex: field,
        ellipsis: true,
        key: field,
        render: displayCellValue,
        title:
          objectType.dataProperties.find((property) => property.name === field)?.displayName ||
          field,
      })),
      {
        key: "mount-status",
        render: (_: unknown, row: InstanceRow) =>
          isMounted(row) ? (
            <Tag color="success">{t("dataIngestion.instanceMount.alreadyMounted")}</Tag>
          ) : (
            <Tag>{t("dataIngestion.instanceMount.notMounted")}</Tag>
          ),
        title: t("dataIngestion.instanceMount.mountStatus"),
        width: 110,
      },
    ];
  }, [instanceRows, isMounted, objectType, t]);

  useEffect(() => {
    setSelectedRowsByKey({});
  }, [mountKind]);

  async function submit() {
    if (
      !record ||
      !objectType ||
      !selectedNetwork ||
      !selectedObjectType ||
      (targetScope === "instance" && selectedInstances.length === 0)
    ) {
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const commonPayload = {
        source_space_id: spaceId,
        source_space_name: spaceName,
        dataset_id: dataset.id,
        dataset_name: dataset.name,
        record_id: record.id,
        stable_record_id: record.stable_record_id,
        run_id: record.run_id,
        source_kind: record.data_type || "record",
        source_title:
          payloadString(record, "filename") ||
          record.source_object ||
          record.stable_record_id ||
          dataset.name,
        source_object: record.source_object,
        asset_path: record.asset_path,
        media_type: payloadString(record, "media_type"),
        file_size:
          typeof record.payload.size === "number"
            ? record.payload.size
            : typeof record.payload.file_size === "number"
              ? record.payload.file_size
              : 0,
        content_preview: sourcePreview(record),
        target_kn_id: selectedNetwork.id,
        target_kn_name: selectedNetwork.name,
        target_object_type_id: selectedObjectType.id,
        target_object_type_name: selectedObjectType.name,
        mount_kind: mountKind,
        origin: "manual",
        confidence: 1,
        reason: mountReason.trim(),
      } as const;
      const targets =
        targetScope === "instance"
          ? selectedInstances
          : [
              {
                identity: {},
                key: "",
                row: {},
              },
            ];
      const payloads = targets.map((target) => ({
        ...commonPayload,
        target_scope: targetScope,
        target_instance_key: target.identity,
        target_instance_display:
          targetScope === "instance"
            ? formatSampleRowLabel(target.row, objectType.primaryKeys, objectType.displayKey)
            : selectedObjectType.name,
      }));
      const batchItems = await instanceMountService.batchCreateAll(payloads);
      const mounts = batchItems.flatMap((item) => (item.mount ? [item.mount] : []));
      const failureItems = batchItems.filter((item) => !item.mount);
      const failures = failureItems.length;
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
      } else if (mounts.some((mount) => mount.media_sync_status === "synced")) {
        message.success(t("dataIngestion.instanceMount.mediaEvidenceSynced"));
      }
      if (failures) {
        if (targetScope === "instance") {
          const failedKeys = new Set(
            failureItems.flatMap((item) => {
              const target = targets[item.index];
              return target ? [target.key] : [];
            }),
          );
          setSelectedRowsByKey((current) =>
            Object.fromEntries(Object.entries(current).filter(([key]) => failedKeys.has(key))),
          );
        }
        setError(
          t("dataIngestion.instanceMount.partialFailure", {
            failed: failures,
            success: mounts.length,
            error: failureItems[0]?.error || "-",
          }),
        );
      }
      if (mounts.length) {
        onMounted(failures === 0);
      }
    } catch (submitError) {
      setError(extractRequestErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      cancelText={t("dataIngestion.instanceMount.cancel")}
      confirmLoading={submitting}
      destroyOnClose
      okButtonProps={{
        disabled:
          !networkId ||
          !objectTypeId ||
          !objectType ||
          (targetScope === "instance" && selectedInstances.length === 0) ||
          (targetScope === "object_type" && objectTypeAlreadyMounted),
      }}
      okText={t("dataIngestion.instanceMount.confirm")}
      onCancel={onCancel}
      onOk={() => void submit()}
      open={open}
      title={t("dataIngestion.instanceMount.title")}
      width={920}
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Alert
          description={t("dataIngestion.instanceMount.description")}
          message={t("dataIngestion.instanceMount.sourceHint", {
            name: record?.source_object || payloadString(record, "filename") || dataset.name,
          })}
          showIcon
          type="info"
        />

        {error ? <Alert message={error} showIcon type="error" /> : null}

        <Descriptions bordered column={2} size="small">
          <Descriptions.Item label={t("dataIngestion.instanceMount.network")}>
            <Select
              loading={loadingNetworks}
              onChange={setNetworkId}
              options={networks.map((item) => ({
                label: item.name,
                value: item.id,
              }))}
              placeholder={t("dataIngestion.instanceMount.networkPlaceholder")}
              showSearch
              style={{ width: "100%" }}
              value={networkId || undefined}
            />
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.instanceMount.objectType")}>
            <Select
              disabled={!networkId}
              loading={loadingObjectTypes}
              onChange={setObjectTypeId}
              options={objectTypes.map((item) => ({
                label: item.name,
                value: item.id,
              }))}
              placeholder={t("dataIngestion.instanceMount.objectTypePlaceholder")}
              showSearch
              style={{ width: "100%" }}
              value={objectTypeId || undefined}
            />
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.instanceMount.scope")} span={2}>
            <Radio.Group
              onChange={(event) => {
                setTargetScope(event.target.value as "object_type" | "instance");
                setSelectedRowsByKey({});
                setInstancePage(1);
              }}
              options={[
                {
                  label: t("dataIngestion.instanceMount.scopeInstance"),
                  value: "instance",
                },
                {
                  label: t("dataIngestion.instanceMount.scopeObjectType"),
                  value: "object_type",
                },
              ]}
              value={targetScope}
            />
            {targetScope === "object_type" && objectTypeAlreadyMounted ? (
              <Alert
                message={t("dataIngestion.instanceMount.objectTypeAlreadyMounted")}
                showIcon
                style={{ marginTop: 12 }}
                type="info"
              />
            ) : null}
          </Descriptions.Item>
        </Descriptions>

        {targetScope === "instance" && objectType && objectType.primaryKeys.length === 0 ? (
          <Alert
            message={t("dataIngestion.instanceMount.primaryKeyRequired")}
            showIcon
            type="info"
          />
        ) : null}

        {targetScope === "instance" ? (
          <>
            <Input.Search
              allowClear
              disabled={!objectType}
              onChange={(event) => {
                setKeyword(event.target.value);
                setInstancePage(1);
                setSelectedRowsByKey({});
              }}
              placeholder={t("dataIngestion.instanceMount.searchPlaceholder")}
              value={keyword}
            />

            <Table<InstanceRow>
              columns={columns}
              dataSource={filteredRows}
              loading={loadingInstances}
              locale={{ emptyText: t("dataIngestion.instanceMount.emptyInstances") }}
              pagination={false}
              rowKey={(row) =>
                objectType
                  ? buildInstanceIdentityFromApproxKey(row, objectType.primaryKeys)
                  : JSON.stringify(row)
              }
              rowSelection={{
                getCheckboxProps: (row) => ({
                  disabled:
                    !objectType ||
                    !buildInstanceIdentityFromSampleRow(row, objectType.primaryKeys) ||
                    isMounted(row),
                }),
                onSelect: (row, selected) => {
                  if (!objectType) return;
                  const key = buildInstanceIdentityFromApproxKey(row, objectType.primaryKeys);
                  setSelectedRowsByKey((current) => {
                    const next = { ...current };
                    if (selected) next[key] = row;
                    else delete next[key];
                    return next;
                  });
                },
                onSelectAll: (selected, _rows, changedRows) => {
                  if (!objectType) return;
                  setSelectedRowsByKey((current) => {
                    const next = { ...current };
                    for (const row of changedRows) {
                      const key = buildInstanceIdentityFromApproxKey(row, objectType.primaryKeys);
                      if (
                        selected &&
                        buildInstanceIdentityFromSampleRow(row, objectType.primaryKeys) &&
                        !isMounted(row)
                      ) {
                        next[key] = row;
                      } else {
                        delete next[key];
                      }
                    }
                    return next;
                  });
                },
                preserveSelectedRowKeys: true,
                selectedRowKeys: Object.keys(selectedRowsByKey),
                type: "checkbox",
              }}
              scroll={{ x: 760 }}
              size="small"
            />
            <Pagination
              current={instancePage}
              pageSize={INSTANCE_PAGE_SIZE}
              showSizeChanger={false}
              total={instanceTotal}
              onChange={(page) => {
                setInstancePage(page);
              }}
            />
          </>
        ) : null}

        {targetScope === "instance" && selectedInstances.length ? (
          <Descriptions
            bordered
            column={1}
            size="small"
            title={t("dataIngestion.instanceMount.target")}
          >
            <Descriptions.Item label={t("dataIngestion.instanceMount.instance")}>
              <Space wrap>
                {selectedInstances.map((target) => (
                  <Tag color="blue" key={target.key}>
                    {formatSampleRowLabel(
                      target.row,
                      objectType?.primaryKeys ?? [],
                      objectType?.displayKey,
                    )}
                  </Tag>
                ))}
              </Space>
            </Descriptions.Item>
          </Descriptions>
        ) : targetScope === "object_type" && selectedObjectType ? (
          <Descriptions
            bordered
            column={1}
            size="small"
            title={t("dataIngestion.instanceMount.target")}
          >
            <Descriptions.Item label={t("dataIngestion.instanceMount.objectTypeName")}>
              {selectedObjectType.name}
            </Descriptions.Item>
          </Descriptions>
        ) : null}

        {previewTargetNames.length > 0 ? (
          <Descriptions
            bordered
            column={1}
            size="small"
            title={t("dataIngestion.instanceMount.previewTitle")}
          >
            <Descriptions.Item label={t("dataIngestion.instanceMount.previewSource")}>
              {spaceName} / {dataset.name} / {previewSourceName}
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.instanceMount.previewTarget")}>
              <Space wrap>
                {previewTargetNames.map((name) => (
                  <Tag color="blue" key={name}>
                    {name}
                  </Tag>
                ))}
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.instanceMount.previewRelation")}>
              {t(`dataIngestion.instanceMount.kinds.${mountKind}`)}
            </Descriptions.Item>
          </Descriptions>
        ) : null}

        <Descriptions
          bordered
          column={1}
          size="small"
          title={t("dataIngestion.instanceMount.relationSemantics")}
        >
          <Descriptions.Item label={t("dataIngestion.instanceMount.mountKind")}>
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
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.instanceMount.mountReason")}>
            <Input.TextArea
              maxLength={1000}
              onChange={(event) => setMountReason(event.target.value)}
              placeholder={t("dataIngestion.instanceMount.mountReasonPlaceholder")}
              rows={2}
              showCount
              value={mountReason}
            />
          </Descriptions.Item>
        </Descriptions>
      </Space>
    </Modal>
  );
}

function buildInstanceIdentityFromApproxKey(row: InstanceRow, primaryKeys: string[]) {
  if (primaryKeys.length === 0) {
    return row.id == null || row.id === "" ? JSON.stringify(row) : String(row.id);
  }
  return primaryKeys.map((key) => `${key}=${String(row[key] ?? "")}`).join("::");
}
