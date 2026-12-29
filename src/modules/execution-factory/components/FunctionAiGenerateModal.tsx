/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Checkbox, Collapse, Form, Input, Modal, Select, Spin } from "antd";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import {
  CodeEditor,
  type CodeEditorLanguage,
} from "@/modules/execution-factory/components/CodeEditor";
import { FunctionAiSandbox, type DraftSandboxOptions } from "./FunctionAiSandbox";
import {
  generateFunctionDraft,
  MAX_FUNCTION_REPAIRS,
} from "../services/function-ai-draft.service";
import type { FunctionAiGenerateType } from "@/modules/execution-factory/types/function";
import type { FunctionAiApplyResult } from "../utils/function-ai-content";

type Metadata = Extract<FunctionAiApplyResult, { type: "metadata" }>;

type FunctionAiGenerateModalProps = {
  sandbox?: DraftSandboxOptions;
  onRequestChange?: (query: string) => void;
  generationControls?: (busy: boolean) => ReactNode;
  generationBlocked?: boolean;
  reviewMetadata?: (metadata: Metadata | null) => { error?: string; preview?: ReactNode };
  /** Host-owned localized context prepended to the generation query; omitted by the factory's own entries. */
  aiGenerateContext?: string;
  /** Infer metadata before preview and fill blank sibling fields on Apply. */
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
  result: FunctionAiApplyResult;
  metadata?: Metadata;
  metadataUnavailable?: boolean;
  repairs: number;
  runtimeRepair: boolean;
};

export function FunctionAiGenerateModal({
  sandbox,
  onRequestChange,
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
  const [form] = Form.useForm<GenerateFormValues>();
  const [testing, setTesting] = useState(false);
  const [testInput, setTestInput] = useState<string>();
  const [replaceParameters, setReplaceParameters] = useState(false);
  const [progress, setProgress] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<GenerateOutcome | null>(null);
  const applyResult = outcome?.result;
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

  const review =
    applyResult?.type === "code" && reviewMetadata ? reviewMetadata(outcome?.metadata ?? null) : null;
  const busy = testing || submitting;

  useEffect(() => {
    setOutcome(null);
    setError(null);
    setTesting(false);
    setTestInput(undefined);
    setSubmitting(false);
    setProgress("");
    setStreamContent("");
    setReasoning("");
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [aiGenerateContext, initialCode, open]);

  const resultLanguage: CodeEditorLanguage = applyResult?.type === "metadata" ? "json" : "python";
  const resultText = submitting
    ? streamContent
    : applyResult?.type === "code"
      ? applyResult.code
      : JSON.stringify(applyResult, null, 2);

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
      // The next opening has new reasoning content, so reset the follow state too.
      reasoningStickRef.current = true;
      return;
    }

    form.setFieldsValue({
      code: initialCode,
      type: "python_function_generator",
    });
  }, [form, initialCode, open]);

  const handleGenerate = async (runtimeIssue?: string) => {
    if (abortRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    setSubmitting(true);
    if (!runtimeIssue) setTestInput(undefined);
    setReplaceParameters(false);
    setError(null);
    setOutcome(null);
    setStreamContent("");
    setReasoning("");
    setReasoningOpen(!runtimeIssue);
    contentStartedRef.current = false;
    reasoningStickRef.current = true;

    try {
      const values = await form.validateFields();
      signal.throwIfAborted();
      const manual = values.type === "metadata_param_generator";
      const draft = await generateFunctionDraft({
        input: {
          aiGenerateContext,
          code: manual ? values.code : undefined,
          editCode: editingCode ? initialCode : undefined,
          query: values.query,
          type: values.type,
        },
        runtimeFailure: runtimeIssue && applyResult?.type === "code"
          ? { issue: runtimeIssue, previous: applyResult.code }
          : undefined,
        inferMetadata: Boolean(reviewMetadata || autoFillMetadata),
        review: reviewMetadata ? (metadata) => reviewMetadata(metadata).error : undefined,
        signal,
        onProgress: (attempt, stage) => {
          if (signal.aborted) return;
          if (stage === "code") {
            setStreamContent("");
            setReasoning("");
          }
          setProgress(
            attempt
              ? t("executionFactory.functionAiRepairing", { attempt, max: MAX_FUNCTION_REPAIRS })
              : t(stage === "metadata"
                  ? "executionFactory.functionAiMetadataAutofilling"
                  : "executionFactory.functionAiGenerateThinking"),
          );
        },
        stream: {
          onContentDelta: (delta) => {
            if (signal.aborted) return;
            if (!contentStartedRef.current) {
              contentStartedRef.current = true;
              setReasoningOpen(false);
            }
            setStreamContent((prev) => prev + delta);
          },
          onReasoningDelta: (delta) => {
            if (!signal.aborted) setReasoning((prev) => prev + delta);
          },
        },
      });
      signal.throwIfAborted();
      if ("problem" in draft) {
        const notices = {
          code: "executionFactory.functionAiClarify",
          metadata: "executionFactory.functionAiCheckParams",
          mapping: "knowledgeNetwork.functionAiInvalidLogic",
          source: "executionFactory.functionAiCheckSource",
        };
        setReasoning("");
        setError(t(notices[draft.problem]));
        return;
      }
      setOutcome({
        result: manual && draft.metadata ? draft.metadata : { type: "code", code: draft.code },
        metadata: draft.metadata,
        repairs: draft.repairs,
        metadataUnavailable: draft.metadataUnavailable,
        runtimeRepair: Boolean(runtimeIssue),
      });
    } catch (error) {
      if (!signal.aborted && !(error && typeof error === "object" && "errorFields" in error)) {
        setReasoning("");
        setError(t("executionFactory.functionAiUnavailable"));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSubmitting(false);
        setStreamContent("");
        setProgress("");
      }
    }
  };

  const handleApply = () => {
    if (!applyResult || busy || review?.error) return;
    onApply?.(applyResult);
    if (applyResult.type === "code" && outcome?.metadata) {
      const metadata = outcome.metadata;
      onApply?.(
        reviewMetadata || replaceParameters
          ? {
              ...metadata,
              inputs: metadata.inputs ?? [],
              outputs: metadata.outputs ?? [],
              fillMode: "reviewed-parameters",
            }
          : { ...metadata, fillMode: "empty-only" },
      );
    }
    onClose();
  };

  return (
    <Modal
      destroyOnHidden
      footer={null}
      onCancel={onClose}
      open={open}
      title={t(`${modalKey}Title`)}
      width={760}
    >
      <Form
        form={form}
        layout="vertical"
        onValuesChange={(changed: Partial<GenerateFormValues>) => {
          setOutcome(null);
          setReasoning("");
          setError(null);
          if ("query" in changed) onRequestChange?.(changed.query ?? "");
        }}
      >
        <Form.Item label={t(`${modalKey}Type`)} name="type">
          <Select
            disabled={busy}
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
          generationControls?.(busy)}
        {generateType === "python_function_generator" ? (
          <Form.Item
            label={t(`${modalKey}Query`)}
            name="query"
            rules={[{ required: true, whitespace: true, message: t("common.required") }]}
          >
            <Input.TextArea
              disabled={busy}
              placeholder={t(`${modalKey}QueryPlaceholder`)}
              rows={4}
            />
          </Form.Item>
        ) : (
          <Form.Item
            label={t("executionFactory.functionCode")}
            name="code"
            rules={[{ required: true, message: t("common.required") }]}
          >
            <CodeEditor height={220} language="python" readOnly={busy} />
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
      {submitting && progress ? (
        <div role="status" style={{ alignItems: "center", display: "flex", gap: 8, marginBottom: 12 }}>
          <Spin size="small" />
          <span style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
            {progress}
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
      {error ? <Alert message={error} showIcon style={{ marginBottom: 16 }} type="warning" /> : null}
      {outcome?.repairs ? (
        <Alert
          type="info"
          showIcon
          message={t(outcome.runtimeRepair
            ? "executionFactory.functionAiRuntimeRepaired"
            : "executionFactory.functionAiRepaired")}
        />
      ) : null}
      {outcome || /^(?:from |import |@|def |class )/m.test(streamContent) ? (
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
      {editing && applyResult?.type === "code" && outcome?.metadata && !review && (
        <Checkbox
          checked={replaceParameters}
          disabled={busy}
          style={{ marginBottom: 12 }}
          onChange={(event) => setReplaceParameters(event.target.checked)}
        >
          {t("executionFactory.functionAiReplaceParameters")}
        </Checkbox>
      )}
      {applyResult?.type === "code" && outcome?.metadata && !review && (
        <Collapse
          style={{ marginBottom: 16 }}
          items={[{
            key: "parameters",
            label: t("executionFactory.functionAiParameterPreview"),
            children: (
              <pre style={{ maxHeight: 180, overflow: "auto" }}>
                {JSON.stringify({
                  inputs: outcome.metadata.inputs ?? [],
                  outputs: outcome.metadata.outputs ?? [],
                }, null, 2)}
              </pre>
            ),
          }]}
        />
      )}
      {outcome?.metadataUnavailable ? (
        <Alert
          message={t("executionFactory.functionAiCodeOnly")}
          showIcon
          style={{ marginBottom: 16 }}
          type="warning"
        />
      ) : null}
      {sandbox && applyResult?.type === "code" && outcome?.metadata ? (
        <FunctionAiSandbox
          {...sandbox}
          code={applyResult.code}
          metadata={outcome.metadata}
          initialInput={testInput}
          singleOutput={Boolean(reviewMetadata)}
          onBusy={setTesting}
          onRepair={(issue, input) => {
            setTestInput(input);
            void handleGenerate(issue);
          }}
        />
      ) : null}
      <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
        <AppButton onClick={onClose}>
          {t("common.cancel")}
        </AppButton>
        <AppButton
          disabled={
            testing ||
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
            disabled={busy || Boolean(review?.error)}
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
