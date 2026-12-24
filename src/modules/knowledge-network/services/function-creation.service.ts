/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  createTool,
  deleteTools,
  updateToolStatus,
} from "@/modules/execution-factory/services/tool.service";
import {
  createToolbox,
  listToolboxes,
  updateToolboxStatus,
} from "@/modules/execution-factory/services/toolbox.service";
import type { ToolboxRecord } from "@/modules/execution-factory/types/toolbox";
import type { FunctionParameterDef } from "@/modules/execution-factory/types/function-input";
import {
  attachKnowledgeNetworkCapabilities,
  detachKnowledgeNetworkCapabilities,
} from "@/modules/knowledge-network/services/capability-binding.service";
import {
  CAPABILITY_STATUS_MISSING,
  type CapabilityBindingRecord,
} from "@/modules/knowledge-network/types/knowledge-network";

const TOOLBOX_NAME_MAX_LENGTH = 50;
// The execution factory accepts only Han characters, letters, digits and
// underscores in a toolbox name; network ids may also contain hyphens.
const TOOLBOX_NAME_PREFIX = "kn_fn_";
const TOOLBOX_NAME_NETWORK_LIMIT = 32;
const TOOLBOX_NAME_INVALID_CHARS = /[^一-龥A-Za-z0-9_]+/g;

export type KnowledgeNetworkFunctionInput = {
  name: string;
  description?: string;
  useRule?: string;
  code?: string;
  inputs?: FunctionParameterDef[];
  outputs?: FunctionParameterDef[];
};

export type KnowledgeNetworkFunctionResult = {
  status: "bound" | "bind_failed";
  boxId: string;
  toolId: string;
  /** Why binding failed; only set when status is bind_failed. */
  message?: string;
};

/**
 * The internal toolbox is addressed by a deterministic name. The execution factory's keyword
 * search is a LIKE match, so callers must compare the whole name instead of trusting one result.
 */
export function knowledgeNetworkFunctionToolboxName(networkId: string) {
  // Sanitizing is lossy: "a-b" and "a_b" collapse to the same segment. A changed id therefore
  // carries its stable hash so two networks can never share one toolbox.
  const sanitized = networkId.replace(TOOLBOX_NAME_INVALID_CHARS, "_");
  const readable = sanitized === networkId ? sanitized : `${sanitized}_${stableHash(networkId)}`;
  const plain = `${TOOLBOX_NAME_PREFIX}${readable}`;
  if (plain.length <= TOOLBOX_NAME_MAX_LENGTH) {
    return plain;
  }

  return `${TOOLBOX_NAME_PREFIX}${sanitized.slice(
    0,
    TOOLBOX_NAME_NETWORK_LIMIT,
  )}_${stableHash(networkId)}`;
}

/** FNV-1a keeps the same network on the same toolbox name across sessions and clients. */
function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function toolboxDescription(networkId: string) {
  return `managed-by=openbkn-kn;kn=${networkId}`;
}

async function findFunctionToolbox(networkId: string): Promise<ToolboxRecord | null> {
  const name = knowledgeNetworkFunctionToolboxName(networkId);
  const result = await listToolboxes({
    all: true,
    keyword: name,
    metadataType: "function",
    page: 1,
    pageSize: 100,
  });

  const exactMatches = result.items
    .filter((item) => item.name === name)
    .sort((left, right) => (left.createTime ?? 0) - (right.createTime ?? 0));

  return exactMatches[0] ?? null;
}

/** One in-flight ensure per network keeps a double click from creating two toolboxes. */
const toolboxInFlight = new Map<string, Promise<ToolboxRecord>>();

export function ensureKnowledgeNetworkFunctionToolbox(networkId: string): Promise<ToolboxRecord> {
  const running = toolboxInFlight.get(networkId);
  if (running) {
    return running;
  }

  const task = resolveFunctionToolbox(networkId).finally(() => {
    toolboxInFlight.delete(networkId);
  });
  toolboxInFlight.set(networkId, task);
  return task;
}

async function resolveFunctionToolbox(networkId: string): Promise<ToolboxRecord> {
  const existing = await findFunctionToolbox(networkId);
  if (existing) {
    return existing;
  }

  try {
    return await createToolbox({
      description: toolboxDescription(networkId),
      metadataType: "function",
      name: knowledgeNetworkFunctionToolboxName(networkId),
      // The toolset belongs to this knowledge network, not to a person editing the factory.
      source: "internal",
    });
  } catch (error) {
    // Another editor may have created it between the lookup and this write.
    const concurrent = await findFunctionToolbox(networkId);
    if (concurrent) {
      return concurrent;
    }
    throw error;
  }
}

/**
 * Binds one function to the network. The backend only binds tools of a published toolset that
 * are enabled, and the execution factory creates both as unpublished/disabled, so this makes them
 * callable first. A binding failure is reported, not thrown: the tool already exists, and the caller
 * can retry without creating a second one.
 */
export async function bindKnowledgeNetworkFunction(
  networkId: string,
  boxId: string,
  toolId: string,
): Promise<KnowledgeNetworkFunctionResult> {
  try {
    await updateToolboxStatus(boxId, "published");
    await updateToolStatus(boxId, [toolId], "enabled");
    await attachKnowledgeNetworkCapabilities(networkId, [
      { boxId, capabilityId: toolId, capabilityType: "function" },
    ]);
    return { boxId, status: "bound", toolId };
  } catch (error) {
    return {
      boxId,
      message: extractRequestErrorMessage(error),
      status: "bind_failed",
      toolId,
    };
  }
}

/**
 * Creates a function in the network's internal toolbox and binds it. The toolset is prepared on
 * demand, so the first function of a network creates it and later functions reuse it.
 */
export async function createKnowledgeNetworkFunction(
  networkId: string,
  input: KnowledgeNetworkFunctionInput,
): Promise<KnowledgeNetworkFunctionResult> {
  const toolbox = await ensureKnowledgeNetworkFunctionToolbox(networkId);
  const created = await createTool(toolbox.boxId, {
    description: input.description,
    functionInput: {
      code: input.code,
      description: input.description,
      inputs: input.inputs,
      name: input.name,
      outputs: input.outputs,
      script_type: "python",
    },
    metadataType: "function",
    name: input.name,
    useRule: input.useRule,
  });

  const toolId = created.successIds[0];
  if (!toolId) {
    throw new Error(created.failures[0]?.error ?? "Function creation failed");
  }

  return bindKnowledgeNetworkFunction(networkId, toolbox.boxId, toolId);
}

type FunctionDeleteTarget = Pick<
  CapabilityBindingRecord,
  "id" | "boxId" | "capabilityId" | "capabilityType" | "metadataType" | "sources" | "status"
>;

export async function deleteKnowledgeNetworkFunction(
  networkId: string,
  record: FunctionDeleteTarget,
): Promise<"deleted" | "cleanup_failed"> {
  const missing = record.status === CAPABILITY_STATUS_MISSING;
  // OpenAPI tools share the same capability type. Never infer a live function from a missing tag.
  if (
    !networkId ||
    !record.id ||
    !record.boxId ||
    !record.capabilityId ||
    record.capabilityType !== "function" ||
    (record.metadataType !== "function" && !(missing && !record.metadataType)) ||
    record.sources.some(({ kind }) => kind === "object_type" || kind === "action_type")
  ) {
    throw new Error("Invalid function binding");
  }

  // Keep the binding intact if the factory refuses deletion. After a partial failure the
  // refreshed list marks the target missing, so retrying only removes its stale binding.
  if (!missing) {
    await deleteTools(record.boxId, [record.capabilityId]);
  }
  try {
    await detachKnowledgeNetworkCapabilities(networkId, [record.id]);
    return "deleted";
  } catch {
    return "cleanup_failed";
  }
}
