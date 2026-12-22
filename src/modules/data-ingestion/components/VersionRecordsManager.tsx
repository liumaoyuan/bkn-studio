/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, EditOutlined, ReloadOutlined, UploadOutlined } from "@ant-design/icons";
import { Alert, Button, Checkbox, Input, Modal, Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  compactRecordPreview,
  fullRecordPreview,
} from "@/modules/data-ingestion/lib/record-preview";
import {
  documentGroupRecordKeys,
  editableRecordPayload,
  forbiddenRecordFields,
  hasPartialDocumentSelection,
  isDocumentGroupMode,
  recordIdentityKey,
  resolveRecordEditMode,
  supportsSingleRecordFileReplacement,
  type RecordEditMode,
} from "@/modules/data-ingestion/lib/record-edit-policy";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";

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
}

function editableRecords(records: DataIngestionDatasetRecord[], mode: RecordEditMode) {
  return records.map((record) => ({
    record_id: record.id,
    stable_record_id: record.stable_record_id,
    payload: editableRecordPayload(mode, record.payload || {}),
  }));
}

export function VersionRecordsManager({
  currentRunId,
  datasetId,
  records,
  tableId,
  loading,
  error,
  onChanged,
  spaceId,
  templateCode = "",
}: VersionRecordsManagerProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [editJson, setEditJson] = useState("[]");
  const [editReason, setEditReason] = useState("");
  const [editMode, setEditMode] = useState<RecordEditMode>("table");
  const [replaceRecord, setReplaceRecord] = useState<DataIngestionDatasetRecord | null>(null);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceReason, setReplaceReason] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [deleteReason, setDeleteReason] = useState("");
  const [permanentDelete, setPermanentDelete] = useState(false);
  const [tableReplaceOpen, setTableReplaceOpen] = useState(false);
  const [tableReplaceFile, setTableReplaceFile] = useState<File | null>(null);
  const [tableReplaceReason, setTableReplaceReason] = useState("");
  const [tableReplaceSheet, setTableReplaceSheet] = useState("");
  const [saving, setSaving] = useState(false);

  const selectedRecords = useMemo(
    () => records.filter((record) => selectedKeys.includes(recordIdentityKey(record))),
    [records, selectedKeys],
  );
  const activeEditMode = useMemo(
    () => resolveRecordEditMode(templateCode, records[0]),
    [records, templateCode],
  );
  const documentDeletionMode = isDocumentGroupMode(activeEditMode);
  const partialDocumentSelection = useMemo(
    () => hasPartialDocumentSelection(activeEditMode, records, selectedRecords),
    [activeEditMode, records, selectedRecords],
  );
  const editAvailable = activeEditMode !== "media";
  const replaceFileAvailable = supportsSingleRecordFileReplacement(activeEditMode);
  const editHintKey = {
    table: "dataIngestion.versions.recordsManager.editHintTable",
    document: "dataIngestion.versions.recordsManager.editHintDocument",
    ocr: "dataIngestion.versions.recordsManager.editHintOcr",
    media: "dataIngestion.versions.recordsManager.editHint",
  }[editMode];
  const selectedReplaceLabel =
    activeEditMode === "media"
      ? t("dataIngestion.versions.recordsManager.reuploadMediaSelected")
      : activeEditMode === "document"
        ? t("dataIngestion.versions.recordsManager.replaceDocumentSelected")
        : t("dataIngestion.versions.recordsManager.replaceSelectedFile");
  const rowReplaceLabel =
    activeEditMode === "media"
      ? t("dataIngestion.versions.recordsManager.reuploadMedia")
      : activeEditMode === "document"
        ? t("dataIngestion.versions.recordsManager.replaceDocumentFile")
        : t("dataIngestion.versions.recordsManager.replaceFile");
  const rowDeleteLabel =
    activeEditMode === "document"
      ? t("dataIngestion.versions.recordsManager.deleteWholeDocument")
      : activeEditMode === "ocr"
        ? t("dataIngestion.versions.recordsManager.deleteWholeOcrDocument")
        : t("dataIngestion.versions.recordsManager.delete");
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
  const replaceModalTitle =
    activeEditMode === "media"
      ? t("dataIngestion.versions.recordsManager.replaceMediaTitle")
      : activeEditMode === "document"
        ? t("dataIngestion.versions.recordsManager.replaceDocumentTitle")
        : t("dataIngestion.versions.recordsManager.replaceRecordTitle");
  const replaceModalHint =
    activeEditMode === "media"
      ? t("dataIngestion.versions.recordsManager.replaceMediaHint")
      : activeEditMode === "document"
        ? t("dataIngestion.versions.recordsManager.replaceDocumentHint")
        : t("dataIngestion.versions.recordsManager.replaceOcrHint");

  function openEdit(targets: DataIngestionDatasetRecord[]) {
    const mode = resolveRecordEditMode(templateCode, targets[0]);
    if (mode === "media") {
      message.warning(t("dataIngestion.versions.recordsManager.mediaEditUnavailable"));
      return;
    }
    setEditMode(mode);
    setEditJson(JSON.stringify(editableRecords(targets, mode), null, 2));
    setEditReason("");
    setEditOpen(true);
  }

  async function saveEdit() {
    if (editMode === "media") {
      message.warning(t("dataIngestion.versions.recordsManager.mediaEditUnavailable"));
      return;
    }
    if (!editReason.trim()) {
      message.warning(t("dataIngestion.versions.recordsManager.reasonRequired"));
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(editJson);
    } catch {
      message.error(t("dataIngestion.versions.recordsManager.invalidJson"));
      return;
    }
    if (!Array.isArray(parsed) || !parsed.length) {
      message.error(t("dataIngestion.versions.recordsManager.emptyUpdates"));
      return;
    }
    let updates: Array<{
      record_id: string;
      stable_record_id: string;
      payload: Record<string, unknown>;
    }>;
    try {
      updates = parsed.map((item) => {
        const value = item as Record<string, unknown>;
        const payload = value.payload;
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
          throw new Error(t("dataIngestion.versions.recordsManager.payloadRequired"));
        }
        const forbidden = forbiddenRecordFields(editMode, payload as Record<string, unknown>);
        if (forbidden.length) {
          throw new Error(
            t("dataIngestion.versions.recordsManager.systemFieldsReadonly", {
              fields: forbidden.join(", "),
            }),
          );
        }
        return {
          record_id: typeof value.record_id === "string" ? value.record_id : "",
          stable_record_id:
            typeof value.stable_record_id === "string" ? value.stable_record_id : "",
          payload: payload as Record<string, unknown>,
        };
      });
    } catch (errorValue) {
      message.error(extractRequestErrorMessage(errorValue));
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
        action: updates.length > 1 ? "replace" : "edit",
      });
      message.success(t("dataIngestion.versions.recordsManager.editSuccess"));
      setEditOpen(false);
      setSelectedKeys([]);
      await onChanged();
    } catch (errorValue) {
      message.error(extractRequestErrorMessage(errorValue));
    } finally {
      setSaving(false);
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
      setReplaceRecord(null);
      setReplaceFile(null);
      setSelectedKeys([]);
      await onChanged();
    } catch (errorValue) {
      message.error(extractRequestErrorMessage(errorValue));
    } finally {
      setSaving(false);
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
      setTableReplaceOpen(false);
      setTableReplaceFile(null);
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
      render: (value: string) => {
        const displayValue = value || "-";
        return (
          <Text
            code
            ellipsis={{ tooltip: displayValue }}
            style={{ display: "block", maxWidth: "100%" }}
          >
            {displayValue}
          </Text>
        );
      },
    },
    {
      title: t("dataIngestion.versions.recordsManager.content"),
      dataIndex: "payload",
      key: "payload",
      width: 480,
      ellipsis: { showTitle: false },
      render: (value: unknown) => {
        const text = compactRecordPreview(value);
        const fullText = fullRecordPreview(value);
        return (
          <Text
            code
            ellipsis={{ tooltip: fullText }}
            style={{ display: "block", maxWidth: "100%" }}
          >
            {text}
          </Text>
        );
      },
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
      width: documentDeletionMode ? 230 : 190,
      render: (_, record) => (
        <Space size={2}>
          {editAvailable ? (
            <Button
              icon={<EditOutlined />}
              onClick={() => openEdit([record])}
              size="small"
              type="link"
            >
              {t("dataIngestion.versions.recordsManager.edit")}
            </Button>
          ) : null}
          {replaceFileAvailable ? (
            <Button
              onClick={() => {
                setReplaceRecord(record);
                setReplaceFile(null);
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
                documentDeletionMode
                  ? documentGroupRecordKeys(activeEditMode, records, record)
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
      ),
    },
  ];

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
            setReplaceRecord(selectedRecords[0] || null);
            setReplaceFile(null);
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
            setTableReplaceFile(null);
            setTableReplaceReason("");
            setTableReplaceSheet("");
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
        onCancel={() => setEditOpen(false)}
        onOk={() => void saveEdit()}
        okText={t("dataIngestion.actions.save")}
        open={editOpen}
        title={t("dataIngestion.versions.recordsManager.editTitle")}
        width={840}
      >
        <Paragraph type="secondary">{t(editHintKey)}</Paragraph>
        <Input.TextArea
          autoSize={{ minRows: 12, maxRows: 24 }}
          onChange={(event) => setEditJson(event.target.value)}
          value={editJson}
        />
        <Input
          onChange={(event) => setEditReason(event.target.value)}
          placeholder={t("dataIngestion.versions.recordsManager.editReason")}
          style={{ marginTop: 12 }}
          value={editReason}
        />
      </Modal>

      <Modal
        cancelText={t("dataIngestion.actions.cancel")}
        confirmLoading={saving}
        onCancel={() => setReplaceRecord(null)}
        onOk={() => void saveRecordReplacement()}
        okText={t("dataIngestion.actions.save")}
        open={Boolean(replaceRecord)}
        title={replaceModalTitle}
      >
        <Paragraph type="secondary">{replaceModalHint}</Paragraph>
        <input onChange={(event) => setReplaceFile(event.target.files?.[0] || null)} type="file" />
        <Input
          onChange={(event) => setReplaceReason(event.target.value)}
          placeholder={t("dataIngestion.versions.recordsManager.replaceReason")}
          style={{ marginTop: 12 }}
          value={replaceReason}
        />
      </Modal>

      <Modal
        cancelText={t("dataIngestion.actions.cancel")}
        confirmLoading={saving}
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
        onCancel={() => setTableReplaceOpen(false)}
        onOk={() => void replaceWholeTable()}
        okText={t("dataIngestion.actions.save")}
        open={tableReplaceOpen}
        title={t("dataIngestion.versions.recordsManager.replaceTableTitle")}
      >
        <Paragraph type="secondary">
          {t("dataIngestion.versions.recordsManager.replaceTableHint")}
        </Paragraph>
        <input
          onChange={(event) => setTableReplaceFile(event.target.files?.[0] || null)}
          type="file"
        />
        <Input
          onChange={(event) => setTableReplaceSheet(event.target.value)}
          placeholder={t("dataIngestion.versions.recordsManager.sheetName")}
          style={{ marginTop: 12 }}
          value={tableReplaceSheet}
        />
        <Input
          onChange={(event) => setTableReplaceReason(event.target.value)}
          placeholder={t("dataIngestion.versions.recordsManager.replaceTableReason")}
          style={{ marginTop: 12 }}
          value={tableReplaceReason}
        />
      </Modal>
    </Space>
  );
}
