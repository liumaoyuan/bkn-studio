/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, PlusOutlined, SettingOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Checkbox,
  Collapse,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  normalizeEditableFieldType,
  validateEditableFieldNames,
  type EditableTableField,
  type EditableTableRow,
} from "@/modules/data-ingestion/lib/table-record-editor";
import { recordValueText } from "@/modules/data-ingestion/lib/record-preview";

const { Text } = Typography;

const FIELD_TYPES = [
  "string",
  "integer",
  "number",
  "boolean",
  "date",
  "datetime",
  "json",
  "object",
  "array",
  "unknown",
];

interface TableRecordGridEditorProps {
  fields: EditableTableField[];
  rows: EditableTableRow[];
  totalRecordCount: number;
  onFieldsChange: (fields: EditableTableField[]) => void;
  onRowsChange: (rows: EditableTableRow[]) => void;
}

function cellText(field: EditableTableField, value: unknown) {
  if (value === null || value === undefined) return "";
  const type = normalizeEditableFieldType(field.dataType);
  if (["json", "object", "array"].includes(type) && typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return recordValueText(value);
}

export function TableRecordGridEditor({
  fields,
  rows,
  totalRecordCount,
  onFieldsChange,
  onRowsChange,
}: TableRecordGridEditorProps) {
  const { t } = useTranslation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftFields, setDraftFields] = useState<EditableTableField[]>([]);
  const [settingsError, setSettingsError] = useState("");
  const [advancedText, setAdvancedText] = useState("[]");
  const [advancedError, setAdvancedError] = useState("");

  useEffect(() => {
    setAdvancedText(
      JSON.stringify(
        rows.map((row) => row.payload),
        null,
        2,
      ),
    );
    setAdvancedError("");
  }, [rows]);

  function openSettings() {
    setDraftFields(fields.map((field) => ({ ...field })));
    setSettingsError("");
    setSettingsOpen(true);
  }

  const updateCell = useCallback(
    (rowKey: string, fieldName: string, value: unknown) => {
      onRowsChange(
        rows.map((row) =>
          row.key === rowKey ? { ...row, payload: { ...row.payload, [fieldName]: value } } : row,
        ),
      );
    },
    [onRowsChange, rows],
  );

  function applySettings() {
    if (!draftFields.length) {
      setSettingsError(t("dataIngestion.versions.recordsManager.grid.atLeastOneField"));
      return;
    }
    const errors = validateEditableFieldNames(draftFields);
    if (errors.length) {
      setSettingsError(errors.join("；"));
      return;
    }
    onFieldsChange(
      draftFields.map((field, index) => ({
        ...field,
        name: field.name.trim(),
        dataType: normalizeEditableFieldType(field.dataType),
        position: index + 1,
      })),
    );
    setSettingsOpen(false);
  }

  function updateAdvancedJson(value: string) {
    setAdvancedText(value);
    try {
      const parsed: unknown = JSON.parse(value);
      if (
        !Array.isArray(parsed) ||
        parsed.length !== rows.length ||
        parsed.some((item) => !item || typeof item !== "object" || Array.isArray(item))
      ) {
        throw new Error(t("dataIngestion.versions.recordsManager.grid.invalidAdvancedJson"));
      }
      onRowsChange(
        rows.map((row, index) => ({
          ...row,
          payload: { ...(parsed[index] as Record<string, unknown>) },
        })),
      );
      setAdvancedError("");
    } catch (error) {
      setAdvancedError(
        error instanceof Error
          ? error.message
          : t("dataIngestion.versions.recordsManager.grid.invalidAdvancedJson"),
      );
    }
  }

  const columns = useMemo<ColumnsType<EditableTableRow>>(() => {
    const readonly: ColumnsType<EditableTableRow> = [
      {
        title: t("dataIngestion.versions.recordsManager.stableId"),
        dataIndex: "stableRecordId",
        key: "stableRecordId",
        width: 190,
        fixed: "left",
        render: (value: string) => <Text code>{value}</Text>,
      },
      {
        title: t("dataIngestion.versions.recordsManager.grid.sourceObject"),
        dataIndex: "sourceObject",
        key: "sourceObject",
        width: 180,
        fixed: "left",
        ellipsis: true,
      },
      {
        title: t("dataIngestion.versions.recordsManager.grid.sourceLocator"),
        dataIndex: "sourceLocator",
        key: "sourceLocator",
        width: 180,
        ellipsis: true,
      },
    ];
    const editable: ColumnsType<EditableTableRow> = fields.map((field, index) => {
      const type = normalizeEditableFieldType(field.dataType);
      const required = field.primaryKey || !field.nullable;
      return {
        title: (
          <Space size={4}>
            <span title={field.name}>
              {field.name}
              {required ? <span style={{ color: "#cf1322" }}> *</span> : null}
            </span>
            <Tag bordered={false} style={{ marginInlineEnd: 0 }}>
              {type}
            </Tag>
          </Space>
        ),
        key: `${field.id}-${field.name}-${index}`,
        width:
          type === "json" || type === "object" || type === "array"
            ? 260
            : type === "datetime"
              ? 220
              : 170,
        render: (_: unknown, row) => {
          const value = row.payload[field.name];
          const update = (next: unknown) => updateCell(row.key, field.name, next);
          if (field.enumValues?.length) {
            return (
              <Select
                allowClear={field.nullable && !field.primaryKey}
                onChange={update}
                options={field.enumValues.map((item) => ({
                  label: String(item),
                  value: item,
                }))}
                placeholder={t("dataIngestion.versions.recordsManager.grid.selectValue")}
                style={{ width: "100%" }}
                value={value}
              />
            );
          }
          if (type === "boolean") {
            return (
              <Select
                allowClear={field.nullable && !field.primaryKey}
                onChange={(next) =>
                  update(next === "" || next === undefined ? null : next === "true")
                }
                options={[
                  {
                    label: t("dataIngestion.versions.recordsManager.grid.true"),
                    value: "true",
                  },
                  {
                    label: t("dataIngestion.versions.recordsManager.grid.false"),
                    value: "false",
                  },
                ]}
                placeholder={t("dataIngestion.versions.recordsManager.grid.selectValue")}
                style={{ width: "100%" }}
                value={value === true ? "true" : value === false ? "false" : undefined}
              />
            );
          }
          if (type === "integer" || type === "number") {
            const numeric = typeof value === "number" ? value : undefined;
            return (
              <InputNumber
                onChange={(next) => update(next ?? null)}
                precision={type === "integer" ? 0 : undefined}
                style={{ width: "100%" }}
                value={numeric}
              />
            );
          }
          if (type === "date") {
            return (
              <Input
                onChange={(event) => update(event.target.value)}
                type="date"
                value={cellText(field, value)}
              />
            );
          }
          if (type === "datetime") {
            return (
              <Input
                onChange={(event) => update(event.target.value)}
                placeholder="YYYY-MM-DDTHH:mm:ss"
                value={cellText(field, value)}
              />
            );
          }
          if (type === "json" || type === "object" || type === "array") {
            return (
              <Input.TextArea
                autoSize={{ minRows: 1, maxRows: 5 }}
                onChange={(event) => update(event.target.value)}
                value={cellText(field, value)}
              />
            );
          }
          return (
            <Input
              onChange={(event) => update(event.target.value)}
              value={cellText(field, value)}
            />
          );
        },
      };
    });
    return [...readonly, ...editable];
  }, [fields, t, updateCell]);

  return (
    <Space direction="vertical" size={12} style={{ width: "100%" }}>
      <Alert
        message={t("dataIngestion.versions.recordsManager.grid.readonlyHint")}
        showIcon
        type="info"
      />
      <Button icon={<SettingOutlined />} onClick={openSettings}>
        {t("dataIngestion.versions.recordsManager.grid.fieldSettings")}
      </Button>
      <Table
        columns={columns}
        dataSource={rows}
        pagination={false}
        rowKey="key"
        scroll={{ x: Math.max(1100, fields.length * 180 + 560) }}
        size="small"
        tableLayout="fixed"
      />
      <Collapse
        items={[
          {
            key: "advanced",
            label: t("dataIngestion.versions.recordsManager.grid.advancedJson"),
            children: (
              <Space direction="vertical" style={{ width: "100%" }}>
                <Text type="secondary">
                  {t("dataIngestion.versions.recordsManager.grid.advancedJsonHint")}
                </Text>
                <Input.TextArea
                  autoSize={{ minRows: 8, maxRows: 18 }}
                  onChange={(event) => updateAdvancedJson(event.target.value)}
                  value={advancedText}
                />
                {advancedError ? <Alert message={advancedError} showIcon type="error" /> : null}
              </Space>
            ),
          },
        ]}
        size="small"
      />

      <Modal
        destroyOnHidden
        onCancel={() => setSettingsOpen(false)}
        onOk={applySettings}
        open={settingsOpen}
        okText={t("dataIngestion.versions.recordsManager.grid.applyFields")}
        title={t("dataIngestion.versions.recordsManager.grid.fieldSettings")}
        width={820}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert
            message={t("dataIngestion.versions.recordsManager.grid.fieldImpact", {
              count: totalRecordCount,
            })}
            showIcon
            type="warning"
          />
          {settingsError ? <Alert message={settingsError} showIcon type="error" /> : null}
          {draftFields.map((field, index) => (
            <Space align="center" key={field.id} wrap>
              <Input
                onChange={(event) =>
                  setDraftFields((current) =>
                    current.map((item) =>
                      item.id === field.id ? { ...item, name: event.target.value } : item,
                    ),
                  )
                }
                placeholder={t("dataIngestion.versions.recordsManager.grid.fieldName")}
                style={{ width: 190 }}
                value={field.name}
              />
              <Select
                onChange={(value) =>
                  setDraftFields((current) =>
                    current.map((item) =>
                      item.id === field.id ? { ...item, dataType: value } : item,
                    ),
                  )
                }
                options={FIELD_TYPES.map((value) => ({ label: value, value }))}
                style={{ width: 130 }}
                value={normalizeEditableFieldType(field.dataType)}
              />
              <Checkbox
                checked={field.nullable}
                onChange={(event) =>
                  setDraftFields((current) =>
                    current.map((item) =>
                      item.id === field.id ? { ...item, nullable: event.target.checked } : item,
                    ),
                  )
                }
              >
                {t("dataIngestion.versions.recordsManager.grid.nullable")}
              </Checkbox>
              <Checkbox
                checked={field.primaryKey}
                onChange={(event) =>
                  setDraftFields((current) =>
                    current.map((item) =>
                      item.id === field.id
                        ? {
                            ...item,
                            primaryKey: event.target.checked,
                            nullable: event.target.checked ? false : item.nullable,
                          }
                        : item,
                    ),
                  )
                }
              >
                {t("dataIngestion.versions.recordsManager.grid.primaryKey")}
              </Checkbox>
              <Popconfirm
                description={t("dataIngestion.versions.recordsManager.grid.deleteFieldConfirm", {
                  count: totalRecordCount,
                  field: field.name || index + 1,
                })}
                onConfirm={() =>
                  setDraftFields((current) => current.filter((item) => item.id !== field.id))
                }
                title={t("dataIngestion.versions.recordsManager.grid.deleteField")}
              >
                <Button danger icon={<DeleteOutlined />} size="small" type="text" />
              </Popconfirm>
            </Space>
          ))}
          <Button
            icon={<PlusOutlined />}
            onClick={() =>
              setDraftFields((current) => [
                ...current,
                {
                  id: `new-field-${Date.now()}-${current.length}`,
                  originalName: "",
                  name: `field_${current.length + 1}`,
                  dataType: "string",
                  nullable: true,
                  primaryKey: false,
                  position: current.length + 1,
                },
              ])
            }
          >
            {t("dataIngestion.versions.recordsManager.grid.addField")}
          </Button>
        </Space>
      </Modal>
    </Space>
  );
}
