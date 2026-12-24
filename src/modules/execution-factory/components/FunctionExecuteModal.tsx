/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Form, Input, Modal } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { FunctionAiGenerateModal } from "@/modules/execution-factory/components/FunctionAiGenerateModal";
import {
  executeFunction,
  executeFunctionInSandbox,
} from "@/modules/execution-factory/services/function.service";
import type { FunctionExecuteResult } from "@/modules/execution-factory/types/function";

type FunctionExecuteModalProps = {
  /** AI generation is authorized separately from running code. */
  canGenerate: boolean;
  initialCode?: string;
  sandboxInput?: string;
  onClose: () => void;
  open: boolean;
};

type ExecuteFormValues = {
  code: string;
  eventPayload?: string;
};

export function FunctionExecuteModal({
  canGenerate,
  initialCode,
  sandboxInput,
  onClose,
  open,
}: FunctionExecuteModalProps) {
  const { t } = useTranslation();
  const sandbox = sandboxInput !== undefined;
  const [form] = Form.useForm<ExecuteFormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FunctionExecuteResult | null>(null);
  const [aiGenerateOpen, setAiGenerateOpen] = useState(false);
  const codeValue = Form.useWatch<ExecuteFormValues["code"]>("code", form);

  useEffect(() => {
    if (!open) {
      form.resetFields();
      setError(null);
      setResult(null);
      return;
    }

    form.setFieldsValue({
      code: initialCode ?? "def handler(event):\n    return event",
      eventPayload: sandboxInput ?? "{}",
    });
  }, [form, initialCode, open, sandboxInput]);

  const handleExecute = async () => {
    setSubmitting(true);
    setError(null);
    setResult(null);

    try {
      const values = await form.validateFields();
      let event: Record<string, unknown> | undefined;

      if (values.eventPayload?.trim()) {
        event = JSON.parse(values.eventPayload) as Record<string, unknown>;
      }

      if (sandbox && (!event || typeof event !== "object" || Array.isArray(event))) {
        setError(t("knowledgeNetwork.functionRunInvalid"));
        return;
      }
      const run = sandbox ? executeFunctionInSandbox : executeFunction;
      setResult(
        await run({
          code: values.code,
          event,
        }),
      );
    } catch (caughtError) {
      setError(extractRequestErrorMessage(caughtError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      confirmLoading={submitting}
      destroyOnHidden
      okText={t(sandbox ? "knowledgeNetwork.functionRunStart" : "executionFactory.runFunction")}
      onCancel={onClose}
      onOk={() => {
        void handleExecute();
      }}
      open={open}
      title={t(
        sandbox ? "knowledgeNetwork.functionDraftSandbox" : "executionFactory.functionExecuteTitle",
      )}
      width={760}
    >
      {sandbox && (
        <Alert type="info" showIcon message={t("knowledgeNetwork.functionDraftWarning")} />
      )}
      <Form
        form={form}
        layout="vertical"
        onValuesChange={() => {
          setResult(null);
          setError(null);
        }}
      >
        <Form.Item label={t("executionFactory.functionCode")} name="code">
          <Input.TextArea rows={8} />
        </Form.Item>
        {canGenerate ? (
          <AppButton onClick={() => setAiGenerateOpen(true)} style={{ marginBottom: 16 }}>
            {t("executionFactory.functionAiGenerate")}
          </AppButton>
        ) : null}
        <Form.Item label={t("executionFactory.debugRequestBody")} name="eventPayload">
          <Input.TextArea placeholder="{}" rows={4} />
        </Form.Item>
      </Form>
      {error ? <Alert message={error} showIcon style={{ marginBottom: 16 }} type="error" /> : null}
      {result ? (
        <Alert
          description={
            <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>
              {JSON.stringify(result, null, 2)}
            </pre>
          }
          message={t("executionFactory.debugResultTitle")}
          showIcon
          type={result.error || result.exitCode ? "error" : "success"}
        />
      ) : null}
      <FunctionAiGenerateModal
        initialCode={codeValue}
        onApply={(result) => {
          // This modal only edits code; inferred metadata has no field to land in here.
          if (result.type === "code") {
            form.setFieldValue("code", result.code);
          }
        }}
        onClose={() => setAiGenerateOpen(false)}
        open={canGenerate && aiGenerateOpen}
      />
    </Modal>
  );
}
