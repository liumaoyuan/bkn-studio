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
  const sourceFields = availableSourceFields(source);
  const objects: DataImportObjectMapping[] = source.objectTypes
    .filter((objectType) => !excluded[objectType.id])
    .map((objectType) => {
      const existing = source.mapping.objects.find((item) => item.objectTypeId === objectType.id);
      const fields = sourceFields.flatMap((sourceField) => {
        const propertyName = propertyNames[objectType.id]?.[sourceField.name]?.trim() ?? "";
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
