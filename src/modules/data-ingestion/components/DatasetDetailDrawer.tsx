/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, ExportOutlined, HistoryOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Modal,
  Row,
  Select,
  Skeleton,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { formatDateTimeYmdHms } from "@/framework/i18n/format";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { DatasetExportModal } from "@/modules/data-ingestion/components/DatasetExportModal";
import {
  EllipsisCodeCell,
  RecordPayloadCell,
} from "@/modules/data-ingestion/components/RecordDisplayCells";
import {
  resolveCurrentDatasetTable,
  resolveLoadedDatasetTableId,
  resolveSeededDatasetTableId,
} from "@/modules/data-ingestion/lib/dataset-table-selection";
import {
  datasetVersionRevisionKey,
  versionFileNames,
} from "@/modules/data-ingestion/lib/version-display";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDataset,
  DataIngestionDatasetContract,
  DataIngestionDatasetRecord,
  DataIngestionDatasetTable,
  DataIngestionDatasetVersion,
} from "@/modules/data-ingestion/types/data-ingestion";

const { Text } = Typography;
const PAGE_SIZE = 20;

export type DatasetDetailTab =
  "records" | "tables" | "contract" | "quality" | "versions" | "publication";

function normalizeDetailTab(tab: DatasetDetailTab): DatasetDetailTab {
  return tab === "tables" ? "records" : tab;
}

interface DatasetDetailDrawerProps {
  canManage?: boolean;
  dataset: DataIngestionDataset | null;
  initialTableId?: string;
  initialTab?: DatasetDetailTab;
  onChanged?: () => void;
  onClose: () => void;
  onOpenProvenance: (record: DataIngestionDatasetRecord, table: DataIngestionDatasetTable) => void;
  onOpenVersions?: (datasetId: string, tableId?: string) => void;
  open: boolean;
  spaceId: string;
  spaceName: string;
}

function formatTime(value?: string | null) {
  return value ? formatDateTimeYmdHms(value) : "-";
}

function formatScalar(value: unknown) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "-";
  }
}

function textValue(value: unknown, fallback = "-") {
  if (typeof value === "string") return value || fallback;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null || value === undefined) return fallback;
  try {
    return JSON.stringify(value) || fallback;
  } catch {
    return fallback;
  }
}

function numberValue(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function statusColor(status: string) {
  if (["ready", "passed", "success", "active"].includes(status)) return "green";
  if (["failed", "error"].includes(status)) return "red";
  if (["queued", "running", "discovering", "pending"].includes(status)) return "blue";
  return "default";
}

export function DatasetDetailDrawer({
  canManage = true,
  dataset,
  initialTableId = "",
  initialTab = "records",
  onChanged,
  onClose,
  onOpenProvenance,
  onOpenVersions,
  open,
  spaceId,
  spaceName,
}: DatasetDetailDrawerProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [tables, setTables] = useState<DataIngestionDatasetTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState("");
  const [activeTab, setActiveTab] = useState<DatasetDetailTab>(() =>
    normalizeDetailTab(initialTab),
  );
  const [loadingTables, setLoadingTables] = useState(false);
  const [tablesError, setTablesError] = useState("");
  const [records, setRecords] = useState<DataIngestionDatasetRecord[]>([]);
  const [recordsTotal, setRecordsTotal] = useState(0);
  const [recordsPage, setRecordsPage] = useState(1);
  const [recordsSearch, setRecordsSearch] = useState("");
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [contract, setContract] = useState<DataIngestionDatasetContract | null>(null);
  const [contractLoading, setContractLoading] = useState(false);
  const [contractError, setContractError] = useState("");
  const [versions, setVersions] = useState<DataIngestionDatasetVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState("");
  const [compareLeft, setCompareLeft] = useState("");
  const [compareRight, setCompareRight] = useState("");
  const [compareResult, setCompareResult] = useState<Record<string, unknown> | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [versionRecordsOpen, setVersionRecordsOpen] = useState(false);
  const [versionRecordsRun, setVersionRecordsRun] = useState<DataIngestionDatasetVersion | null>(
    null,
  );
  const [versionRecords, setVersionRecords] = useState<DataIngestionDatasetRecord[]>([]);
  const [versionRecordsLoading, setVersionRecordsLoading] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<DataIngestionDatasetVersion | null>(null);
  const [restorePreview, setRestorePreview] = useState<Record<string, unknown> | null>(null);
  const [restoreReason, setRestoreReason] = useState("");
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [deleteTableOpen, setDeleteTableOpen] = useState(false);
  const [deleteTableReason, setDeleteTableReason] = useState("");
  const [deleteTablePermanent, setDeleteTablePermanent] = useState(false);
  const [deletingTable, setDeletingTable] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const openedContextRef = useRef("");
  const tablesRequestIdRef = useRef(0);
  const recordsRequestIdRef = useRef(0);
  const contractRequestIdRef = useRef(0);
  const versionsRequestIdRef = useRef(0);
  const loadedDatasetRevisionRef = useRef("");

  const datasetId = dataset?.id ?? "";
  const datasetRevision = useMemo(
    () => (dataset ? datasetVersionRevisionKey(dataset) : ""),
    [dataset],
  );
  const selectedTable = useMemo(
    () => resolveCurrentDatasetTable(tables, datasetId, selectedTableId),
    [datasetId, selectedTableId, tables],
  );
  const activeTableId = selectedTable?.id ?? "";
  const totalRecordCount = useMemo(
    () =>
      tables.length
        ? tables.reduce((total, table) => total + numberValue(table.record_count), 0)
        : numberValue(dataset?.record_count),
    [dataset?.record_count, tables],
  );

  const loadTables = useCallback(async () => {
    if (!dataset || !spaceId) return;
    const requestId = ++tablesRequestIdRef.current;
    setLoadingTables(true);
    setTablesError("");
    const seeded = dataset.tables ?? [];
    if (seeded.length) setTables(seeded);
    try {
      const next = await dataIngestionService.listDatasetTablesForSpace(spaceId, dataset.id);
      if (requestId !== tablesRequestIdRef.current) return;
      setTables(next);
      setSelectedTableId((current) =>
        resolveLoadedDatasetTableId(
          next,
          dataset.id,
          current,
          initialTableId,
          dataset.default_table_id || "",
        ),
      );
    } catch (error) {
      if (requestId !== tablesRequestIdRef.current) return;
      setTablesError(extractRequestErrorMessage(error));
    } finally {
      if (requestId === tablesRequestIdRef.current) {
        setLoadingTables(false);
      }
    }
  }, [dataset, initialTableId, spaceId]);

  const loadRecords = useCallback(
    async (tableId = selectedTableId, page = recordsPage) => {
      const requestId = ++recordsRequestIdRef.current;
      if (!datasetId || !tableId) {
        setRecords([]);
        setRecordsTotal(0);
        setRecordsLoading(false);
        return;
      }
      setRecordsLoading(true);
      try {
        const result = await dataIngestionService.listTableRecordsForSpace(
          spaceId,
          datasetId,
          tableId,
          { page, pageSize: PAGE_SIZE, query: recordsSearch },
        );
        if (requestId !== recordsRequestIdRef.current) return;
        setRecords(result.items);
        setRecordsTotal(result.total);
        setRecordsPage(page);
      } catch (error) {
        if (requestId !== recordsRequestIdRef.current) return;
        setRecords([]);
        setRecordsTotal(0);
        message.error(extractRequestErrorMessage(error));
      } finally {
        if (requestId === recordsRequestIdRef.current) {
          setRecordsLoading(false);
        }
      }
    },
    [datasetId, message, recordsPage, recordsSearch, selectedTableId, spaceId],
  );

  const loadContract = useCallback(
    async (tableId = selectedTableId) => {
      const requestId = ++contractRequestIdRef.current;
      if (!datasetId || !tableId) {
        setContractLoading(false);
        return;
      }
      setContractLoading(true);
      setContractError("");
      try {
        const next = await dataIngestionService.getDatasetTableContract(datasetId, tableId);
        if (requestId !== contractRequestIdRef.current) return;
        setContract(next);
      } catch (error) {
        if (requestId !== contractRequestIdRef.current) return;
        setContractError(extractRequestErrorMessage(error));
        setContract(null);
      } finally {
        if (requestId === contractRequestIdRef.current) {
          setContractLoading(false);
        }
      }
    },
    [datasetId, selectedTableId],
  );

  const loadVersions = useCallback(
    async (tableId = selectedTableId) => {
      const requestId = ++versionsRequestIdRef.current;
      if (!datasetId || !tableId) {
        setVersionsLoading(false);
        return;
      }
      setVersionsLoading(true);
      setVersionsError("");
      try {
        const result = await dataIngestionService.listTableVersionsForSpace(
          spaceId,
          datasetId,
          tableId,
        );
        if (requestId !== versionsRequestIdRef.current) return;
        setVersions(result.items);
        setCompareLeft((current) =>
          current && result.items.some((item) => item.run_id === current)
            ? current
            : result.items.find((item) => item.is_current)?.run_id || result.items[0]?.run_id || "",
        );
        setCompareRight((current) =>
          current && result.items.some((item) => item.run_id === current)
            ? current
            : result.items.find((item) => !item.is_current)?.run_id ||
              result.items[1]?.run_id ||
              "",
        );
      } catch (error) {
        if (requestId !== versionsRequestIdRef.current) return;
        setVersions([]);
        setVersionsError(extractRequestErrorMessage(error));
      } finally {
        if (requestId === versionsRequestIdRef.current) {
          setVersionsLoading(false);
        }
      }
    },
    [datasetId, selectedTableId, spaceId],
  );

  useEffect(() => {
    if (!open) {
      openedContextRef.current = "";
      tablesRequestIdRef.current += 1;
      recordsRequestIdRef.current += 1;
      contractRequestIdRef.current += 1;
      versionsRequestIdRef.current += 1;
      return;
    }
    if (!dataset) return;
    const contextKey = `${dataset.id}|${initialTableId}|${initialTab}`;
    if (openedContextRef.current === contextKey) return;
    openedContextRef.current = contextKey;
    tablesRequestIdRef.current += 1;
    recordsRequestIdRef.current += 1;
    contractRequestIdRef.current += 1;
    versionsRequestIdRef.current += 1;
    const seededTables = dataset.tables ?? [];
    const seededTableId = resolveSeededDatasetTableId(
      seededTables,
      dataset.id,
      initialTableId,
      dataset.default_table_id || "",
    );
    setActiveTab(normalizeDetailTab(initialTab));
    setSelectedTableId(seededTableId);
    setTables(seededTables);
    setContract(null);
    setContractError("");
    setVersions([]);
    setVersionsError("");
    setCompareResult(null);
    void loadTables();
  }, [dataset, initialTab, initialTableId, loadTables, open]);

  useEffect(() => {
    if (!open || !dataset) {
      loadedDatasetRevisionRef.current = "";
      return;
    }
    if (!loadedDatasetRevisionRef.current) {
      loadedDatasetRevisionRef.current = datasetRevision;
      return;
    }
    if (loadedDatasetRevisionRef.current === datasetRevision) {
      return;
    }
    loadedDatasetRevisionRef.current = datasetRevision;
    void loadTables();
    if (!activeTableId) return;
    if (activeTab === "records") {
      void loadRecords(activeTableId, recordsPage);
    } else if (activeTab === "versions") {
      void loadVersions(activeTableId);
    } else if (["contract", "quality", "publication"].includes(activeTab)) {
      void loadContract(activeTableId);
    }
  }, [
    activeTab,
    activeTableId,
    dataset,
    datasetRevision,
    loadContract,
    loadRecords,
    loadTables,
    loadVersions,
    open,
    recordsPage,
  ]);

  useEffect(() => {
    if (!open || !activeTableId) return;
    if (activeTab === "records") {
      void loadRecords(activeTableId, recordsPage);
    } else if (["contract", "quality", "publication"].includes(activeTab)) {
      void loadContract(activeTableId);
    } else if (activeTab === "versions") {
      void loadVersions(activeTableId);
    }
  }, [activeTab, activeTableId, loadContract, loadRecords, loadVersions, open, recordsPage]);

  function selectTable(tableId: string) {
    setSelectedTableId(tableId);
    setRecordsPage(1);
    setRecordsSearch("");
    setRecords([]);
    setRecordsTotal(0);
    setContract(null);
    setVersions([]);
    setCompareResult(null);
  }

  async function runQualityCheck() {
    if (!datasetId || !selectedTableId) return;
    try {
      await dataIngestionService.createDatasetTableQualityCheck(datasetId, selectedTableId);
      message.success(t("dataIngestion.detail.qualityStarted"));
      window.setTimeout(() => {
        void loadContract();
        void loadTables();
        onChanged?.();
      }, 1200);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function publishTable(tableId = selectedTableId) {
    if (!datasetId || !tableId) return;
    try {
      await dataIngestionService.publishDatasetTable(datasetId, tableId);
      message.success(t("dataIngestion.detail.published"));
      await Promise.all([loadTables(), loadContract()]);
      onChanged?.();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function deleteTable(tableId: string, options: { reason: string; permanent: boolean }) {
    if (!datasetId) return;
    try {
      await dataIngestionService.deleteDatasetTable(datasetId, tableId, {
        reason: options.reason,
        expected_current_run_id: tables.find((table) => table.id === tableId)?.current_run_id || "",
        permanent: options.permanent,
        confirm: true,
      });
      message.success(
        options.permanent
          ? t("dataIngestion.detail.tablePermanentlyDeleted")
          : t("dataIngestion.detail.tableDeleted"),
      );
      const next = await dataIngestionService.listDatasetTablesForSpace(spaceId, datasetId);
      setTables(next);
      onChanged?.();
      if (selectedTableId === tableId) {
        setSelectedTableId(next[0]?.id || "");
        setRecords([]);
      }
      onChanged?.();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function compareVersions() {
    if (!datasetId || !selectedTableId || !compareLeft || !compareRight) return;
    setCompareLoading(true);
    try {
      setCompareResult(
        await dataIngestionService.compareTableVersionsForSpace(
          spaceId,
          datasetId,
          selectedTableId,
          compareLeft,
          compareRight,
        ),
      );
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setCompareLoading(false);
    }
  }

  async function openVersionRecords(version: DataIngestionDatasetVersion) {
    if (!datasetId || !selectedTableId) return;
    setVersionRecordsRun(version);
    setVersionRecords([]);
    setVersionRecordsOpen(true);
    setVersionRecordsLoading(true);
    try {
      const result = await dataIngestionService.listTableVersionRecordsForSpace(
        spaceId,
        datasetId,
        selectedTableId,
        version.run_id,
        { page: 1, pageSize: 50 },
      );
      setVersionRecords(result.items);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setVersionRecordsLoading(false);
    }
  }

  function resetNestedState() {
    tablesRequestIdRef.current += 1;
    recordsRequestIdRef.current += 1;
    contractRequestIdRef.current += 1;
    versionsRequestIdRef.current += 1;
    setVersionRecordsOpen(false);
    setVersionRecordsRun(null);
    setVersionRecords([]);
    setVersionRecordsLoading(false);
    setRestoreTarget(null);
    setRestorePreview(null);
    setRestoreReason("");
    setRestoreLoading(false);
    setDeleteTableOpen(false);
    setDeleteTableReason("");
    setDeleteTablePermanent(false);
    setExportOpen(false);
    setCompareLeft("");
    setCompareRight("");
    setCompareResult(null);
    setCompareLoading(false);
  }

  function closeDrawer() {
    resetNestedState();
    onClose();
  }

  async function openRestore(version: DataIngestionDatasetVersion) {
    if (!datasetId || !selectedTableId) return;
    setRestoreTarget(version);
    setRestorePreview(null);
    setRestoreReason("");
    setRestoreLoading(true);
    try {
      setRestorePreview(
        await dataIngestionService.restorePreviewTableVersionForSpace(
          spaceId,
          datasetId,
          selectedTableId,
          version.run_id,
        ),
      );
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
      setRestoreTarget(null);
    } finally {
      setRestoreLoading(false);
    }
  }

  async function confirmRestore() {
    if (!datasetId || !selectedTableId || !restoreTarget || !restorePreview) return;
    if (!restoreReason.trim()) {
      message.warning(t("dataIngestion.versions.restoreReasonRequired"));
      return;
    }
    setRestoreLoading(true);
    try {
      const result = await dataIngestionService.restoreTableVersionForSpace(
        spaceId,
        datasetId,
        selectedTableId,
        restoreTarget.run_id,
        {
          expected_current_run_id: textValue(restorePreview.current_run_id, ""),
          reason: restoreReason.trim(),
          confirm: true,
        },
      );
      message.success(
        result.no_change
          ? t("dataIngestion.versions.restoreNoChange")
          : t("dataIngestion.versions.restored", {
              version: result.new_version_number,
            }),
      );
      setRestoreTarget(null);
      setRestorePreview(null);
      await Promise.all([loadVersions(), loadTables()]);
      onChanged?.();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setRestoreLoading(false);
    }
  }

  const recordColumns = useMemo<ColumnsType<DataIngestionDatasetRecord>>(() => {
    const keys = new Set<string>();
    records.slice(0, 20).forEach((record) => {
      Object.keys(record.payload || {})
        .filter((key) => !key.startsWith("__"))
        .forEach((key) => keys.add(key));
    });
    return [
      {
        title: t("dataIngestion.contract.stableRecordId"),
        dataIndex: "stable_record_id",
        key: "stable",
        width: 190,
        render: (value: string) => <EllipsisCodeCell value={value} />,
      },
      ...Array.from(keys).map((key) => ({
        title: key,
        key,
        ellipsis: true,
        render: (_: unknown, record: DataIngestionDatasetRecord) =>
          formatScalar(record.payload?.[key]),
      })),
      {
        title: t("dataIngestion.runs.createdAt"),
        dataIndex: "created_at",
        key: "createdAt",
        width: 170,
        render: formatTime,
      },
      {
        title: t("dataIngestion.provenance.action"),
        key: "actions",
        fixed: "right",
        width: 110,
        render: (_: unknown, record) => (
          <Button
            disabled={!selectedTable}
            onClick={() => {
              if (selectedTable) onOpenProvenance(record, selectedTable);
            }}
            type="link"
          >
            {t("dataIngestion.provenance.viewDetail")}
          </Button>
        ),
      },
    ];
  }, [onOpenProvenance, records, selectedTable, t]);

  const versionFileLabel = (version: DataIngestionDatasetVersion) => {
    const names = versionFileNames(version);
    if (!names.length) return "-";
    return names.length > 1
      ? t("dataIngestion.versions.fileGroupSummary", {
          first: names[0],
          count: names.length,
        })
      : names[0];
  };

  const versionColumns: ColumnsType<DataIngestionDatasetVersion> = [
    {
      title: t("dataIngestion.runs.version"),
      key: "version",
      width: 130,
      render: (_, version) => (
        <Space>
          <Text strong>{version.version_number ? `v${version.version_number}` : "-"}</Text>
          {version.is_current ? (
            <Tag color="green">{t("dataIngestion.versions.current")}</Tag>
          ) : (
            <Tag>{t("dataIngestion.versions.history")}</Tag>
          )}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.runs.status"),
      dataIndex: "status",
      key: "status",
      width: 100,
      render: (value: string) => (
        <Tag color={statusColor(value)}>
          {t(`dataIngestion.status.${value}`, { defaultValue: value })}
        </Tag>
      ),
    },
    {
      title: t("dataIngestion.import.fileName"),
      dataIndex: "original_name",
      key: "fileName",
      width: 220,
      ellipsis: { showTitle: false },
      render: (_: string, version) => {
        const names = versionFileNames(version);
        return <span title={names.join("\n") || "-"}>{versionFileLabel(version)}</span>;
      },
    },
    {
      title: t("dataIngestion.versions.changeSummary"),
      key: "counts",
      width: 220,
      render: (_, version) => (
        <Space wrap size={4}>
          <Tag color="green">
            {t("dataIngestion.runs.inserted")} {version.inserted_count}
          </Tag>
          <Tag color="blue">
            {t("dataIngestion.runs.updated")} {version.updated_count}
          </Tag>
          <Tag>
            {t("dataIngestion.runs.duplicates")} {version.duplicate_count}
          </Tag>
          {version.error_count ? (
            <Tag color="red">
              {t("dataIngestion.status.failed")} {version.error_count}
            </Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: t("dataIngestion.runs.createdAt"),
      dataIndex: "created_at",
      key: "createdAt",
      width: 170,
      render: formatTime,
    },
    {
      title: t("dataIngestion.provenance.action"),
      key: "actions",
      width: 220,
      render: (_, version) => (
        <Space wrap>
          <Button onClick={() => void openVersionRecords(version)} size="small" type="link">
            {t("dataIngestion.versions.viewRecords")}
          </Button>
          {version.can_restore && !version.is_current ? (
            <Button onClick={() => void openRestore(version)} size="small" type="link">
              {t("dataIngestion.versions.restore")}
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  const versionRecordColumns = useMemo<ColumnsType<DataIngestionDatasetRecord>>(
    () => [
      {
        title: t("dataIngestion.contract.stableRecordId"),
        dataIndex: "stable_record_id",
        key: "stable",
        width: 200,
        render: (value: string) => <EllipsisCodeCell value={value} />,
      },
      {
        title: t("dataIngestion.provenance.payload"),
        dataIndex: "payload",
        key: "payload",
        width: 680,
        render: (value: unknown) => <RecordPayloadCell value={value} />,
      },
      {
        title: t("dataIngestion.versions.changeType"),
        dataIndex: "change_type",
        key: "change",
        width: 120,
        render: (value: string) => (value ? <Tag>{value}</Tag> : "-"),
      },
    ],
    [t],
  );

  const tabs = [
    {
      key: "records",
      label: t("dataIngestion.detail.tabs.records"),
      children: (
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Space wrap>
            <Input
              allowClear
              onChange={(event) => {
                setRecordsSearch(event.target.value);
                setRecordsPage(1);
              }}
              placeholder={t("dataIngestion.catalog.recordSearch")}
              style={{ width: 300 }}
              value={recordsSearch}
            />
            <Button
              icon={<ReloadOutlined />}
              loading={recordsLoading}
              onClick={() => void loadRecords(selectedTableId, recordsPage)}
            >
              {t("dataIngestion.actions.refresh")}
            </Button>
          </Space>
          <Table
            columns={recordColumns}
            dataSource={records}
            loading={recordsLoading}
            locale={{ emptyText: t("dataIngestion.catalog.emptyRecords") }}
            pagination={{
              current: recordsPage,
              pageSize: PAGE_SIZE,
              total: recordsTotal,
              onChange: (page) => {
                setRecordsPage(page);
                void loadRecords(selectedTableId, page);
              },
            }}
            rowKey="id"
            scroll={{ x: Math.max(960, recordColumns.length * 180) }}
            size="small"
            tableLayout="fixed"
          />
        </Space>
      ),
    },
    {
      key: "contract",
      label: t("dataIngestion.detail.tabs.contract"),
      children: renderContract(),
    },
    {
      key: "quality",
      label: t("dataIngestion.detail.tabs.quality"),
      children: renderQuality(),
    },
    {
      key: "versions",
      label: t("dataIngestion.detail.tabs.versions"),
      children: (
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Space wrap>
            <Select
              onChange={setCompareLeft}
              options={versions.map((version) => ({
                label: `v${version.version_number} ${versionFileLabel(version)}`,
                value: version.run_id,
              }))}
              placeholder={t("dataIngestion.versions.compareLeft")}
              style={{ width: 240 }}
              value={compareLeft || undefined}
            />
            <Select
              onChange={setCompareRight}
              options={versions.map((version) => ({
                label: `v${version.version_number} ${versionFileLabel(version)}`,
                value: version.run_id,
              }))}
              placeholder={t("dataIngestion.versions.compareRight")}
              style={{ width: 240 }}
              value={compareRight || undefined}
            />
            <Button
              disabled={!compareLeft || !compareRight || compareLeft === compareRight}
              loading={compareLoading}
              onClick={() => void compareVersions()}
            >
              {t("dataIngestion.versions.compare")}
            </Button>
            {selectedTableId && onOpenVersions ? (
              <Button
                icon={<HistoryOutlined />}
                onClick={() => {
                  resetNestedState();
                  onOpenVersions(datasetId, selectedTableId);
                }}
              >
                {t("dataIngestion.versions.openPage")}
              </Button>
            ) : null}
          </Space>
          {compareResult ? (
            <Alert
              description={
                <Space wrap>
                  <Tag color="green">
                    {t("dataIngestion.versions.compareCounts.added", {
                      count: numberValue(compareResult.added_count),
                    })}
                  </Tag>
                  <Tag color="blue">
                    {t("dataIngestion.versions.compareCounts.modified", {
                      count: numberValue(compareResult.modified_count),
                    })}
                  </Tag>
                  <Tag color="red">
                    {t("dataIngestion.versions.compareCounts.deleted", {
                      count: numberValue(compareResult.deleted_count),
                    })}
                  </Tag>
                  <Tag>
                    {t("dataIngestion.versions.compareCounts.unchanged", {
                      count: numberValue(compareResult.unchanged_count),
                    })}
                  </Tag>
                </Space>
              }
              message={t("dataIngestion.versions.compareResult")}
              showIcon
              type="info"
            />
          ) : null}
          {versionsError ? <Alert message={versionsError} showIcon type="error" /> : null}
          <Table
            columns={versionColumns}
            dataSource={versions}
            loading={versionsLoading}
            pagination={{ pageSize: 10 }}
            rowKey="run_id"
            scroll={{ x: 1200 }}
            size="small"
          />
        </Space>
      ),
    },
    {
      key: "publication",
      label: t("dataIngestion.detail.tabs.publication"),
      children: renderPublication(),
    },
  ];

  function renderContract() {
    if (contractLoading) return <Skeleton active />;
    if (contractError) {
      return (
        <Alert
          action={
            <Button onClick={() => void loadContract()} size="small">
              {t("dataIngestion.actions.retry")}
            </Button>
          }
          message={contractError}
          showIcon
          type="error"
        />
      );
    }
    if (!contract) return <Empty description={t("dataIngestion.import.noPreview")} />;
    return (
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Descriptions bordered column={3} size="small">
          <Descriptions.Item label={t("dataIngestion.contract.schemaVersion")}>
            <Text code>{contract.schema.schema_version}</Text>
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.contract.sampleCount")}>
            {contract.schema.sampled_records} / {contract.schema.total_records}
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.contract.primaryKeys")}>
            {contract.schema.primary_key_fields.join(", ") || "-"}
          </Descriptions.Item>
        </Descriptions>
        <Table
          columns={[
            {
              title: t("dataIngestion.contract.field"),
              dataIndex: "name",
              key: "name",
              render: (value: string, field) => (
                <Space>
                  <Text strong>{value}</Text>
                  {field.primary_key ? (
                    <Tag color="blue">{t("dataIngestion.contract.primaryKey")}</Tag>
                  ) : null}
                </Space>
              ),
            },
            {
              title: t("dataIngestion.contract.type"),
              dataIndex: "data_type",
              key: "type",
            },
            {
              title: t("dataIngestion.contract.nullable"),
              dataIndex: "nullable",
              key: "nullable",
              render: (value: boolean) =>
                value ? t("dataIngestion.contract.yes") : t("dataIngestion.contract.no"),
            },
            {
              title: t("dataIngestion.contract.completeness"),
              dataIndex: "completeness",
              key: "completeness",
              render: (value: number) => `${Math.round(Number(value || 0) * 1000) / 10}%`,
            },
          ]}
          dataSource={contract.schema.fields}
          pagination={{ pageSize: 20 }}
          rowKey="name"
          size="small"
        />
      </Space>
    );
  }

  function renderQuality() {
    if (contractLoading) return <Skeleton active />;
    if (contractError) return <Alert message={contractError} showIcon type="error" />;
    if (!contract) return <Empty />;
    return (
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Card
          extra={
            <Button onClick={() => void runQualityCheck()} type="primary">
              {t("dataIngestion.contract.startFullCheck")}
            </Button>
          }
          size="small"
        >
          <Descriptions bordered column={3} size="small">
            <Descriptions.Item label={t("dataIngestion.contract.qualityStatusLabel")}>
              <Tag color={contract.quality.status === "passed" ? "green" : "red"}>
                {t(`dataIngestion.contract.qualityStatus.${contract.quality.status}`, {
                  defaultValue: contract.quality.status,
                })}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.contract.qualityScore")}>
              {contract.quality.score}
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.contract.completeness")}>
              {Math.round(Number(contract.quality.completeness || 0) * 1000) / 10}%
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.contract.totalRecords")}>
              {contract.quality.total_records}
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.contract.duplicates")}>
              {contract.quality.duplicate_count}
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.contract.errors")}>
              {contract.quality.error_count}
            </Descriptions.Item>
          </Descriptions>
        </Card>
        {contract.quality.issues?.length ? (
          <Table
            columns={[
              {
                title: t("dataIngestion.contract.severity"),
                dataIndex: "severity",
                key: "severity",
                render: (value: string) => (
                  <Tag color={value === "error" ? "red" : "gold"}>
                    {t(`dataIngestion.contract.severityLevels.${value}`, {
                      defaultValue: value,
                    })}
                  </Tag>
                ),
              },
              {
                title: t("dataIngestion.contract.field"),
                dataIndex: "field",
                key: "field",
                render: (value?: string) => value || "-",
              },
              {
                title: t("dataIngestion.contract.message"),
                dataIndex: "message",
                key: "message",
              },
            ]}
            dataSource={contract.quality.issues}
            pagination={{ pageSize: 20 }}
            rowKey={(item) => `${item.code}:${item.field || ""}:${item.message}`}
            size="small"
          />
        ) : (
          <Alert message={t("dataIngestion.contract.noIssues")} showIcon type="success" />
        )}
      </Space>
    );
  }

  function renderPublication() {
    if (contractLoading) return <Skeleton active />;
    if (contractError) return <Alert message={contractError} showIcon type="error" />;
    if (!contract) return <Empty />;
    const publication = contract.publication;
    return (
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Descriptions bordered column={2} size="small">
          <Descriptions.Item label={t("dataIngestion.contract.status")}>
            <Tag color={statusColor(publication.status)}>
              {t(`dataIngestion.detail.statuses.${publication.status}`, {
                defaultValue: publication.status,
              })}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.contract.catalogId")}>
            <Text code>{publication.catalog_id || "-"}</Text>
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.contract.resourceId")}>
            <Text code>{publication.resource_id || "-"}</Text>
          </Descriptions.Item>
          <Descriptions.Item label={t("dataIngestion.contract.lastPublished")}>
            {formatTime(publication.last_published_at)}
          </Descriptions.Item>
        </Descriptions>
        {publication.last_error ? (
          <Alert message={publication.last_error} showIcon type="error" />
        ) : null}
        <Button
          disabled={!canManage}
          icon={<ExportOutlined />}
          onClick={() => void publishTable()}
          type="primary"
        >
          {t("dataIngestion.contract.publish")}
        </Button>
      </Space>
    );
  }

  return (
    <>
      <Drawer
        destroyOnClose
        onClose={closeDrawer}
        open={open}
        title={`${dataset?.name || t("dataIngestion.catalog.title")} · ${spaceName || spaceId}`}
        width="min(1280px, 97vw)"
      >
        {loadingTables && !tables.length ? (
          <Skeleton active />
        ) : tablesError ? (
          <Alert message={tablesError} showIcon type="error" />
        ) : (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Card size="small">
              <Row align="middle" gutter={[16, 12]} justify="space-between">
                <Col flex="1 1 auto">
                  <Space size={24} wrap>
                    <div>
                      <Text type="secondary">{t("dataIngestion.detail.tables")}</Text>
                      <Text strong style={{ display: "block", fontSize: 18, marginTop: 2 }}>
                        {tables.length}
                      </Text>
                    </div>
                    <div>
                      <Text type="secondary">{t("dataIngestion.catalog.records")}</Text>
                      <Text strong style={{ display: "block", fontSize: 18, marginTop: 2 }}>
                        {totalRecordCount}
                      </Text>
                    </div>
                    <div>
                      <Text type="secondary">{t("dataIngestion.catalog.dataType")}</Text>
                      <Text strong style={{ display: "block", fontSize: 16, marginTop: 2 }}>
                        {dataset?.data_type
                          ? t(`dataIngestion.dataTypes.${dataset.data_type}`, {
                              defaultValue: dataset.data_type,
                            })
                          : "-"}
                      </Text>
                    </div>
                    <div>
                      <Text type="secondary">{t("dataIngestion.catalog.lastIngested")}</Text>
                      <Text strong style={{ display: "block", fontSize: 16, marginTop: 2 }}>
                        {formatTime(dataset?.last_ingested_at)}
                      </Text>
                    </div>
                  </Space>
                </Col>
                <Col flex="none">
                  <Space wrap>
                    <Button icon={<ExportOutlined />} onClick={() => setExportOpen(true)}>
                      {t("dataIngestion.export.titleShort")}
                    </Button>
                    <Button
                      icon={<ReloadOutlined />}
                      loading={loadingTables}
                      onClick={() => {
                        void loadTables();
                        if (!activeTableId) return;
                        if (activeTab === "records") {
                          void loadRecords(activeTableId, recordsPage);
                        } else if (activeTab !== "versions") {
                          void loadContract(activeTableId);
                        } else {
                          void loadVersions(activeTableId);
                        }
                      }}
                    >
                      {t("dataIngestion.actions.refresh")}
                    </Button>
                  </Space>
                </Col>
              </Row>
            </Card>

            <Row gutter={[16, 16]} align="top">
              <Col xl={8} xs={24}>
                <Card size="small" title={`${t("dataIngestion.detail.tables")} (${tables.length})`}>
                  {tables.length ? (
                    <div
                      role="list"
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                        maxHeight: "calc(100vh - 320px)",
                        overflowY: "auto",
                        paddingRight: 2,
                      }}
                    >
                      {tables.map((table) => {
                        const selected = table.id === selectedTableId;
                        return (
                          <button
                            aria-pressed={selected}
                            key={table.id}
                            onClick={() => selectTable(table.id)}
                            style={{
                              background: selected ? "#e6f4ff" : "#fff",
                              border: `1px solid ${selected ? "#1677ff" : "#f0f0f0"}`,
                              borderRadius: 8,
                              color: "inherit",
                              cursor: "pointer",
                              font: "inherit",
                              padding: "10px 12px",
                              textAlign: "left",
                              width: "100%",
                            }}
                            type="button"
                          >
                            <div
                              style={{
                                alignItems: "flex-start",
                                display: "flex",
                                gap: 8,
                                justifyContent: "space-between",
                              }}
                            >
                              <Space size={4} wrap>
                                <Text strong>{table.display_name}</Text>
                                {table.is_default ? (
                                  <Tag color="blue">{t("dataIngestion.detail.defaultTable")}</Tag>
                                ) : null}
                              </Space>
                              <Text style={{ whiteSpace: "nowrap" }} type="secondary">
                                {t("dataIngestion.assets.records", {
                                  count: table.record_count,
                                })}
                              </Text>
                            </div>
                            <Space size={[4, 4]} style={{ marginTop: 4 }} wrap>
                              <Tag>
                                {t(`dataIngestion.detail.tableTypes.${table.table_type}`, {
                                  defaultValue: table.table_type,
                                })}
                              </Tag>
                              <Tag color={statusColor(table.quality_status)}>
                                {t(`dataIngestion.detail.statuses.${table.quality_status}`, {
                                  defaultValue: table.quality_status,
                                })}
                              </Tag>
                              {table.current_version_number ? (
                                <Tag>v{table.current_version_number}</Tag>
                              ) : null}
                            </Space>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <Empty
                      description={t("dataIngestion.detail.emptyTables")}
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                    />
                  )}
                </Card>
              </Col>
              <Col xl={16} xs={24}>
                {selectedTable ? (
                  <Card
                    extra={
                      <Button
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => {
                          setDeleteTableReason("");
                          setDeleteTablePermanent(false);
                          setDeleteTableOpen(true);
                        }}
                        size="small"
                        type="text"
                      >
                        {t("common.delete")}
                      </Button>
                    }
                    size="small"
                    title={
                      <Space size={6} wrap>
                        <Text strong>{selectedTable.display_name}</Text>
                        {selectedTable.is_default ? (
                          <Tag color="blue">{t("dataIngestion.detail.defaultTable")}</Tag>
                        ) : null}
                        <Tag>
                          {t(`dataIngestion.detail.tableTypes.${selectedTable.table_type}`, {
                            defaultValue: selectedTable.table_type,
                          })}
                        </Tag>
                        <Tag color={statusColor(selectedTable.quality_status)}>
                          {t(`dataIngestion.detail.statuses.${selectedTable.quality_status}`, {
                            defaultValue: selectedTable.quality_status,
                          })}
                        </Tag>
                        <Tag color={statusColor(selectedTable.publication_status)}>
                          {t(`dataIngestion.detail.statuses.${selectedTable.publication_status}`, {
                            defaultValue: selectedTable.publication_status,
                          })}
                        </Tag>
                      </Space>
                    }
                  >
                    <Tabs
                      activeKey={activeTab}
                      items={tabs}
                      onChange={(key) => setActiveTab(key as DatasetDetailTab)}
                      tabBarStyle={{ marginBottom: 12 }}
                    />
                  </Card>
                ) : (
                  <Card size="small">
                    <Empty
                      description={t("dataIngestion.detail.emptyTables")}
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                    />
                  </Card>
                )}
              </Col>
            </Row>
          </Space>
        )}
      </Drawer>

      <Modal
        destroyOnClose
        footer={null}
        onCancel={() => setVersionRecordsOpen(false)}
        open={versionRecordsOpen}
        title={t("dataIngestion.versions.versionRecords", {
          version: versionRecordsRun?.version_number ?? "-",
        })}
        width="min(1120px, 96vw)"
      >
        <Table
          columns={versionRecordColumns}
          dataSource={versionRecords}
          loading={versionRecordsLoading}
          pagination={{ pageSize: 20 }}
          rowKey="id"
          scroll={{ x: 1000 }}
          size="small"
          tableLayout="fixed"
        />
      </Modal>

      <Modal
        destroyOnClose
        footer={[
          <Button key="cancel" onClick={() => setRestoreTarget(null)}>
            {t("common.cancel")}
          </Button>,
          <Button
            disabled={!restorePreview || !restorePreview.can_restore}
            key="restore"
            loading={restoreLoading}
            onClick={() => void confirmRestore()}
            type="primary"
          >
            {t("dataIngestion.versions.restoreConfirm")}
          </Button>,
        ]}
        onCancel={() => setRestoreTarget(null)}
        open={Boolean(restoreTarget)}
        title={t("dataIngestion.versions.restoreTitle", {
          version: restoreTarget?.version_number ?? "-",
        })}
      >
        {restoreLoading && !restorePreview ? (
          <Skeleton active />
        ) : restorePreview ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            {!restorePreview.can_restore ? (
              <Alert
                message={textValue(
                  restorePreview.reason,
                  t("dataIngestion.versions.cannotRestore"),
                )}
                showIcon
                type="warning"
              />
            ) : null}
            <Descriptions bordered column={3} size="small">
              <Descriptions.Item label={t("dataIngestion.versions.currentVersion")}>
                v{textValue(restorePreview.current_version_number)}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.versions.targetVersion")}>
                v{String(restoreTarget?.version_number || "-")}
              </Descriptions.Item>
              <Descriptions.Item label={t("dataIngestion.detail.tableName")}>
                {textValue(restorePreview.table_name, selectedTable?.display_name || "-")}
              </Descriptions.Item>
            </Descriptions>
            <Space wrap>
              {Object.entries(
                (restorePreview.summary as Record<string, unknown> | undefined) || {},
              ).map(([key, value]) => (
                <Tag key={key}>
                  {key}: {String(value)}
                </Tag>
              ))}
            </Space>
            <Input.TextArea
              maxLength={1000}
              onChange={(event) => setRestoreReason(event.target.value)}
              placeholder={t("dataIngestion.versions.restoreReasonRequiredPlaceholder")}
              rows={3}
              value={restoreReason}
            />
          </Space>
        ) : null}
      </Modal>

      <Modal
        confirmLoading={deletingTable}
        okButtonProps={{
          danger: true,
          disabled: !deleteTableReason.trim(),
        }}
        okText={
          deleteTablePermanent
            ? t("dataIngestion.catalog.permanentDelete")
            : t("dataIngestion.actions.delete")
        }
        onCancel={() => {
          setDeleteTableOpen(false);
          setDeleteTableReason("");
          setDeleteTablePermanent(false);
        }}
        onOk={() => {
          if (!selectedTable || !deleteTableReason.trim()) return;
          setDeletingTable(true);
          void deleteTable(selectedTable.id, {
            reason: deleteTableReason.trim(),
            permanent: deleteTablePermanent,
          }).finally(() => {
            setDeletingTable(false);
            setDeleteTableOpen(false);
            setDeleteTableReason("");
          });
        }}
        open={deleteTableOpen}
        title={`${t("common.delete")} · ${selectedTable?.display_name || ""}`}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert
            message={
              deleteTablePermanent
                ? t("dataIngestion.detail.deleteTablePermanentHint")
                : t("dataIngestion.detail.deleteTableHint")
            }
            showIcon
            type={deleteTablePermanent ? "error" : "warning"}
          />
          <Checkbox
            checked={deleteTablePermanent}
            onChange={(event) => setDeleteTablePermanent(event.target.checked)}
          >
            {t("dataIngestion.detail.deleteTablePermanentOption")}
          </Checkbox>
          <Input
            onChange={(event) => setDeleteTableReason(event.target.value)}
            placeholder={t("dataIngestion.detail.deleteTableReason")}
            value={deleteTableReason}
          />
        </Space>
      </Modal>

      <DatasetExportModal
        dataset={dataset}
        initialTableId={selectedTableId}
        onClose={() => setExportOpen(false)}
        open={exportOpen}
        tables={tables}
      />
    </>
  );
}
