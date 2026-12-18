/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import JSONBig from "json-bigint";

import i18n from "@/app/locales/i18n";
import {
  transformPrecisionSafeJSONRequest,
  transformPrecisionSafeJSONResponse,
} from "@/framework/request/precision-safe-json";
import { http } from "@/framework/request/http";
import { getObjectTypeResourceDetail } from "@/modules/knowledge-network/services/object-type-resource.service";
import {
  getKnowledgeNetworkObjectTypeDetail,
  listObjectTypeInstancesForMount,
} from "@/modules/knowledge-network/services/object-type.service";
import {
  getKnowledgeNetworkRelationTypeDetail,
  listKnowledgeNetworkRelationTypes,
} from "@/modules/knowledge-network/services/relation-type.service";

export type InstanceValues = Record<string, string | number | null | undefined>;
export type InstanceField = {
  resourceField: string;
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
  category: "table" | "dataset";
  identityFields: string[];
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

function propertyTypeToInput(type: string): "text" | "number" | "boolean" | "datetime" {
  const normalized = type.toLowerCase();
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
  const resource = await getObjectTypeResourceDetail(resourceId);
  if (
    !resource ||
    resource.id !== resourceId ||
    (resource.category !== "table" && resource.category !== "dataset")
  ) {
    throw new Error(i18n.t("knowledgeNetwork.instanceEditorUnsupported"));
  }
  const columns = resource.schema_definition ?? [];
  const fields: InstanceField[] = detail.dataProperties.map((property) => {
    const resourceField = property.mappedField?.name || property.name;
    const column = columns.find((item) => item.name === resourceField);
    if (!column)
      throw new Error(i18n.t("knowledgeNetwork.instanceEditorMapping", { field: property.name }));
    return {
      resourceField,
      name: property.name,
      displayName: property.displayName || property.name,
      type: column.type || property.type,
      primaryKey: property.primaryKey,
      required: property.primaryKey,
    };
  });
  if (new Set(fields.map((field) => field.resourceField)).size !== fields.length) {
    throw new Error(i18n.t("knowledgeNetwork.instanceEditorDuplicateMapping"));
  }
  // Vega prioritizes index keys. Discovery may store the original column names.
  const indexKeys = resource.index_config?.primary_key_fields;
  const keys = (
    indexKeys?.length ? indexKeys : (resource.source_metadata?.primary_keys ?? [])
  ).filter((key) => typeof key === "string" && key.trim());
  const identityFields =
    resource.category === "table"
      ? keys.map(
          (key) =>
            columns.find((c) => c.name === key)?.name ??
            columns.find((c) => c.original_name === key)?.name ??
            key,
        )
      : fields.filter((field) => field.primaryKey).map((field) => field.resourceField);
  for (const field of fields) {
    if (identityFields.includes(field.resourceField)) field.primaryKey = true;
  }
  return {
    objectTypeId,
    objectTypeName: detail.name,
    resourceId,
    category: resource.category,
    identityFields,
    fields,
  };
}

const preciseJSON = JSONBig();
const writeConfig = {
  headers: { "Content-Type": "application/json" },
  skipErrorToast: true,
  transformRequest: transformPrecisionSafeJSONRequest,
  transformResponse: transformPrecisionSafeJSONResponse,
};

function resourcePath(schema: InstanceEditorSchema) {
  return `/vega-backend/v1/resources/${encodeURIComponent(schema.resourceId)}`;
}

function fieldValue(field: InstanceField, raw: string | number | null): unknown {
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

function mappedValues(
  schema: InstanceEditorSchema,
  values: InstanceValues,
  original?: InstanceValues,
) {
  const result = Object.create(null) as Record<string, unknown>;
  for (const field of schema.fields) {
    const raw = values[field.name];
    if (
      raw === undefined ||
      (original &&
        (field.primaryKey || comparableValue(raw) === comparableValue(original[field.name])))
    )
      continue;
    result[field.resourceField] = fieldValue(field, raw);
  }
  return result;
}

function comparableValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

function originalIdentity(schema: InstanceEditorSchema, original: InstanceValues) {
  const identity = Object.create(null) as Record<string, unknown>;
  for (const name of schema.identityFields) {
    const field = schema.fields.find((item) => item.resourceField === name);
    const value = field && original[field.name];
    if (
      !field ||
      value == null ||
      value === "" ||
      (typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value))
    )
      throw new Error(i18n.t("knowledgeNetwork.instanceEditorMissingIdentity"));
    identity[name] = fieldValue(field, value);
  }
  if (!schema.identityFields.length)
    throw new Error(i18n.t("knowledgeNetwork.instanceEditorMissingIdentity"));
  return identity;
}

// A graph node ID may be synthetic. Resolve exactly one document by its original key.
async function documentPath(schema: InstanceEditorSchema, identity: Record<string, unknown>) {
  const path = resourcePath(schema) + "/data";
  const conditions = Object.entries(identity).map(([field, value]) => ({
    field,
    operation: "==",
    value_from: "const",
    value,
  }));
  const { data } = await http.post<{ entries?: Record<string, unknown>[] }>(
    path,
    {
      filter_condition:
        conditions.length === 1 ? conditions[0] : { operation: "and", sub_conditions: conditions },
      paging: { mode: "single", limit: 2, offset: 0 },
    },
    { ...writeConfig, headers: { ...writeConfig.headers, "X-HTTP-Method-Override": "GET" } },
  );
  const doc = data.entries?.length === 1 ? data.entries[0] : undefined;
  if (
    !doc ||
    typeof doc._id !== "string" ||
    !doc._id ||
    doc._id.includes(",") ||
    conditions.some(
      ({ field, value }) =>
        doc[field] == null || comparableValue(doc[field]) !== comparableValue(value),
    )
  ) {
    throw new Error(i18n.t("knowledgeNetwork.instanceEditorDocumentMissing"));
  }
  return path + "/" + encodeURIComponent(doc._id);
}

export async function createInstance(
  schema: InstanceEditorSchema,
  values: InstanceValues,
): Promise<void> {
  const body = mappedValues(schema, values);
  if (schema.category === "table") {
    await http.post(resourcePath(schema) + "/rows", { values: body }, writeConfig);
    return;
  }
  await http.post(resourcePath(schema) + "/data", body, {
    ...writeConfig,
    headers: { ...writeConfig.headers, "X-HTTP-Method-Override": "POST" },
  });
}

export async function updateInstance(
  schema: InstanceEditorSchema,
  original: InstanceValues,
  values: InstanceValues,
): Promise<void> {
  const patch = mappedValues(schema, values, original);
  if (!Object.keys(patch).length) return;
  const identity = originalIdentity(schema, original);
  if (schema.category === "table") {
    await http.patch(resourcePath(schema) + "/rows", { identity, patch }, writeConfig);
    return;
  }
  await http.patch(await documentPath(schema, identity), patch, writeConfig);
}

export async function deleteInstance(
  schema: InstanceEditorSchema,
  original: InstanceValues,
): Promise<void> {
  const identity = originalIdentity(schema, original);
  if (schema.category === "table") {
    await http.delete(resourcePath(schema) + "/rows", { ...writeConfig, data: { identity } });
    return;
  }
  await http.delete(await documentPath(schema, identity), { skipErrorToast: true });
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
  const { rows } = await listObjectTypeInstancesForMount(networkId, targetObjectTypeId, {
    limit: 100,
  });
  return rows
    .map((entry, index) => {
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
