/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import {
  Alert,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import {
  addDdlColumn,
  createDdlNamespace,
  createDdlTable,
  dropDdlNamespace,
  dropDdlTable,
} from "@/modules/data-catalog/services/database-ddl.service";
import type { CatalogResource } from "@/modules/data-catalog/types/data-catalog";
import {
  DDL_COLUMN_TYPES,
  type CatalogDdlResult,
  type DdlAction,
  type DdlColumnInput,
  type DdlColumnType,
} from "@/modules/data-catalog/types/database-workbench";

import styles from "./DatabaseDdlModal.module.css";

type DatabaseDdlModalProps = {
  action: DdlAction | null;
  catalogId: string;
  onClose: () => void;
  onCompleted: (result: CatalogDdlResult) => void;
  presetSchema?: string;
  schemas: string[];
  table?: CatalogResource;
};

type FormValues = {
  comment?: string;
  confirmName?: string;
  ifNotExists?: boolean;
  name?: string;
  namespace?: string;
};

/** Source identifiers arrive quoted, e.g. `shop`.`orders`; DDL wants the bare table name. */
function tableNameOf(resource: CatalogResource) {
  const identifier = (resource.sourceIdentifier ?? "").replace(/[`"[\]]/g, "").trim();
  const parts = identifier.split(".").filter(Boolean);
  return parts.at(-1) || resource.name.split(".").filter(Boolean).at(-1) || resource.name;
}

function emptyColumn(isFirst: boolean): DdlColumnInput {
  return {
    name: "",
    type: "string",
    length: 255,
    nullable: isFirst ? false : true,
    ...(isFirst ? { primaryKey: true } : {}),
  };
}

function normalizedColumn(column: DdlColumnInput): DdlColumnInput {
  const next = { ...column, name: column.name.trim(), comment: column.comment?.trim() };
  if (next.type === "string" || next.type === "binary") {
    next.length = next.length && next.length > 0 ? next.length : 255;
    next.precision = undefined;
    next.scale = undefined;
  } else if (next.type === "decimal") {
    next.precision = next.precision && next.precision > 0 ? next.precision : 10;
    next.scale = next.scale ?? 0;
    next.length = undefined;
  } else {
    next.length = undefined;
    next.precision = undefined;
    next.scale = undefined;
  }
  return next;
}

export function DatabaseDdlModal({
  action,
  catalogId,
  onClose,
  onCompleted,
  presetSchema,
  schemas,
  table,
}: DatabaseDdlModalProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [form] = Form.useForm<FormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [columns, setColumns] = useState<DdlColumnInput[]>([emptyColumn(true)]);
  const confirmName = Form.useWatch("confirmName", form) ?? "";
  const namespace = Form.useWatch("namespace", form) ?? "";
  const tableName = Form.useWatch("name", form) ?? "";

  const isNamespaceAction = action === "create-namespace" || action === "drop-namespace";
  const isDrop = action === "drop-namespace" || action === "drop-table";

  useEffect(() => {
    if (!action) {
      return;
    }
    form.resetFields();
    const initial: FormValues = {
      ...(presetSchema ? { namespace: presetSchema } : {}),
      ...(table
        ? { name: tableNameOf(table), namespace: table.schemaName ?? presetSchema }
        : {}),
      ...(action === "create-namespace" ? { ifNotExists: true } : {}),
    };
    form.setFieldsValue(initial);
    // A new table needs a primary key; an added column must not default to one.
    setColumns([emptyColumn(action !== "add-column")]);
  }, [action, form, presetSchema, table]);

  const title = useMemo(() => {
    switch (action) {
      case "create-namespace":
        return t("dataCatalog.database.ddl.createNamespaceTitle");
      case "drop-namespace":
        return t("dataCatalog.database.ddl.dropNamespaceTitle");
      case "create-table":
        return t("dataCatalog.database.ddl.createTableTitle");
      case "drop-table":
        return t("dataCatalog.database.ddl.dropTableTitle");
      case "add-column":
        return t("dataCatalog.database.ddl.addColumnTitle");
      default:
        return "";
    }
  }, [action, t]);

  const namespaceOptions = useMemo(
    () =>
      schemas
        .map((schema) => schema.trim())
        .filter(Boolean)
        .map((schema) => ({ label: schema, value: schema })),
    [schemas],
  );

  const expectedConfirm = isNamespaceAction ? namespace.trim() : tableName.trim();
  const confirmMatches = confirmName.trim() === expectedConfirm && expectedConfirm.length > 0;

  const updateColumn = (index: number, patch: Partial<DdlColumnInput>) => {
    setColumns((current) =>
      current.map((column, columnIndex) =>
        columnIndex === index ? normalizedColumn({ ...column, ...patch }) : column,
      ),
    );
  };

  const handleTypeChange = (index: number, type: DdlColumnType) => {
    updateColumn(index, {
      type,
      ...(type === "decimal" ? { precision: 10, scale: 0 } : {}),
    });
  };

  const validateColumns = (values: DdlColumnInput[]) => {
    if (values.length === 0) {
      return t("dataCatalog.database.ddl.noColumns");
    }
    const names = new Set<string>();
    for (const column of values) {
      if (!column.name.trim()) {
        return t("dataCatalog.database.ddl.columnNameRequired");
      }
      const lowered = column.name.trim().toLowerCase();
      if (names.has(lowered)) {
        return t("dataCatalog.database.ddl.duplicateColumn", { name: column.name });
      }
      names.add(lowered);
      if ((column.type === "string" || column.type === "binary") && !column.length) {
        return t("dataCatalog.database.ddl.columnLengthRequired", { name: column.name });
      }
      if (
        column.type === "decimal" &&
        (!column.precision ||
          column.precision <= 0 ||
          (column.scale ?? 0) < 0 ||
          (column.scale ?? 0) > column.precision)
      ) {
        return t("dataCatalog.database.ddl.columnDecimalInvalid", { name: column.name });
      }
    }
    return null;
  };

  const submit = async () => {
    if (!action) {
      return;
    }
    let values: FormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    if (isDrop && !confirmMatches) {
      message.error(t("dataCatalog.database.ddl.confirmMismatch"));
      return;
    }

    setSubmitting(true);
    try {
      let result: CatalogDdlResult;
      if (action === "create-namespace") {
        result = await createDdlNamespace(catalogId, {
          namespace: values.namespace ?? "",
          ifNotExists: values.ifNotExists,
        });
      } else if (action === "drop-namespace") {
        result = await dropDdlNamespace(catalogId, {
          namespace: values.namespace ?? "",
          confirmName: values.confirmName ?? "",
        });
      } else if (action === "create-table") {
        const invalid = validateColumns(columns);
        if (invalid) {
          message.error(invalid);
          setSubmitting(false);
          return;
        }
        result = await createDdlTable(catalogId, {
          namespace: values.namespace ?? "",
          name: values.name ?? "",
          comment: values.comment,
          ifNotExists: values.ifNotExists,
          columns: columns.map(normalizedColumn),
        });
      } else if (action === "drop-table") {
        result = await dropDdlTable(catalogId, {
          namespace: values.namespace ?? "",
          name: values.name ?? "",
          confirmName: values.confirmName ?? "",
        });
      } else {
        const invalid = validateColumns(columns);
        if (invalid) {
          message.error(invalid);
          setSubmitting(false);
          return;
        }
        result = await addDdlColumn(catalogId, {
          namespace: values.namespace ?? "",
          table: values.name ?? "",
          column: normalizedColumn(columns[0]),
        });
      }

      message.success(
        result.warning
          ? t("dataCatalog.database.ddl.successWithWarning", { warning: result.warning })
          : t("dataCatalog.database.ddl.success"),
      );
      onCompleted(result);
      onClose();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      destroyOnHidden
      footer={
        <Space>
          <AppButton disabled={submitting} onClick={onClose}>
            {t("dataCatalog.database.ddl.cancel")}
          </AppButton>
          <AppButton
            danger={isDrop}
            disabled={isDrop && !confirmMatches}
            loading={submitting}
            onClick={() => void submit()}
            type="primary"
          >
            {isDrop ? t("dataCatalog.database.ddl.submitDrop") : t("dataCatalog.database.ddl.submit")}
          </AppButton>
        </Space>
      }
      maskClosable={false}
      onCancel={onClose}
      open={action !== null}
      title={title}
      width={action === "create-table" ? 960 : 560}
    >
      {action === "drop-namespace" ? (
        <Alert
          className={styles.risk}
          message={t("dataCatalog.database.ddl.riskDropNamespace", {
            name: namespace || t("dataCatalog.database.ddl.currentNamespace"),
          })}
          showIcon
          type="error"
        />
      ) : null}
      {action === "drop-table" ? (
        <Alert
          className={styles.risk}
          message={t("dataCatalog.database.ddl.riskDropTable", {
            name: tableName || t("dataCatalog.database.ddl.currentTable"),
          })}
          showIcon
          type="error"
        />
      ) : null}
      {action === "create-namespace" ? (
        <Alert
          className={styles.risk}
          message={t("dataCatalog.database.ddl.riskCreateNamespace")}
          showIcon
          type="info"
        />
      ) : null}
      {action === "add-column" ? (
        <Alert
          className={styles.risk}
          message={t("dataCatalog.database.ddl.riskAddColumn")}
          showIcon
          type="info"
        />
      ) : null}

      <Form form={form} layout="vertical">
        {action && action !== "create-namespace" ? (
          <Form.Item
            label={t("dataCatalog.database.ddl.namespaceLabel")}
            name="namespace"
            rules={[
              {
                required: true,
                message: t("dataCatalog.database.ddl.namespaceRequired"),
              },
            ]}
          >
            {namespaceOptions.length > 0 ? (
              <Select
                options={namespaceOptions}
                placeholder={t("dataCatalog.database.ddl.namespacePlaceholder")}
                showSearch
              />
            ) : (
              // Before the first discovery the catalog exposes no schema list;
              // let the user type the database/schema they already know.
              <Input placeholder={t("dataCatalog.database.ddl.namespaceInputPlaceholder")} />
            )}
          </Form.Item>
        ) : null}

        {action === "create-namespace" ? (
          <>
            <Form.Item
              label={t("dataCatalog.database.ddl.namespaceLabel")}
              name="namespace"
              rules={[
                {
                  required: true,
                  message: t("dataCatalog.database.ddl.namespaceRequired"),
                },
              ]}
            >
              <Input placeholder={t("dataCatalog.database.ddl.namespaceInputPlaceholder")} />
            </Form.Item>
            <Form.Item name="ifNotExists" valuePropName="checked">
              <Checkbox>{t("dataCatalog.database.ddl.ifNotExists")}</Checkbox>
            </Form.Item>
          </>
        ) : null}

        {action === "create-table" ? (
          <>
            <Form.Item
              label={t("dataCatalog.database.ddl.tableNameLabel")}
              name="name"
              rules={[
                {
                  required: true,
                  message: t("dataCatalog.database.ddl.tableNameRequired"),
                },
              ]}
            >
              <Input placeholder={t("dataCatalog.database.ddl.tableNamePlaceholder")} />
            </Form.Item>
            <Form.Item label={t("dataCatalog.database.ddl.tableCommentLabel")} name="comment">
              <Input placeholder={t("dataCatalog.database.ddl.tableCommentPlaceholder")} />
            </Form.Item>
            <Form.Item name="ifNotExists" valuePropName="checked">
              <Checkbox>{t("dataCatalog.database.ddl.ifNotExists")}</Checkbox>
            </Form.Item>
          </>
        ) : null}

        {action === "drop-table" ? (
          <Form.Item
            label={t("dataCatalog.database.ddl.tableNameLabel")}
            name="name"
            rules={[
              {
                required: true,
                message: t("dataCatalog.database.ddl.tableNameRequired"),
              },
            ]}
          >
            <Input readOnly />
          </Form.Item>
        ) : null}

        {action === "add-column" ? (
          <Form.Item
            label={t("dataCatalog.database.ddl.tableNameLabel")}
            name="name"
            rules={[
              {
                required: true,
                message: t("dataCatalog.database.ddl.tableNameRequired"),
              },
            ]}
          >
            <Input readOnly />
          </Form.Item>
        ) : null}

        {isDrop ? (
          <Form.Item
            extra={t("dataCatalog.database.ddl.confirmNameHint", { name: expectedConfirm })}
            label={t("dataCatalog.database.ddl.confirmNameLabel")}
            name="confirmName"
            rules={[
              {
                required: true,
                message: t("dataCatalog.database.ddl.confirmNameRequired"),
              },
            ]}
          >
            <Input autoComplete="off" />
          </Form.Item>
        ) : null}
      </Form>

      {action === "create-table" || action === "add-column" ? (
        <section className={styles.columns}>
          <div className={styles.columnsHeader}>
            <span>{t("dataCatalog.database.ddl.columnsTitle")}</span>
            {action === "create-table" ? (
              <AppButton
                icon={<PlusOutlined />}
                onClick={() => setColumns((current) => [...current, emptyColumn(false)])}
                size="small"
              >
                {t("dataCatalog.database.ddl.addColumn")}
              </AppButton>
            ) : null}
          </div>
          <div className={styles.columnGrid}>
            <span className={styles.columnLabel}>{t("dataCatalog.database.ddl.columnName")}</span>
            <span className={styles.columnLabel}>{t("dataCatalog.database.ddl.columnType")}</span>
            <span className={styles.columnLabel}>{t("dataCatalog.database.ddl.columnSize")}</span>
            <span className={styles.columnLabel}>{t("dataCatalog.database.ddl.columnNullable")}</span>
            <span className={styles.columnLabel}>{t("dataCatalog.database.ddl.columnPrimaryKey")}</span>
            <span className={styles.columnLabel}>{t("dataCatalog.database.ddl.columnAutoIncrement")}</span>
            <span className={styles.columnLabel}>{t("dataCatalog.database.ddl.columnDefault")}</span>
            <span className={styles.columnLabel}>{t("dataCatalog.database.ddl.columnComment")}</span>
            <span />
          </div>
          {columns.map((column, index) => (
            <div className={styles.columnGrid} key={`column-${index}`}>
              <Input
                onChange={(event) => updateColumn(index, { name: event.target.value })}
                placeholder={t("dataCatalog.database.ddl.columnNamePlaceholder")}
                value={column.name}
              />
              <Select
                onChange={(value: DdlColumnType) => handleTypeChange(index, value)}
                options={DDL_COLUMN_TYPES.map((type) => ({
                  label: t(`dataCatalog.database.types.${type.replace(/ /g, "_")}`),
                  value: type,
                }))}
                value={column.type}
              />
              {column.type === "string" || column.type === "binary" ? (
                <InputNumber
                  min={1}
                  onChange={(value) => updateColumn(index, { length: value ?? 255 })}
                  placeholder={t("dataCatalog.database.ddl.columnLength")}
                  value={column.length}
                />
              ) : column.type === "decimal" ? (
                <Space.Compact>
                  <InputNumber
                    min={1}
                    onChange={(value) => updateColumn(index, { precision: value ?? 10 })}
                    placeholder={t("dataCatalog.database.ddl.columnPrecision")}
                    value={column.precision}
                  />
                  <InputNumber
                    min={0}
                    onChange={(value) => updateColumn(index, { scale: value ?? 0 })}
                    placeholder={t("dataCatalog.database.ddl.columnScale")}
                    value={column.scale}
                  />
                </Space.Compact>
              ) : (
                <span className={styles.columnPlaceholder}>-</span>
              )}
              <Checkbox
                checked={column.nullable}
                onChange={(event) => updateColumn(index, { nullable: event.target.checked })}
              />
              <Checkbox
                checked={Boolean(column.primaryKey)}
                onChange={(event) => updateColumn(index, { primaryKey: event.target.checked })}
              />
              <Checkbox
                checked={Boolean(column.autoIncrement)}
                onChange={(event) => updateColumn(index, { autoIncrement: event.target.checked })}
              />
              <Input
                onChange={(event) =>
                  updateColumn(index, { defaultValue: event.target.value || undefined })
                }
                placeholder={t("dataCatalog.database.ddl.columnDefaultPlaceholder")}
                value={column.defaultValue}
              />
              <Input
                onChange={(event) => updateColumn(index, { comment: event.target.value })}
                placeholder={t("dataCatalog.database.ddl.columnCommentPlaceholder")}
                value={column.comment}
              />
              {action === "create-table" ? (
                <AppButton
                  aria-label={t("dataCatalog.database.ddl.removeColumn")}
                  disabled={columns.length === 1}
                  icon={<DeleteOutlined />}
                  onClick={() =>
                    setColumns((current) => current.filter((_, columnIndex) => columnIndex !== index))
                  }
                  size="small"
                  type="text"
                />
              ) : (
                <span />
              )}
            </div>
          ))}
          {submitting ? <Spin size="small" /> : null}
        </section>
      ) : null}
    </Modal>
  );
}
