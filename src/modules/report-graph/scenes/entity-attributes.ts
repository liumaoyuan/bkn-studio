/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { EvidenceView } from "@/modules/report-graph/types/report-graph";
import {
  attributeNameLabel,
  isInternalAttributeKey,
  shouldHideTechnicalAttribute,
} from "@/modules/report-graph/scenes/display-labels";

const TEXT_PREVIEW_MAX_CHARS = 1500;

export type EntityAttributeRow = {
  key: string;
  name: string;
  value: string;
  evidence: string;
  evidenceId: string;
  range: string;
};

function formatAttributeValue(value: unknown) {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return String(value);
  }
  return JSON.stringify(value, null, 2);
}

function textOf(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

export function buildEntityAttributeRows(
  attributes: Record<string, unknown> | undefined,
  attributeEvidence: Record<string, EvidenceView[]> | undefined = undefined,
  locale = "",
): EntityAttributeRow[] {
  const rows: EntityAttributeRow[] = [];
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (
      isInternalAttributeKey(name) ||
      shouldHideTechnicalAttribute(name, attributes ?? {}, locale)
    ) {
      continue;
    }
    if (
      name === "extracted_attributes" &&
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      for (const [attributeName, entries] of Object.entries(value as Record<string, unknown>)) {
        const values = Array.isArray(entries) ? entries : [entries];
        for (const [index, entry] of values.entries()) {
          if (entry && typeof entry === "object" && !Array.isArray(entry)) {
            const item = entry as Record<string, unknown>;
            rows.push({
              key: `${attributeName}:${index}`,
              name: locale ? attributeNameLabel(attributeName, locale) : attributeName,
              value: formatAttributeValue(item.value ?? item),
              evidence: textOf(item.quote).slice(0, TEXT_PREVIEW_MAX_CHARS),
              evidenceId: textOf(item.evidence_id),
              range:
                item.char_start !== undefined && item.char_end !== undefined
                  ? `${textOf(item.char_start)}-${textOf(item.char_end)}`
                  : "",
            });
          } else {
            rows.push({
              key: `${attributeName}:${index}`,
              name: locale ? attributeNameLabel(attributeName, locale) : attributeName,
              value: formatAttributeValue(entry),
              evidence: "",
              evidenceId: "",
              range: "",
            });
          }
        }
      }
      continue;
    }
    const evidence = attributeEvidence?.[name]?.[0];
    rows.push({
      key: name,
      name: locale ? attributeNameLabel(name, locale) : name,
      value: formatAttributeValue(value),
      evidence: (evidence?.quote ?? "").slice(0, TEXT_PREVIEW_MAX_CHARS),
      evidenceId: evidence?.id ?? "",
      range: evidence ? `${evidence.char_start}-${evidence.char_end}` : "",
    });
  }
  return rows;
}
