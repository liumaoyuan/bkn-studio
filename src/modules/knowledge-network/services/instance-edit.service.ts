/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { http } from "@/framework/request/http";
import { getKnowledgeNetworkObjectTypeDetail } from "@/modules/knowledge-network/services/object-type.service";
import {
  getKnowledgeNetworkRelationTypeDetail,
  listKnowledgeNetworkRelationTypes,
} from "@/modules/knowledge-network/services/relation-type.service";

export type InstanceField = {
  name: string;
  displayName: string;
  type: string;
  primaryKey: boolean;
  required: boolean;
};

export type InstanceEditorSchema = {
  objectTypeId: string;
  objectTypeName: string;
  resourceId: string;
  fields: InstanceField[];
};

export type RelationLinkTarget = {
  relationTypeId: string;
  relationName: string;
  /** 目标实例所在对象类（用于列出可选项）。 */
  targetObjectTypeId: string;
  targetObjectTypeName: string;
  /** 当前节点作为源端或目标端。 */
  currentNodeIsSource: boolean;
  /** 当前节点侧字段（写值的一侧）。 */
  localField: string;
  /** 对端字段（用于列出目标实例）。 */
  remoteField: string;
};

function toText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function propertyTypeToInput(type: string): "text" | "number" | "boolean" | "datetime" {
  const normalized = type.toLowerCase();
  if (normalized.includes("int") || normalized.includes("number") || normalized.includes("float")) {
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

export { propertyTypeToInput };

/** 取对象类绑定的 vega 资源与可编辑字段（主键用于展示，不允许改）。 */
export async function loadInstanceEditorSchema(
  networkId: string,
  objectTypeId: string,
): Promise<InstanceEditorSchema | null> {
  const detail = await getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId);
  if (!detail) {
    return null;
  }
  const resourceId = detail.dataSource?.id;
  if (!resourceId) {
    return null;
  }
  const fields: InstanceField[] = (detail.dataProperties ?? []).map((property) => ({
    name: property.name,
    displayName: property.displayName || property.name,
    type: property.type,
    primaryKey: Boolean(property.primaryKey),
    required: Boolean(property.primaryKey),
  }));
  return {
    objectTypeId,
    objectTypeName: detail.name,
    resourceId,
    fields,
  };
}

function toDocument(
  fields: InstanceField[],
  values: Record<string, string>,
): Record<string, unknown> {
  const doc: Record<string, unknown> = {};
  fields.forEach((field) => {
    const raw = values[field.name];
    if (raw === undefined) {
      return;
    }
    if (field.primaryKey) {
      doc[field.name] = raw;
      return;
    }
    if (raw === "") {
      doc[field.name] = null;
      return;
    }
    doc[field.name] = propertyTypeToInput(field.type) === "number" ? Number(raw) : raw;
  });
  return doc;
}

export async function createInstance(
  schema: InstanceEditorSchema,
  values: Record<string, string>,
): Promise<string | null> {
  const response = await http.post<unknown>(
    `/vega-backend/v1/resources/${schema.resourceId}/data`,
    [toDocument(schema.fields, values)],
  );
  const data = asRecord(response.data);
  const ids = Array.isArray(data?.ids) ? (data.ids as unknown[]) : [];
  if (ids.length > 0) {
    return String(ids[0]);
  }
  const entries = Array.isArray(data?.entries) ? (data.entries as unknown[]) : [];
  const first = asRecord(entries[0]);
  return first ? toText(first.id) : null;
}

export async function updateInstance(
  schema: InstanceEditorSchema,
  docId: string,
  values: Record<string, string>,
): Promise<void> {
  await http.put(
    `/vega-backend/v1/resources/${schema.resourceId}/data/${encodeURIComponent(docId)}`,
    toDocument(schema.fields, values),
  );
}

export async function deleteInstance(resourceId: string, docId: string): Promise<void> {
  await http.delete(`/vega-backend/v1/resources/${resourceId}/data/${encodeURIComponent(docId)}`);
}

/**
 * 关系边由「连接字段」join 得出：把当前实例的连接字段写成对端实例的对应值。
 * 例如 舰队.port_code = 军港.port_code。
 */
export async function linkInstanceRelation(
  networkId: string,
  relationTypeId: string,
  objectTypeId: string,
): Promise<RelationLinkTarget | null> {
  const detail = await getKnowledgeNetworkRelationTypeDetail(networkId, relationTypeId);
  if (!detail) {
    return null;
  }
  const mappings = detail.propertyMappings ?? [];
  const currentIsSource = detail.sourceObjectTypeId === objectTypeId;
  const mapping = mappings.find((item) =>
    Boolean(item.sourcePropertyName && item.targetPropertyName),
  );
  if (!mapping) {
    return null;
  }
  return {
    relationTypeId,
    relationName: detail.name,
    targetObjectTypeId: currentIsSource ? detail.targetObjectTypeId : detail.sourceObjectTypeId,
    targetObjectTypeName: currentIsSource
      ? detail.targetObjectTypeName
      : detail.sourceObjectTypeName,
    currentNodeIsSource: currentIsSource,
    localField: currentIsSource ? mapping.sourcePropertyName : mapping.targetPropertyName,
    remoteField: currentIsSource ? mapping.targetPropertyName : mapping.sourcePropertyName,
  };
}

/** 可选目标实例：按对端对象类拉实例，用 remoteField 作为值、label 作为展示。 */
export async function loadRelationTargets(
  networkId: string,
  targetObjectTypeId: string,
  remoteField: string,
): Promise<Array<{ id: string; label: string; value: string }>> {
  const schema = await loadInstanceEditorSchema(networkId, targetObjectTypeId);
  if (!schema) {
    return [];
  }
  const response = await http.post<unknown>(
    `/vega-backend/v1/resources/${schema.resourceId}/data`,
    { limit: 100, offset: 0 },
    {
      headers: { "X-HTTP-Method-Override": "GET" },
      skipErrorToast: true,
    },
  );
  const data = asRecord(response.data);
  const rows = Array.isArray(data?.entries) ? (data.entries as unknown[]) : [];
  return rows
    .map((raw, index) => {
      const entry = asRecord(raw);
      if (!entry) {
        return null;
      }
      const value = toText(entry[remoteField]);
      if (!value) {
        return null;
      }
      const label =
        (typeof entry.name === "string" && entry.name) ||
        (typeof entry.display_name === "string" && entry.display_name) ||
        value;
      const id = toText(entry.id) || String(index);
      return { id, label, value };
    })
    .filter((item): item is { id: string; label: string; value: string } => Boolean(item));
}

/** 关系映射缺失时的兜底：列出网络内所有关系供手工选择。 */
export async function listLinkableRelations(networkId: string) {
  const relations = await listKnowledgeNetworkRelationTypes(networkId);
  return relations.map((item) => ({
    id: item.id,
    name: item.name,
    sourceObjectTypeId: item.sourceObjectTypeId,
    targetObjectTypeId: item.targetObjectTypeId,
  }));
}
