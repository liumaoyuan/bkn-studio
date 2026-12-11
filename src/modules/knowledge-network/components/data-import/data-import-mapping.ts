/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  DataImportFieldType,
  DataImportMapping,
  DataImportObjectMapping,
  DataImportPreview,
  DataImportSourceField,
} from "@/modules/knowledge-network/services/data-import.service";

export function availableSourceFields(
  source: Pick<DataImportPreview, "mapping" | "sourceFields">,
): DataImportSourceField[] {
  if (source.sourceFields?.length) {
    return source.sourceFields;
  }
  const fields = new Map<string, DataImportSourceField>();
  for (const objectMapping of source.mapping.objects) {
    for (const field of objectMapping.fields) {
      if (!fields.has(field.sourceColumn)) {
        fields.set(field.sourceColumn, {
          name: field.sourceColumn,
          type: field.type,
          distinctCount: 0,
          nullRate: 0,
          samples: [],
        });
      }
    }
  }
  return Array.from(fields.values());
}

export function targetFieldType(type?: string): DataImportFieldType {
  const normalized = String(type ?? "").toLowerCase();
  if (
    normalized.includes("int") ||
    normalized.includes("decimal") ||
    normalized.includes("number") ||
    normalized.includes("float") ||
    normalized.includes("double")
  ) {
    return "number";
  }
  if (normalized.includes("date") || normalized.includes("time")) {
    return "datetime";
  }
  if (normalized.includes("bool")) return "boolean";
  return "string";
}

export function buildDataImportMapping(
  source: DataImportPreview,
  excluded: Record<string, boolean>,
  propertyNames: Record<string, Record<string, string>>,
  identityMode: "system" | "business" = "business",
): DataImportMapping {
  const rawSourceFields = availableSourceFields(source);
  const splitNames =
    rawSourceFields.length > 3 && rawSourceFields.every((field) => field.name.length <= 1)
      ? rawSourceFields
          .map((field) => field.name)
          .join("")
          .split(",")
          .map((name) => name.trim())
      : null;
  const sourceFields = splitNames
    ? rawSourceFields.map((field, index) => ({
        ...field,
        name: splitNames[index] || `col_${index + 1}`,
      }))
    : rawSourceFields;
  const normalize = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[\s_\-()（）]/g, "");
  const guessPropertyName = (
    sourceField: DataImportSourceField,
    objectType: DataImportPreview["objectTypes"][number],
  ): string => {
    const target = normalize(sourceField.name).replace(/[-_—]?\d+$/, "");
    let partialMatch = "";
    let partialMatchLength = 0;
    for (const property of objectType.properties) {
      const candidates = [
        property.name,
        (property as { displayName?: string }).displayName,
        (property as { title?: string }).title,
        (property as { label?: string }).label,
      ];
      if (
        candidates.some(
          (candidate) =>
            typeof candidate === "string" &&
            candidate.trim() !== "" &&
            normalize(candidate) === target,
        )
      ) {
        return property.name;
      }
      for (const candidate of candidates) {
        if (typeof candidate !== "string") continue;
        const normalized = normalize(candidate);
        if (
          target.length >= 2 &&
          normalized.length >= 2 &&
          (target.includes(normalized) || normalized.includes(target)) &&
          normalized.length > partialMatchLength
        ) {
          partialMatch = property.name;
          partialMatchLength = normalized.length;
        }
      }
    }
    return partialMatch;
  };
  const objects: DataImportObjectMapping[] = source.objectTypes
    .filter((objectType) => !excluded[objectType.id])
    .map((objectType) => {
      const existing = source.mapping.objects.find((item) => item.objectTypeId === objectType.id);
      const fields = sourceFields.flatMap((sourceField) => {
        const explicit = propertyNames[objectType.id]?.[sourceField.name]?.trim() ?? "";
        const propertyName = explicit || guessPropertyName(sourceField, objectType);
        if (!propertyName) return [];
        const property = objectType.properties.find((item) => item.name === propertyName);
        return [
          {
            sourceColumn: sourceField.name,
            propertyName,
            type: targetFieldType(property?.type ?? sourceField.type),
          },
        ];
      });
      return {
        objectTypeId: objectType.id,
        objectTypeName: objectType.name,
        primaryKeyColumn:
          identityMode === "business"
            ? objectType.primaryKey
              ? fields.find((field) => field.propertyName === objectType.primaryKey)?.sourceColumn
              : existing?.primaryKeyColumn
            : undefined,
        fields,
      };
    });
  return { identityMode, objects };
}
