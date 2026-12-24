/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import i18n from "@/app/locales/i18n";

import type {
  ObjectInstanceEditorTarget,
  ObjectInstanceMutation,
} from "../contracts/instance-editor";
import type { InstanceSchema } from "../contracts/object-instance";
import {
  fieldValue,
  propertyTypeToInput,
  type EditorField,
  type EditorValues,
} from "../lib/instance-editor-values";
import { createInstance, deleteInstance, updateInstance } from "./object-instance.service";

function unsupported() {
  return new Error(i18n.t("knowledgeNetwork.instanceEditorUnsupported"));
}

function scalar(value: unknown): value is string | number | boolean | null {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      (!Number.isInteger(value) || Number.isSafeInteger(value)))
  );
}

function asInput(field: EditorField, value: string | number | boolean | null) {
  if (value === null) return "";
  if (propertyTypeToInput(field.type) === "boolean") {
    const normalized = fieldValue(field, value);
    return typeof normalized === "boolean" ? String(normalized) : "";
  }
  return String(value);
}

// Keep the snapshot separate from the form. An edit can only write fields present in that snapshot.
export function prepareEditor(schema: InstanceSchema, target: ObjectInstanceEditorTarget) {
  if (schema.objectTypeId !== target.objectTypeId) throw unsupported();
  const original = target.mode === "create" ? (target.defaults ?? {}) : target.original;
  const keys: Record<string, unknown> = {};
  const initial: EditorValues = {};
  const fields: EditorField[] = [];
  for (const field of schema.fields) {
    if (target.mode === "delete" && !field.primaryKey) continue;
    if (
      target.mode === "create" &&
      field.primaryKey &&
      !field.required &&
      !Object.hasOwn(original, field.name)
    )
      continue;
    const value = Object.hasOwn(original, field.name) ? original[field.name] : undefined;
    if (target.mode !== "create" && field.primaryKey) {
      if (!scalar(value) || value === null || !String(value).trim()) {
        throw new Error(i18n.t("knowledgeNetwork.instanceEditorMissingIdentity"));
      }
      keys[field.name] = fieldValue(field, value);
    }
    if (target.mode === "edit" && value === undefined) continue;
    if (!field.primaryKey && /^(json|vector|point|shape|object|array|binary)$/i.test(field.type))
      continue;
    if (value !== undefined) {
      if (!scalar(value)) {
        if (!field.primaryKey && target.mode === "edit") continue;
        throw new Error(
          i18n.t("knowledgeNetwork.instanceEditorInvalidValue", { field: field.displayName }),
        );
      }
      initial[field.name] = asInput(field, value);
    }
    fields.push(field);
  }
  return { fields, keys, initial };
}

export async function writeEditor(
  schema: InstanceSchema,
  target: ObjectInstanceEditorTarget,
  action: ObjectInstanceMutation["action"],
  values: EditorValues = {},
): Promise<ObjectInstanceMutation> {
  const { fields, keys, initial } = prepareEditor(schema, target);
  const options = { skipErrorToast: true };
  const properties: Record<string, unknown> = {};
  const expected: Record<string, unknown> = {};
  if (action !== "delete") {
    for (const field of fields) {
      const name = field.name;
      const raw = Object.hasOwn(values, name) ? values[name] : undefined;
      if (action === "create" && field.required && (raw == null || !String(raw).trim())) {
        throw new Error(i18n.t("knowledgeNetwork.instanceEditorRequired"));
      }
      if (raw === undefined) continue;
      if (action === "update") {
        if (
          target.mode !== "edit" ||
          !field.editable ||
          field.primaryKey ||
          String(raw ?? "") === initial[name]
        )
          continue;
        const previous = target.original[name];
        if (!scalar(previous)) throw unsupported();
        // Preserve the distinction between an existing empty string and a null field.
        expected[name] = previous === "" ? "" : fieldValue(field, previous);
      } else if (!field.primaryKey && !field.editable) {
        continue;
      }
      properties[name] = fieldValue(field, raw);
    }
  }

  if (action === "create" && target.mode === "create" && schema.canCreate) {
    return createInstance(schema, { properties }, options);
  }
  if (action === "update" && target.mode === "edit" && schema.canUpdate) {
    if (!Object.keys(properties).length) {
      throw new Error(i18n.t("knowledgeNetwork.instanceEditorNoChanges"));
    }
    return updateInstance(
      schema,
      { primaryKeyValues: keys, properties, expectedCurrentValues: expected },
      options,
    );
  }
  if (
    action === "delete" &&
    schema.canDelete &&
    (target.mode === "delete" || (target.mode === "edit" && target.allowDelete))
  ) {
    return deleteInstance(schema, { primaryKeyValues: keys }, options);
  }
  throw unsupported();
}
