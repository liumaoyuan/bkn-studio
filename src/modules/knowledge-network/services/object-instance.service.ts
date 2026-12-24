/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import i18n from "@/app/locales/i18n";
import { http } from "@/framework/request/http";
import {
  transformPrecisionSafeJSONRequest,
  transformPrecisionSafeJSONResponse,
} from "@/framework/request/precision-safe-json";

import type {
  InstanceBatchOutcome,
  InstanceBatchResult,
  InstanceCreateInput,
  InstanceDeleteInput,
  InstanceRequestOptions,
  InstanceSchema,
  InstanceScope,
  InstanceUpdateInput,
  InstanceWriteResult,
} from "../contracts/object-instance";

type SchemaDTO = {
  object_type_id: string;
  object_type_name: string;
  primary_keys: string[];
  fields: Array<{
    name: string;
    display_name: string;
    type: string;
    primary_key: boolean;
    auto_generated?: boolean;
    required: boolean;
    editable: boolean;
  }>;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

type WriteDTO = {
  instance_id?: string;
  primary_key_values: Record<string, unknown>;
  event_warning?: string;
  properties?: Record<string, unknown>;
  updated_properties?: Record<string, unknown>;
  previous_values?: Record<string, unknown>;
};

type BatchDTO = {
  succeeded: number;
  failed: number;
  results: Array<{
    index: number;
    status: number;
    action: InstanceBatchOutcome["action"];
    result?: WriteDTO;
    error_code?: string;
  }>;
};

function unsupported() {
  return new Error(i18n.t("knowledgeNetwork.instanceEditorUnsupported"));
}

function resolveScope({ networkId, objectTypeId, branch }: InstanceScope): Required<InstanceScope> {
  if (!networkId.trim() || !objectTypeId.trim()) throw unsupported();
  return { networkId, objectTypeId, branch: branch?.trim() || "main" };
}

function path({ networkId, objectTypeId }: InstanceScope) {
  const network = encodeURIComponent(networkId);
  const objectType = encodeURIComponent(objectTypeId);
  return (
    "/bkn-backend/v1/knowledge-networks/" + network + "/object-types/" + objectType + "/instances"
  );
}

export async function getInstanceSchema(
  input: InstanceScope,
  options: InstanceRequestOptions = {},
): Promise<InstanceSchema> {
  const scope = resolveScope(input);
  const { data } = await http.get<SchemaDTO>(path(scope) + "/schema", {
    ...options,
    params: { branch: scope.branch },
  });
  if (
    data?.object_type_id !== scope.objectTypeId ||
    !data.primary_keys?.length ||
    !data.fields?.length
  ) {
    throw unsupported();
  }
  const keys = new Set(data.primary_keys);
  const names = new Set<string>();
  const fields = data.fields.map((field) => {
    if (
      !field.name ||
      ["__proto__", "constructor", "prototype"].includes(field.name) ||
      names.has(field.name) ||
      keys.has(field.name) !== field.primary_key
    ) {
      throw unsupported();
    }
    names.add(field.name);
    return {
      name: field.name,
      displayName: field.display_name || field.name,
      type: field.type,
      primaryKey: field.primary_key,
      required: field.required || (field.primary_key && !field.auto_generated),
      editable: field.editable && !field.primary_key,
    };
  });
  if (keys.size !== data.primary_keys.length || data.primary_keys.some((key) => !names.has(key))) {
    throw unsupported();
  }
  return {
    ...scope,
    primaryKeys: data.primary_keys,
    fields,
    objectTypeName: data.object_type_name || scope.objectTypeId,
    canCreate: data.can_create,
    canUpdate: data.can_update,
    canDelete: data.can_delete,
  };
}

function writeConfig(options?: InstanceRequestOptions) {
  return {
    ...options,
    headers: { "Content-Type": "application/json" },
    transformRequest: transformPrecisionSafeJSONRequest,
    transformResponse: transformPrecisionSafeJSONResponse,
  };
}

// Dynamic property names belong to the object model. Only translate the envelope.
function payload(input: InstanceCreateInput | InstanceDeleteInput | InstanceUpdateInput) {
  const body = {
    ...("properties" in input && { properties: input.properties }),
    ...("primaryKeyValues" in input && { primary_key_values: input.primaryKeyValues }),
    ...("expectedCurrentValues" in input &&
      input.expectedCurrentValues !== undefined && {
        expected_current_values: input.expectedCurrentValues,
      }),
  };
  for (const fields of Object.values(body)) {
    if (!fields) continue;
    for (const [field, value] of Object.entries(fields)) {
      // JSON serialization would omit undefined guards or turn non-finite numbers into null.
      if (
        value === undefined ||
        (typeof value === "number" &&
          (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))))
      ) {
        throw new Error(i18n.t("knowledgeNetwork.instanceEditorInvalidValue", { field }));
      }
    }
  }
  return body;
}

function result<A extends InstanceWriteResult["action"]>(
  scope: Required<InstanceScope>,
  action: A,
  data: WriteDTO,
): Extract<InstanceWriteResult, { action: A }>;
function result(
  scope: Required<InstanceScope>,
  action: InstanceWriteResult["action"],
  data: WriteDTO,
): InstanceWriteResult {
  const base = {
    ...scope,
    primaryKeyValues: data.primary_key_values,
    instanceId: data.instance_id || undefined,
    eventWarning: data.event_warning,
  };
  if (action === "create") return { ...base, action, properties: data.properties ?? {} };
  if (action === "update") {
    return {
      ...base,
      action,
      updatedProperties: data.updated_properties ?? {},
      previousValues: data.previous_values ?? {},
    };
  }
  return { ...base, action };
}

export async function createInstance(
  input: InstanceScope,
  item: InstanceCreateInput,
  options?: InstanceRequestOptions,
) {
  const scope = resolveScope(input);
  const { data } = await http.post<WriteDTO>(
    path(scope),
    { branch: scope.branch, ...payload(item) },
    writeConfig(options),
  );
  return result(scope, "create", data);
}

export async function updateInstance(
  input: InstanceScope,
  item: InstanceUpdateInput,
  options?: InstanceRequestOptions,
) {
  const scope = resolveScope(input);
  const { data } = await http.patch<WriteDTO>(
    path(scope),
    { branch: scope.branch, ...payload(item) },
    writeConfig(options),
  );
  return result(scope, "update", data);
}

export async function deleteInstance(
  input: InstanceScope,
  item: InstanceDeleteInput,
  options?: InstanceRequestOptions,
) {
  const scope = resolveScope(input);
  const { data } = await http.delete<WriteDTO>(path(scope), {
    ...writeConfig(options),
    data: { branch: scope.branch, ...payload(item) },
  });
  return result(scope, "delete", data);
}

// Preserve one request per batch so that indices and partial failures remain unambiguous.
async function batch(
  input: InstanceScope,
  action: InstanceBatchOutcome["action"],
  items: readonly (InstanceCreateInput | InstanceDeleteInput | InstanceUpdateInput)[],
  options?: InstanceRequestOptions,
): Promise<InstanceBatchResult> {
  const scope = resolveScope(input);
  if (!items.length || items.length > 200) {
    throw new RangeError(i18n.t("knowledgeNetwork.instanceBatchSize"));
  }
  const body = { branch: scope.branch, items: items.map(payload) };
  const encoded = transformPrecisionSafeJSONRequest(body);
  if (new TextEncoder().encode(encoded).byteLength > 8 * 1024 * 1024) {
    throw new RangeError(i18n.t("knowledgeNetwork.instanceBatchBytes"));
  }
  const { data } = await http.post<BatchDTO>(
    path(scope) + "/batch-" + action,
    encoded,
    writeConfig(options),
  );
  const invalid = () => new Error(i18n.t("knowledgeNetwork.instanceBatchInvalidResponse"));
  if (!Array.isArray(data?.results) || data.results.length !== items.length) throw invalid();
  let succeeded = 0;
  const results = data.results.map((row, index): InstanceBatchOutcome => {
    if (row?.index !== index) throw invalid();
    const { status } = row;
    if (status >= 200 && status < 300 && row.result && row.action !== "upsert") {
      succeeded++;
      return {
        index,
        status,
        action: row.action,
        ok: true,
        result: result(scope, row.action, row.result),
      };
    }
    if (status >= 400 && row.error_code) {
      return { index, status, action: row.action, ok: false, errorCode: row.error_code };
    }
    throw invalid();
  });
  if (data.succeeded !== succeeded || data.failed !== items.length - succeeded) throw invalid();
  return { succeeded, failed: data.failed, results };
}

export function batchCreateInstances(
  scope: InstanceScope,
  items: readonly InstanceCreateInput[],
  options?: InstanceRequestOptions,
) {
  return batch(scope, "create", items, options);
}

export function batchUpdateInstances(
  scope: InstanceScope,
  items: readonly InstanceUpdateInput[],
  options?: InstanceRequestOptions,
) {
  return batch(scope, "update", items, options);
}

export function batchDeleteInstances(
  scope: InstanceScope,
  items: readonly InstanceDeleteInput[],
  options?: InstanceRequestOptions,
) {
  return batch(scope, "delete", items, options);
}

export function batchUpsertInstances(
  scope: InstanceScope,
  items: readonly InstanceUpdateInput[],
  options?: InstanceRequestOptions,
) {
  return batch(scope, "upsert", items, options);
}
