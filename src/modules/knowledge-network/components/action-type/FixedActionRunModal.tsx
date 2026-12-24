/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Modal, Space, Typography } from "antd";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  CREATE_RELATION_INSTANCE,
  fixedActionLabel,
  fixedInputLabel,
  validFixedInput,
  type FixedAction,
} from "../../lib/fixed-action";
import type { RuleRelationScopeSource } from "../../lib/rule-condition";
import { executeFixedAction, type FixedActionResult } from "../../services/action-type.service";
import { listKnowledgeNetworkObjectTypes } from "../../services/object-type.service";
import { listKnowledgeNetworkRelationTypes } from "../../services/relation-type.service";
import type { RuleAction } from "../../types/rule";
import { RuleActionEditor, type RuleActionOption } from "../rule/RuleActionEditor";

type Props = { action: FixedAction; networkId: string; onClose: () => void };

export function FixedActionRunModal({ action, networkId, onClose }: Props) {
  const { t } = useTranslation();
  const label = fixedActionLabel(action.id, t, action.object_type_name);
  const deleting = action.id.startsWith("builtin:delete_instance:");
  const link = action.id === CREATE_RELATION_INSTANCE;
  const needsObjects = link || action.id === "builtin:create_relation_type";
  const [objects, setObjects] = useState<RuleActionOption[]>([]);
  const [relations, setRelations] = useState<RuleRelationScopeSource[]>([]);
  const [loading, setLoading] = useState(needsObjects);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<RuleAction>(() => ({
    kind: "execute_operation",
    targetType: "action_type",
    actionTypeId: action.id,
    parameters: action.parameters
      .filter((p) => p.required)
      .map(({ name }) => ({
        name,
        value: { kind: "const", value: "" },
      })),
  }));
  const [review, setReview] = useState<Record<string, unknown>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitted = useRef(false);
  const [result, setResult] = useState<FixedActionResult>();
  const [failed, setFailed] = useState(false);
  const done = !!result || failed;

  useEffect(() => {
    if (!needsObjects) return;
    let active = true;
    void Promise.all([
      listKnowledgeNetworkObjectTypes(networkId, { allPages: true }),
      link ? listKnowledgeNetworkRelationTypes(networkId) : Promise.resolve([]),
    ])
      .then(([types, links]) => {
        if (!active) return;
        setObjects(types.map(({ id, name }) => ({ label: name + " · " + id, value: id })));
        setRelations(links);
      })
      .catch((reason: unknown) => {
        if (active) setLoadError(extractRequestErrorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [networkId, needsObjects, link]);

  function prepare() {
    if (draft.kind !== "execute_operation") return;
    const values = new Map(draft.parameters.map((entry) => [entry.name, entry.value]));
    const inputs = new Map<string, unknown>();
    for (const p of action.parameters) {
      const source = values.get(p.name);
      if (!p.required && !source) continue;
      const raw = source?.kind === "const" ? source.value : null;
      const name = fixedInputLabel(p, !action.object_type_id, t);
      if (raw == null || String(raw).trim() === "") {
        setError(t("knowledgeNetwork.fixedRequired", { name }));
        return;
      }
      const type = p.type === "instance" ? "object" : p.type;
      if (!action.object_type_id && ["array", "object", "json"].includes(type)) {
        if (!validFixedInput(type, raw)) {
          setError(name + " · " + t("knowledgeNetwork.fixedInvalidJSON"));
          return;
        }
        inputs.set(p.name, JSON.parse(String(raw)) as unknown);
      } else {
        // The backend normalizes scalar literals without rounding large integer keys.
        inputs.set(p.name, raw);
      }
    }
    if (
      action.id.startsWith("builtin:update_instance:") &&
      !action.parameters.some((p) => !p.primary_key && inputs.has(p.name))
    ) {
      setError(t("knowledgeNetwork.fixedUpdateRequired"));
      return;
    }
    setError("");
    setReview(Object.fromEntries(inputs));
  }

  async function submit() {
    if (!review || submitted.current) return;
    submitted.current = true;
    setBusy(true);
    try {
      const response = await executeFixedAction(networkId, action.id, review);
      if (response?.status !== "succeeded" || response.action_type_id !== action.id) {
        setFailed(true);
        return;
      }
      setResult(response);
    } catch (reason) {
      setError(extractRequestErrorMessage(reason));
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const feedback = result?.rule_feedback;
  const differences = feedback?.differing_fields ?? [];
  const pending =
    feedback && (!feedback.final_properties || ["unknown", "pending"].includes(feedback.status));
  return (
    <Modal
      open
      title={t("knowledgeNetwork.fixedRun") + " · " + label}
      width={720}
      styles={{ body: { maxHeight: "65vh", overflow: "auto", paddingRight: 8 } }}
      closable={!busy}
      keyboard={!busy}
      maskClosable={false}
      onCancel={() => {
        if (!busy) onClose();
      }}
      footer={
        done ? (
          <Button onClick={onClose}>{t("knowledgeNetwork.fixedClose")}</Button>
        ) : (
          <Space>
            <Button disabled={busy} onClick={review ? () => setReview(undefined) : onClose}>
              {t(review ? "knowledgeNetwork.fixedBack" : "common.cancel")}
            </Button>
            <Button
              type="primary"
              danger={deleting}
              loading={busy}
              disabled={loading || !!loadError}
              onClick={review ? () => void submit() : prepare}
            >
              {t(review ? "knowledgeNetwork.fixedConfirm" : "knowledgeNetwork.fixedReview")}
            </Button>
          </Space>
        )
      }
    >
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        <Typography.Text code copyable>
          {action.id}
        </Typography.Text>
        {loadError && <Alert type="error" showIcon message={loadError} />}
        {!done && !loadError && (
          <Alert
            type={deleting ? "error" : "warning"}
            showIcon
            message={t(
              deleting ? "knowledgeNetwork.fixedDeleteWarning" : "knowledgeNetwork.fixedRunWarning",
            )}
          />
        )}
        {!review && !loadError && (
          <RuleActionEditor
            manual
            networkId={networkId}
            disabled={loading}
            actionTypes={[
              {
                label,
                value: action.id,
                inputs: action.parameters,
                objectTypeId: action.object_type_id,
              },
            ]}
            objectTypes={objects}
            relations={relations}
            subjectId=""
            branchProperties={[]}
            value={draft}
            onChange={(value) => {
              setError("");
              setDraft(value);
            }}
          />
        )}
        {review && !done && (
          <Typography.Paragraph>
            <pre>{JSON.stringify(review, null, 2)}</pre>
          </Typography.Paragraph>
        )}
        {(failed || error) && (
          <Alert
            showIcon
            type="error"
            message={failed ? t("knowledgeNetwork.fixedRunFailed") : error}
            description={failed ? error : undefined}
          />
        )}
        {result && (
          <>
            <Alert
              showIcon
              type={
                differences.length || pending || result.warnings?.length ? "warning" : "success"
              }
              message={t("knowledgeNetwork.fixedRunSuccess")}
              description={
                differences.length
                  ? t("knowledgeNetwork.fixedChanged", { fields: differences.join(", ") })
                  : pending
                    ? t("knowledgeNetwork.fixedPending")
                    : undefined
              }
            />
            {result.warnings?.map((text, index) => (
              <Alert key={index} type="warning" message={text} />
            ))}
            <Typography.Paragraph>
              <pre>{JSON.stringify(result, null, 2)}</pre>
            </Typography.Paragraph>
          </>
        )}
      </Space>
    </Modal>
  );
}
