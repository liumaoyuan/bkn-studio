/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Drawer, Form, Input } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { FunctionAiGenerateModal } from "@/modules/execution-factory/components/FunctionAiGenerateModal";
import { FunctionDefinitionFields } from "@/modules/execution-factory/components/FunctionDefinitionFields";
import type { FunctionParameterDef } from "@/modules/execution-factory/types/function-input";
import type { FunctionAiApplyResult } from "@/modules/execution-factory/utils/function-ai-content";
import { applyFunctionAiMetadata } from "@/modules/execution-factory/utils/function-ai-metadata";
import { useFunctionCodeAccess } from "@/modules/execution-factory/utils/use-function-code-access";
import {
  createKnowledgeNetworkFunction,
  mountKnowledgeNetworkFunction,
} from "@/modules/knowledge-network/services/function-creation.service";

type FunctionCreateDrawerProps = {
  networkId: string;
  networkName: string;
  onClose: () => void;
  /** Called after the function is mounted, so the capability list can reload. */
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

type MountFailure = {
  boxId: string;
  toolId: string;
  toolName: string;
  message?: string;
};

/**
 * Creates a function in the network's internal execution-factory toolbox and mounts it. A mount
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
  const { canGenerate } = useFunctionCodeAccess();
  const code = Form.useWatch("functionCode", form);
  const [aiGenerateOpen, setAiGenerateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mountFailure, setMountFailure] = useState<MountFailure | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    form.resetFields();
    form.setFieldsValue({ functionInputs: [], functionOutputs: [] });
    setAiGenerateOpen(false);
    setMountFailure(null);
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

      if (result.status === "mounted") {
        void message.success(t("knowledgeNetwork.capabilityFunctionCreateSuccess"));
        await finish();
        return;
      }

      setMountFailure({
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

  const handleRetryMount = async () => {
    if (!mountFailure) {
      return;
    }

    setBusy(true);
    try {
      const result = await mountKnowledgeNetworkFunction(
        networkId,
        mountFailure.boxId,
        mountFailure.toolId,
      );

      if (result.status === "mounted") {
        void message.success(t("knowledgeNetwork.capabilityFunctionMountRetrySuccess"));
        await finish();
        return;
      }

      setMountFailure((current) => (current ? { ...current, message: result.message } : current));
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
      extra={
        mountFailure ? (
          <div style={{ display: "flex", gap: 12 }}>
            <AppButton disabled={busy} onClick={onClose}>
              {t("common.close")}
            </AppButton>
            <AppButton
              loading={busy}
              onClick={() => {
                void handleRetryMount();
              }}
              type="primary"
            >
              {t("knowledgeNetwork.capabilityFunctionRetryMount")}
            </AppButton>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 12 }}>
            <AppButton disabled={busy} onClick={onClose}>
              {t("common.cancel")}
            </AppButton>
            <AppButton
              loading={busy}
              onClick={() => {
                void handleCreate();
              }}
              type="primary"
            >
              {t("knowledgeNetwork.capabilityFunctionCreateSubmit")}
            </AppButton>
            {canGenerate ? (
              <AppButton onClick={() => setAiGenerateOpen(true)}>
                {t("executionFactory.functionAiGenerate")}
              </AppButton>
            ) : null}
          </div>
        )
      }
      maskClosable={!busy}
      onClose={busy ? undefined : onClose}
      open={open}
      title={t("knowledgeNetwork.capabilityFunctionCreateTitle")}
      width={840}
    >
      {mountFailure ? (
        <>
          <Alert
            description={t("knowledgeNetwork.capabilityFunctionMountFailedContent", {
              message: mountFailure.message ?? t("common.requestFailed"),
              name: mountFailure.toolName,
            })}
            message={t("knowledgeNetwork.capabilityFunctionMountFailedTitle")}
            showIcon
            type="warning"
          />
          <p style={{ color: "var(--color-text-tertiary)", marginTop: 16 }}>
            {t("knowledgeNetwork.capabilityFunctionMountFailedCloseHint")}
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
              aiGenerateContext={aiGenerateContext}
              autoFillMetadata
              showAiGenerate={false}
            />
          </Form>
          <FunctionAiGenerateModal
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
