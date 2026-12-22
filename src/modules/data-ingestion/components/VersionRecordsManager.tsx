/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, EditOutlined, ReloadOutlined, UploadOutlined } from "@ant-design/icons";
import { Alert, Button, Checkbox, Input, Modal, Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  EllipsisCodeCell,
  RecordPayloadCell,
} from "@/modules/data-ingestion/components/RecordDisplayCells";
import { TableRecordGridEditor } from "@/modules/data-ingestion/components/TableRecordGridEditor";
import {
  documentGroupRecordKeys,
  hasPartialDocumentSelection,
  isDocumentGroupMode,
  recordIdentityKey,
  resolveRecordEditMode,
  resolveRecordsEditMode,
  supportsSingleRecordFileReplacement,
  type RecordEditMode,
} from "@/modules/data-ingestion/lib/record-edit-policy";
import {
  applyEditableFieldSettings,
  buildEditableFieldMappings,
  buildEditableFieldSchema,
  buildEditableTableFields,
  buildEditableTableRows,
  replacementRejectedReason,
  validateEditableTableRows,
  type EditableTableField,
  type EditableTableRow,
} from "@/modules/data-ingestion/lib/table-record-editor";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionDatasetRecord,
  DataIngestionReplacementPreview,
} from "@/modules/data-ingestion/types/data-ingestion";

const { Paragraph, Text } = Typography;

interface VersionRecordsManagerProps {
  currentRunId: string;
  datasetId: string;
  records: DataIngestionDatasetRecord[];
  tableId: string;
  loading: boolean;
  error: string;
  onChanged: () => Promise<void> | void;
  spaceId: string;
  templateCode?: string;
  fieldSchema?: Array<Record<string, unknown>>;
  upsertKeys?: string[];
}

interface ReplacementPreviewProps {
  preview: DataIngestionReplacementPreview | null;
  acknowledged: boolean;
  loading: boolean;
  error: string;
  onAcknowledgedChange: (checked: boolean) => void;
}

function ReplacementPreviewPanel({
  acknowledged,
  error,
  loading,
  onAcknowledgedChange,
  preview,
}: ReplacementPreviewProps) {
  const { t } = useTranslation();
  if (loading) {
    return (
      <Alert
        message={t("dataIngestion.versions.recordsManager.preview.loading")}
        showIcon
        type="info"
      />
    );
  }
  if (error) {
    return <Alert message={error} showIcon type="error" />;
  }
  if (!preview) return null;
  const fieldDiff = preview.field_diff;
  const requiresAcknowledgement = preview.rejected_count > 0 || Boolean(fieldDiff?.changed);
  return (
    <Space direction="vertical" size={8} style={{ width: "100%" }}>
      <Space wrap>
        <Tag>
          {t("dataIngestion.versions.recordsManager.preview.total", {
            count: preview.total_records,
          })}
        </Tag>
        <Tag color="green">
          {t("dataIngestion.versions.recordsManager.preview.passed", {
            count: preview.passed_records,
          })}
        </Tag>
        <Tag color="blue">
          {t("dataIngestion.versions.recordsManager.preview.changed", {
            count: preview.changed_fields,
          })}
        </Tag>
        <Tag>
          {t("dataIngestion.versions.recordsManager.preview.duplicates", {
            count: preview.duplicate_rows,
          })}
        </Tag>
        <Tag color={preview.rejected_count ? "red" : "default"}>
          {t("dataIngestion.versions.recordsManager.preview.rejected", {
            count: preview.rejected_count,
          })}
        </Tag>
      </Space>
      {preview.cleaning_rule_version ? (
        <Text type="secondary">
          {t("dataIngestion.versions.recordsManager.preview.ruleVersion", {
            version: preview.cleaning_rule_version,
          })}
        </Text>
      ) : null}
      {fieldDiff?.changed ? (
        <Alert
          message={t("dataIngestion.versions.recordsManager.preview.fieldDiff")}
          description={
            <Space direction="vertical" size={2}>
              {fieldDiff.added.length ? (
                <Text>
                  {t("dataIngestion.versions.recordsManager.preview.addedFields", {
                    fields: fieldDiff.added.join(", "),
                  })}
                </Text>
              ) : null}
              {fieldDiff.removed.length ? (
                <Text>
                  {t("dataIngestion.versions.recordsManager.preview.removedFields", {
                    fields: fieldDiff.removed.join(", "),
                  })}
                </Text>
              ) : null}
              {fieldDiff.type_changed.length ? (
                <Text>
                  {t("dataIngestion.versions.recordsManager.preview.changedTypes", {
                    fields: fieldDiff.type_changed
                      .map((item) => `${item.name}: ${item.previous_type} → ${item.current_type}`)
                      .join(", "),
                  })}
                </Text>
              ) : null}
            </Space>
          }
          showIcon
          type="warning"
        />
      ) : null}
      {preview.rejected_preview.length ? (
        <Alert
          message={t("dataIngestion.versions.recordsManager.preview.rejectedDetails")}
          description={
            <Space direction="vertical" size={2}>
              {preview.rejected_preview.slice(0, 8).map((item, index) => (
                <Text key={index}>
                  {t("dataIngestion.versions.recordsManager.preview.rowReason", {
                    row: String(item.row ?? item.row_number ?? index + 1),
                    reason: replacementRejectedReason(item),
                  })}
                </Text>
              ))}
            </Space>
          }
          showIcon
          type="error"
        />
      ) : null}
      {preview.warnings.length ? (
        <Alert message={preview.warnings.slice(0, 5).join("；")} showIcon type="warning" />
      ) : null}
      {requiresAcknowledgement || preview.passed_records > 0 ? (
        <Checkbox
          checked={acknowledged}
          onChange={(event) => onAcknowledgedChange(event.target.checked)}
        >
          {t("dataIngestion.versions.recordsManager.preview.confirmHint")}
        </Checkbox>
      ) : null}
    </Space>
  );
}

function textPayload(mode: RecordEditMode, record: DataIngestionDatasetRecord) {
  if (mode === "document") {
    return String(record.payload?.content ?? record.payload?.recognized_text ?? "");
  }
  if (mode === "ocr") {
    return String(record.payload?.recognized_text ?? record.payload?.text ?? "");
  }
  return "";
}

export function VersionRecordsManager({
  currentRunId,
  datasetId,
  error,
  fieldSchema = [],
  loading,
  onChanged,
  records,
  spaceId,
  tableId,
  templateCode = "",
  upsertKeys = [],
}: VersionRecordsManagerProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [editMode, setEditMode] = useState<RecordEditMode>("table");
  const [editReason, setEditReason] = useState("");
  const [editTargets, setEditTargets] = useState<DataIngestionDatasetRecord[]>([]);
  const [editFields, setEditFields] = useState<EditableTableField[]>([]);
  const [editOriginalFields, setEditOriginalFields] = useState<EditableTableField[]>([]);
  const [editRows, setEditRows] = useState<EditableTableRow[]>([]);
  const [textEdits, setTextEdits] = useState<Record<string, string>>({});
  const [replaceRecord, setReplaceRecord] = useState<DataIngestionDatasetRecord | null>(null);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceReason, setReplaceReason] = useState("");
  const [replacePreview, setReplacePreview] = useState<DataIngestionReplacementPreview | null>(
    null,
  );
  const [replacePreviewLoading, setReplacePreviewLoading] = useState(false);
  const [replacePreviewError, setReplacePreviewError] = useState("");
  const [replaceAcknowledged, setReplaceAcknowledged] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [deleteReason, setDeleteReason] = useState("");
  const [permanentDelete, setPermanentDelete] = useState(false);
  const [tableReplaceOpen, setTableReplaceOpen] = useState(false);
  const [tableReplaceFile, setTableReplaceFile] = useState<File | null>(null);
  const [tableReplaceReason, setTableReplaceReason] = useState("");
  const [tableReplaceSheet, setTableReplaceSheet] = useState("");
  const [tableReplacePreview, setTableReplacePreview] =
    useState<DataIngestionReplacementPreview | null>(null);
  const [tableReplacePreviewLoading, setTableReplacePreviewLoading] = useState(false);
  const [tableReplacePreviewError, setTableReplacePreviewError] = useState("");
  const [tableReplaceAcknowledged, setTableReplaceAcknowledged] = useState(false);
  const [saving, setSaving] = useState(false);
  const replacePreviewRequestRef = useRef(0);
  const tableReplacePreviewRequestRef = useRef(0);

  const selectedRecords = useMemo(
    () => records.filter((record) => selectedKeys.includes(recordIdentityKey(record))),
    [records, selectedKeys],
  );
  const activeEditMode = useMemo(
    () => resolveRecordsEditMode(templateCode, records),
    [records, templateCode],
  );
  const documentDeletionMode = isDocumentGroupMode(activeEditMode);
  const partialDocumentSelection = useMemo(
    () => hasPartialDocumentSelection(activeEditMode, records, selectedRecords),
    [activeEditMode, records, selectedRecords],
  );
  const editAvailable = activeEditMode !== "media";
  const replaceFileAvailable = supportsSingleRecordFileReplacement(activeEditMode);
  const selectedReplaceLabel =
    activeEditMode === "media"
      ? t("dataIngestion.versions.recordsManager.reuploadMediaSelected")
      : activeEditMode === "document"
        ? t("dataIngestion.versions.recordsManager.replaceDocumentSelected")
        : t("dataIngestion.versions.recordsManager.replaceSelectedFile");
  const deleteModalTitle = documentDeletionMode
    ? t(
        activeEditMode === "ocr"
          ? "dataIngestion.versions.recordsManager.deleteOcrDocumentTitle"
          : "dataIngestion.versions.recordsManager.deleteDocumentTitle",
        { count: deleteIds.length },
      )
    : t("dataIngestion.versions.recordsManager.deleteTitle", {
        count: deleteIds.length,
      });

  function resetEditState() {
    setEditTargets([]);
    setEditFields([]);
    setEditOriginalFields([]);
    setEditRows([]);
    setTextEdits({});
    setEditReason("");
  }

  function openEdit(targets: DataIngestionDatasetRecord[]) {
    if (!targets.length) return;
    const modes = Array.from(
      new Set(targets.map((record) => resolveRecordEditMode(templateCode, record))),
    );
    if (modes.length !== 1) {
      message.warning(t("dataIngestion.versions.recordsManager.mixedEditModes"));
      return;
    }
    const mode = modes[0];
    if (mode === "media") {
      message.warning(t("dataIngestion.versions.recordsManager.mediaEditUnavailable"));
      return;
    }
    setEditMode(mode);
    setEditTargets(targets);
    setEditReason("");
    if (mode === "table") {
      const fields = buildEditableTableFields(fieldSchema, targets, upsertKeys);
      setEditFields(fields);
      setEditOriginalFields(fields.map((field) => ({ ...field })));
      setEditRows(buildEditableTableRows(targets, fields));
      setTextEdits({});
    } else {
      setEditFields([]);
      setEditOriginalFields([]);
      setEditRows([]);
      setTextEdits(
        Object.fromEntries(
          targets.map((record) => [recordIdentityKey(record), textPayload(mode, record)]),
        ),
      );
    }
    setEditOpen(true);
  }

  async function saveEdit() {
    if (!editReason.trim()) {
      message.warning(t("dataIngestion.versions.recordsManager.reasonRequired"));
      return;
    }
    if (!editTargets.length) {
      message.error(t("dataIngestion.versions.recordsManager.emptyUpdates"));
      return;
    }

    let updates: Array<{
      record_id: string;
      stable_record_id: string;
      payload: Record<string, unknown>;
    }> = [];
    let nextSchema: Array<Record<string, unknown>> | undefined;
    let mappings: Record<string, string> | undefined;
    if (editMode === "table") {
      const validated = validateEditableTableRows(editRows, editFields);
      if (validated.errors.length) {
        message.error(validated.errors.slice(0, 5).join("；"));
        return;
      }
      updates = validated.rows.map((row) => ({
        record_id: row.recordId,
        stable_record_id: row.stableRecordId,
        payload: row.payload,
      }));
      const currentSchema = buildEditableFieldSchema(editOriginalFields);
      const changedSchema = buildEditableFieldSchema(editFields);
      if (JSON.stringify(currentSchema) !== JSON.stringify(changedSchema)) {
        nextSchema = changedSchema;
        mappings = buildEditableFieldMappings(editFields);
      }
    } else if (editMode === "document" || editMode === "ocr") {
      updates = editTargets.map((record) => {
        const textValue = textEdits[recordIdentityKey(record)] ?? textPayload(editMode, record);
        return {
          record_id: record.id,
          stable_record_id: record.stable_record_id,
          payload:
            editMode === "document" ? { content: textValue } : { recognized_text: textValue },
        };
      });
    } else {
      message.warning(t("dataIngestion.versions.recordsManager.mediaEditUnavailable"));
      return;
    }

    setSaving(true);
    try {
      await dataIngestionService.updateTableRecordsForSpace(spaceId, datasetId, tableId, {
        updates,
        expected_current_run_id: currentRunId,
        reason: editReason.trim(),
        confirm: true,
        replace_payload: false,
        replace_editable_payload: editMode === "table",
        action: nextSchema || updates.length > 1 ? "replace" : "edit",
        ...(nextSchema ? { field_schema: nextSchema, field_mappings: mappings } : {}),
      });
      message.success(t("dataIngestion.versions.recordsManager.editSuccess"));
      setEditOpen(false);
      resetEditState();
      setSelectedKeys([]);
      await onChanged();
    } catch (errorValue) {
      message.error(extractRequestErrorMessage(errorValue));
    } finally {
      setSaving(false);
    }
  }

  async function prepareRecordReplacementPreview(file: File | null) {
    const requestId = ++replacePreviewRequestRef.current;
    setReplacePreview(null);
    setReplacePreviewError("");
    setReplaceAcknowledged(false);
    if (!file || !replaceRecord) return;
    setReplacePreviewLoading(true);
    try {
      const preview = await dataIngestionService.previewTableRecordFileReplacementForSpace(
        spaceId,
        datasetId,
        tableId,
        replaceRecord.id || replaceRecord.stable_record_id,
        { file },
      );
      if (requestId === replacePreviewRequestRef.current) {
        setReplacePreview(preview);
      }
    } catch (previewError) {
      if (requestId === replacePreviewRequestRef.current) {
        setReplacePreviewError(extractRequestErrorMessage(previewError));
      }
    } finally {
      if (requestId === replacePreviewRequestRef.current) {
        setReplacePreviewLoading(false);
      }
    }
  }

  async function saveRecordReplacement() {
    if (!replaceRecord || !replaceFile) {
      message.warning(t("dataIngestion.versions.recordsManager.selectFile"));
      return;
    }
    if (!replaceReason.trim()) {
      message.warning(t("dataIngestion.versions.recordsManager.reasonRequired"));
      return;
    }
    if (!replacePreview || !replacePreview.ok || replacePreview.passed_records <= 0) {
      message.warning(t("dataIngestion.versions.recordsManager.preview.required"));
      return;
    }
    if (!replaceAcknowledged) {
      message.warning(t("dataIngestion.versions.recordsManager.preview.ackRequired"));
      return;
    }
    setSaving(true);
    try {
      await dataIngestionService.replaceTableRecordFileForSpace(
        spaceId,
        datasetId,
        tableId,
        replaceRecord.id || replaceRecord.stable_record_id,
        {
          file: replaceFile,
          reason: replaceReason.trim(),
          expected_current_run_id: currentRunId,
          confirm: true,
        },
      );
      message.success(t("dataIngestion.versions.recordsManager.replaceSuccess"));
      replacePreviewRequestRef.current += 1;
      setReplaceRecord(null);
      setReplaceFile(null);
      setReplacePreview(null);
      setSelectedKeys([]);
      await onChanged();
    } catch (errorValue) {
      message.error(extractRequestErrorMessage(errorValue));
    } finally {
      setSaving(false);
    }
  }

  async function prepareTableReplacementPreview() {
    const requestId = ++tableReplacePreviewRequestRef.current;
    setTableReplacePreview(null);
    setTableReplacePreviewError("");
    setTableReplaceAcknowledged(false);
    if (!tableReplaceFile) return;
    setTableReplacePreviewLoading(true);
    try {
      const preview = await dataIngestionService.previewDatasetTableFileReplacementForSpace(
        spaceId,
        datasetId,
        tableId,
        {
          file: tableReplaceFile,
          sheet_name: tableReplaceSheet.trim() || undefined,
        },
      );
      if (requestId === tableReplacePreviewRequestRef.current) {
        setTableReplacePreview(preview);
      }
    } catch (previewError) {
      if (requestId === tableReplacePreviewRequestRef.current) {
        setTableReplacePreviewError(extractRequestErrorMessage(previewError));
      }
    } finally {
      if (requestId === tableReplacePreviewRequestRef.current) {
        setTableReplacePreviewLoading(false);
      }
    }
  }

  async function confirmDeleteRecords() {
    if (!deleteReason.trim()) {
      message.warning(t("dataIngestion.versions.recordsManager.reasonRequired"));
      return;
    }
    setSaving(true);
    try {
      await dataIngestionService.deleteTableRecordsForSpace(spaceId, datasetId, tableId, {
        record_ids: deleteIds,
        expected_current_run_id: currentRunId,
        reason: deleteReason.trim(),
        confirm: true,
        permanent: permanentDelete,
      });
      message.success(
        t(
          permanentDelete
            ? "dataIngestion.versions.recordsManager.permanentDeleteSuccess"
            : "dataIngestion.versions.recordsManager.deleteSuccess",
        ),
      );
      setDeleteOpen(false);
      setSelectedKeys([]);
      await onChanged();
    } catch (errorValue) {
      message.error(extractRequestErrorMessage(errorValue));
    } finally {
      setSaving(false);
    }
  }

  async function replaceWholeTable() {
    if (!tableReplaceFile) {
      message.warning(t("dataIngestion.versions.recordsManager.selectFile"));
      return;
    }
    if (!tableReplaceReason.trim()) {
      message.warning(t("dataIngestion.versions.recordsManager.reasonRequired"));
      return;
    }
    if (
      !tableReplacePreview ||
      !tableReplacePreview.ok ||
      tableReplacePreview.passed_records <= 0
    ) {
      message.warning(t("dataIngestion.versions.recordsManager.preview.required"));
      return;
    }
    if (!tableReplaceAcknowledged) {
      message.warning(t("dataIngestion.versions.recordsManager.preview.ackRequired"));
      return;
    }
    setSaving(true);
    try {
      await dataIngestionService.replaceDatasetTableFileForSpace(spaceId, datasetId, tableId, {
        file: tableReplaceFile,
        reason: tableReplaceReason.trim(),
        expected_current_run_id: currentRunId,
        confirm: true,
        sheet_name: tableReplaceSheet.trim() || undefined,
      });
      message.success(t("dataIngestion.versions.recordsManager.replaceTableSuccess"));
      tableReplacePreviewRequestRef.current += 1;
      setTableReplaceOpen(false);
      setTableReplaceFile(null);
      setTableReplacePreview(null);
      await onChanged();
    } catch (errorValue) {
      message.error(extractRequestErrorMessage(errorValue));
    } finally {
      setSaving(false);
    }
  }

  const columns: ColumnsType<DataIngestionDatasetRecord> = [
    {
      title: t("dataIngestion.versions.recordsManager.stableId"),
      dataIndex: "stable_record_id",
      key: "stable",
      width: 200,
      ellipsis: { showTitle: false },
      render: (value: string) => <EllipsisCodeCell value={value} />,
    },
    {
      title: t("dataIngestion.versions.recordsManager.content"),
      dataIndex: "payload",
      key: "payload",
      width: 480,
      ellipsis: { showTitle: false },
      render: (value: unknown) => <RecordPayloadCell value={value} />,
    },
    {
      title: t("dataIngestion.versions.recordsManager.changeType"),
      dataIndex: "change_type",
      key: "change",
      width: 96,
      render: (value: string) =>
        value === "deleted" ? (
          <Tag color="red">{t("dataIngestion.versions.recordsManager.deleted")}</Tag>
        ) : value === "added" ? (
          <Tag color="green">{t("dataIngestion.versions.recordsManager.added")}</Tag>
        ) : value === "modified" ? (
          <Tag color="blue">{t("dataIngestion.versions.recordsManager.modified")}</Tag>
        ) : value ? (
          <Tag>{value}</Tag>
        ) : (
          "-"
        ),
    },
    {
      title: t("dataIngestion.versions.recordsManager.actions"),
      key: "actions",
      width: 230,
      render: (_, record) => {
        const rowMode = resolveRecordEditMode(templateCode, record);
        const rowReplaceAvailable = supportsSingleRecordFileReplacement(rowMode);
        const rowReplaceLabel =
          rowMode === "media"
            ? t("dataIngestion.versions.recordsManager.reuploadMedia")
            : rowMode === "document"
              ? t("dataIngestion.versions.recordsManager.replaceDocumentFile")
              : t("dataIngestion.versions.recordsManager.replaceFile");
        const rowDeleteLabel =
          rowMode === "document"
            ? t("dataIngestion.versions.recordsManager.deleteWholeDocument")
            : rowMode === "ocr"
              ? t("dataIngestion.versions.recordsManager.deleteWholeOcrDocument")
              : t("dataIngestion.versions.recordsManager.delete");
        return (
          <Space size={2}>
            {rowMode !== "media" ? (
              <Button
                icon={<EditOutlined />}
                onClick={() => openEdit([record])}
                size="small"
                type="link"
              >
                {t("dataIngestion.versions.recordsManager.edit")}
              </Button>
            ) : null}
            {rowReplaceAvailable ? (
              <Button
                onClick={() => {
                  replacePreviewRequestRef.current += 1;
                  setReplaceRecord(record);
                  setReplaceFile(null);
                  setReplacePreview(null);
                  setReplacePreviewError("");
                  setReplacePreviewLoading(false);
                  setReplaceAcknowledged(false);
                  setReplaceReason("");
                }}
                size="small"
                type="link"
              >
                {rowReplaceLabel}
              </Button>
            ) : null}
            <Button
              danger
              icon={<DeleteOutlined />}
              onClick={() => {
                setDeleteIds(
                  isDocumentGroupMode(rowMode)
                    ? documentGroupRecordKeys(rowMode, records, record)
                    : [recordIdentityKey(record)],
                );
                setDeleteReason("");
                setPermanentDelete(false);
                setDeleteOpen(true);
              }}
              size="small"
              type="link"
            >
              {rowDeleteLabel}
            </Button>
          </Space>
        );
      },
    },
  ];

  const editHintKey = {
    table: "dataIngestion.versions.recordsManager.editHintTable",
    document: "dataIngestion.versions.recordsManager.editHintDocument",
    ocr: "dataIngestion.versions.recordsManager.editHintOcr",
    media: "dataIngestion.versions.recordsManager.editHint",
  }[editMode];
  const replaceMode = resolveRecordEditMode(templateCode, replaceRecord || undefined);

  return (
    <Space direction="vertical" size={12} style={{ width: "100%" }}>
      <Space wrap>
        <Button
          disabled={!selectedRecords.length || !editAvailable}
          icon={<EditOutlined />}
          onClick={() => openEdit(selectedRecords)}
          title={
            !editAvailable
              ? t("dataIngestion.versions.recordsManager.mediaEditUnavailable")
              : undefined
          }
        >
          {t("dataIngestion.versions.recordsManager.editSelected")}
        </Button>
        <Button
          disabled={selectedRecords.length !== 1 || !replaceFileAvailable}
          icon={<UploadOutlined />}
          onClick={() => {
            replacePreviewRequestRef.current += 1;
            setReplaceRecord(selectedRecords[0] || null);
            setReplaceFile(null);
            setReplacePreview(null);
            setReplacePreviewError("");
            setReplacePreviewLoading(false);
            setReplaceAcknowledged(false);
            setReplaceReason("");
          }}
          title={
            !replaceFileAvailable
              ? t("dataIngestion.versions.recordsManager.replaceFileUnsupported")
              : undefined
          }
        >
          {selectedReplaceLabel}
        </Button>
        <Button
          danger
          disabled={!selectedRecords.length || partialDocumentSelection}
          icon={<DeleteOutlined />}
          onClick={() => {
            setDeleteIds(selectedRecords.map(recordIdentityKey));
            setDeleteReason("");
            setPermanentDelete(false);
            setDeleteOpen(true);
          }}
          title={
            partialDocumentSelection
              ? t("dataIngestion.versions.recordsManager.deletePartialDocumentHint")
              : undefined
          }
        >
          {t("dataIngestion.versions.recordsManager.deleteSelected")}
        </Button>
        <Button
          icon={<UploadOutlined />}
          onClick={() => {
            tableReplacePreviewRequestRef.current += 1;
            setTableReplaceFile(null);
            setTableReplaceReason("");
            setTableReplaceSheet("");
            setTableReplacePreview(null);
            setTableReplacePreviewError("");
            setTableReplacePreviewLoading(false);
            setTableReplaceAcknowledged(false);
            setTableReplaceOpen(true);
          }}
        >
          {t("dataIngestion.versions.recordsManager.replaceWholeTable")}
        </Button>
        <Button icon={<ReloadOutlined />} onClick={() => void onChanged()}>
          {t("dataIngestion.versions.recordsManager.refresh")}
        </Button>
      </Space>
      {error ? <Alert message={error} showIcon type="error" /> : null}
      {partialDocumentSelection ? (
        <Alert
          message={t("dataIngestion.versions.recordsManager.deletePartialDocumentHint")}
          showIcon
          type="info"
        />
      ) : null}
      <Table
        columns={columns}
        dataSource={records}
        loading={loading}
        pagination={{ pageSize: 20 }}
        rowKey={recordIdentityKey}
        rowSelection={{
          selectedRowKeys: selectedKeys,
          onChange: (keys) => setSelectedKeys(keys.map(String)),
        }}
        scroll={{ x: 1080 }}
        size="small"
        tableLayout="fixed"
      />

      <Modal
        cancelText={t("dataIngestion.actions.cancel")}
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => {
          setEditOpen(false);
          resetEditState();
        }}
        onOk={() => void saveEdit()}
        okText={t("dataIngestion.actions.save")}
        open={editOpen}
        title={t("dataIngestion.versions.recordsManager.editTitle")}
        width={editMode === "table" ? "min(1480px, 96vw)" : 920}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>
            {t(editHintKey)}
          </Paragraph>
          {editMode === "table" ? (
            <TableRecordGridEditor
              fields={editFields}
              onFieldsChange={(nextFields) => {
                setEditRows((current) =>
                  applyEditableFieldSettings(current, editFields, nextFields),
                );
                setEditFields(nextFields);
              }}
              onRowsChange={setEditRows}
              rows={editRows}
              totalRecordCount={records.length}
            />
          ) : (
            <Space direction="vertical" size={10} style={{ width: "100%" }}>
              {editTargets.map((record) => (
                <Space
                  direction="vertical"
                  key={recordIdentityKey(record)}
                  size={4}
                  style={{ width: "100%" }}
                >
                  <Space wrap>
                    <Text code>{record.stable_record_id}</Text>
                    {editMode === "document" ? (
                      <Tag>
                        {t("dataIngestion.versions.recordsManager.grid.chunkIndex")}:{" "}
                        {String(record.payload?.chunkIndex ?? "-")}
                      </Tag>
                    ) : (
                      <Tag>
                        {t("dataIngestion.versions.recordsManager.grid.pageNumber")}:{" "}
                        {String(record.payload?.page_number ?? "-")}
                      </Tag>
                    )}
                  </Space>
                  <Input.TextArea
                    autoSize={{ minRows: 5, maxRows: 16 }}
                    onChange={(event) =>
                      setTextEdits((current) => ({
                        ...current,
                        [recordIdentityKey(record)]: event.target.value,
                      }))
                    }
                    value={textEdits[recordIdentityKey(record)] ?? textPayload(editMode, record)}
                  />
                </Space>
              ))}
            </Space>
          )}
          <Input
            onChange={(event) => setEditReason(event.target.value)}
            placeholder={t("dataIngestion.versions.recordsManager.editReason")}
            value={editReason}
          />
        </Space>
      </Modal>

      <Modal
        cancelText={t("dataIngestion.actions.cancel")}
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => {
          replacePreviewRequestRef.current += 1;
          setReplaceRecord(null);
          setReplacePreview(null);
          setReplacePreviewError("");
          setReplacePreviewLoading(false);
        }}
        onOk={() => void saveRecordReplacement()}
        okButtonProps={{
          disabled:
            !replacePreview ||
            !replacePreview.ok ||
            replacePreview.passed_records <= 0 ||
            !replaceAcknowledged,
        }}
        okText={t("dataIngestion.versions.recordsManager.preview.confirmReplace")}
        open={Boolean(replaceRecord)}
        title={
          replaceMode === "media"
            ? t("dataIngestion.versions.recordsManager.replaceMediaTitle")
            : t("dataIngestion.versions.recordsManager.replaceRecordTitle")
        }
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>
            {replaceMode === "media"
              ? t("dataIngestion.versions.recordsManager.replaceMediaHint")
              : t("dataIngestion.versions.recordsManager.replaceDocumentHint")}
          </Paragraph>
          <input
            onChange={(event) => {
              const file = event.target.files?.[0] || null;
              setReplaceFile(file);
              void prepareRecordReplacementPreview(file);
            }}
            type="file"
          />
          <ReplacementPreviewPanel
            acknowledged={replaceAcknowledged}
            error={replacePreviewError}
            loading={replacePreviewLoading}
            onAcknowledgedChange={setReplaceAcknowledged}
            preview={replacePreview}
          />
          <Input
            onChange={(event) => setReplaceReason(event.target.value)}
            placeholder={t("dataIngestion.versions.recordsManager.replaceReason")}
            value={replaceReason}
          />
        </Space>
      </Modal>

      <Modal
        cancelText={t("dataIngestion.actions.cancel")}
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => setDeleteOpen(false)}
        onOk={() => void confirmDeleteRecords()}
        okButtonProps={{ danger: permanentDelete }}
        okText={
          permanentDelete
            ? t("dataIngestion.catalog.permanentDelete")
            : t("dataIngestion.actions.delete")
        }
        open={deleteOpen}
        title={deleteModalTitle}
      >
        <Space direction="vertical" style={{ width: "100%" }}>
          {documentDeletionMode ? (
            <Alert
              message={t("dataIngestion.versions.recordsManager.deleteDocumentHint", {
                count: deleteIds.length,
              })}
              showIcon
              type="warning"
            />
          ) : null}
          <Alert
            message={t(
              permanentDelete
                ? "dataIngestion.versions.recordsManager.deletePermanentHint"
                : "dataIngestion.versions.recordsManager.deleteVersionedHint",
            )}
            showIcon
            type={permanentDelete ? "error" : "warning"}
          />
          <Checkbox
            checked={permanentDelete}
            onChange={(event) => setPermanentDelete(event.target.checked)}
          >
            {t("dataIngestion.versions.recordsManager.deletePermanentOption")}
          </Checkbox>
          <Input
            onChange={(event) => setDeleteReason(event.target.value)}
            placeholder={t("dataIngestion.versions.recordsManager.deleteReason")}
            value={deleteReason}
          />
        </Space>
      </Modal>

      <Modal
        cancelText={t("dataIngestion.actions.cancel")}
        confirmLoading={saving}
        destroyOnHidden
        onCancel={() => {
          tableReplacePreviewRequestRef.current += 1;
          setTableReplaceOpen(false);
          setTableReplacePreview(null);
          setTableReplacePreviewError("");
          setTableReplacePreviewLoading(false);
        }}
        onOk={() => void replaceWholeTable()}
        okButtonProps={{
          disabled:
            !tableReplacePreview ||
            !tableReplacePreview.ok ||
            tableReplacePreview.passed_records <= 0 ||
            !tableReplaceAcknowledged,
        }}
        okText={t("dataIngestion.versions.recordsManager.preview.confirmReplace")}
        open={tableReplaceOpen}
        title={t("dataIngestion.versions.recordsManager.replaceTableTitle")}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>
            {t("dataIngestion.versions.recordsManager.replaceTableHint")}
          </Paragraph>
          <input
            onChange={(event) => {
              setTableReplaceFile(event.target.files?.[0] || null);
              setTableReplacePreview(null);
              setTableReplacePreviewError("");
              setTableReplaceAcknowledged(false);
            }}
            type="file"
          />
          <Input
            onChange={(event) => {
              setTableReplaceSheet(event.target.value);
              setTableReplacePreview(null);
              setTableReplacePreviewError("");
            }}
            placeholder={t("dataIngestion.versions.recordsManager.sheetName")}
            value={tableReplaceSheet}
          />
          <Button
            disabled={!tableReplaceFile}
            loading={tableReplacePreviewLoading}
            onClick={() => void prepareTableReplacementPreview()}
          >
            {t("dataIngestion.versions.recordsManager.preview.run")}
          </Button>
          <ReplacementPreviewPanel
            acknowledged={tableReplaceAcknowledged}
            error={tableReplacePreviewError}
            loading={tableReplacePreviewLoading}
            onAcknowledgedChange={setTableReplaceAcknowledged}
            preview={tableReplacePreview}
          />
          <Input
            onChange={(event) => setTableReplaceReason(event.target.value)}
            placeholder={t("dataIngestion.versions.recordsManager.replaceTableReason")}
            value={tableReplaceReason}
          />
        </Space>
      </Modal>
    </Space>
  );
}
