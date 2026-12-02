/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Form, Input, Select, Spin } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { RuleConditionBuilder } from "@/modules/knowledge-network/components/rule/RuleConditionBuilder";
import { KnowledgeNetworkResourceConfigShell } from "@/modules/knowledge-network/components/shared/KnowledgeNetworkResourceConfigShell";
import { ObjectTypeRemoteFilter } from "@/modules/knowledge-network/components/shared/ObjectTypeRemoteFilter";
import {
  ResourceTagsSelect,
  validateKnowledgeNetworkTags,
} from "@/modules/knowledge-network/components/shared/ResourceTagsSelect";
import { pruneRuleCondition } from "@/modules/knowledge-network/lib/rule-condition";
import { getKnowledgeNetworkObjectTypeDetail } from "@/modules/knowledge-network/services/object-type.service";
import {
  createKnowledgeNetworkRules,
  getKnowledgeNetworkRule,
  updateKnowledgeNetworkRule,
} from "@/modules/knowledge-network/services/rule.service";
import { knowledgeNetworkReturnPath } from "@/modules/knowledge-network/lib/knowledge-network-navigation";
import type {
  RuleCondition,
  RuleMutationPayload,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleFormScene.module.css";

type RuleFormSceneProps = {
  mode: "create" | "edit";
};

const DEFAULT_CONDITION: RuleCondition = {
  operation: "and",
  sub_conditions: [],
};

export function RuleFormScene({ mode }: RuleFormSceneProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { message } = useAppServices();
  const { networkId = "", ruleId = "" } = useParams<{ networkId: string; ruleId?: string }>();
  const [searchParams] = useSearchParams();
  const [form] = Form.useForm<RuleMutationPayload>();
  const [loading, setLoading] = useState(mode === "edit");
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageTitle, setPageTitle] = useState(t("knowledgeNetwork.ruleCreateTitle"));
  const [properties, setProperties] = useState<RulePropertyOption[]>([]);
  const objectTypeId = Form.useWatch("objectTypeId", form);

  const listPath = `/knowledge-network/workspace/${networkId}/rules`;
  const returnPath = knowledgeNetworkReturnPath(networkId, location.state, listPath);

  useEffect(() => {
    if (mode !== "edit" || !networkId || !ruleId) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void getKnowledgeNetworkRule(networkId, ruleId)
      .then((rule) => {
        if (cancelled) return;
        if (!rule) {
          throw new Error(t("common.notFound"));
        }
        form.setFieldsValue({
          name: rule.name,
          tags: rule.tags,
          comment: rule.comment,
          ruleCategory: rule.ruleCategory,
          objectTypeId: rule.objectTypeId,
          riskTypeId: rule.riskTypeId,
          triggerCondition: rule.triggerCondition,
          condition: rule.condition ?? DEFAULT_CONDITION,
          titleTemplate: rule.titleTemplate,
          messageTemplate: rule.messageTemplate,
          level: rule.level,
          status: rule.status,
        });
        setPageTitle(rule.name);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(extractRequestErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [form, mode, networkId, ruleId, t]);

  useEffect(() => {
    const initialObjectTypeId = searchParams.get("objectTypeId");
    if (mode === "create" && initialObjectTypeId) {
      form.setFieldsValue({ objectTypeId: initialObjectTypeId });
    }
  }, [form, mode, searchParams]);

  useEffect(() => {
    if (!networkId || !objectTypeId || objectTypeId === "all") {
      setProperties([]);
      return;
    }
    let cancelled = false;
    void getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId)
      .then((detail) => {
        if (cancelled) return;
        setProperties(
          (detail?.dataProperties ?? []).map((property) => ({
            name: property.name,
            displayName: property.displayName || property.name,
            type: property.type,
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setProperties([]);
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, objectTypeId]);

  const handleSubmit = async () => {
    let values: RuleMutationPayload;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    const condition = pruneRuleCondition(values.condition);
    if (!condition) {
      form.setFields([
        {
          errors: [t("knowledgeNetwork.ruleConditionRootRequired")],
          name: "condition",
        },
      ]);
      return;
    }

    const payload: RuleMutationPayload = {
      ...values,
      objectTypeId: values.objectTypeId === "all" ? "" : values.objectTypeId,
      condition,
    };

    setSubmitting(true);
    try {
      if (mode === "edit" && ruleId) {
        await updateKnowledgeNetworkRule(networkId, ruleId, payload);
      } else {
        await createKnowledgeNetworkRules(networkId, [payload]);
      }
      void message.success(t("common.success"));
      void navigate(mode === "edit" && ruleId ? `${listPath}/${ruleId}/detail` : listPath);
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.loadingState}>
        <Spin />
      </div>
    );
  }

  return (
    <KnowledgeNetworkResourceConfigShell
      actions={
        <AppButton loading={submitting} onClick={() => void handleSubmit()} type="primary">
          {t("common.save")}
        </AppButton>
      }
      onBack={() => {
        void navigate(returnPath);
      }}
      subtitle={
        mode === "create"
          ? t("knowledgeNetwork.ruleCreateDescription")
          : t("knowledgeNetwork.ruleEditDescription")
      }
      title={pageTitle}
    >
      {loadError ? <Alert message={loadError} showIcon type="error" /> : null}
      <div className={styles.formPanel}>
        <Form
          colon={false}
          form={form}
          initialValues={{
            comment: "",
            condition: DEFAULT_CONDITION,
            level: "medium",
            messageTemplate: "",
            name: "",
            ruleCategory: "quality",
            status: "draft",
            tags: [],
            titleTemplate: "",
            triggerCondition: "",
          }}
          labelAlign="left"
          labelCol={{ flex: "160px" }}
          wrapperCol={{ flex: "auto" }}
          onValuesChange={(changedValues: Partial<RuleMutationPayload>) => {
            if (changedValues.objectTypeId !== undefined) {
              form.setFieldsValue({ condition: DEFAULT_CONDITION });
            }
          }}
        >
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
          <Form.Item
            label={t("knowledgeNetwork.ruleObjectTypeLabel")}
            name="objectTypeId"
            rules={[
              {
                message: t("knowledgeNetwork.ruleSelectObjectTypeFirst"),
                required: true,
              },
            ]}
          >
            <ObjectTypeField networkId={networkId} />
          </Form.Item>
          <Form.Item label={t("knowledgeNetwork.ruleCategoryLabel")} name="ruleCategory">
            <RuleCategorySelect />
          </Form.Item>
          <Form.Item label={t("knowledgeNetwork.ruleLevelLabel")} name="level">
            <RuleLevelSelect />
          </Form.Item>
          <Form.Item label={t("knowledgeNetwork.ruleStatusLabel")} name="status">
            <RuleStatusSelect />
          </Form.Item>
          <Form.Item
            label={t("common.tag")}
            name="tags"
            rules={[
              {
                validator: (rule, value) => validateKnowledgeNetworkTags(t, rule, value),
              },
            ]}
          >
            <ResourceTagsSelect />
          </Form.Item>
          <Form.Item label={t("knowledgeNetwork.ruleDescriptionLabel")} name="comment">
            <Input.TextArea autoSize={{ maxRows: 6, minRows: 3 }} maxLength={1000} showCount />
          </Form.Item>
          <Form.Item
            label={t("knowledgeNetwork.ruleTriggerConditionLabel")}
            name="triggerCondition"
          >
            <Input.TextArea
              autoSize={{ maxRows: 6, minRows: 3 }}
              maxLength={1000}
              placeholder={t("knowledgeNetwork.ruleTriggerConditionPlaceholder")}
              showCount
            />
          </Form.Item>
          <Form.Item
            label={t("knowledgeNetwork.ruleStructuredConditionLabel")}
            name="condition"
            rules={[
              {
                validator: (_rule, value: RuleCondition | undefined) => {
                  if (!pruneRuleCondition(value)) {
                    return Promise.reject(
                      new Error(t("knowledgeNetwork.ruleConditionRootRequired")),
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <RuleConditionBuilder properties={properties} />
          </Form.Item>
          <Form.Item
            extra={t("knowledgeNetwork.ruleTemplateHint")}
            label={t("knowledgeNetwork.ruleTitleTemplateLabel")}
            name="titleTemplate"
          >
            <Input maxLength={255} />
          </Form.Item>
          <Form.Item
            extra={t("knowledgeNetwork.ruleTemplateHint")}
            label={t("knowledgeNetwork.ruleMessageTemplateLabel")}
            name="messageTemplate"
          >
            <Input.TextArea autoSize={{ maxRows: 6, minRows: 3 }} maxLength={2000} />
          </Form.Item>
          <Form.Item label="risk_type_id" name="riskTypeId" hidden>
            <Input />
          </Form.Item>
        </Form>
      </div>
    </KnowledgeNetworkResourceConfigShell>
  );
}

function ObjectTypeField({
  networkId,
  onChange,
  value,
}: {
  networkId: string;
  onChange?: (value: string) => void;
  value?: string;
}) {
  const { t } = useTranslation();
  return (
    <ObjectTypeRemoteFilter
      label={t("knowledgeNetwork.ruleObjectTypeLabel")}
      networkId={networkId}
      onChange={(nextValue) => onChange?.(nextValue)}
      value={value ?? "all"}
    />
  );
}

function RuleCategorySelect() {
  const { t } = useTranslation();
  return (
    <SelectPlaceholder
      options={[
        { label: t("knowledgeNetwork.ruleCategoryQuality"), value: "quality" },
        { label: t("knowledgeNetwork.ruleCategoryCompliance"), value: "compliance" },
        { label: t("knowledgeNetwork.ruleCategoryRisk"), value: "risk" },
      ]}
    />
  );
}

function RuleLevelSelect() {
  const { t } = useTranslation();
  return (
    <SelectPlaceholder
      options={[
        { label: t("knowledgeNetwork.ruleLevelLow"), value: "low" },
        { label: t("knowledgeNetwork.ruleLevelMedium"), value: "medium" },
        { label: t("knowledgeNetwork.ruleLevelHigh"), value: "high" },
        { label: t("knowledgeNetwork.ruleLevelCritical"), value: "critical" },
      ]}
    />
  );
}

function RuleStatusSelect() {
  const { t } = useTranslation();
  return (
    <SelectPlaceholder
      options={[
        { label: t("knowledgeNetwork.ruleStatusDraft"), value: "draft" },
        { label: t("knowledgeNetwork.ruleStatusEnabled"), value: "enabled" },
        { label: t("knowledgeNetwork.ruleStatusDisabled"), value: "disabled" },
      ]}
    />
  );
}

function SelectPlaceholder({ options }: { options: Array<{ label: string; value: string }> }) {
  return <Select options={options} />;
}
