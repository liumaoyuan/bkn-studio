/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, PlusOutlined, SaveOutlined, ReloadOutlined } from "@ant-design/icons";
import {
  Alert,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Tooltip,
  type TableProps,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import {
  createTableRow,
  deleteTableRow,
  updateTableRow,
} from "@/modules/data-catalog/services/resource-row.service";
import type { CatalogResource, ResourceSchemaField } from "@/modules/data-catalog/types/data-catalog";
import type {
  EditableRowState,
  TableRow,
} from "@/modules/data-catalog/types/database-workbench";

import styles from "./EditableDataGrid.module.css";

type EditableDataGridProps = {
  canWrite: boolean;
  loading: boolean;
  onPageChange: (page: number, pageSize: number) => void;
  onReload: () => void;
  page: number;
  pageSize: number;
  primaryKeys: string[];
  resource: CatalogResource;
  rows: TableRow[];
  total: number | string;
};

type EditingCell = { field: string; rowKey: string };

/** 统一类型里各族的判断；连接器也可能透出 int/bigint/numeric 等原生名。 */
function integerType(type: string) {
  return /^(large_integer|unsigned integer|integer|bigint|smallint|tinyint|mediumint|int)\b/i.test(
    type.trim(),
  );
}

function decimalType(type: string) {
  return /^(decimal|numeric)/i.test(type.trim());
}

function floatType(type: string) {
  return /^(float|double|real)/i.test(type.trim());
}

function formatCellValue(value: unknown) {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

function cellInputValue(value: unknown) {
  if (value === null || value === undefined) {
    return "";
  }
  return formatCellValue(value);
}

/**
 * Converts a text cell back to the field's unified type. An empty input clears
 * the value to NULL; strings that cannot be parsed are rejected before writing.
 */
function parseCellValue(field: ResourceSchemaField, text: string): { error?: string; value: unknown } {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { value: null };
  }
  const type = field.type.trim().toLowerCase();
  if (integerType(type)) {
    if (!/^[+-]?\d+$/.test(trimmed)) {
      return { error: "invalid-integer" };
    }
    const number = Number(trimmed);
    // Converting an int64 beyond Number.MAX_SAFE_INTEGER here would silently
    // rewrite the value; refuse instead of corrupting it.
    return Number.isSafeInteger(number)
      ? { value: number }
      : { error: "integer-range" };
  }
  if (decimalType(type)) {
    // Decimals are sent as exact text so the driver receives the original precision.
    return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(trimmed)
      ? { value: trimmed }
      : { error: "invalid-number" };
  }
  if (floatType(type)) {
    const number = Number(trimmed);
    return Number.isFinite(number) ? { value: number } : { error: "invalid-number" };
  }
  if (type === "boolean") {
    if (["true", "1", "yes"].includes(trimmed.toLowerCase())) {
      return { value: true };
    }
    if (["false", "0", "no"].includes(trimmed.toLowerCase())) {
      return { value: false };
    }
    return { error: "invalid-boolean" };
  }
  if (type === "json") {
    try {
      return { value: JSON.parse(trimmed) };
    } catch {
      return { error: "invalid-json" };
    }
  }
  return { value: text };
}

function sameValue(left: unknown, right: unknown) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function rowKeyOf(row: TableRow, primaryKeys: string[], index: number) {
  if (primaryKeys.length > 0 && primaryKeys.every((key) => row[key] !== null && row[key] !== undefined)) {
    return primaryKeys.map((key) => `${key}=${String(row[key])}`).join("|");
  }
  return `__row_${index}`;
}

function pick(row: TableRow, fields: string[]) {
  return Object.fromEntries(fields.map((field) => [field, row[field]]));
}

export function EditableDataGrid({
  canWrite,
  loading,
  onPageChange,
  onReload,
  page,
  pageSize,
  primaryKeys,
  resource,
  rows,
  total,
}: EditableDataGridProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [edits, setEdits] = useState<Record<string, EditableRowState>>({});
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addForm] = Form.useForm<Record<string, string>>();

  const fields = useMemo(
    () => resource.schema.filter((field) => field.name.trim().length > 0),
    [resource.schema],
  );
  const fieldMap = useMemo(
    () => new Map(fields.map((field) => [field.name, field])),
    [fields],
  );
  const primaryKeySet = useMemo(() => new Set(primaryKeys), [primaryKeys]);
  const rowsWithKeys = useMemo(
    () => rows.map((row, index) => ({ key: rowKeyOf(row, primaryKeys, index), row })),
    [primaryKeys, rows],
  );
  const dirtyCount = Object.keys(edits).length;
  const writeAllowed = canWrite && resource.category === "table";
  const editable = writeAllowed && primaryKeys.length > 0;

  const readOnlyReason = !writeAllowed
    ? canWrite
      ? t("dataCatalog.database.grid.readOnlyCategory")
      : t("dataCatalog.database.grid.readOnlyPermission")
    : primaryKeys.length === 0
      ? t("dataCatalog.database.grid.readOnlyNoPrimaryKey")
      : null;

  const startEdit = useCallback(
    (rowKey: string, field: ResourceSchemaField) => {
      if (!editable || primaryKeySet.has(field.name)) {
        return;
      }
      setEditing({ field: field.name, rowKey });
    },
    [editable, primaryKeySet],
  );

  const setCellText = (rowKey: string, row: TableRow, field: ResourceSchemaField, text: string) => {
    const parsed = parseCellValue(field, text);
    if (parsed.error) {
      const messageKey =
        parsed.error === "invalid-json"
          ? "dataCatalog.database.grid.invalidJson"
          : parsed.error === "invalid-boolean"
            ? "dataCatalog.database.grid.invalidBoolean"
            : parsed.error === "integer-range"
              ? "dataCatalog.database.grid.integerRange"
              : parsed.error === "invalid-integer"
                ? "dataCatalog.database.grid.invalidInteger"
                : "dataCatalog.database.grid.invalidNumber";
      message.error(t(messageKey, { field: field.name }));
      return;
    }
    setEdits((current) => {
      const existing = current[rowKey] ?? {
        dirtyFields: [],
        original: row,
        values: { ...row },
      };
      const values = { ...existing.values, [field.name]: parsed.value };
      const dirtyFields = fields
        .map((item) => item.name)
        .filter((name) => !sameValue(values[name], existing.original[name]));
      if (dirtyFields.length === 0) {
        const next = { ...current };
        delete next[rowKey];
        return next;
      }
      return { ...current, [rowKey]: { ...existing, dirtyFields, values } };
    });
  };

  const saveEdits = async () => {
    if (!editable || dirtyCount === 0) {
      return;
    }
    setSaving(true);
    try {
      for (const [rowKey, state] of Object.entries(edits)) {
        const patchFields = state.dirtyFields.filter((field) => !primaryKeySet.has(field));
        if (patchFields.length === 0) {
          continue;
        }
        await updateTableRow(
          resource.id,
          {
            identity: pick(state.original, primaryKeys),
            patch: pick(state.values, patchFields),
            expected: pick(state.original, patchFields),
          },
          { skipErrorToast: true },
        );
        setEdits((current) => {
          const next = { ...current };
          delete next[rowKey];
          return next;
        });
      }
      message.success(t("dataCatalog.database.grid.saved"));
      onReload();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeRow = async (rowKey: string, row: TableRow) => {
    setDeletingKey(rowKey);
    try {
      await deleteTableRow(
        resource.id,
        {
          identity: pick(row, primaryKeys),
          expected: pick(row, primaryKeys),
        },
        { skipErrorToast: true },
      );
      setEdits((current) => {
        const next = { ...current };
        delete next[rowKey];
        return next;
      });
      message.success(t("dataCatalog.database.grid.deleted"));
      onReload();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setDeletingKey(null);
    }
  };

  const submitAdd = async () => {
    let values: Record<string, string>;
    try {
      values = await addForm.validateFields();
    } catch {
      return;
    }
    const payload: TableRow = {};
    for (const field of fields) {
      const text = values[field.name];
      if (text === undefined || text === "") {
        continue;
      }
      const parsed = parseCellValue(field, text);
      if (parsed.error) {
        message.error(t("dataCatalog.database.grid.invalidFieldValue", { name: field.name }));
        return;
      }
      payload[field.name] = parsed.value;
    }
    setAdding(true);
    try {
      await createTableRow(resource.id, payload, { skipErrorToast: true });
      message.success(t("dataCatalog.database.grid.inserted"));
      setAddOpen(false);
      addForm.resetFields();
      onReload();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setAdding(false);
    }
  };

  const columns = useMemo<ColumnsType<{ key: string; row: TableRow }>>(() => {
    const dataColumns: ColumnsType<{ key: string; row: TableRow }> = fields.map((field) => ({
      dataIndex: ["row", field.name],
      key: field.name,
      onCell: () => ({
        onDoubleClick: () => startEdit(field.name, field),
      }),
      render: (_value, record) => {
        const state = edits[record.key];
        const value = state ? state.values[field.name] : record.row[field.name];
        if (editing?.rowKey === record.key && editing.field === field.name) {
          return (
            <Input
              autoFocus
              defaultValue={cellInputValue(value)}
              onBlur={(event) => {
                setCellText(record.key, record.row, field, event.target.value);
                setEditing(null);
              }}
              onPressEnter={(event) => {
                setCellText(record.key, record.row, field, event.currentTarget.value);
                setEditing(null);
              }}
              size="small"
            />
          );
        }
        const display = formatCellValue(value);
        return (
          <Tooltip mouseEnterDelay={0.6} title={display.length > 0 ? display : undefined}>
            <span
              className={
                value === null || value === undefined ? styles.nullCell : styles.cellText
              }
            >
              {display}
            </span>
          </Tooltip>
        );
      },
      title: (
        <span className={styles.headerCell}>
          <span>{field.displayName || field.name}</span>
          <span className={styles.headerType}>{field.type}</span>
          {primaryKeySet.has(field.name) ? <Tag color="gold">{t("dataCatalog.database.grid.primaryKey")}</Tag> : null}
        </span>
      ),
      width: 180,
    }));

    if (editable) {
      dataColumns.push({
        fixed: "right",
        key: "__actions",
        render: (_value, record) => (
          <Popconfirm
            cancelText={t("dataCatalog.database.ddl.cancel")}
            description={t("dataCatalog.database.grid.deleteConfirmDescription")}
            okButtonProps={{ danger: true }}
            okText={t("dataCatalog.database.grid.delete")}
            onConfirm={() => void removeRow(record.key, record.row)}
            title={t("dataCatalog.database.grid.deleteConfirm")}
          >
            <AppButton
              aria-label={t("dataCatalog.database.grid.delete")}
              danger
              icon={<DeleteOutlined />}
              loading={deletingKey === record.key}
              size="small"
              type="text"
            />
          </Popconfirm>
        ),
        title: t("dataCatalog.database.grid.actions"),
        width: 72,
      });
    }
    return dataColumns;
  }, [deletingKey, editable, editing, edits, fields, primaryKeySet, startEdit, t]);

  const tableProps: TableProps<{ key: string; row: TableRow }> = {
    dataSource: rowsWithKeys,
    loading,
    pagination: {
      current: page,
      onChange: onPageChange,
      pageSize,
      pageSizeOptions: [50, 100, 200],
      showSizeChanger: true,
      showTotal: (count) => t("dataCatalog.database.grid.totalRows", { count }),
      total: Number.isFinite(Number(total)) ? Number(total) : 0,
    },
    rowClassName: (record) => (edits[record.key] ? styles.dirtyRow : ""),
    scroll: { x: "max-content" },
    size: "small",
  };

  return (
    <section className={styles.root}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarInfo}>
          <span className={styles.tableName}>{resource.name}</span>
          <span className={styles.tableMeta}>
            {t("dataCatalog.database.grid.rowCount", { count: String(total) })}
          </span>
          {dirtyCount > 0 ? (
            <Tag color="orange">
              {t("dataCatalog.database.grid.pendingChanges", { count: dirtyCount })}
            </Tag>
          ) : null}
          {editable ? (
            <span className={styles.editHint}>{t("dataCatalog.database.grid.editHint")}</span>
          ) : null}
        </div>
        <Space>
          {editable ? (
            <>
              <AppButton icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
                {t("dataCatalog.database.grid.addRow")}
              </AppButton>
              <AppButton
                disabled={dirtyCount === 0}
                icon={<SaveOutlined />}
                loading={saving}
                onClick={() => void saveEdits()}
                type="primary"
              >
                {t("dataCatalog.database.grid.save", { count: dirtyCount })}
              </AppButton>
            </>
          ) : null}
          <Tooltip title={t("common.refresh")}>
            <AppButton
              aria-label={t("common.refresh")}
              icon={<ReloadOutlined />}
              onClick={onReload}
            />
          </Tooltip>
        </Space>
      </div>

      {readOnlyReason ? (
        <Alert className={styles.alert} message={readOnlyReason} showIcon type="warning" />
      ) : null}

      <Table
        {...tableProps}
        columns={columns}
        rowKey="key"
        tableLayout="fixed"
        title={undefined}
      />

      <Modal
        destroyOnHidden
        footer={
          <Space>
            <AppButton onClick={() => setAddOpen(false)}>
              {t("dataCatalog.database.ddl.cancel")}
            </AppButton>
            <AppButton loading={adding} onClick={() => void submitAdd()} type="primary">
              {t("dataCatalog.database.grid.insert")}
            </AppButton>
          </Space>
        }
        maskClosable={false}
        onCancel={() => setAddOpen(false)}
        open={addOpen}
        title={t("dataCatalog.database.grid.addRowTitle")}
        width={620}
      >
        <Form form={addForm} layout="vertical">
          {fields.map((field) => (
            <Form.Item
              key={field.name}
              label={
                <span>
                  {field.displayName || field.name}{" "}
                  <span className={styles.formFieldType}>{field.type}</span>
                </span>
              }
              name={field.name}
            >
              <Input
                placeholder={
                  field.type === "json"
                    ? '{"key":"value"}'
                    : t("dataCatalog.database.grid.emptyForDefault")
                }
              />
            </Form.Item>
          ))}
        </Form>
      </Modal>
    </section>
  );
}
