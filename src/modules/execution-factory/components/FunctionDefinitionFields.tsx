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
import { applyFunctionAiMetadata } from "@/modules/execution-factory/utils/function-ai-metadata";

type FunctionDefinitionFieldsProps = {
  /** Host-owned localized context forwarded to AI generation; omitted by the factory's own forms. */
  aiGenerateContext?: string;
  sandboxNetworkId?: string;
  /** Fill metadata inferred from generated code into blank fields after the code is applied. */
  autoFillMetadata?: boolean;
  codeFieldName?: string | (string | number)[];
  descriptionNamePath?: (string | number)[];
  inputsNamePath?: (string | number)[];
  nameNamePath?: (string | number)[];
  outputsNamePath?: (string | number)[];
  /** Hosts that own the AI entry point themselves hide the code field's own button. */
  showAiGenerate?: boolean;
  useRuleNamePath?: (string | number)[];
};

export function FunctionDefinitionFields({
  aiGenerateContext,
  sandboxNetworkId,
  autoFillMetadata,
  codeFieldName = "functionCode",
  descriptionNamePath = ["description"],
  inputsNamePath = ["functionInputs"],
  nameNamePath = ["name"],
  outputsNamePath = ["functionOutputs"],
  showAiGenerate = true,
  useRuleNamePath = ["useRule"],
}: FunctionDefinitionFieldsProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const form = Form.useFormInstance();

  const sandboxTemplate = sandboxNetworkId
    ? () => {
        const inputs = (form.getFieldValue(inputsNamePath) ?? []) as {
          name?: string;
          required?: boolean;
        }[];
        return JSON.stringify(
          Object.fromEntries(
            inputs
              .filter(
                (input) => input?.name && (input.name === "kn_id" || input.required !== false),
              )
              .map(({ name }) => [name, name === "kn_id" ? sandboxNetworkId : null]),
          ),
          null,
          2,
        );
      }
    : undefined;

  const applyMetadata = (result: Extract<FunctionAiApplyResult, { type: "metadata" }>) => {
    const applied = applyFunctionAiMetadata(form, result, {
      description: descriptionNamePath,
      inputs: inputsNamePath,
      name: nameNamePath,
      outputs: outputsNamePath,
      useRule: useRuleNamePath,
    });

    // Auto-fill silently skips fields the user already filled; do not claim anything was applied.
    if (applied === 0) {
      return;
    }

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
            sandboxTemplate={sandboxTemplate}
            aiGenerateContext={aiGenerateContext}
            autoFillMetadata={autoFillMetadata}
            onMetadataApply={applyMetadata}
            showAiGenerate={showAiGenerate}
          />
        </Form.Item>
      </div>
      <div id="function-outputs">
        <FunctionParameterEditor outputsNamePath={outputsNamePath} section="outputs" />
      </div>
    </>
  );
}
