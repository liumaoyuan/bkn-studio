/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { executeFunctionInSandbox } from "@/modules/execution-factory/services/function.service";
import { getToolDetail } from "@/modules/execution-factory/services/tool.service";

import type { CapabilityBindingRecord } from "../types/capability";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function functionRunTemplate(record: CapabilityBindingRecord, networkId: string) {
  return Object.fromEntries(
    (record.inputParameterDetails ?? [])
      .filter(({ required, name }) => required || name === "kn_id")
      .map(({ name }) => [name, name === "kn_id" ? networkId : null]),
  );
}

export function parseFunctionArguments(text: string, record: CapabilityBindingRecord) {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { error: "invalid" } as const;
  }
  if (!isObject(value)) return { error: "invalid" } as const;
  const args = value;
  const missing = record.inputParameterDetails
    ?.filter(({ name, required }) => required && (!Object.hasOwn(args, name) || args[name] == null))
    .map(({ name }) => name);
  if (missing?.length) return { error: "missing", names: missing.join(", ") } as const;
  return { args } as const;
}

export function functionToolCall(
  record: CapabilityBindingRecord,
  networkId: string,
  args: Record<string, unknown>,
) {
  return {
    name: "execute_function",
    arguments: {
      kn_id: networkId,
      toolbox_id: record.boxId,
      tool_id: record.capabilityId,
      arguments: args,
    },
  };
}

/** The test path never invokes the published tool, including on permission or sandbox errors. */
export async function runFunctionInSandbox(
  record: CapabilityBindingRecord,
  event: Record<string, unknown>,
) {
  const detail = await getToolDetail(record.boxId, record.capabilityId, { skipErrorToast: true });
  const definition = detail.functionInput;
  if (!definition?.code?.trim() || (detail.metadataType && detail.metadataType !== "function")) {
    return null;
  }

  const result = await executeFunctionInSandbox({
    code: definition.code,
    dependencies: definition.dependencies,
    event,
  });
  return {
    ok: !result.error && (result.exitCode ?? 0) === 0,
    output: JSON.stringify(result, null, 2),
    ms: result.durationMs,
  };
}
