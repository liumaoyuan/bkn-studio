/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Form, Input, Modal, Select, Space, Tag, Typography } from "antd";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  RULE_ACTION_KIND_LABEL_KEYS,
  RULE_ACTION_KIND_TAG_COLORS,
  ruleActionSummary,
  ruleBranchActions,
} from "@/modules/knowledge-network/lib/rule-action";
import type {
  RuleAiCatalog,
  RuleAiDraft,
  RuleAiProposal,
  RuleFormValues,
} from "@/modules/knowledge-network/lib/rule-ai";
import { ruleConditionToText } from "@/modules/knowledge-network/lib/rule-condition";
import { listAnswerModels } from "@/modules/knowledge-network/services/object-metric-models.service";
import type { RuleActionValueSource } from "@/modules/knowledge-network/types/rule";

import styles from "./RuleFormDrawer.module.css";

type RuleAiModalProps = {
  catalog: RuleAiCatalog;
  current: RuleFormValues;
  editing: boolean;
  ruleId?: string;
  networkId: string;
  networkName: string;
  onApply: (draft: RuleAiDraft) => void;
  onClose: () => void;
};

function DraftPreview({ catalog, draft }: { catalog: RuleAiCatalog; draft: RuleAiDraft }) {
  const { t } = useTranslation();
  const objectTypeName = (id: string) =>
    catalog.objectTypes.find((item) => item.value === id)?.label ?? id;
  const relationName = (id: string) => catalog.relations.find((item) => item.id === id)?.name ?? id;
  const sourceText = (source: RuleActionValueSource) => {
    if (source.kind === "auto_id") return t("knowledgeNetwork.ruleAutoId");
    if (source.kind === "const") return JSON.stringify(source.value);
    if (source.kind === "branch_instance") {
      const { object_type_id, relation_type_id, relation_direction } = source.scope;
      return relation_type_id
        ? `${relationName(relation_type_id)} ${relation_direction === "forward" ? "→" : "←"} ${objectTypeName(object_type_id)}`
        : t("knowledgeNetwork.linkSubject") + " · " + objectTypeName(object_type_id);
    }
    if (source.kind === "instance_property" && source.scope) {
      const { object_type_id, relation_type_id, relation_direction } = source.scope;
      const arrow = relation_direction === "forward" ? "→" : "←";
      return `${relationName(relation_type_id)} ${arrow} ${objectTypeName(object_type_id)} · ${source.property}`;
    }
    const label =
      source.kind === "target_property"
        ? t("knowledgeNetwork.ruleAiTargetProperty")
        : t("knowledgeNetwork.ruleActionValueInstanceProperty");
    return `${label} · ${source.property}`;
  };

  return (
    <section className={styles.preview}>
      <Typography.Text strong>{draft.name}</Typography.Text>
      {draft.comment ? <div>{draft.comment}</div> : null}
      {draft.branches.map((branch, index) => (
        <div className={styles.previewBranch} key={index}>
          <div>
            <Tag>{t("knowledgeNetwork.ruleBranchLabel", { index: index + 1 })}</Tag>
            <strong>{objectTypeName(branch.objectTypeId)}</strong>
            {branch.onlyOnEnter && <Tag color="blue">{t("knowledgeNetwork.ruleOnlyOnEnter")}</Tag>}
            {branch.triggerEvent === "delete" && (
              <Tag color="orange">{t("knowledgeNetwork.ruleRunLogTriggerDelete")}</Tag>
            )}
          </div>
          <code>{ruleConditionToText(branch.condition, { relationName, objectName: objectTypeName })}</code>
          {ruleBranchActions(branch).map((action, position) => {
            const summary =
              action.kind === "execute_operation" && action.targetType === "action_type"
                ? t("knowledgeNetwork.ruleActionSummaryExecuteActionType", {
                    actionType: catalog.actionTypes.find(
                      (item) => item.value === action.actionTypeId,
                    )?.label,
                  })
                : ruleActionSummary(action, (key, options) => t(key, options), { objectTypeName });
            const mappings =
              action.kind === "text"
                ? []
                : action.kind === "execute_operation"
                  ? action.parameters
                  : action.properties;
            return (
              <div key={position}>
                <Tag color={RULE_ACTION_KIND_TAG_COLORS[action.kind]}>
                  #{position + 1} · {t(RULE_ACTION_KIND_LABEL_KEYS[action.kind])}
                </Tag>
                <div>
                  {summary}
                  {action.kind === "update_property" && action.updateTargetRelationTypeId
                    ? ` · ${relationName(action.updateTargetRelationTypeId)}`
                    : null}
                </div>
                {mappings.map((entry) => {
                  const name = "name" in entry ? entry.name : entry.property;
                  return (
                    <code key={name}>
                      {name} ← {sourceText(entry.value)}
                    </code>
                  );
                })}
              </div>
            );
          })}
        </div>
      ))}
      <Typography.Text type="secondary">{t("knowledgeNetwork.ruleAiReview")}</Typography.Text>
    </section>
  );
}

export function RuleAiModal({
  catalog,
  current,
  editing,
  ruleId,
  networkId,
  networkName,
  onApply,
  onClose,
}: RuleAiModalProps) {
  const { t } = useTranslation();
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState<string>();
  const [loadingModels, setLoadingModels] = useState(true);
  const [request, setRequest] = useState("");
  const [proposal, setProposal] = useState<RuleAiProposal>();
  const draft = proposal?.draft;
  const [progress, setProgress] = useState("");
  const busy = !!progress;
  const [unavailable, setUnavailable] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    void listAnswerModels()
      .then((items) => {
        if (!active) return;
        setModels(items.map((item) => item.name));
        setModel((items.find((item) => item.isDefault) ?? items[0])?.name);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      })
      .finally(() => {
        if (active) setLoadingModels(false);
      });
    return () => {
      active = false;
      controller.current?.abort();
    };
  }, []);

  const generate = async () => {
    if (!model || !request.trim() || busy) return;
    setUnavailable(false);
    setProposal(undefined);
    setProgress(t("knowledgeNetwork.ruleAiWorking"));
    const pending = new AbortController();
    controller.current = pending;
    try {
      const { generateRuleDraft } =
        await import("@/modules/knowledge-network/services/rule-ai.service");
      const result = await generateRuleDraft({
        catalog,
        current,
        networkId,
        networkName,
        ruleId,
        mode: editing ? "edit" : "create",
        modelName: model,
        request: request.trim(),
        signal: pending.signal,
        onProgress: (message) => {
          if (!pending.signal.aborted) setProgress(message);
        },
        t: (key, options) => t(key, options),
      });
      if (!pending.signal.aborted) setProposal(result);
    } catch {
      if (!pending.signal.aborted) setUnavailable(true);
    } finally {
      if (!pending.signal.aborted) setProgress("");
    }
  };

  const resetPreview = () => {
    setProposal(undefined);
    setUnavailable(false);
  };
  const action = t(editing ? "knowledgeNetwork.ruleAiEdit" : "knowledgeNetwork.ruleAiGenerate");
  const exampleType =
    catalog.objectTypes.find((item) => item.value === current.branches[0]?.objectTypeId) ??
    catalog.objectTypes[0];
  const warning = !catalog.objectTypes.length
    ? t("knowledgeNetwork.ruleAiNoObjects")
    : !catalog.actionTypes.length
      ? t("knowledgeNetwork.fixedLoadError")
      : !loadingModels && !models.length
        ? t("knowledgeNetwork.ruleAiNoModel")
        : "";

  return (
    <Modal
      open
      width={720}
      title={t(
        editing ? "knowledgeNetwork.ruleAiEditTitle" : "knowledgeNetwork.ruleAiGenerateTitle",
      )}
      onCancel={onClose}
      footer={
        <Space>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            disabled={!model || !request.trim() || !!warning}
            loading={busy}
            onClick={() => void generate()}
            type={draft ? "default" : "primary"}
          >
            {draft ? t("knowledgeNetwork.ruleAiRetry") : action}
          </Button>
          {draft ? (
            <Button type="primary" onClick={() => onApply(draft)}>
              {t("knowledgeNetwork.ruleAiApply")}
            </Button>
          ) : null}
        </Space>
      }
    >
      <Form layout="vertical">
        <div className={styles.alert}>
          <Tag color="blue">{networkName}</Tag>
          <Typography.Text type="secondary">
            {t("knowledgeNetwork.ruleAiNetworkHint", { count: catalog.objectTypes.length })}
          </Typography.Text>
        </div>
        <Form.Item label={t("knowledgeNetwork.ruleAiModel")} htmlFor="rule-ai-model">
          <Select
            id="rule-ai-model"
            disabled={busy || !models.length}
            loading={loadingModels}
            showSearch
            options={models.map((name) => ({ label: name, value: name }))}
            value={model}
            onChange={(name) => {
              setModel(name);
              resetPreview();
            }}
          />
        </Form.Item>
        <Form.Item
          label={t(editing ? "knowledgeNetwork.ruleAiChanges" : "knowledgeNetwork.ruleAiRequest")}
          htmlFor="rule-ai-request"
        >
          <Input.TextArea
            id="rule-ai-request"
            autoFocus
            disabled={busy}
            value={request}
            onChange={(event) => {
              setRequest(event.target.value);
              resetPreview();
            }}
            placeholder={
              editing
                ? t("knowledgeNetwork.ruleAiEditPlaceholder")
                : exampleType
                  ? t("knowledgeNetwork.ruleAiGeneratePlaceholder", { name: exampleType.label })
                  : undefined
            }
            autoSize={{ minRows: 3, maxRows: 8 }}
          />
        </Form.Item>
      </Form>
      {busy ? (
        <Typography.Text role="status" type="secondary">
          {progress}
        </Typography.Text>
      ) : null}
      {unavailable || warning ? (
        <Alert
          showIcon
          type="warning"
          message={warning || t("knowledgeNetwork.ruleAiUnavailable")}
        />
      ) : null}
      {proposal && !proposal.draft ? (
        <Alert
          type="info"
          showIcon
          message={proposal.question}
          description={
            proposal.fields?.length ? (
              <Space size={[0, 4]} wrap>
                <Typography.Text>{t("knowledgeNetwork.ruleAiFieldExamples")}</Typography.Text>
                {proposal.fields.map((field) => (
                  <Tag key={field}>{field}</Tag>
                ))}
              </Space>
            ) : undefined
          }
        />
      ) : null}
      {proposal?.draft &&
        proposal.warnings.map((notice) => (
          <Alert className={styles.alert} key={notice} message={notice} showIcon type="warning" />
        ))}
      {draft ? <DraftPreview catalog={catalog} draft={draft} /> : null}
    </Modal>
  );
}
