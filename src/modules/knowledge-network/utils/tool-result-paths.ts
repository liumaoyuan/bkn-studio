/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { resolveToolApiSpecRef } from "./tool-input-params";

/**
 * A JSONPath suggestion for a tool-backed logic property. The UI lets the user pick one of
 * these or type a custom path, because a response schema cannot express every valid JSONPath.
 */
export type ToolResultPathOption = {
  description?: string;
  type?: string;
  value: string;
};

const MAX_RESULT_PATH_DEPTH = 4;
const PRIORITY_KEYS = ["result", "data"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function statusCodeOf(response: Record<string, unknown>): string {
  const raw = response.status_code ?? response.statusCode ?? "";
  if (typeof raw === "string") return raw;
  if (typeof raw === "number") return String(raw);
  return "";
}

/** The backend normalizes responses to an array of status_code entries; accept the raw map too. */
function collectSuccessfulResponses(responses: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(responses)) {
    return responses.filter(
      (item): item is Record<string, unknown> =>
        isRecord(item) && statusCodeOf(item).startsWith("2"),
    );
  }

  if (isRecord(responses)) {
    const collected: Array<Record<string, unknown>> = [];
    for (const [statusCode, response] of Object.entries(responses)) {
      if (statusCode.startsWith("2") && isRecord(response)) {
        collected.push({ ...response, status_code: statusCode });
      }
    }
    return collected;
  }

  return [];
}

function pickResponseSchema(apiSpec: Record<string, unknown>): Record<string, unknown> | undefined {
  const responses = collectSuccessfulResponses(apiSpec.responses);
  const response = responses.find((item) => statusCodeOf(item) === "200") ?? responses[0];
  if (!response || !isRecord(response.content)) {
    return undefined;
  }

  const content = response.content;
  const media = isRecord(content["application/json"])
    ? content["application/json"]
    : Object.values(content).find(isRecord);
  if (!isRecord(media) || !("schema" in media)) {
    return undefined;
  }

  const schema = resolveToolApiSpecRef(media.schema, apiSpec);
  return isRecord(schema) ? schema : undefined;
}

/** Keys with dots or spaces need bracket notation to stay valid JSONPath. */
function jsonPathSegment(key: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
    return `.${key}`;
  }
  return `['${key.replace(/'/g, "\\'")}']`;
}

function compareKeys(left: string, right: string): number {
  const leftPriority = PRIORITY_KEYS.indexOf(left);
  const rightPriority = PRIORITY_KEYS.indexOf(right);
  if (leftPriority !== -1 || rightPriority !== -1) {
    if (leftPriority === -1) {
      return 1;
    }
    if (rightPriority === -1) {
      return -1;
    }
    return leftPriority - rightPriority;
  }
  return left.localeCompare(right);
}

function collectOptions(
  properties: Record<string, unknown>,
  parentPath: string,
  apiSpec: Record<string, unknown>,
  depth: number,
  seen: Set<string>,
  options: ToolResultPathOption[],
): void {
  for (const key of Object.keys(properties).sort(compareKeys)) {
    const property = resolveToolApiSpecRef(properties[key], apiSpec);
    const value = `${parentPath}${jsonPathSegment(key)}`;

    if (!seen.has(value)) {
      seen.add(value);
      options.push({
        description: typeof property.description === "string" ? property.description : undefined,
        type: typeof property.type === "string" ? property.type : undefined,
        value,
      });
    }

    // Arrays and scalars stop here: their element shape is a guess, so keep the path typed.
    if (
      depth < MAX_RESULT_PATH_DEPTH &&
      property.type !== "array" &&
      isRecord(property.properties)
    ) {
      collectOptions(property.properties, value, apiSpec, depth + 1, seen, options);
    }
  }
}

/**
 * Builds result-path suggestions from the success response schema of a tool's api_spec.
 * Function tools expose the execution envelope (`result`, `stdout`, `stderr`, `metrics`);
 * API tools expose their own response body. Returns an empty list when the schema is missing,
 * in which case the caller keeps the free-text input.
 */
export function getResultPathOptionsFromToolApiSpec(apiSpec: unknown): ToolResultPathOption[] {
  if (!isRecord(apiSpec)) {
    return [];
  }

  const schema = pickResponseSchema(apiSpec);
  if (!schema || !isRecord(schema.properties)) {
    return [];
  }

  const options: ToolResultPathOption[] = [];
  collectOptions(schema.properties, "$", apiSpec, 0, new Set<string>(), options);
  return options;
}
