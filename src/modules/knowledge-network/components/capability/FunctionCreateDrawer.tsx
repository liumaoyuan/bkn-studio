/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ThunderboltOutlined } from "@ant-design/icons";
import { Alert, Drawer, Flex, Form, Input } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { NetworkFunctionAiModal } from "./NetworkFunctionAiModal";
import { FunctionDefinitionFields } from "@/modules/execution-factory/components/FunctionDefinitionFields";
import type { FunctionParameterDef } from "@/modules/execution-factory/types/function-input";
import type { FunctionAiApplyResult } from "@/modules/execution-factory/utils/function-ai-content";
import { applyFunctionAiMetadata } from "@/modules/execution-factory/utils/function-ai-metadata";
import { useFunctionCodeAccess } from "@/modules/execution-factory/utils/use-function-code-access";
import {
  bindKnowledgeNetworkFunction,
  createKnowledgeNetworkFunction,
} from "@/modules/knowledge-network/services/function-creation.service";

type FunctionCreateDrawerProps = {
  networkId: string;
  networkName: string;
  onClose: () => void;
  /** Called after the function is bound, so the capability list can reload. */
  onCreated: () => void | Promise<void>;
  open: boolean;
};

type FunctionCreateValues = {
  name: string;
  description?: string;
  useRule?: string;
  functionCode?: string;
  functionInputs?: FunctionParameterDef[];
  functionOutputs?: FunctionParameterDef[];
};

type BindFailure = {
  boxId: string;
  toolId: string;
  toolName: string;
  message?: string;
};

/**
 * Creates a function in the network's internal execution-factory toolbox and binds it. A binding
 * failure keeps the tool but leaves the drawer open so the user can retry without creating twice.
 */
export function FunctionCreateDrawer({
  networkId,
  networkName,
  onClose,
  onCreated,
  open,
}: FunctionCreateDrawerProps) {
  const { t } = useTranslation();
  // The AI generator is generic; tell it which network this function is created for so the
  // generated code can default kn_id to this network while still allowing callers to override it.
  const aiGenerateContext = t("knowledgeNetwork.capabilityFunctionAiKnContext", {
    id: networkId,
    name: networkName || networkId,
  });
  const { message } = useAppServices();
  const [form] = Form.useForm<FunctionCreateValues>();
  const { canGenerate, canExecuteAdhoc } = useFunctionCodeAccess();
  const code = Form.useWatch("functionCode", form);
  const [aiGenerateOpen, setAiGenerateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bindFailure, setBindFailure] = useState<BindFailure | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    form.resetFields();
    form.setFieldsValue({ functionInputs: [], functionOutputs: [] });
    setAiGenerateOpen(false);
    setBindFailure(null);
    setBusy(false);
  }, [form, open]);

  const handleAiApply = (result: FunctionAiApplyResult) => {
    if (result.type === "code") {
      form.setFieldValue("functionCode", result.code);
      return;
    }

    if (
      applyFunctionAiMetadata(form, result, {
        description: ["description"],
        inputs: ["functionInputs"],
        name: ["name"],
        outputs: ["functionOutputs"],
        useRule: ["useRule"],
      }) > 0
    ) {
      void message.success(t("executionFactory.functionAiParamsApplied"));
    }
  };

  const finish = async () => {
    await onCreated();
    onClose();
  };

  const handleCreate = async () => {
    const values = await form.validateFields();
    setBusy(true);

    try {
      const result = await createKnowledgeNetworkFunction(networkId, {
        code: values.functionCode,
        description: values.description,
        inputs: values.functionInputs,
        name: values.name,
        outputs: values.functionOutputs,
        useRule: values.useRule,
      });

      if (result.status === "bound") {
        void message.success(t("knowledgeNetwork.capabilityFunctionCreateSuccess"));
        await finish();
        return;
      }

      setBindFailure({
        boxId: result.boxId,
        message: result.message,
        toolId: result.toolId,
        toolName: values.name,
      });
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleRetryBind = async () => {
    if (!bindFailure) {
      return;
    }

    setBusy(true);
    try {
      const result = await bindKnowledgeNetworkFunction(
        networkId,
        bindFailure.boxId,
        bindFailure.toolId,
      );

      if (result.status === "bound") {
        void message.success(t("knowledgeNetwork.capabilityFunctionBindRetrySuccess"));
        await finish();
        return;
      }

      setBindFailure((current) => (current ? { ...current, message: result.message } : current));
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      closable={!busy}
      destroyOnHidden
      footer={
        <Flex gap={8} justify="flex-end">
          {canGenerate && !bindFailure ? (
            <AppButton
              disabled={busy}
              icon={<ThunderboltOutlined aria-hidden="true" />}
              onClick={() => setAiGenerateOpen(true)}
            >
              {t("executionFactory.functionAiGenerate")}
            </AppButton>
          ) : null}
          <AppButton disabled={busy} onClick={onClose}>
            {t(bindFailure ? "common.close" : "common.cancel")}
          </AppButton>
          <AppButton
            loading={busy}
            onClick={() => void (bindFailure ? handleRetryBind() : handleCreate())}
            type="primary"
          >
            {t(
              bindFailure
                ? "knowledgeNetwork.capabilityFunctionRetryBind"
                : "knowledgeNetwork.capabilityFunctionCreateSubmit",
            )}
          </AppButton>
        </Flex>
      }
      maskClosable={!busy}
      onClose={busy ? undefined : onClose}
      open={open}
      title={t("knowledgeNetwork.capabilityFunctionCreateTitle")}
      width={840}
    >
      {bindFailure ? (
        <>
          <Alert
            description={t("knowledgeNetwork.capabilityFunctionBindFailedContent", {
              message: bindFailure.message ?? t("common.requestFailed"),
              name: bindFailure.toolName,
            })}
            message={t("knowledgeNetwork.capabilityFunctionBindFailedTitle")}
            showIcon
            type="warning"
          />
          <p style={{ color: "var(--color-text-tertiary)", marginTop: 16 }}>
            {t("knowledgeNetwork.capabilityFunctionBindFailedCloseHint")}
          </p>
        </>
      ) : (
        <>
          <Form form={form} layout="vertical">
            <Form.Item
              label={t("executionFactory.toolName")}
              name="name"
              rules={[{ required: true, message: t("common.required") }]}
            >
              <Input />
            </Form.Item>
            <Form.Item label={t("common.description")} name="description">
              <Input.TextArea rows={3} />
            </Form.Item>
            <Form.Item label={t("executionFactory.useRule")} name="useRule">
              <Input.TextArea rows={2} />
            </Form.Item>
            <FunctionDefinitionFields
              sandboxNetworkId={networkId}
              aiGenerateContext={aiGenerateContext}
              autoFillMetadata
              showAiGenerate={false}
            />
          </Form>
          <NetworkFunctionAiModal
            networkId={networkId}
            sandbox={canExecuteAdhoc ? { networkId } : undefined}
            aiGenerateContext={aiGenerateContext}
            autoFillMetadata
            initialCode={code}
            onApply={handleAiApply}
            onClose={() => setAiGenerateOpen(false)}
            open={canGenerate && aiGenerateOpen}
          />
        </>
      )}
    </Drawer>
  );
}
