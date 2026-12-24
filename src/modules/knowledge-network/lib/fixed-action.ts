/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type FixedParameter = {
  name: string;
  type: string;
  display_name?: string;
  required: boolean;
  primary_key?: boolean;
};

export type FixedAction = {
  id: string;
  object_type_id?: string;
  object_type_name?: string;
  parameters: FixedParameter[];
};

export type FixedActionOption = {
  label: string;
  value: string;
  objectTypeId?: string;
  inputs: FixedParameter[];
};

type Translate = (key: string) => string;

export const CREATE_RELATION_INSTANCE = "builtin:create_relation_instance";

export function isFixedActionId(id: string | undefined): id is string {
  return (
    !!id &&
    (/^builtin:(create_instance|update_instance|delete_instance):[^:]+$/.test(id) ||
      id === CREATE_RELATION_INSTANCE ||
      id === "builtin:create_object_type" ||
      id === "builtin:create_relation_type")
  );
}

export function fixedActionLabel(id: string | undefined, t: Translate, name?: string) {
  if (!id?.startsWith("builtin:")) return id || "—";
  if (!isFixedActionId(id)) return t("knowledgeNetwork.fixedUnavailable");
  const [, op, objectId] = id.split(":");
  const label = t(`knowledgeNetwork.fixedAction_${op}`);
  return `${name || objectId || t("knowledgeNetwork.fixedGlobal")} · ${label}`;
}

export function fixedInputLabel(p: FixedParameter, global: boolean, t: Translate) {
  return global ? t(`knowledgeNetwork.fixedInput_${p.name}`) : p.display_name || p.name;
}

export function validFixedInput(type: string, raw: unknown) {
  if (!["array", "object", "json"].includes(type)) return true;
  try {
    const value: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (type === "array") return Array.isArray(value);
    return !!value && typeof value === "object" && (type === "json" || !Array.isArray(value));
  } catch {
    return false;
  }
}
