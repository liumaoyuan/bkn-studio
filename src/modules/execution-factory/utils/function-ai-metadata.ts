/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { FormInstance } from "antd";

import type { FunctionAiApplyResult } from "@/modules/execution-factory/utils/function-ai-content";

export type FunctionAiMetadataPaths = {
  description?: (string | number)[];
  inputs?: (string | number)[];
  name?: (string | number)[];
  outputs?: (string | number)[];
  useRule?: (string | number)[];
};

function isBlankFormValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}

/**
 * Writes inferred function metadata into the form. Empty-only mode skips fields the user already
 * filled, so auto-fill after code generation never overwrites their input. Returns how many fields
 * were written; callers decide whether to report success.
 */
export function applyFunctionAiMetadata(
  form: FormInstance,
  result: Extract<FunctionAiApplyResult, { type: "metadata" }>,
  paths: FunctionAiMetadataPaths,
): number {
  const applied: Array<[(string | number)[], unknown]> = [];
  const push = (path: (string | number)[] | undefined, value: unknown) => {
    if (!path || value === undefined) {
      return;
    }
    const reviewed =
      result.fillMode === "reviewed-parameters" &&
      (path === paths.inputs || path === paths.outputs);
    if (result.fillMode && !reviewed && !isBlankFormValue(form.getFieldValue(path))) {
      return;
    }

    applied.push([path, value]);
  };

  push(paths.name, result.name);
  push(paths.description, result.description);
  push(paths.useRule, result.useRule);
  push(paths.inputs, result.inputs);
  push(paths.outputs, result.outputs);

  applied.forEach(([path, value]) => form.setFieldValue(path, value));
  return applied.length;
}
