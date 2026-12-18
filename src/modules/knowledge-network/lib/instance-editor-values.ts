/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import JSONBig from "json-bigint";

import i18n from "@/app/locales/i18n";

import type { InstanceSchemaField } from "../contracts/object-instance";

export type EditorField = Omit<InstanceSchemaField, "editable"> & { editable?: boolean };

export type EditorValues = Record<string, string | number | null | undefined>;

const preciseJSON = JSONBig();

export function propertyTypeToInput(type: string): "text" | "number" | "boolean" | "datetime" {
  const normalized = type.trim().toLowerCase();
  if (
    [
      "integer",
      "unsigned integer",
      "unsigned_integer",
      "large_integer",
      "large integer",
      "number",
      "float",
      "decimal",
      "int",
      "bigint",
      "long",
      "numeric",
      "real",
      "double",
    ].includes(normalized)
  ) {
    return "number";
  }
  if (normalized.includes("bool")) {
    return "boolean";
  }
  if (normalized.includes("date") || normalized.includes("time")) {
    return "datetime";
  }
  return "text";
}

export function fieldValue(
  field: Pick<EditorField, "displayName" | "type">,
  raw: string | number | boolean | null,
): unknown {
  if (raw === null || raw === "") return null;
  const value = String(raw);
  const input = propertyTypeToInput(field.type);
  if (input === "number") {
    const text = value.trim();
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text)) {
      return preciseJSON.parse(text) as unknown;
    }
  } else if (input === "boolean") {
    if (value === "true" || value === "1") return true;
    if (value === "false" || value === "0") return false;
  } else {
    return value;
  }
  throw new Error(
    i18n.t("knowledgeNetwork.instanceEditorInvalidValue", { field: field.displayName }),
  );
}
