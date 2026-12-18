/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ThunderboltOutlined } from "@ant-design/icons";
import { Alert, Button, Drawer, Form, Input } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { RuleBranchActionEditor } from "@/modules/knowledge-network/components/rule/RuleBranchActionEditor";
import { validateRuleBranches } from "@/modules/knowledge-network/lib/rule-action";
import type { RuleAiCatalog, RuleFormValues } from "@/modules/knowledge-network/lib/rule-ai";
import {
  collectRuleConditionObjectTypeIds,
  type RuleRelationScopeSource,
} from "@/modules/knowledge-network/lib/rule-condition";
import { listKnowledgeNetworkActionTypes } from "@/modules/knowledge-network/services/action-type.service";
import { listKnowledgeNetworkCapabilities } from "@/modules/knowledge-network/services/capability-binding.service";
import {
  getKnowledgeNetworkObjectTypeDetail,
  listKnowledgeNetworkObjectTypes,
} from "@/modules/knowledge-network/services/object-type.service";
import { listKnowledgeNetworkRelationTypes } from "@/modules/knowledge-network/services/relation-type.service";
import {
  createKnowledgeNetworkRules,
  updateKnowledgeNetworkRule,
} from "@/modules/knowledge-network/services/rule.service";
import type {
  KnowledgeNetworkRule,
  RuleBranch,
  RuleBranchDraft,
  RuleMutationPayload,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import { RuleAiModal } from "./RuleAiModal";
import styles from "./RuleFormDrawer.module.css";

type RuleFormDrawerProps = {
  networkId: string;
  networkName?: string;
  rule?: KnowledgeNetworkRule | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
};

// No action by default: the user picks one, and validation blocks saving until they do.
const EMPTY_BRANCH: RuleBranchDraft = {
  condition: { operation: "and", sub_conditions: [] },
  objectTypeId: "",
};

function toPropertyOptions(
  dataProperties: Array<{ displayName?: string; name: string; type: string }> | undefined,
): RulePropertyOption[] {
  return (dataProperties ?? []).map((property) => ({
    displayName: property.displayName || property.name,
    name: property.name,
    type: property.type,
  }));
}

export function RuleFormDrawer({
  networkId,
  networkName,
  rule,
  open,
  onClose,
  onSaved,
}: RuleFormDrawerProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [form] = Form.useForm<RuleFormValues>();
  const watchedBranches = Form.useWatch("branches", form);
  const [submitting, setSubmitting] = useState(false);
  const [aiCurrent, setAiCurrent] = useState<RuleFormValues>();
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [objectTypes, setObjectTypes] = useState<RuleAiCatalog["objectTypes"]>([]);
  const [actionTypes, setActionTypes] = useState<RuleAiCatalog["actionTypes"]>([]);
  const [functions, setFunctions] = useState<RuleAiCatalog["functions"]>([]);
  const [relations, setRelations] = useState<RuleRelationScopeSource[]>([]);
  const [propertiesByObjectType, setPropertiesByObjectType] = useState<
    Record<string, RulePropertyOption[]>
  >({});

  useEffect(() => {
    setAiCurrent(undefined);
    if (!open) {
      return;
    }
    setFormError(null);
    setPropertiesByObjectType({});
    form.setFieldsValue(
      rule
        ? {
            branches: rule.branches,
            comment: rule.comment,
            name: rule.name,
          }
        : {
            branches: [{ ...EMPTY_BRANCH }],
            comment: "",
            name: "",
          },
    );
  }, [form, networkId, open, rule]);

  useEffect(() => {
    if (!open || !networkId) {
      return;
    }
    let cancelled = false;
    setLoadingCatalog(true);
    // A missing function or action grant must not hide object types available for text rules.
    void Promise.allSettled([
      listKnowledgeNetworkObjectTypes(networkId, { skipErrorToast: true }),
      listKnowledgeNetworkActionTypes(networkId),
      listKnowledgeNetworkCapabilities(networkId, {
        limit: 1000,
        metadataType: "function",
        type: "function",
      }),
      listKnowledgeNetworkRelationTypes(networkId),
    ])
      .then(([objects, actions, capabilities, links]) => {
        if (cancelled) return;
        const objectTypeRecords = objects.status === "fulfilled" ? objects.value : [];
        const actionTypeRecords = actions.status === "fulfilled" ? actions.value : [];
        const functionRecords =
          capabilities.status === "fulfilled" ? capabilities.value.entries : [];
        const relationRecords = links.status === "fulfilled" ? links.value : [];
        setObjectTypes(objectTypeRecords.map((entry) => ({ label: entry.name, value: entry.id })));
        setActionTypes(
          actionTypeRecords.map((entry) => ({
            label: entry.name,
            value: entry.id,
            description: entry.description?.slice(0, 200),
            objectTypeId: entry.objectTypeId,
          })),
        );
        setFunctions(
          functionRecords
            .filter(
              (entry) =>
                entry.metadataType === "function" &&
                entry.capabilityType === "function" &&
                entry.status !== "missing",
            )
            .map((entry) => ({
              boxId: entry.boxId,
              description: entry.description?.slice(0, 200),
              label: entry.boxName ? `${entry.boxName} / ${entry.name}` : entry.name,
              toolId: entry.capabilityId,
              toolName: entry.name,
            })),
        );
        setRelations(
          relationRecords.map((entry) => ({
            id: entry.id,
            mappingMode: entry.mappingMode,
            name: entry.name,
            sourceObjectTypeId: entry.sourceObjectTypeId,
            targetObjectTypeId: entry.targetObjectTypeId,
            type: entry.type,
          })),
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    // Conditions may reference related object types too, so collect every leaf's object type
    // rather than only the branch subject.
    const referenced = (watchedBranches ?? [])
      .flatMap((branch) => [
        branch.objectTypeId,
        ...collectRuleConditionObjectTypeIds(branch.condition),
      ])
      .filter(Boolean);
    const missing = [...new Set(referenced)].filter(
      (objectTypeId) => propertiesByObjectType[objectTypeId] === undefined,
    );
    if (missing.length === 0) {
      return;
    }
    let cancelled = false;
    for (const objectTypeId of missing) {
      void getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId)
        .then((detail) => {
          if (!cancelled) {
            setPropertiesByObjectType((current) => ({
              ...current,
              [objectTypeId]: toPropertyOptions(detail?.dataProperties),
            }));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPropertiesByObjectType((current) => ({ ...current, [objectTypeId]: [] }));
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [networkId, open, propertiesByObjectType, watchedBranches]);

  const handleSave = async () => {
    let values: RuleFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    const branchDrafts = values.branches ?? [];
    const translate = (key: string, options?: Record<string, unknown>) => t(key, options);
    const validationError = validateRuleBranches(branchDrafts, {
      propertiesOf: (objectTypeId) => propertiesByObjectType[objectTypeId] ?? [],
      t: translate,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    // Validation guarantees every draft carries an action; the guard is here so a future change to
    // validation cannot silently drop a branch from the payload.
    const branchList: RuleBranch[] = branchDrafts.filter(
      (branch): branch is RuleBranch => branch.action !== undefined,
    );
    if (branchList.length !== branchDrafts.length) {
      setFormError(t("knowledgeNetwork.ruleActionRequired"));
      return;
    }

    const payload: RuleMutationPayload = {
      branches: branchList,
      comment: values.comment ?? "",
      level: rule?.level ?? "medium",
      name: values.name,
      riskTypeId: rule?.riskTypeId ?? "",
      status: rule?.status ?? "enabled",
      tags: rule?.tags ?? [],
    };

    setSubmitting(true);
    try {
      if (rule) {
        await updateKnowledgeNetworkRule(networkId, rule.id, payload, { skipErrorToast: true });
      } else {
        await createKnowledgeNetworkRules(networkId, [payload], { skipErrorToast: true });
      }
      void message.success(t("common.success"));
      onSaved();
      onClose();
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      destroyOnHidden
      footer={
        <div className={styles.footer}>
          <Button
            disabled={submitting || loadingCatalog}
            icon={<ThunderboltOutlined />}
            onClick={() => setAiCurrent(form.getFieldsValue())}
          >
            {t(rule ? "knowledgeNetwork.ruleAiEdit" : "knowledgeNetwork.ruleAiGenerate")}
          </Button>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button loading={submitting} onClick={() => void handleSave()} type="primary">
            {t(rule ? "common.save" : "knowledgeNetwork.ruleCreateSubmit")}
          </Button>
        </div>
      }
      onClose={onClose}
      open={open}
      placement="right"
      title={rule ? t("knowledgeNetwork.ruleEditTitle") : t("knowledgeNetwork.ruleCreateTitle")}
      width={1100}
    >
      {formError ? (
        <Alert className={styles.alert} message={formError} showIcon type="error" />
      ) : null}
      <Form form={form} layout="vertical" onValuesChange={() => setFormError(null)}>
        <Form.Item
          label={t("knowledgeNetwork.ruleNameLabel")}
          name="name"
          rules={[
            { message: t("knowledgeNetwork.ruleNameRequired"), required: true },
            { max: 40, message: t("knowledgeNetwork.objectTypeNameMaxLength") },
          ]}
        >
          <Input maxLength={40} showCount />
        </Form.Item>
        <Form.Item label={t("knowledgeNetwork.ruleDescriptionLabel")} name="comment">
          <Input.TextArea autoSize={{ maxRows: 4, minRows: 2 }} maxLength={1000} showCount />
        </Form.Item>
        <Form.Item name="branches">
          <RuleBranchActionEditor
            actionTypes={actionTypes}
            functions={functions}
            networkId={networkId}
            objectTypes={objectTypes}
            propertiesByObjectType={propertiesByObjectType}
            relations={relations}
          />
        </Form.Item>
      </Form>
      {open && aiCurrent ? (
        <RuleAiModal
          catalog={{ actionTypes, functions, objectTypes, relations }}
          current={aiCurrent}
          editing={Boolean(rule)}
          networkId={networkId}
          networkName={networkName || networkId}
          onApply={(draft) => {
            form.setFieldsValue(draft);
            setFormError(null);
            setAiCurrent(undefined);
          }}
          onClose={() => setAiCurrent(undefined)}
        />
      ) : null}
    </Drawer>
  );
}
