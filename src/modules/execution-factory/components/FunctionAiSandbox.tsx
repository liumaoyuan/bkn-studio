/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Collapse, Input } from "antd";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import { executeFunctionInSandbox } from "../services/function.service";
import type { FunctionExecuteInput, FunctionExecuteResult } from "../types/function";
import type { FunctionMetadata } from "../utils/function-ai-validation";
import { buildSampleFromFunctionInputs } from "../utils/generate-sample-json";

export type DraftSandboxOptions = {
  networkId: string;
  dependencies?: FunctionExecuteInput["dependencies"];
};

type Props = DraftSandboxOptions & {
  code: string;
  metadata: FunctionMetadata;
  initialInput?: string;
  singleOutput: boolean;
  onRepair: (issue: string, input: string) => void;
  onBusy: (value: boolean) => void;
};

// The runtime can echo arbitrary input or response bodies in a traceback. Only
// forward a known exception class and a numeric location, never the raw trace.
function sandboxDiagnostic(result: FunctionExecuteResult) {
  const trace = [result.error, result.stderr].filter(Boolean).join("\n");
  const exception = /\b(SyntaxError|IndentationError|TypeError|KeyError|NameError|ValueError|IndexError|AttributeError|ZeroDivisionError|OverflowError|UnboundLocalError|ImportError|ModuleNotFoundError|RuntimeError|AssertionError)\b/.exec(trace);
  if (!exception) return;
  const line = [...trace.matchAll(/\bline (\d{1,6})\b/g)].at(-1)?.[1];
  return `Python sandbox raised ${exception[1]}${line ? " near line " + line : ""}. Check edge cases and input handling. Keep the interface unchanged.`;
}

function matchesType(value: unknown, type?: string) {
  if (value === null || !type) return true;
  if (type === "array") return Array.isArray(value);
  if (type === "object") return typeof value === "object" && !Array.isArray(value);
  return typeof value === type;
}

function matchesSingleOutput(result: unknown, metadata: FunctionMetadata) {
  const output = metadata.outputs?.[0];
  if (!output?.name || !result || typeof result !== "object" || Array.isArray(result)) return false;
  const entries = Object.entries(result);
  return entries.length === 1 &&
    entries[0][0] === output.name &&
    matchesType(entries[0][1], output.type);
}

export function FunctionAiSandbox({
  code,
  metadata,
  networkId,
  dependencies,
  initialInput,
  singleOutput,
  onRepair,
  onBusy,
}: Props) {
  const { t } = useTranslation();
  const [input, setInput] = useState(() => {
    if (initialInput !== undefined) return initialInput;
    const example = buildSampleFromFunctionInputs(metadata.inputs?.filter((p) => p.required !== false));
    if (metadata.inputs?.some((p) => p.name === "kn_id")) example.kn_id = networkId;
    return JSON.stringify(example, null, 2);
  });
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState("");
  const [output, setOutput] = useState<string>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const run = async () => {
    if (controller.current) return;
    setOutput(undefined);
    setNotice("");
    let event: Record<string, unknown>;
    try {
      const value: unknown = JSON.parse(input);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
      event = value as Record<string, unknown>;
      if (metadata.inputs?.some(({ name, required, type }) =>
        name && (Object.hasOwn(event, name) ? !matchesType(event[name], type) : required),
      )) {
        setNotice(t("executionFactory.functionAiMissingInput"));
        return;
      }
    } catch {
      setNotice(t("knowledgeNetwork.functionRunInvalid"));
      return;
    }
    const pending = new AbortController();
    controller.current = pending;
    setRunning(true);
    onBusy(true);
    try {
      const result = await executeFunctionInSandbox({ code, event, dependencies }, pending.signal);
      pending.signal.throwIfAborted();
      if (result.error || result.exitCode) {
        const issue = sandboxDiagnostic(result);
        if (issue) onRepair(issue, input);
        else setNotice(t("executionFactory.functionAiSandboxFailed"));
        return;
      }
      if (singleOutput && !matchesSingleOutput(result.output, metadata)) {
        onRepair("Return a dictionary with exactly the declared logical property key and scalar type.", input);
        return;
      }
      setOutput(JSON.stringify(result.output ?? null, null, 2));
    } catch {
      if (!pending.signal.aborted) setNotice(t("executionFactory.functionAiSandboxFailed"));
    } finally {
      controller.current = null;
      if (!pending.signal.aborted) {
        setRunning(false);
        onBusy(false);
      }
    }
  };

  return (
    <Collapse
      style={{ marginBottom: 16 }}
      items={[{
        key: "sandbox",
        label: t("executionFactory.functionAiTestRepair"),
        children: (
          <>
            <Alert showIcon type="info" message={t("knowledgeNetwork.functionDraftWarning")} />
            <Input.TextArea
              aria-label={t("executionFactory.debugRequestBody")}
              rows={4}
              disabled={running}
              value={input}
              style={{ margin: "12px 0" }}
              onChange={(e) => {
                setInput(e.target.value);
                setNotice("");
                setOutput(undefined);
              }}
            />
            <AppButton loading={running} onClick={() => void run()}>
              {t("knowledgeNetwork.functionRunStart")}
            </AppButton>
            {notice && <Alert type="warning" showIcon message={notice} />}
            {output !== undefined && (
              <Alert
                type="success"
                showIcon
                message={t("executionFactory.functionAiSandboxPassed")}
                description={<pre style={{ maxHeight: 180, overflow: "auto" }}>{output}</pre>}
              />
            )}
          </>
        ),
      }]}
    />
  );
}
