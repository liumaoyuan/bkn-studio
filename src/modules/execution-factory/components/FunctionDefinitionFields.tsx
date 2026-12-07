/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Form } from "antd";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { FunctionCodeField } from "@/modules/execution-factory/components/FunctionCodeField";
import { FunctionParameterEditor } from "@/modules/execution-factory/components/FunctionParameterEditor";
import type { FunctionAiApplyResult } from "@/modules/execution-factory/utils/function-ai-content";

type FunctionDefinitionFieldsProps = {
  /** Host-owned localized context forwarded to AI generation; omitted by the factory's own forms. */
  aiGenerateContext?: string;
  /** Fill metadata inferred from generated code into blank fields after the code is applied. */
  autoFillMetadata?: boolean;
  codeFieldName?: string | (string | number)[];
  descriptionNamePath?: (string | number)[];
  inputsNamePath?: (string | number)[];
  nameNamePath?: (string | number)[];
  outputsNamePath?: (string | number)[];
  useRuleNamePath?: (string | number)[];
};

function isBlankFormValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}

export function FunctionDefinitionFields({
  aiGenerateContext,
  autoFillMetadata,
  codeFieldName = "functionCode",
  descriptionNamePath = ["description"],
  inputsNamePath = ["functionInputs"],
  nameNamePath = ["name"],
  outputsNamePath = ["functionOutputs"],
  useRuleNamePath = ["useRule"],
}: FunctionDefinitionFieldsProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const form = Form.useFormInstance();

  const applyMetadata = (result: Extract<FunctionAiApplyResult, { type: "metadata" }>) => {
    const applied: Array<[(string | number)[], unknown]> = [];
    const push = (path: (string | number)[], value: unknown) => {
      if (result.fillMode === "empty-only" && !isBlankFormValue(form.getFieldValue(path))) {
        return;
      }

      applied.push([path, value]);
    };

    if (result.name) {
      push(nameNamePath, result.name);
    }
    if (result.description) {
      push(descriptionNamePath, result.description);
    }
    if (result.useRule) {
      push(useRuleNamePath, result.useRule);
    }
    if (result.inputs) {
      push(inputsNamePath, result.inputs);
    }
    if (result.outputs) {
      push(outputsNamePath, result.outputs);
    }

    // Auto-fill silently skips fields the user already filled; do not claim anything was applied.
    if (applied.length === 0 && result.fillMode === "empty-only") {
      return;
    }

    applied.forEach(([path, value]) => form.setFieldValue(path, value));
    void message.success(t("executionFactory.functionAiParamsApplied"));
  };

  return (
    <>
      <div id="function-inputs">
        <FunctionParameterEditor inputsNamePath={inputsNamePath} section="inputs" />
      </div>
      <div id="function-logic">
        <Form.Item
          extra={t("executionFactory.functionLogicHint")}
          label={t("executionFactory.functionLogic")}
          name={codeFieldName}
          rules={[{ required: true, message: t("common.required") }]}
        >
          <FunctionCodeField
            aiGenerateContext={aiGenerateContext}
            autoFillMetadata={autoFillMetadata}
            onMetadataApply={applyMetadata}
          />
        </Form.Item>
      </div>
      <div id="function-outputs">
        <FunctionParameterEditor outputsNamePath={outputsNamePath} section="outputs" />
      </div>
    </>
  );
}
