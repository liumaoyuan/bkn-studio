/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  DataImportMapping,
  DataImportObjectType,
  DataImportPreview,
  DataImportRelationMapping,
} from "@/modules/knowledge-network/services/data-import.service";

export type DataImportEntityContext = {
  childObjectTypeId: string;
  childPropertyName: string;
  parentInstanceKey: string;
  parentInstanceLabel: string;
  parentObjectTypeId: string;
  parentObjectTypeName: string;
  parentPrimaryKey: string;
  relationId: string;
  sourceIsParent: boolean;
};

export type DataImportContextRelationCandidate = {
  childObjectTypeId: string;
  childPropertyName: string;
  parentObjectTypeId: string;
  parentObjectTypeName: string;
  parentPrimaryKey: string;
  relationId: string;
  relationName: string;
  sourceIsParent: boolean;
};

function contextPropertyName(parentObjectTypeId: string) {
  const normalized = parentObjectTypeId.replace(/[^a-zA-Z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  const base =
    normalized && /^[a-zA-Z_]/.test(normalized) ? normalized : `entity_${normalized || "ref"}`;
  return `${base}_ref`;
}

function relationChildProperty(
  relation: DataImportRelationMapping,
  childObjectType: DataImportObjectType,
  sourceIsParent: boolean,
  parentObjectTypeId: string,
) {
  const current = sourceIsParent ? relation.targetProperty : relation.sourceProperty;
  const childPrimaryKey = childObjectType.primaryKey || "id";
  const trimmed = current.trim();
  if (trimmed && trimmed !== childPrimaryKey && trimmed !== "id") {
    return trimmed;
  }
  return contextPropertyName(parentObjectTypeId);
}

export function listContextRelationCandidates(
  relations: readonly DataImportRelationMapping[],
  objectTypes: readonly DataImportObjectType[],
  childObjectTypeId: string,
  { existingOnly = false }: { existingOnly?: boolean } = {},
): DataImportContextRelationCandidate[] {
  const childObjectType = objectTypes.find((item) => item.id === childObjectTypeId);
  if (!childObjectType) return [];

  const seen = new Set<string>();
  const candidates: DataImportContextRelationCandidate[] = [];
  for (const relation of relations) {
    let parentObjectTypeId = "";
    let sourceIsParent = false;
    if (relation.targetObjectTypeId === childObjectTypeId) {
      parentObjectTypeId = relation.sourceObjectTypeId;
      sourceIsParent = true;
    } else if (relation.sourceObjectTypeId === childObjectTypeId) {
      parentObjectTypeId = relation.targetObjectTypeId;
    } else {
      continue;
    }
    const parentObjectType = objectTypes.find((item) => item.id === parentObjectTypeId);
    if (!parentObjectType) continue;
    const key = `${relation.id}:${parentObjectTypeId}`;
    if (seen.has(key)) continue;
    const childPropertyName = relationChildProperty(
      relation,
      childObjectType,
      sourceIsParent,
      parentObjectTypeId,
    );
    const parentPrimaryKey = parentObjectType.primaryKey || "id";
    if (existingOnly) {
      // A fixed parent value must work with the stored mapping, without changing either model.
      const parentField = sourceIsParent ? relation.sourceProperty : relation.targetProperty;
      const childField = sourceIsParent ? relation.targetProperty : relation.sourceProperty;
      if (
        parentField !== parentPrimaryKey ||
        childField !== childPropertyName ||
        !childObjectType.properties.some((field) => field.name === childField) ||
        !parentObjectType.properties.some((field) => field.name === parentField)
      ) {
        continue;
      }
    }
    seen.add(key);
    candidates.push({
      childObjectTypeId,
      childPropertyName,
      parentObjectTypeId,
      parentObjectTypeName: parentObjectType.name,
      parentPrimaryKey,
      relationId: relation.id,
      relationName: relation.name,
      sourceIsParent,
    });
  }
  return candidates;
}

export function applyEntityContextMappings(
  mapping: DataImportMapping,
  contexts: Readonly<Record<string, DataImportEntityContext>>,
): DataImportMapping {
  return {
    ...mapping,
    objects: mapping.objects.map((objectMapping) => {
      const context = contexts[objectMapping.objectTypeId];
      if (!context) return objectMapping;
      const fields = objectMapping.fields.filter(
        (field) => field.propertyName !== context.childPropertyName,
      );
      return {
        ...objectMapping,
        fields: [
          ...fields,
          {
            sourceColumn: `__context_${context.relationId}`,
            propertyName: context.childPropertyName,
            type: "string",
            fixedValue: context.parentInstanceKey,
          },
        ],
      };
    }),
  };
}

export function entityContextRelationMapping(
  context: DataImportEntityContext,
  relation: DataImportRelationMapping,
) {
  return {
    relationTypeId: relation.id,
    sourceProperty: context.sourceIsParent ? context.parentPrimaryKey : context.childPropertyName,
    targetProperty: context.sourceIsParent ? context.childPropertyName : context.parentPrimaryKey,
  };
}

export function entityInstanceLabel(
  row: Record<string, unknown>,
  objectType: DataImportObjectType,
  primaryKey: string,
) {
  const preferredKeys = [
    "name",
    "title",
    objectType.displayKey || "",
    "display_name",
    primaryKey,
    "id",
  ];
  for (const key of preferredKeys) {
    if (!key) continue;
    const value = row[key];
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
      continue;
    }
    const text = String(value).trim();
    if (text) return text;
  }
  return primaryKey;
}

export function batchContextBaseMapping(preview: DataImportPreview): DataImportMapping {
  const fields = preview.mapping.objects
    .filter((item) => item.fields.length > 0)
    .map((item) => ({
      ...item,
      fields: item.fields.map((field) => ({ ...field })),
    }));
  const counts = preview.stats.byObjectType ?? {};
  const routed = fields.filter((item) => (counts[item.objectTypeId] ?? 0) > 0);
  return {
    routingMode: preview.mapping.routingMode ?? "single",
    objects: routed.length > 0 ? routed : fields.slice(0, 1),
  };
}
