/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Collapse, Form, Input, Modal, Select, Spin } from "antd";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import {
  CodeEditor,
  type CodeEditorLanguage,
} from "@/modules/execution-factory/components/CodeEditor";
import {
  generateFunction,
  generateFunctionStream,
} from "@/modules/execution-factory/services/function.service";
import type { FunctionAiGenerateType } from "@/modules/execution-factory/types/function";
import {
  parseFunctionAiContent,
  type FunctionAiApplyResult,
} from "@/modules/execution-factory/utils/function-ai-content";

type Metadata = Extract<FunctionAiApplyResult, { type: "metadata" }>;

type FunctionAiGenerateModalProps = {
  generationControls?: (busy: boolean) => ReactNode;
  generationBlocked?: boolean;
  reviewMetadata?: (metadata: Metadata | null) => { error?: string; preview?: ReactNode };
  /** Host-owned localized context prepended to the generation query; omitted by the factory's own entries. */
  aiGenerateContext?: string;
  /** After applying generated code, infer metadata and fill blank sibling fields. */
  autoFillMetadata?: boolean;
  initialCode?: string;
  mode?: "generate" | "edit";
  onApply?: (result: FunctionAiApplyResult) => void;
  onClose: () => void;
  open: boolean;
};

type GenerateFormValues = {
  code?: string;
  query?: string;
  type: FunctionAiGenerateType;
};

type GenerateOutcome = {
  content: unknown;
  generateType: FunctionAiGenerateType;
};

export function FunctionAiGenerateModal({
  aiGenerateContext,
  generationControls,
  generationBlocked,
  reviewMetadata,
  autoFillMetadata,
  initialCode,
  mode = "generate",
  onApply,
  onClose,
  open,
}: FunctionAiGenerateModalProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [form] = Form.useForm<GenerateFormValues>();
  const [applying, setApplying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inferred, setInferred] = useState<Metadata | null>(null);
  const [outcome, setOutcome] = useState<GenerateOutcome | null>(null);
  const [streamContent, setStreamContent] = useState("");
  const [reasoning, setReasoning] = useState("");
  const [reasoningOpen, setReasoningOpen] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const contentStartedRef = useRef(false);
  const reasoningBoxRef = useRef<HTMLDivElement | null>(null);
  /** Whether the view is still pinned to the bottom. Stop following after users scroll up to read earlier content. */
  const reasoningStickRef = useRef(true);
  const generateType = Form.useWatch("type", form) as FunctionAiGenerateType | undefined;
  const editing = mode === "edit";
  const editingCode = editing && generateType === "python_function_generator";
  const missingCode = editingCode && !initialCode?.trim();
  const modalKey = editing
    ? "executionFactory.functionAiEdit"
    : "executionFactory.functionAiGenerate";
  const actionKey = editingCode
    ? "executionFactory.functionAiEdit"
    : "executionFactory.functionAiGenerate";

  const applyResult = useMemo(
    () => (outcome ? parseFunctionAiContent(outcome.generateType, outcome.content) : null),
    [outcome],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  const review = applyResult?.type === "code" && reviewMetadata ? reviewMetadata(inferred) : null;
  useEffect(() => {
    setOutcome(null);
    setInferred(null);
    setError(null);
  }, [aiGenerateContext]);

  // Show streaming code while generating and the final result afterward; metadata is JSON and functions are Python.
  const resultLanguage: CodeEditorLanguage =
    outcome && outcome.generateType === "metadata_param_generator" ? "json" : "python";

  const resultText = useMemo(() => {
    if (submitting) {
      return streamContent;
    }
    if (!outcome) {
      return "";
    }
    if (typeof outcome.content !== "string") {
      return JSON.stringify(outcome.content, null, 2);
    }
    if (resultLanguage !== "json") {
      return outcome.content;
    }

    // Metadata results are sometimes JSON wrapped in a string and are easier to read after parsing.
    try {
      return JSON.stringify(JSON.parse(outcome.content), null, 2);
    } catch {
      return outcome.content;
    }
  }, [outcome, resultLanguage, streamContent, submitting]);

  // Reasoning content is appended as a stream; without following it, the container stays at the top and looks stuck.
  useEffect(() => {
    const node = reasoningBoxRef.current;
    if (!node || !reasoningStickRef.current) {
      return;
    }

    node.scrollTop = node.scrollHeight;
  }, [reasoning, reasoningOpen]);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      form.resetFields();
      setApplying(false);
      setError(null);
      setOutcome(null);
      setStreamContent("");
      setReasoning("");
      // The next opening has new reasoning content, so reset the follow state too.
      reasoningStickRef.current = true;
      return;
    }

    form.setFieldsValue({
      code: initialCode,
      type: "python_function_generator",
    });
  }, [form, initialCode, open]);

  const handleGenerate = async () => {
    setSubmitting(true);
    setInferred(null);
    setError(null);
    setOutcome(null);
    setStreamContent("");
    setReasoning("");
    setReasoningOpen(true);
    contentStartedRef.current = false;
    // The same modal can generate another round. If the user scrolled up previously, stick remains
    // false and the next round never follows unless reset. setReasoning("") unmounts and rebuilds
    // the container, so onScroll does not fire and cannot recover it.
    reasoningStickRef.current = true;

    try {
      const values = await form.validateFields();
      const input = {
        aiGenerateContext,
        code: values.type === "metadata_param_generator" ? values.code : undefined,
        editCode: editingCode ? initialCode : undefined,
        query: values.query,
        type: values.type,
      };

      let generateResult;
      if (values.type === "python_function_generator") {
        const controller = new AbortController();
        abortRef.current = controller;
        generateResult = await generateFunctionStream(
          input,
          {
            onContentDelta: (delta) => {
              // Collapse reasoning once code starts to give code the space; users can still expand it manually.
              if (!contentStartedRef.current) {
                contentStartedRef.current = true;
                setReasoningOpen(false);
              }
              setStreamContent((prev) => prev + delta);
            },
            onReasoningDelta: (delta) => {
              setReasoning((prev) => prev + delta);
            },
          },
          controller.signal,
        );
        if (reviewMetadata) {
          const code = parseFunctionAiContent(
            values.type,
            generateResult.content ?? generateResult,
          );
          if (code?.type === "code") {
            setReasoningOpen(false);
            const result = await generateFunction({
              code: code.code,
              type: "metadata_param_generator",
            });
            controller.signal.throwIfAborted();
            const metadata = parseFunctionAiContent(
              "metadata_param_generator",
              result.content ?? result,
            );
            if (metadata?.type === "metadata") setInferred(metadata);
          }
        }
      } else {
        generateResult = await generateFunction(input);
      }

      setOutcome({
        content: generateResult.content ?? generateResult,
        generateType: values.type,
      });
    } catch (caughtError) {
      if (caughtError instanceof DOMException && caughtError.name === "AbortError") {
        return;
      }
      setError(extractRequestErrorMessage(caughtError));
    } finally {
      abortRef.current = null;
      setSubmitting(false);
      setStreamContent("");
    }
  };

  const handleApply = async () => {
    if (!applyResult || applying) {
      return;
    }

    if (review) {
      if (review.error || !inferred) return;
      onApply?.(applyResult);
      onApply?.({ ...inferred, fillMode: "reviewed-parameters" });
      onClose();
      return;
    }
    if (applyResult.type !== "code" || !autoFillMetadata) {
      onApply?.(applyResult);
      onClose();
      return;
    }

    setApplying(true);
    // Apply the code first so a metadata failure still leaves the generated function usable.
    onApply?.(applyResult);
    try {
      const generated = await generateFunction({
        code: applyResult.code,
        type: "metadata_param_generator",
      });
      const metadata = parseFunctionAiContent(
        "metadata_param_generator",
        generated.content ?? generated,
      );

      if (metadata?.type === "metadata") {
        onApply?.({ ...metadata, fillMode: "empty-only" });
      }
    } catch {
      void message.warning(t("executionFactory.functionAiMetadataAutofillFailed"));
    } finally {
      setApplying(false);
      onClose();
    }
  };

  return (
    <Modal
      destroyOnHidden
      footer={null}
      onCancel={applying ? undefined : onClose}
      open={open}
      title={t(`${modalKey}Title`)}
      width={760}
    >
      <Form form={form} layout="vertical">
        <Form.Item label={t(`${modalKey}Type`)} name="type">
          <Select
            disabled={submitting || applying}
            onChange={() => {
              setOutcome(null);
              setReasoning("");
              setError(null);
            }}
            options={(
              ["python_function_generator", "metadata_param_generator"] as FunctionAiGenerateType[]
            ).map((type) => ({
              label:
                editing && type === "python_function_generator"
                  ? t("executionFactory.functionAiEditCode")
                  : t(`executionFactory.functionAiGenerateTypes.${type}`),
              value: type,
            }))}
          />
        </Form.Item>
        {generateType === "python_function_generator" &&
          generationControls?.(submitting || applying)}
        {generateType === "python_function_generator" ? (
          <Form.Item
            label={t(`${modalKey}Query`)}
            name="query"
            rules={[{ required: true, whitespace: true, message: t("common.required") }]}
          >
            <Input.TextArea placeholder={t(`${modalKey}QueryPlaceholder`)} rows={4} />
          </Form.Item>
        ) : (
          <Form.Item
            label={t("executionFactory.functionCode")}
            name="code"
            rules={[{ required: true, message: t("common.required") }]}
          >
            <CodeEditor height={220} language="python" />
          </Form.Item>
        )}
      </Form>
      {missingCode ? (
        <Alert
          message={t("executionFactory.functionAiEditMissingCode")}
          showIcon
          style={{ marginBottom: 16 }}
          type="warning"
        />
      ) : null}
      {submitting && !streamContent ? (
        <div style={{ alignItems: "center", display: "flex", gap: 8, marginBottom: 12 }}>
          <Spin size="small" />
          <span style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
            {t("executionFactory.functionAiGenerateThinking")}
          </span>
        </div>
      ) : null}
      {reasoning ? (
        <Collapse
          activeKey={reasoningOpen ? ["reasoning"] : []}
          items={[
            {
              children: (
                <div
                  onScroll={(event) => {
                    const node = event.currentTarget;
                    // Treat within 8px of the bottom as pinned. Streaming changes height continuously,
                    // so the tolerance prevents a small jump from looking like an intentional scroll upward.
                    reasoningStickRef.current =
                      node.scrollHeight - node.scrollTop - node.clientHeight <= 8;
                  }}
                  ref={reasoningBoxRef}
                  style={{
                    color: "var(--color-text-secondary)",
                    fontSize: 12,
                    lineHeight: 1.7,
                    maxHeight: 180,
                    overflow: "auto",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {reasoning}
                </div>
              ),
              key: "reasoning",
              label: t("executionFactory.functionAiGenerateReasoning"),
            },
          ]}
          onChange={(keys) => {
            setReasoningOpen(keys.length > 0);
          }}
          size="small"
          style={{ marginBottom: 12 }}
        />
      ) : null}
      {error ? <Alert message={error} showIcon style={{ marginBottom: 16 }} type="error" /> : null}
      {streamContent || outcome ? (
        <div style={{ marginBottom: 16 }}>
          <div style={{ color: "var(--color-text-secondary)", fontSize: 13, marginBottom: 6 }}>
            {submitting ? t(`${actionKey}Streaming`) : t(`${actionKey}ResultTitle`)}
          </div>
          <CodeEditor
            followTail={submitting}
            height={300}
            language={resultLanguage}
            readOnly
            value={resultText}
          />
        </div>
      ) : null}
      {review?.preview}
      {review?.error && (
        <Alert type="error" showIcon message={review.error} style={{ marginBottom: 16 }} />
      )}
      {outcome && !applyResult ? (
        <Alert
          message={t("executionFactory.functionAiGenerateUnusable")}
          showIcon
          style={{ marginBottom: 16 }}
          type="warning"
        />
      ) : null}
      {applying ? (
        <div style={{ alignItems: "center", display: "flex", gap: 8, marginBottom: 12 }}>
          <Spin size="small" />
          <span style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
            {t("executionFactory.functionAiMetadataAutofilling")}
          </span>
        </div>
      ) : null}
      <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
        <AppButton disabled={applying} onClick={onClose}>
          {t("common.cancel")}
        </AppButton>
        <AppButton
          disabled={
            applying ||
            missingCode ||
            (generateType === "python_function_generator" && generationBlocked)
          }
          loading={submitting}
          onClick={() => {
            void handleGenerate();
          }}
          type="primary"
        >
          {t(actionKey)}
        </AppButton>
        {applyResult ? (
          <AppButton
            disabled={Boolean(review?.error)}
            loading={applying}
            onClick={() => {
              void handleApply();
            }}
            type="primary"
          >
            {t("executionFactory.functionAiGenerateApply")}
          </AppButton>
        ) : null}
      </div>
    </Modal>
  );
}
