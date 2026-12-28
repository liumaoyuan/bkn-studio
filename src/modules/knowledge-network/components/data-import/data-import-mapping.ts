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
  DataImportObjectType,
  DataImportPreview,
  DataImportRoutingMode,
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

export function normalizedImportFieldName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[()（）]/g, " ")
    .replace(/\s+(?:℃|°c|°|%|mm|cm|km\/h|hpa|knots?|m\/s|m|s|节)\s*$/i, "")
    .replace(/[\s_\-:：]/g, "");
}

export function suggestImportPropertyName(
  objectType: Pick<DataImportObjectType, "properties">,
  sourceFieldName: string,
  usedProperties: ReadonlySet<string>,
): string {
  const target = normalizedImportFieldName(sourceFieldName);
  if (!target) return "";
  const byName = objectType.properties.find(
    (property) => normalizedImportFieldName(property.name) === target,
  );
  if (byName) return usedProperties.has(byName.name) ? "" : byName.name;
  return (
    objectType.properties.find(
      (property) =>
        !usedProperties.has(property.name) &&
        normalizedImportFieldName(property.displayName) === target,
    )?.name ?? ""
  );
}

// 批量导入前确认所有业务主键都有来源，避免把普通列当成主键。
export function trustedDataImportMapping(
  source: Pick<DataImportPreview, "mapping" | "objectTypes">,
): DataImportMapping {
  const objectTypes = new Map<string, DataImportObjectType>(
    source.objectTypes.map((objectType) => [objectType.id, objectType]),
  );
  return {
    routingMode: source.mapping.routingMode,
    objects: source.mapping.objects.filter((item) => {
      if (item.fields.length === 0) {
        return false;
      }
      const objectType = objectTypes.get(item.objectTypeId);
      if (!objectType) return false;
      const keys = requiredImportKeys(objectType);
      return keys.length
        ? keys.every((key) => item.fields.some((field) => field.propertyName === key))
        : item.fields.length >= 2;
    }),
  };
}

export function importPrimaryKeys(objectType: DataImportObjectType): string[] {
  return objectType.primaryKeys?.length
    ? objectType.primaryKeys
    : objectType.primaryKey
      ? [objectType.primaryKey]
      : [];
}

export function requiredImportKeys(objectType: DataImportObjectType): string[] {
  const keys = importPrimaryKeys(objectType);
  return keys.length === 1 && /^bkn_instance_id_*$/.test(keys[0]) ? [] : keys;
}

export function buildDataImportMapping(
  source: DataImportPreview,
  excluded: Record<string, boolean>,
  propertyNames: Record<string, Record<string, string>>,
  routingMode: DataImportRoutingMode = "single",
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
  const suggestedIds = new Set(
    source.mapping.objects
      .filter((item) => item.fields.length > 0)
      .map((item) => item.objectTypeId),
  );
  const objects: DataImportObjectMapping[] = source.objectTypes
    .filter((objectType) => {
      if (Object.prototype.hasOwnProperty.call(excluded, objectType.id)) {
        return !excluded[objectType.id];
      }
      return suggestedIds.size === 0 || suggestedIds.has(objectType.id);
    })
    .map((objectType) => {
      const existing = source.mapping.objects.find((item) => item.objectTypeId === objectType.id);
      const explicitNames = propertyNames[objectType.id];
      const fields = explicitNames
        ? sourceFields.flatMap((sourceField) => {
            const explicit = explicitNames[sourceField.name]?.trim() ?? "";
            const propertyName = explicit;
            if (!propertyName) return [];
            const property = objectType.properties.find((item) => item.name === propertyName);
            return [
              {
                sourceColumn: sourceField.name,
                propertyName,
                type: targetFieldType(property?.type ?? sourceField.type),
              },
            ];
          })
        : existing
          ? existing.fields.map((field) => {
              const property = objectType.properties.find(
                (item) => item.name === field.propertyName,
              );
              return {
                sourceColumn: field.sourceColumn,
                propertyName: field.propertyName,
                type: targetFieldType(property?.type ?? field.type),
              };
            })
          : [];
      const [key] = importPrimaryKeys(objectType);
      const primaryKeyColumn = key
        ? fields.find((field) => field.propertyName === key)?.sourceColumn
        : undefined;
      return {
        objectTypeId: objectType.id,
        objectTypeName: objectType.name,
        primaryKeyColumn,
        fields,
      };
    });
  return { routingMode, objects };
}
