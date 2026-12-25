/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  ObjectTypeDataProperty,
  ObjectTypeDataSource,
  ObjectTypeMappedField,
  ObjectTypeResourceField,
} from "@/modules/knowledge-network/types/knowledge-network";

import { canBeDisplayKey, canBePrimaryKey, DATA_PROPERTY_COMMENT_MAX_LENGTH } from "./constants";

export type MappingFilter = "all" | "mapped" | "unmapped";

const NUMERIC_OBJECT_RESOURCE_TYPES = new Set([
  "bigint",
  "decimal",
  "double",
  "float",
  "int",
  "integer",
  "large_integer",
  "number",
  "numeric",
  "real",
  "unsigned integer",
]);

export function areObjectResourceTypesCompatible(
  propertyType?: string,
  fieldType?: string,
): boolean {
  const left = (propertyType ?? "").trim().toLowerCase();
  const right = (fieldType ?? "").trim().toLowerCase();
  if (left === right) {
    return true;
  }
  return NUMERIC_OBJECT_RESOURCE_TYPES.has(left) && NUMERIC_OBJECT_RESOURCE_TYPES.has(right);
}

function toMappedField(field: ObjectTypeResourceField): ObjectTypeMappedField {
  return { name: field.name, displayName: field.displayName, type: field.type };
}

export function matchObjectResourceFields(
  properties: ObjectTypeDataProperty[],
  fields: ObjectTypeResourceField[],
): ObjectTypeDataProperty[] {
  const byName = new Map(fields.map((field) => [field.name, field]));
  const used = new Set<string>();
  const matched = properties.map((property) => {
    const field = property.mappedField && byName.get(property.mappedField.name);
    if (
      !field ||
      !areObjectResourceTypesCompatible(property.type, field.type) ||
      used.has(field.name)
    ) {
      return { ...property, mappedField: undefined };
    }
    used.add(field.name);
    return { ...property, mappedField: toMappedField(field) };
  });
  return matched.map((property) => {
    if (property.mappedField) return property;
    const field = byName.get(property.name);
    if (
      !field ||
      !areObjectResourceTypesCompatible(property.type, field.type) ||
      used.has(field.name)
    ) {
      return property;
    }
    used.add(field.name);
    return { ...property, mappedField: toMappedField(field) };
  });
}

export function importObjectResourceFields(
  fields: ObjectTypeResourceField[],
  properties: ObjectTypeDataProperty[],
  appendOnly = false,
): ObjectTypeDataProperty[] {
  const result = appendOnly ? [...properties] : matchObjectResourceFields(properties, fields);
  const usedFields = new Set(result.map((item) => item.mappedField?.name));
  const names = new Set(result.map((item) => item.name));
  const labels = new Set(result.map((item) => item.displayName));
  for (const field of fields) {
    if (usedFields.has(field.name)) continue;
    const name = field.name.replace(/\./g, "_");
    if (names.has(name)) continue;
    const displayName = labels.has(field.displayName) ? name : field.displayName || name;
    result.push({
      name,
      displayName,
      type: field.type,
      comment: field.comment,
      primaryKey: false,
      displayKey: false,
      incrementalKey: false,
      mappedField: toMappedField(field),
    });
    names.add(name);
    labels.add(displayName);
    usedFields.add(field.name);
  }
  return result;
}

export type MappingDisplaySection = "mapped" | "unmapped";

export type MappingDisplayRow<T> = {
  item: T;
  section: MappingDisplaySection;
};

export type MappingAlignedLayout = {
  propertyRows: MappingDisplayRow<ObjectTypeDataProperty>[];
  viewFieldRows: MappingDisplayRow<ObjectTypeResourceField>[];
};

export type ConnectionPoint = {
  propertyName: string;
  viewFieldName: string;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
};

export type ObjectTypeDescriptionFillStatus =
  "fillable" | "missing" | "same" | "tooLong" | "updatable";

export type ObjectTypeDescriptionFillCandidate = {
  currentComment: string;
  propertyDisplayName: string;
  propertyName: string;
  sourceComment: string;
  sourceFieldDisplayName: string;
  sourceFieldName: string;
  status: ObjectTypeDescriptionFillStatus;
};

export function buildConnectionId(viewFieldName: string, propertyName: string) {
  return `${viewFieldName}::${propertyName}`;
}

function matchesMappingKeyword(displayName: string, name: string, keyword: string) {
  const normalized = keyword.trim().toLowerCase();
  if (!normalized) {
    return true;
  }

  return displayName.toLowerCase().includes(normalized) || name.toLowerCase().includes(normalized);
}

export function buildMappingAlignedLayout(
  viewFields: ObjectTypeResourceField[],
  properties: ObjectTypeDataProperty[],
): MappingAlignedLayout {
  const fieldByName = new Map(viewFields.map((field) => [field.name, field]));
  const mappedPairs: Array<{
    field: ObjectTypeResourceField;
    property: ObjectTypeDataProperty;
  }> = [];

  properties.forEach((property) => {
    if (!property.mappedField) {
      return;
    }

    const field = fieldByName.get(property.mappedField.name);
    if (!field) {
      return;
    }

    mappedPairs.push({ field, property });
  });

  const mappedFieldNames = new Set(mappedPairs.map((pair) => pair.field.name));
  const mappedPropertyNames = new Set(mappedPairs.map((pair) => pair.property.name));
  const unmappedFields = viewFields.filter((field) => !mappedFieldNames.has(field.name));
  const unmappedProperties = properties.filter(
    (property) => !mappedPropertyNames.has(property.name),
  );

  return {
    viewFieldRows: [
      ...mappedPairs.map(({ field }) => ({ item: field, section: "mapped" as const })),
      ...unmappedFields.map((item) => ({ item, section: "unmapped" as const })),
    ],
    propertyRows: [
      ...mappedPairs.map(({ property }) => ({ item: property, section: "mapped" as const })),
      ...unmappedProperties.map((item) => ({ item, section: "unmapped" as const })),
    ],
  };
}

export function applyMappingFilter<T>(
  rows: MappingDisplayRow<T>[],
  filter: MappingFilter,
): MappingDisplayRow<T>[] {
  if (filter === "all") {
    return rows;
  }

  return rows.filter((row) => row.section === filter);
}

export function filterViewFieldRows(
  rows: MappingDisplayRow<ObjectTypeResourceField>[],
  keyword: string,
  mappedPropertyByFieldName: Map<string, ObjectTypeDataProperty>,
  propertyKeyword: string,
): MappingDisplayRow<ObjectTypeResourceField>[] {
  const normalizedFieldKeyword = keyword.trim().toLowerCase();
  const normalizedPropertyKeyword = propertyKeyword.trim().toLowerCase();

  if (!normalizedFieldKeyword && !normalizedPropertyKeyword) {
    return rows;
  }

  return rows.filter(({ item: field }) => {
    const fieldMatches = matchesMappingKeyword(
      field.displayName,
      field.name,
      normalizedFieldKeyword,
    );
    const mappedProperty = mappedPropertyByFieldName.get(field.name);
    const partnerMatches = mappedProperty
      ? matchesMappingKeyword(
          mappedProperty.displayName,
          mappedProperty.name,
          normalizedPropertyKeyword,
        )
      : false;

    if (normalizedFieldKeyword && normalizedPropertyKeyword) {
      return fieldMatches || partnerMatches;
    }
    if (normalizedFieldKeyword) {
      return fieldMatches;
    }
    return partnerMatches;
  });
}

export function filterPropertyRows(
  rows: MappingDisplayRow<ObjectTypeDataProperty>[],
  keyword: string,
  mappedFieldByPropertyName: Map<string, ObjectTypeResourceField>,
  fieldKeyword: string,
): MappingDisplayRow<ObjectTypeDataProperty>[] {
  const normalizedPropertyKeyword = keyword.trim().toLowerCase();
  const normalizedFieldKeyword = fieldKeyword.trim().toLowerCase();

  if (!normalizedPropertyKeyword && !normalizedFieldKeyword) {
    return rows;
  }

  return rows.filter(({ item: property }) => {
    const propertyMatches = matchesMappingKeyword(
      property.displayName,
      property.name,
      normalizedPropertyKeyword,
    );
    const mappedField = property.mappedField
      ? mappedFieldByPropertyName.get(property.name)
      : undefined;
    const partnerMatches = mappedField
      ? matchesMappingKeyword(mappedField.displayName, mappedField.name, normalizedFieldKeyword)
      : false;

    if (normalizedPropertyKeyword && normalizedFieldKeyword) {
      return propertyMatches || partnerMatches;
    }
    if (normalizedPropertyKeyword) {
      return propertyMatches;
    }
    return partnerMatches;
  });
}

export function countMappedProperties(properties: ObjectTypeDataProperty[]) {
  return properties.filter((property) => Boolean(property.mappedField)).length;
}

export function buildDescriptionFillCandidates(
  properties: ObjectTypeDataProperty[],
  resourceFields: ObjectTypeResourceField[],
): ObjectTypeDescriptionFillCandidate[] {
  const resourceFieldByName = new Map(resourceFields.map((field) => [field.name, field]));

  return properties.flatMap((property) => {
    if (!property.mappedField) {
      return [];
    }

    const resourceField = resourceFieldByName.get(property.mappedField.name);
    const currentComment = property.comment?.trim() ?? "";
    const sourceComment = resourceField?.comment?.trim() ?? "";
    let status: ObjectTypeDescriptionFillStatus;

    if (!sourceComment) {
      status = "missing";
    } else if (sourceComment.length > DATA_PROPERTY_COMMENT_MAX_LENGTH) {
      status = "tooLong";
    } else if (!currentComment) {
      status = "fillable";
    } else if (currentComment === sourceComment) {
      status = "same";
    } else {
      status = "updatable";
    }

    return [
      {
        currentComment,
        propertyDisplayName: property.displayName,
        propertyName: property.name,
        sourceComment,
        sourceFieldDisplayName: resourceField?.displayName ?? property.mappedField.displayName,
        sourceFieldName: property.mappedField.name,
        status,
      },
    ];
  });
}

export function applyResourceFieldDescriptions(
  properties: ObjectTypeDataProperty[],
  resourceFields: ObjectTypeResourceField[],
  selectedPropertyNames: string[],
): { changed: boolean; nextProperties: ObjectTypeDataProperty[] } {
  const selectedNameSet = new Set(selectedPropertyNames);
  const sourceCommentByFieldName = new Map(
    resourceFields.flatMap((field) => {
      const sourceComment = field.comment?.trim() ?? "";
      return sourceComment && sourceComment.length <= DATA_PROPERTY_COMMENT_MAX_LENGTH
        ? [[field.name, sourceComment] as const]
        : [];
    }),
  );
  let changed = false;
  const nextProperties = properties.map((property) => {
    if (!selectedNameSet.has(property.name) || !property.mappedField) {
      return property;
    }

    const sourceComment = sourceCommentByFieldName.get(property.mappedField.name);
    if (!sourceComment || property.comment === sourceComment) {
      return property;
    }

    changed = true;
    return { ...property, comment: sourceComment };
  });

  return {
    changed,
    nextProperties: changed ? nextProperties : properties,
  };
}

export function isMappedPropertyConnectionVisible(
  property: ObjectTypeDataProperty,
  visibleViewFieldNames: ReadonlySet<string>,
  visiblePropertyNames: ReadonlySet<string>,
) {
  return (
    Boolean(property.mappedField) &&
    visiblePropertyNames.has(property.name) &&
    visibleViewFieldNames.has(property.mappedField?.name ?? "")
  );
}

export function areConnectionsEqual(left: ConnectionPoint[], right: ConnectionPoint[]) {
  return (
    left.length === right.length &&
    left.every((item, index) => {
      const other = right[index];
      return (
        item.propertyName === other.propertyName &&
        item.viewFieldName === other.viewFieldName &&
        item.x1 === other.x1 &&
        item.y1 === other.y1 &&
        item.x2 === other.x2 &&
        item.y2 === other.y2
      );
    })
  );
}

function areMappedFieldsEqual(
  left?: ObjectTypeDataProperty["mappedField"],
  right?: ObjectTypeDataProperty["mappedField"],
) {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return !left && !right;
  }
  return (
    left.displayName === right.displayName && left.name === right.name && left.type === right.type
  );
}

export function areDataPropertiesEqual(
  left: ObjectTypeDataProperty[],
  right: ObjectTypeDataProperty[],
) {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((item, index) => {
    const other = right[index];
    return (
      item.comment === other.comment &&
      item.displayKey === other.displayKey &&
      item.displayName === other.displayName &&
      item.name === other.name &&
      item.primaryKey === other.primaryKey &&
      item.type === other.type &&
      JSON.stringify(item.maskRule) === JSON.stringify(other.maskRule) &&
      areMappedFieldsEqual(item.mappedField, other.mappedField)
    );
  });
}

export function requiresFieldRemappingAfterPropertyUpdate(
  previous: ObjectTypeDataProperty,
  next: ObjectTypeDataProperty,
): boolean {
  return (
    Boolean(previous.mappedField) &&
    !areObjectResourceTypesCompatible(previous.mappedField?.type, next.type)
  );
}

export function requiresDataSourceRebindAfterPropertyChange(
  previous: ObjectTypeDataProperty,
  next: ObjectTypeDataProperty,
): boolean {
  return (
    previous.name !== next.name ||
    previous.displayName !== next.displayName ||
    previous.type !== next.type ||
    Boolean(previous.primaryKey) !== Boolean(next.primaryKey) ||
    Boolean(previous.displayKey) !== Boolean(next.displayKey) ||
    JSON.stringify(previous.maskRule) !== JSON.stringify(next.maskRule)
  );
}

export function areDataSourcesEqual(left?: ObjectTypeDataSource, right?: ObjectTypeDataSource) {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return !left && !right;
  }
  return (
    left.dataSourceId === right.dataSourceId &&
    left.revision === right.revision &&
    left.ownerObject === right.ownerObject &&
    left.ownerNetwork === right.ownerNetwork &&
    left.schema === right.schema &&
    left.id === right.id &&
    left.name === right.name
  );
}

export function areStringArraysEqualAsSets(left: string[], right: string[]) {
  if (left.length !== right.length) {
    return false;
  }
  const rightSet = new Set(right);
  return left.every((item) => rightSet.has(item));
}

export function applyPrimaryKeySelection(
  properties: ObjectTypeDataProperty[],
  names: string[],
): { changed: boolean; nextProperties: ObjectTypeDataProperty[] } {
  const nameSet = new Set(names);
  let changed = false;
  const nextProperties = properties.map((item) => {
    const primaryKey = nameSet.has(item.name) && canBePrimaryKey(item.type);
    if (item.primaryKey === primaryKey) {
      return item;
    }
    changed = true;
    return { ...item, primaryKey };
  });
  return {
    changed,
    nextProperties: changed ? nextProperties : properties,
  };
}

export function applyDisplayKeySelection(
  properties: ObjectTypeDataProperty[],
  name: string,
): { changed: boolean; nextProperties: ObjectTypeDataProperty[] } {
  let changed = false;
  const nextProperties = properties.map((item) => {
    const displayKey = item.name === name && canBeDisplayKey(item.type);
    if (item.displayKey === displayKey) {
      return item;
    }
    changed = true;
    return { ...item, displayKey };
  });
  return {
    changed,
    nextProperties: changed ? nextProperties : properties,
  };
}
