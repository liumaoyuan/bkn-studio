/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ThunderboltOutlined } from "@ant-design/icons";
import { Alert, Drawer, Flex, Form, Input, Spin } from "antd";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { PermissionGate } from "@/framework/permission/PermissionGate";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { NetworkFunctionAiModal } from "./NetworkFunctionAiModal";
import { FunctionDefinitionFields } from "@/modules/execution-factory/components/FunctionDefinitionFields";
import { getToolDetail, updateTool } from "@/modules/execution-factory/services/tool.service";
import type { FunctionParameterDef } from "@/modules/execution-factory/types/function-input";
import type { ToolDetail } from "@/modules/execution-factory/types/tool";
import type { FunctionAiApplyResult } from "@/modules/execution-factory/utils/function-ai-content";
import { applyFunctionAiMetadata } from "@/modules/execution-factory/utils/function-ai-metadata";
import { useFunctionCodeAccess } from "@/modules/execution-factory/utils/use-function-code-access";

type FunctionEditDrawerProps = {
  boxId: string;
  networkId: string;
  networkName: string;
  onClose: () => void;
  /** Called after a successful save so the capability list can reload. */
  onSaved: () => void | Promise<void>;
  open: boolean;
  toolId: string;
};

type FunctionEditValues = {
  name: string;
  description?: string;
  useRule?: string;
  functionCode?: string;
  functionInputs?: FunctionParameterDef[];
  functionOutputs?: FunctionParameterDef[];
};

/**
 * Edits a bound function in place, mirroring the create drawer so users never leave the
 * knowledge network to change a function. The toolbox itself stays untouched.
 */
export function FunctionEditDrawer({
  boxId,
  networkId,
  networkName,
  onClose,
  onSaved,
  open,
  toolId,
}: FunctionEditDrawerProps) {
  const { t } = useTranslation();
  const aiGenerateContext = t("knowledgeNetwork.capabilityFunctionAiKnContext", {
    id: networkId,
    name: networkName || networkId,
  });
  const { message } = useAppServices();
  const [form] = Form.useForm<FunctionEditValues>();
  const { canGenerate, canExecuteAdhoc } = useFunctionCodeAccess();
  const code = Form.useWatch("functionCode", form);
  const [detail, setDetail] = useState<ToolDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiEditOpen, setAiEditOpen] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;
    setDetail(null);
    setLoadError(null);
    setLoading(true);

    void getToolDetail(boxId, toolId, { skipErrorToast: true })
      .then((record) => {
        if (!cancelled) {
          setDetail(record);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(extractRequestErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [boxId, open, reloadToken, toolId]);

  const initialValues = useMemo<FunctionEditValues | undefined>(() => {
    if (!detail) {
      return undefined;
    }

    return {
      description: detail.description ?? "",
      functionCode: detail.functionInput?.code ?? "",
      functionInputs: detail.functionInput?.inputs ?? [],
      functionOutputs: detail.functionInput?.outputs ?? [],
      name: detail.name,
      useRule: detail.useRule ?? "",
    };
  }, [detail]);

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

  const handleSave = async () => {
    if (!detail) {
      return;
    }

    let values: FunctionEditValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    setSaving(true);
    try {
      await updateTool(boxId, toolId, {
        description: values.description,
        functionInput: {
          code: values.functionCode,
          dependencies: detail.functionInput?.dependencies,
          description: values.description,
          inputs: values.functionInputs,
          name: values.name,
          outputs: values.functionOutputs,
          script_type: detail.functionInput?.script_type ?? "python",
        },
        metadataType: "function",
        name: values.name,
        useRule: values.useRule,
      });
      void message.success(t("knowledgeNetwork.capabilityFunctionEditSuccess"));
      await onSaved();
      onClose();
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      closable={!saving}
      destroyOnHidden
      footer={
        <Flex gap={8} justify="flex-end">
          {canGenerate ? (
            <AppButton
              disabled={!detail || loading || saving}
              icon={<ThunderboltOutlined aria-hidden="true" />}
              onClick={() => setAiEditOpen(true)}
            >
              {t("executionFactory.functionAiEdit")}
            </AppButton>
          ) : null}
          <AppButton disabled={saving} onClick={onClose}>
            {t("common.cancel")}
          </AppButton>
          <PermissionGate permissions="execution-factory:function:edit">
            <AppButton
              disabled={!detail || loading}
              loading={saving}
              onClick={() => {
                void handleSave();
              }}
              type="primary"
            >
              {t("common.save")}
            </AppButton>
          </PermissionGate>
        </Flex>
      }
      maskClosable={!saving}
      onClose={saving ? undefined : onClose}
      open={open}
      title={t("knowledgeNetwork.capabilityFunctionEditTitle")}
      width={840}
    >
      {loading ? (
        <div style={{ display: "grid", placeItems: "center", padding: 80 }}>
          <Spin size="large" />
        </div>
      ) : loadError ? (
        <Alert
          action={
            <AppButton onClick={() => setReloadToken((current) => current + 1)} size="small">
              {t("common.retry")}
            </AppButton>
          }
          description={loadError}
          message={t("knowledgeNetwork.capabilityFunctionEditLoadFailed")}
          showIcon
          type="warning"
        />
      ) : detail && initialValues ? (
        <>
          <Form
            form={form}
            initialValues={initialValues}
            key={`${boxId}:${toolId}`}
            layout="vertical"
          >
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
            sandbox={canExecuteAdhoc
              ? { networkId, dependencies: detail?.functionInput?.dependencies }
              : undefined}
            aiGenerateContext={aiGenerateContext}
            autoFillMetadata
            initialCode={code}
            mode="edit"
            onApply={handleAiApply}
            onClose={() => setAiEditOpen(false)}
            open={canGenerate && aiEditOpen}
          />
        </>
      ) : null}
    </Drawer>
  );
}
