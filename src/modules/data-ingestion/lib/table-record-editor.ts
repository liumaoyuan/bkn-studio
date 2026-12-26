/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import i18n from "@/app/locales/i18n";
import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";
import { recordValueText } from "./record-preview";

export interface EditableTableField {
  id: string;
  originalName: string;
  name: string;
  dataType: string;
  nullable: boolean;
  primaryKey: boolean;
  enumValues?: unknown[];
  position: number;
}

export interface EditableTableRow {
  key: string;
  recordId: string;
  stableRecordId: string;
  sourceObject: string;
  sourceLocator: string;
  payload: Record<string, unknown>;
  originalPayload: Record<string, unknown>;
}

const RESERVED_TABLE_FIELDS = new Set(
  [
    "record_id",
    "stable_record_id",
    "fingerprint",
    "record_key",
    "run_id",
    "batch_id",
    "asset_path",
    "source_id",
    "source_object",
    "source_locator",
    "raw_locator",
  ].map((item) => item.toLocaleLowerCase()),
);

const TYPE_ALIASES: Record<string, string> = {
  str: "string",
  text: "string",
  int: "integer",
  long: "integer",
  float: "number",
  double: "number",
  decimal: "number",
  bool: "boolean",
  timestamp: "datetime",
  "date-time": "datetime",
  dict: "object",
  list: "array",
};

export function normalizeEditableFieldType(value: unknown) {
  const normalized = recordValueText(value).trim().toLocaleLowerCase();
  return TYPE_ALIASES[normalized] || normalized || "unknown";
}

export function isReservedTableField(name: string) {
  const normalized = name.trim().toLocaleLowerCase();
  return (
    normalized.startsWith("__") ||
    RESERVED_TABLE_FIELDS.has(normalized) ||
    normalized.startsWith("source_")
  );
}

function fieldEnum(field: Record<string, unknown>) {
  const value = field.enum ?? field.allowed_values ?? field.values;
  return Array.isArray(value) ? value : undefined;
}

export function buildEditableTableFields(
  schema: Array<Record<string, unknown>> | undefined,
  records: DataIngestionDatasetRecord[],
  primaryKeys: string[] = [],
) {
  const primaryKeySet = new Set(primaryKeys.map((item) => item.toLocaleLowerCase()));
  const source: Array<Record<string, unknown>> =
    schema && schema.length
      ? schema
      : (() => {
          const names: string[] = [];
          const seen = new Set<string>();
          for (const record of records) {
            for (const name of Object.keys(record.payload || {})) {
              if (name.startsWith("__") || seen.has(name)) continue;
              seen.add(name);
              names.push(name);
            }
          }
          return names.map((name) => {
            const sample = records.find((record) => name in (record.payload || {}))?.payload?.[
              name
            ];
            const dataType =
              typeof sample === "boolean"
                ? "boolean"
                : typeof sample === "number"
                  ? Number.isInteger(sample)
                    ? "integer"
                    : "number"
                  : "unknown";
            return { name, data_type: dataType, nullable: true, primary_key: false };
          });
        })();
  return source
    .filter((item) => {
      const name = recordValueText(item.name).trim();
      return Boolean(name) && !isReservedTableField(name);
    })
    .map((item, index): EditableTableField => {
      const name = recordValueText(item.name).trim();
      return {
        id: `field-${index}-${name}`,
        originalName: name,
        name,
        dataType: normalizeEditableFieldType(item.data_type),
        nullable: item.nullable !== false,
        primaryKey:
          item.primary_key !== undefined
            ? Boolean(item.primary_key)
            : primaryKeySet.has(name.toLocaleLowerCase()),
        enumValues: fieldEnum(item),
        position: Number(item.position) || index + 1,
      };
    });
}

function formatLocator(value: unknown) {
  if (!value) return "-";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return "-";
  }
}

export function buildEditableTableRows(
  records: DataIngestionDatasetRecord[],
  fields: EditableTableField[],
): EditableTableRow[] {
  return records.map((record) => {
    const payload = Object.fromEntries(
      fields
        .filter((field) => !isReservedTableField(field.name))
        .map((field) => [field.name, (record.payload || {})[field.name]]),
    );
    return {
      key: record.id || record.stable_record_id,
      recordId: record.id,
      stableRecordId: record.stable_record_id,
      sourceObject: record.source_object || "-",
      sourceLocator: formatLocator(record.source_locator || record.raw_locator),
      payload,
      originalPayload: { ...payload },
    };
  });
}

export function validateEditableFieldNames(fields: EditableTableField[]) {
  const errors: string[] = [];
  const seen = new Map<string, string>();
  fields.forEach((field, index) => {
    const name = field.name.trim();
    if (!name) {
      errors.push(
        i18n.t("dataIngestion.versions.recordsManager.grid.validation.fieldNameRequired", {
          index: index + 1,
        }),
      );
      return;
    }
    if (name.length > 128) {
      errors.push(
        i18n.t("dataIngestion.versions.recordsManager.grid.validation.fieldNameTooLong", { name }),
      );
    }
    if (
      Array.from(name).some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      })
    ) {
      errors.push(
        i18n.t("dataIngestion.versions.recordsManager.grid.validation.fieldNameControlChars", {
          name,
        }),
      );
    }
    if (isReservedTableField(name)) {
      errors.push(
        i18n.t("dataIngestion.versions.recordsManager.grid.validation.fieldNameReserved", { name }),
      );
    }
    const folded = name.toLocaleLowerCase();
    const previous = seen.get(folded);
    if (previous) {
      errors.push(
        i18n.t("dataIngestion.versions.recordsManager.grid.validation.fieldNameDuplicate", {
          name,
          previous,
        }),
      );
    } else {
      seen.set(folded, name);
    }
  });
  return Array.from(new Set(errors));
}

function isEmpty(value: unknown) {
  return value === null || value === undefined || (typeof value === "string" && !value.trim());
}

function normalizeBoolean(value: unknown) {
  if (typeof value === "boolean") return value;
  const text = recordValueText(value).trim().toLocaleLowerCase();
  if (["true", "1", "yes", "y", "是"].includes(text)) return true;
  if (["false", "0", "no", "n", "否"].includes(text)) return false;
  return undefined;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function normalizeDateTime(value: string) {
  const text = value.trim();
  if (!/[ T]\d{1,2}:\d{2}/.test(text)) return undefined;
  const candidate = text.replace(" ", "T");
  const timestamp = Date.parse(candidate);
  if (!Number.isFinite(timestamp)) return undefined;
  const parsed = new Date(timestamp);
  if (!/\d{2}:\d{2}:\d{2}/.test(candidate)) {
    parsed.setUTCSeconds(0, 0);
  }
  return candidate.length <= 19 ? parsed.toISOString().slice(0, 19) : parsed.toISOString();
}

export interface EditableValueResult {
  value?: unknown;
  error?: string;
}

export function normalizeEditableValue(
  field: EditableTableField,
  rawValue: unknown,
): EditableValueResult {
  if (isEmpty(rawValue)) {
    if (field.primaryKey || !field.nullable) {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.required", {
          field: field.name,
        }),
      };
    }
    return { value: field.dataType === "string" ? "" : null };
  }
  const type = normalizeEditableFieldType(field.dataType);
  let value: unknown = rawValue;
  if (type === "integer") {
    const text = String(rawValue).trim().replace(/,/g, "");
    if (!/^[+-]?\d+$/.test(text)) {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.integer", {
          field: field.name,
        }),
      };
    }
    value = Number.parseInt(text, 10);
  } else if (type === "number") {
    const text = String(rawValue).trim().replace(/,/g, "");
    const parsed = Number(text);
    if (!text || !Number.isFinite(parsed)) {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.finiteNumber", {
          field: field.name,
        }),
      };
    }
    value = parsed;
  } else if (type === "boolean") {
    const parsed = normalizeBoolean(rawValue);
    if (parsed === undefined) {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.boolean", {
          field: field.name,
        }),
      };
    }
    value = parsed;
  } else if (type === "date") {
    const text = String(rawValue).trim().replaceAll("/", "-").replaceAll(".", "-");
    if (!validDate(text)) {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.date", {
          field: field.name,
        }),
      };
    }
    value = text;
  } else if (type === "datetime") {
    const text = String(rawValue);
    const normalized = normalizeDateTime(text);
    if (!normalized) {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.datetime", {
          field: field.name,
        }),
      };
    }
    value = normalized;
  } else if (["json", "object", "array"].includes(type)) {
    let parsed = rawValue;
    if (typeof rawValue === "string") {
      try {
        parsed = JSON.parse(rawValue);
      } catch {
        return {
          error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.validJson", {
            field: field.name,
          }),
        };
      }
    }
    if (type === "object" && (!parsed || typeof parsed !== "object" || Array.isArray(parsed))) {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.jsonObject", {
          field: field.name,
        }),
      };
    }
    if (type === "array" && !Array.isArray(parsed)) {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.jsonArray", {
          field: field.name,
        }),
      };
    }
    value = parsed;
  } else if (type === "string") {
    if (rawValue && typeof rawValue === "object") {
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.text", {
          field: field.name,
        }),
      };
    }
    value = String(rawValue);
  }
  if (field.enumValues?.length) {
    const matched = field.enumValues.some(
      (allowed) =>
        String(allowed).trim().toLocaleLowerCase() === String(value).trim().toLocaleLowerCase(),
    );
    if (!matched) {
      const separator = i18n.t(
        "dataIngestion.versions.recordsManager.grid.validation.enumSeparator",
      );
      return {
        error: i18n.t("dataIngestion.versions.recordsManager.grid.validation.enumValue", {
          field: field.name,
          values: field.enumValues.join(separator),
        }),
      };
    }
  }
  return { value };
}

export function validateEditableTableRows(rows: EditableTableRow[], fields: EditableTableField[]) {
  const errors: string[] = [...validateEditableFieldNames(fields)];
  const normalizedRows: EditableTableRow[] = [];
  for (const row of rows) {
    const payload: Record<string, unknown> = {};
    for (const field of fields) {
      const result = normalizeEditableValue(field, row.payload[field.name]);
      if (result.error) {
        errors.push(
          i18n.t("dataIngestion.versions.recordsManager.grid.validation.record", {
            record: row.stableRecordId || row.recordId,
            error: result.error,
          }),
        );
      } else {
        payload[field.name] = result.value;
      }
    }
    normalizedRows.push({ ...row, payload });
  }
  const primaryFields = fields.filter((field) => field.primaryKey);
  if (primaryFields.length) {
    const seen = new Map<string, string>();
    for (const row of normalizedRows) {
      const key = primaryFields
        .map((field) => recordValueText(row.payload[field.name]).trim())
        .join("\u0000");
      if (!key.replaceAll("\u0000", "")) {
        errors.push(
          i18n.t("dataIngestion.versions.recordsManager.grid.validation.primaryKeyEmpty", {
            record: row.stableRecordId || row.recordId,
          }),
        );
        continue;
      }
      const previous = seen.get(key);
      if (previous) {
        errors.push(
          i18n.t("dataIngestion.versions.recordsManager.grid.validation.primaryKeyConflict", {
            key: key.replaceAll("\u0000", ", "),
            record: previous,
          }),
        );
      } else {
        seen.set(key, row.stableRecordId || row.recordId);
      }
    }
  }
  return {
    errors: Array.from(new Set(errors)),
    rows: normalizedRows,
  };
}

export function buildEditableFieldSchema(fields: EditableTableField[]) {
  return fields.map((field, index) => ({
    name: field.name.trim(),
    data_type: normalizeEditableFieldType(field.dataType),
    nullable: field.nullable,
    primary_key: field.primaryKey,
    position: index + 1,
    ...(field.enumValues?.length ? { enum: field.enumValues } : {}),
  }));
}

export function buildEditableFieldMappings(fields: EditableTableField[]) {
  return Object.fromEntries(
    fields
      .filter((field) => field.originalName && field.originalName !== field.name)
      .map((field) => [field.originalName, field.name]),
  );
}

export function applyEditableFieldSettings(
  rows: EditableTableRow[],
  previousFields: EditableTableField[],
  nextFields: EditableTableField[],
) {
  const renames = new Map(
    nextFields
      .filter((field) => field.originalName && field.originalName !== field.name)
      .map((field) => [field.originalName, field.name]),
  );
  const allowed = new Set(nextFields.map((field) => field.name.trim()));
  return rows.map((row) => {
    const nextPayload: Record<string, unknown> = {};
    for (const field of previousFields) {
      const sourceName = field.name;
      const targetName = renames.get(field.originalName) || field.name;
      if (allowed.has(targetName) && sourceName in row.payload) {
        nextPayload[targetName] = row.payload[sourceName];
      }
    }
    for (const field of nextFields) {
      if (!(field.name in nextPayload) && field.name in row.payload) {
        nextPayload[field.name] = row.payload[field.name];
      }
    }
    return { ...row, payload: nextPayload };
  });
}

export function replacementRejectedReason(item: Record<string, unknown>) {
  const direct = item.message ?? item.reason;
  if (typeof direct === "string" && direct.trim()) {
    return direct.trim();
  }
  const errors = item.errors;
  if (!Array.isArray(errors)) return "-";
  const details = errors
    .filter((error): error is Record<string, unknown> =>
      Boolean(error && typeof error === "object"),
    )
    .map((error) => {
      const field = typeof error.field === "string" ? error.field.trim() : "";
      const message =
        typeof error.message === "string" && error.message.trim()
          ? error.message.trim()
          : typeof error.code === "string" && error.code.trim()
            ? error.code.trim()
            : "";
      if (!message) return field;
      return field ? `${field}: ${message}` : message;
    })
    .filter(Boolean);
  return details.length ? details.join("；") : "-";
}
