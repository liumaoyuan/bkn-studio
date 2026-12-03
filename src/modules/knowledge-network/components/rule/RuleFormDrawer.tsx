/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Drawer, Form, Input, Space, Spin } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { RuleEnumConclusionEditor } from "@/modules/knowledge-network/components/rule/RuleEnumConclusionEditor";
import {
  emptyRuleEnumConclusion,
  type RuleEnumConclusionValue,
} from "@/modules/knowledge-network/lib/rule-enum";
import {
  createKnowledgeNetworkRules,
  updateKnowledgeNetworkRule,
} from "@/modules/knowledge-network/services/rule.service";
import type {
  KnowledgeNetworkRule,
  RuleMutationPayload,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleFormDrawer.module.css";

type RuleFormValues = {
  name: string;
  comment: string;
  triggerCondition: string;
  enumConclusion?: RuleEnumConclusionValue;
};

type RuleFormDrawerProps = {
  networkId: string;
  objectTypeId: string;
  objectTypeName?: string;
  properties: RulePropertyOption[];
  rule?: KnowledgeNetworkRule | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export function RuleFormDrawer({
  networkId,
  objectTypeId,
  objectTypeName,
  properties,
  rule,
  open,
  onClose,
  onSaved,
}: RuleFormDrawerProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [form] = Form.useForm<RuleFormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [enumError, setEnumError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setEnumError(null);
    form.setFieldsValue(
      rule
        ? {
            comment: rule.comment,
            enumConclusion: {
              branches: rule.branches,
              defaultResult: rule.defaultResult,
              options: rule.enumOptions,
            },
            name: rule.name,
            triggerCondition: rule.triggerCondition,
          }
        : {
            comment: "",
            enumConclusion: emptyRuleEnumConclusion(),
            name: "",
            triggerCondition: "",
          },
    );
  }, [form, open, rule]);

  const handleSave = async () => {
    let values: RuleFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    const enumConclusion = values.enumConclusion;
    const enumValidationError = !enumConclusion
      ? t("knowledgeNetwork.ruleEnumOptionRequired")
      : enumConclusion.options.length === 0
        ? t("knowledgeNetwork.ruleEnumOptionRequired")
        : enumConclusion.branches.length === 0
          ? t("knowledgeNetwork.ruleEnumBranchRequired")
          : !enumConclusion.defaultResult
            ? t("knowledgeNetwork.ruleEnumDefaultRequired")
            : null;
    if (enumValidationError || !enumConclusion) {
      setEnumError(enumValidationError);
      return;
    }

    const payload: RuleMutationPayload = {
      branches: enumConclusion.branches,
      comment: values.comment ?? "",
      condition: undefined,
      conclusionType: "enum",
      defaultResult: enumConclusion.defaultResult,
      enumOptions: enumConclusion.options.map((option) => ({
        ...option,
        label: option.label || option.value,
      })),
      level: "medium",
      messageTemplate: "",
      name: values.name,
      objectTypeId,
      riskTypeId: "",
      status: "enabled",
      tags: [],
      titleTemplate: "",
      triggerCondition: values.triggerCondition ?? "",
    };

    setSubmitting(true);
    try {
      if (rule) {
        await updateKnowledgeNetworkRule(networkId, rule.id, payload);
      } else {
        await createKnowledgeNetworkRules(networkId, [payload]);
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
        <Space className={styles.footer}>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button loading={submitting} onClick={() => void handleSave()} type="primary">
            {t("common.save")}
          </Button>
        </Space>
      }
      onClose={onClose}
      open={open}
      placement="right"
      title={rule ? t("knowledgeNetwork.ruleEditTitle") : t("knowledgeNetwork.ruleCreateTitle")}
      width={760}
    >
      {properties.length === 0 ? (
        <Alert
          className={styles.alert}
          message={t("knowledgeNetwork.rulePropertyMissing")}
          showIcon
          type="warning"
        />
      ) : null}
      {enumError ? (
        <Alert className={styles.alert} message={enumError} showIcon type="error" />
      ) : null}
      <Form
        colon={false}
        form={form}
        labelAlign="left"
        labelCol={{ flex: "140px" }}
        onValuesChange={() => setEnumError(null)}
        wrapperCol={{ flex: "auto" }}
      >
        <Form.Item label={t("knowledgeNetwork.ruleObjectTypeLabel")}>
          <Input disabled value={objectTypeName || objectTypeId} />
        </Form.Item>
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
        <Form.Item label={t("knowledgeNetwork.ruleTriggerConditionLabel")} name="triggerCondition">
          <Input.TextArea
            autoSize={{ maxRows: 4, minRows: 2 }}
            maxLength={1000}
            placeholder={t("knowledgeNetwork.ruleTriggerConditionPlaceholder")}
            showCount
          />
        </Form.Item>
        <Form.Item label={t("knowledgeNetwork.ruleEnumConclusionLabel")} name="enumConclusion">
          <RuleEnumConclusionEditor properties={properties} />
        </Form.Item>
      </Form>
      {submitting ? <Spin className={styles.saving} /> : null}
    </Drawer>
  );
}
