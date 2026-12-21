/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type InstanceScope = {
  networkId: string;
  objectTypeId: string;
  branch?: string;
};

export type InstanceRequestOptions = {
  signal?: AbortSignal;
  skipErrorToast?: boolean;
};

export type InstanceSchemaField = {
  name: string;
  displayName: string;
  type: string;
  primaryKey: boolean;
  required: boolean;
  editable: boolean;
};

export type InstanceSchema = Required<InstanceScope> & {
  objectTypeName: string;
  primaryKeys: string[];
  fields: InstanceSchemaField[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
};

export type InstanceCreateInput = {
  properties: Record<string, unknown>;
};

export type InstanceDeleteInput = {
  primaryKeyValues: Record<string, unknown>;
  expectedCurrentValues?: Record<string, unknown>;
};

export type InstanceUpdateInput = InstanceDeleteInput & InstanceCreateInput;

export type ObjectInstanceMutation = Required<InstanceScope> & {
  action: "create" | "update" | "delete";
  primaryKeyValues: Record<string, unknown>;
  instanceId?: string;
  eventWarning?: string;
};

export type InstanceWriteResult = ObjectInstanceMutation &
  (
    | { action: "create"; properties: Record<string, unknown> }
    | {
        action: "update";
        updatedProperties: Record<string, unknown>;
        previousValues: Record<string, unknown>;
      }
    | { action: "delete" }
  );

export type InstanceBatchOutcome = {
  index: number;
  status: number;
} & (
  | { ok: true; action: InstanceWriteResult["action"]; result: InstanceWriteResult }
  | { ok: false; action: InstanceWriteResult["action"] | "upsert"; errorCode: string }
);

export type InstanceBatchResult = {
  succeeded: number;
  failed: number;
  results: InstanceBatchOutcome[];
};
