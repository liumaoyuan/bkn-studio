/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  isInternalAttributeKey,
  shouldHideTechnicalAttribute,
} from "@/modules/report-graph/scenes/display-labels";

export type EntityAttributeInputType = "text" | "number" | "boolean" | "json";

export type EntityAttributeEditorRow = {
  name: string;
  type: EntityAttributeInputType;
  value: string | number | boolean;
};

export type EntityAttributesForEditor = {
  attributes: EntityAttributeEditorRow[];
  preserved: Record<string, unknown>;
};

const PRESERVED_ATTRIBUTE_KEYS = new Set([
  "canonical_surface",
  "extracted_attributes",
  "field_evidence",
  "lexicon",
  "lexicon_alternatives",
  "normalized",
  "table_event_ref",
  "table_lookups",
  "table_row_values",
]);

const PRESERVED_ATTRIBUTE_PATTERNS = [
  /^source(?:_|$)/,
  /^deterministic(?:_|$)/,
  /^geometry_(?:hash|tolerance)$/,
  /^location_(?:identity|name_source)$/,
  /^event_fingerprint$/,
  /^supersedes_event_fingerprint$/,
  /^association_(?:score|evidence)$/,
  /^ocr_(?:source|confidence)$/,
  /^image_(?:width|height)$/,
  /^time_(?:precision|assumptions|raw_text)$/,
  /^bbox_px$/,
];

function isPreservedAttribute(key: string, attributes: Record<string, unknown>, locale: string) {
  return (
    isInternalAttributeKey(key) ||
    PRESERVED_ATTRIBUTE_KEYS.has(key) ||
    PRESERVED_ATTRIBUTE_PATTERNS.some((pattern) => pattern.test(key)) ||
    shouldHideTechnicalAttribute(key, attributes, locale)
  );
}

function editorTypeForValue(value: unknown): EntityAttributeInputType {
  if (typeof value === "number" && Number.isFinite(value)) {
    return "number";
  }
  if (typeof value === "boolean") {
    return "boolean";
  }
  if (typeof value === "string") {
    return "text";
  }
  return "json";
}

function editorValueForValue(
  value: unknown,
  type: EntityAttributeInputType,
): string | number | boolean {
  if (type === "json") {
    return JSON.stringify(value ?? null, null, 2);
  }
  if (type === "number") {
    return typeof value === "number" ? value : 0;
  }
  if (type === "boolean") {
    return Boolean(value);
  }
  return typeof value === "string" ? value : String(value ?? "");
}

export function splitEntityAttributesForEditor(
  attributes: Record<string, unknown> | undefined,
  locale = "",
): EntityAttributesForEditor {
  const source = attributes ?? {};
  const preserved: Record<string, unknown> = {};
  const editable: EntityAttributeEditorRow[] = [];

  for (const [name, value] of Object.entries(source)) {
    if (isPreservedAttribute(name, source, locale)) {
      preserved[name] = value;
      continue;
    }
    const type = editorTypeForValue(value);
    editable.push({
      name,
      type,
      value: editorValueForValue(value, type),
    });
  }

  return { attributes: editable, preserved };
}

function editorValueFromRow(row: EntityAttributeEditorRow): unknown {
  const value = row.value;
  switch (row.type) {
    case "number": {
      const parsed = typeof value === "number" ? value : Number(String(value).trim());
      if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid number for attribute "${row.name}"`);
      }
      return parsed;
    }
    case "boolean":
      if (typeof value === "boolean") {
        return value;
      }
      if (value === "true") {
        return true;
      }
      if (value === "false") {
        return false;
      }
      throw new Error(`Invalid boolean for attribute "${row.name}"`);
    case "json": {
      const text = String(value ?? "").trim();
      if (!text) {
        throw new Error(`Missing JSON value for attribute "${row.name}"`);
      }
      return JSON.parse(text) as unknown;
    }
    case "text":
    default:
      return String(value ?? "");
  }
}

export function buildEntityAttributesFromEditorRows(
  preserved: Record<string, unknown>,
  rows: EntityAttributeEditorRow[] | undefined,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...preserved };
  const seen = new Set<string>();

  for (const row of rows ?? []) {
    const name = row.name?.trim();
    if (!name) {
      throw new Error("Attribute name is required");
    }
    if (seen.has(name)) {
      throw new Error(`Duplicate attribute name "${name}"`);
    }
    if (isInternalAttributeKey(name) || PRESERVED_ATTRIBUTE_KEYS.has(name)) {
      throw new Error(`Reserved attribute name "${name}"`);
    }
    seen.add(name);
    result[name] = editorValueFromRow({ ...row, name });
  }

  return result;
}

export function defaultValueForEntityAttributeType(type: EntityAttributeInputType) {
  if (type === "number") {
    return 0;
  }
  if (type === "boolean") {
    return false;
  }
  return "";
}
