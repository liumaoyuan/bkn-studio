/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Drawer, Form, Input, Select } from "antd";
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
  getKnowledgeNetworkObjectTypeDetail,
  listKnowledgeNetworkObjectTypes,
} from "@/modules/knowledge-network/services/object-type.service";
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
  rule?: KnowledgeNetworkRule | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export function RuleFormDrawer({ networkId, rule, open, onClose, onSaved }: RuleFormDrawerProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [form] = Form.useForm<RuleFormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [enumError, setEnumError] = useState<string | null>(null);
  const [objectTypeId, setObjectTypeId] = useState("");
  const [objectTypeName, setObjectTypeName] = useState("");
  const [objectTypes, setObjectTypes] = useState<Array<{ label: string; value: string }>>([]);
  const [objectTypesLoading, setObjectTypesLoading] = useState(false);
  const [properties, setProperties] = useState<RulePropertyOption[]>([]);
  const [propertiesLoading, setPropertiesLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setEnumError(null);
    setObjectTypeId(rule?.objectTypeId ?? "");
    setObjectTypeName("");
    setProperties([]);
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

  useEffect(() => {
    if (!open || rule || !networkId) {
      return;
    }
    let cancelled = false;
    setObjectTypesLoading(true);
    void listKnowledgeNetworkObjectTypes(networkId, { skipErrorToast: true })
      .then((entries) => {
        if (!cancelled) {
          setObjectTypes(entries.map((entry) => ({ label: entry.name, value: entry.id })));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setObjectTypes([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setObjectTypesLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, open, rule]);

  useEffect(() => {
    if (!open || !objectTypeId) {
      setProperties([]);
      setObjectTypeName("");
      setPropertiesLoading(false);
      return;
    }
    let cancelled = false;
    setPropertiesLoading(true);
    void getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId)
      .then((detail) => {
        if (cancelled || !detail) {
          return;
        }
        setObjectTypeName(detail.name);
        setProperties(
          detail.dataProperties.map((property) => ({
            displayName: property.displayName || property.name,
            name: property.name,
            type: property.type,
          })),
        );
      })
      .catch((error) => {
        if (!cancelled) {
          setProperties([]);
          void message.error(extractRequestErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPropertiesLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [message, networkId, objectTypeId, open]);

  const handleObjectTypeChange = (nextObjectTypeId: string) => {
    setObjectTypeId(nextObjectTypeId);
    form.setFieldValue("enumConclusion", emptyRuleEnumConclusion());
    setEnumError(null);
  };

  const handleSave = async () => {
    let values: RuleFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    if (!objectTypeId) {
      setEnumError(t("knowledgeNetwork.ruleObjectTypeRequired"));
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
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button loading={submitting} onClick={() => void handleSave()} type="primary">
            {t("common.save")}
          </Button>
        </div>
      }
      onClose={onClose}
      open={open}
      placement="right"
      title={rule ? t("knowledgeNetwork.ruleEditTitle") : t("knowledgeNetwork.ruleCreateTitle")}
      width={1000}
    >
      {properties.length === 0 && !propertiesLoading && objectTypeName ? (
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
      <Form form={form} layout="vertical" onValuesChange={() => setEnumError(null)}>
        <Form.Item label={t("knowledgeNetwork.ruleObjectTypeLabel")} required>
          {rule ? (
            <Input disabled value={objectTypeName || objectTypeId} />
          ) : (
            <Select
              filterOption={(input, option) =>
                (option?.label ?? "").toLowerCase().includes(input.toLowerCase())
              }
              loading={objectTypesLoading}
              onChange={handleObjectTypeChange}
              options={objectTypes}
              placeholder={t("knowledgeNetwork.ruleObjectTypePlaceholder")}
              showSearch
              value={objectTypeId || undefined}
            />
          )}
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
    </Drawer>
  );
}
