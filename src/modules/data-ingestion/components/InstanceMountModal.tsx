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
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { instanceMountService } from "@/modules/data-ingestion/services/instance-mount.service";
import type {
  DataIngestionDataset,
  DataIngestionDatasetRecord,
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

const { Text } = Typography;
const INSTANCE_PAGE_SIZE = 20;

type InstanceRow = Record<string, string | number>;

interface InstanceMountModalProps {
  dataset: DataIngestionDataset;
  onCancel: () => void;
  onMounted: () => void;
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
  const [selectedRowKey, setSelectedRowKey] = useState("");
  const [keyword, setKeyword] = useState("");
  const [loadingNetworks, setLoadingNetworks] = useState(false);
  const [loadingObjectTypes, setLoadingObjectTypes] = useState(false);
  const [loadingInstances, setLoadingInstances] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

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
    setSelectedRowKey("");
    setKeyword("");
    setError("");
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
    setSelectedRowKey("");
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
    setSelectedRowKey("");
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

  const selectedIdentity = useMemo(() => {
    if (!selectedRowKey || !objectType) {
      return null;
    }
    const row = instanceRows.find(
      (item) => buildInstanceIdentityFromApproxKey(item, objectType.primaryKeys) === selectedRowKey,
    );
    return row ? buildInstanceIdentityFromSampleRow(row, objectType.primaryKeys) : null;
  }, [instanceRows, objectType, selectedRowKey]);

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

  const selectedRow = useMemo(() => {
    if (!selectedRowKey || !objectType) {
      return null;
    }
    return (
      instanceRows.find(
        (item) =>
          buildInstanceIdentityFromApproxKey(item, objectType.primaryKeys) === selectedRowKey,
      ) ?? null
    );
  }, [instanceRows, objectType, selectedRowKey]);

  const selectedNetwork = networks.find((item) => item.id === networkId) ?? null;
  const selectedObjectType = objectTypes.find((item) => item.id === objectTypeId) ?? null;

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
    return fields.slice(0, 8).map((field) => ({
      dataIndex: field,
      ellipsis: true,
      key: field,
      render: displayCellValue,
      title:
        objectType.dataProperties.find((property) => property.name === field)?.displayName || field,
    }));
  }, [instanceRows, objectType]);

  async function submit() {
    if (
      !record ||
      !objectType ||
      !selectedNetwork ||
      !selectedObjectType ||
      (targetScope === "instance" && !selectedIdentity)
    ) {
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const mount = await instanceMountService.create({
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
        target_scope: targetScope,
        target_instance_key: targetScope === "instance" ? (selectedIdentity ?? {}) : {},
        target_instance_display:
          targetScope === "instance" && selectedRow && objectType
            ? formatSampleRowLabel(selectedRow, objectType.primaryKeys, objectType.displayKey)
            : selectedObjectType.name,
        mount_kind: "evidence",
        origin: "manual",
        confidence: 1,
      });
      message.success(t("dataIngestion.instanceMount.mounted"));
      if (mount.media_sync_status === "partial" || mount.media_sync_status === "failed") {
        message.warning(
          t("dataIngestion.instanceMount.mediaEvidenceSyncFailed", {
            error: mount.media_sync_error,
          }),
        );
      } else if (mount.media_sync_status === "synced") {
        message.success(t("dataIngestion.instanceMount.mediaEvidenceSynced"));
      }
      onMounted();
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
          (targetScope === "instance" &&
            (!selectedIdentity || objectType.primaryKeys.length === 0)),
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
                setSelectedRowKey("");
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
          </Descriptions.Item>
        </Descriptions>

        {targetScope === "instance" && objectType && objectType.primaryKeys.length === 0 ? (
          <Alert
            message={t("dataIngestion.instanceMount.primaryKeyRequired")}
            showIcon
            type="warning"
          />
        ) : null}

        {targetScope === "instance" ? (
          <>
            <Input.Search
              allowClear
              disabled={!objectType || objectType.primaryKeys.length === 0}
              onChange={(event) => {
                setKeyword(event.target.value);
                setInstancePage(1);
                setSelectedRowKey("");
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
                onChange: (keys) => setSelectedRowKey(String(keys[0] ?? "")),
                selectedRowKeys: selectedRowKey ? [selectedRowKey] : [],
                type: "radio",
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
                setSelectedRowKey("");
                setInstancePage(page);
              }}
            />
          </>
        ) : null}

        {targetScope === "instance" && selectedIdentity ? (
          <Descriptions
            bordered
            column={1}
            size="small"
            title={t("dataIngestion.instanceMount.target")}
          >
            <Descriptions.Item label={t("dataIngestion.instanceMount.instance")}>
              <Text strong>
                {selectedRow && objectType
                  ? formatSampleRowLabel(selectedRow, objectType.primaryKeys, objectType.displayKey)
                  : "-"}
              </Text>
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.instanceMount.identity")}>
              <Space wrap>
                {Object.entries(selectedIdentity).map(([key, value]) => (
                  <Tag key={key}>
                    {key}: {String(value)}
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
      </Space>
    </Modal>
  );
}

function buildInstanceIdentityFromApproxKey(row: InstanceRow, primaryKeys: string[]) {
  if (primaryKeys.length === 0) {
    return JSON.stringify(row);
  }
  return primaryKeys.map((key) => `${key}=${String(row[key] ?? "")}`).join("::");
}
