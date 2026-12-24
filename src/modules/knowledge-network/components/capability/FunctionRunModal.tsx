/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Input, Modal, Space, Typography } from "antd";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { useFunctionCodeAccess } from "@/modules/execution-factory/utils/use-function-code-access";
import {
  functionRunTemplate,
  functionToolCall,
  parseFunctionArguments,
  runFunctionInSandbox,
} from "@/modules/knowledge-network/services/function-run.service";
import type { CapabilityBindingRecord } from "@/modules/knowledge-network/types/capability";

type FunctionRunModalProps = {
  networkId: string;
  record: CapabilityBindingRecord;
  onClose: () => void;
};

export function FunctionRunModal({ networkId, record, onClose }: FunctionRunModalProps) {
  const { t } = useTranslation();
  const { canExecuteAdhoc } = useFunctionCodeAccess();
  const template = functionRunTemplate(record, networkId);
  const [text, setText] = useState(() => JSON.stringify(template, null, 2));
  const [invalid, setInvalid] = useState("");
  const [result, setResult] = useState<{ ok: boolean; output: string; ms: number }>();
  const [running, setRunning] = useState(false);
  const inFlight = useRef(false);

  async function run() {
    if (inFlight.current || !canExecuteAdhoc) return;
    const parsed = parseFunctionArguments(text, record);
    if (parsed.error) {
      setInvalid(
        parsed.error === "missing"
          ? t("knowledgeNetwork.functionRunMissing", { names: parsed.names })
          : t("knowledgeNetwork.functionRunInvalid"),
      );
      return;
    }
    inFlight.current = true;
    setRunning(true);
    setResult(undefined);
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    try {
      const response = await runFunctionInSandbox(record, parsed.args);
      if (!response) {
        setResult({ ok: false, output: t("knowledgeNetwork.functionRunNoCode"), ms: elapsed() });
        return;
      }
      setResult({ ...response, ms: response.ms || elapsed() });
    } catch (error) {
      setResult({ ok: false, output: extractRequestErrorMessage(error), ms: elapsed() });
    } finally {
      inFlight.current = false;
      setRunning(false);
    }
  }

  return (
    <Modal
      open
      title={t("knowledgeNetwork.functionRunTitle", { name: record.name || record.capabilityId })}
      width={700}
      okText={t("knowledgeNetwork.functionRunStart")}
      cancelText={t("knowledgeNetwork.functionRunClose")}
      confirmLoading={running}
      okButtonProps={{ disabled: !canExecuteAdhoc }}
      cancelButtonProps={{ disabled: running }}
      closable={!running}
      keyboard={!running}
      maskClosable={!running}
      onCancel={onClose}
      onOk={() => void run()}
    >
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        <Alert type="info" showIcon message={t("knowledgeNetwork.functionRunWarning")} />
        {!canExecuteAdhoc && (
          <Alert type="warning" showIcon message={t("knowledgeNetwork.functionSandboxDenied")} />
        )}
        <div>
          <Typography.Text strong>
            {t("knowledgeNetwork.capabilityColumnInputParameters")} (JSON)
          </Typography.Text>
          {record.inputParameterDetails?.length ? (
            record.inputParameterDetails.map(({ name, type, required, description }) => (
              <div key={name} style={{ overflowWrap: "anywhere" }}>
                <Typography.Text code>{name}</Typography.Text>
                {required && <Typography.Text type="danger"> * </Typography.Text>}
                {type && <Typography.Text type="secondary"> {type} </Typography.Text>}
                {description}
              </div>
            ))
          ) : (
            <div>{record.inputParameters.join(", ")}</div>
          )}
        </div>
        <Input.TextArea
          aria-label={t("knowledgeNetwork.capabilityColumnInputParameters")}
          autoSize={{ minRows: 5, maxRows: 12 }}
          disabled={running}
          status={invalid ? "error" : undefined}
          style={{ fontFamily: "monospace" }}
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setInvalid("");
            setResult(undefined);
          }}
        />
        {invalid && <Alert type="error" showIcon message={invalid} />}
        <Typography.Text
          type="secondary"
          copyable={{
            text: JSON.stringify(functionToolCall(record, networkId, template), null, 2),
          }}
        >
          {t("knowledgeNetwork.functionRunCopy")}
        </Typography.Text>
        {result && (
          <Alert
            showIcon
            type={result.ok ? "success" : "error"}
            message={
              t(
                result.ok
                  ? "knowledgeNetwork.functionRunSuccess"
                  : "knowledgeNetwork.functionRunFailed",
              ) +
              " (" +
              result.ms +
              " ms)"
            }
            description={
              <pre
                style={{
                  maxHeight: 260,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                }}
              >
                {result.output}
              </pre>
            }
          />
        )}
      </Space>
    </Modal>
  );
}
