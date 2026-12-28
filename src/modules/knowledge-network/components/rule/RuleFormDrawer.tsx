/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ThunderboltOutlined } from "@ant-design/icons";
import { Alert, Button, Checkbox, Drawer, Form, Input } from "antd";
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
import { listFixedActionTypes } from "@/modules/knowledge-network/services/action-type.service";
import { fixedActionLabel, type FixedActionOption } from "../../lib/fixed-action";
import {
  getKnowledgeNetworkObjectTypeDetail,
  listKnowledgeNetworkObjectTypes,
} from "@/modules/knowledge-network/services/object-type.service";
import { listKnowledgeNetworkRelationTypes } from "@/modules/knowledge-network/services/relation-type.service";
import {
  createKnowledgeNetworkRules,
  createRuleAndTriggerExisting,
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
  const { t, i18n } = useTranslation();
  const { message, modal } = useAppServices();
  const [form] = Form.useForm<RuleFormValues>();
  const watchedBranches = Form.useWatch("branches", form);
  const deleteRule = (watchedBranches ?? rule?.branches)?.[0]?.triggerEvent === "delete";
  const [triggerExisting, setTriggerExisting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [aiCurrent, setAiCurrent] = useState<RuleFormValues>();
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [objectTypes, setObjectTypes] = useState<RuleAiCatalog["objectTypes"]>([]);
  const [actionTypes, setActionTypes] = useState<FixedActionOption[]>([]);
  const [relations, setRelations] = useState<RuleRelationScopeSource[]>([]);
  const [propertiesByObjectType, setPropertiesByObjectType] = useState<
    Record<string, RulePropertyOption[]>
  >({});

  useEffect(() => {
    setAiCurrent(undefined);
    setTriggerExisting(false);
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
    setActionTypes([]);
    void Promise.allSettled([
      listKnowledgeNetworkObjectTypes(networkId, { skipErrorToast: true }),
      listFixedActionTypes(networkId),
      listKnowledgeNetworkRelationTypes(networkId),
    ])
      .then(([objects, actions, links]) => {
        if (cancelled) return;
        const objectTypeRecords = objects.status === "fulfilled" ? objects.value : [];
        const relationRecords = links.status === "fulfilled" ? links.value : [];
        setObjectTypes(objectTypeRecords.map((entry) => ({ label: entry.name, value: entry.id })));
        if (actions.status === "fulfilled" && actions.value.length) {
          setActionTypes(
            actions.value.map((entry) => ({
              label: fixedActionLabel(entry.id, t, entry.object_type_name),
              value: entry.id,
              objectTypeId: entry.object_type_id,
              inputs: entry.parameters,
            })),
          );
        } else {
          setFormError(t("knowledgeNetwork.fixedLoadError"));
        }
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
  }, [networkId, open, i18n?.language, t]);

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

  const saveRule = async (payload: RuleMutationPayload, runExisting: boolean) => {
    setSubmitting(true);
    try {
      if (rule) {
        await updateKnowledgeNetworkRule(networkId, rule.id, payload, { skipErrorToast: true });
      } else if (runExisting) {
        const count = await createRuleAndTriggerExisting(networkId, payload);
        if (count === undefined) {
          void message.warning(t("knowledgeNetwork.ruleTriggerExistingUnknown"));
        } else {
          void message.success(
            count === 0
              ? t("knowledgeNetwork.ruleTriggerExistingEmpty")
              : t("knowledgeNetwork.ruleTriggerExistingQueued", { count }),
          );
        }
      } else {
        await createKnowledgeNetworkRules(networkId, [payload], { skipErrorToast: true });
      }
      if (!runExisting) void message.success(t("common.success"));
      onSaved();
      onClose();
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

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
      actionTypes,
      relations,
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

    if (!rule && triggerExisting && branchList[0]?.triggerEvent !== "delete") {
      modal.confirm({
        title: t("knowledgeNetwork.ruleTriggerExistingTitle"),
        content: t("knowledgeNetwork.ruleTriggerExistingConfirm", { name: payload.name }),
        okText: t("knowledgeNetwork.ruleTriggerExistingSubmit"),
        okButtonProps: { danger: true },
        onOk: () => saveRule(payload, true),
      });
      return;
    }
    await saveRule(payload, false);
  };

  return (
    <Drawer
      destroyOnHidden
      footer={
        <div className={styles.footer}>
          {!rule && !deleteRule && (
            <Checkbox
              className={styles.triggerExisting}
              checked={triggerExisting}
              disabled={submitting}
              onChange={(event) => setTriggerExisting(event.target.checked)}
            >
              {t("knowledgeNetwork.ruleTriggerExisting")}
            </Checkbox>
          )}
          <Button
            disabled={submitting || loadingCatalog}
            icon={<ThunderboltOutlined />}
            onClick={() => setAiCurrent(form.getFieldsValue())}
          >
            {t(rule ? "knowledgeNetwork.ruleAiEdit" : "knowledgeNetwork.ruleAiGenerate")}
          </Button>
          <Button disabled={submitting} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button loading={submitting} onClick={() => void handleSave()} type="primary">
            {t(rule ? "common.save" : "knowledgeNetwork.ruleCreateSubmit")}
          </Button>
        </div>
      }
      onClose={submitting ? undefined : onClose}
      open={open}
      placement="right"
      title={rule ? t("knowledgeNetwork.ruleEditTitle") : t("knowledgeNetwork.ruleCreateTitle")}
      width="min(1100px, 100vw)"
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
        {deleteRule && (
          <Alert type="info" showIcon message={t("knowledgeNetwork.fixedDeleteTrigger")} />
        )}
        <Form.Item name="branches">
          <RuleBranchActionEditor
            deleteRule={deleteRule}
            networkId={networkId}
            actionTypes={actionTypes}
            objectTypes={objectTypes}
            propertiesByObjectType={propertiesByObjectType}
            relations={relations}
          />
        </Form.Item>
      </Form>
      {open && aiCurrent ? (
        <RuleAiModal
          catalog={{ actionTypes, functions: [], objectTypes, relations }}
          current={aiCurrent}
          editing={Boolean(rule)}
          ruleId={rule?.id}
          networkId={networkId}
          networkName={networkName || networkId}
          onApply={(draft) => {
            setTriggerExisting(false);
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
