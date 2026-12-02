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
import { RuleEnumConclusionEditor } from "@/modules/knowledge-network/components/rule/RuleEnumConclusionEditor";
import { KnowledgeNetworkResourceConfigShell } from "@/modules/knowledge-network/components/shared/KnowledgeNetworkResourceConfigShell";
import {
  ResourceTagsSelect,
  validateKnowledgeNetworkTags,
} from "@/modules/knowledge-network/components/shared/ResourceTagsSelect";
import {
  emptyRuleEnumConclusion,
  type RuleEnumConclusionValue,
} from "@/modules/knowledge-network/lib/rule-enum";
import { getKnowledgeNetworkObjectTypeDetail } from "@/modules/knowledge-network/services/object-type.service";
import {
  createKnowledgeNetworkRules,
  getKnowledgeNetworkRule,
  updateKnowledgeNetworkRule,
} from "@/modules/knowledge-network/services/rule.service";
import { knowledgeNetworkReturnPath } from "@/modules/knowledge-network/lib/knowledge-network-navigation";
import type {
  RuleMutationPayload,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleFormScene.module.css";

type RuleFormSceneProps = {
  mode: "create" | "edit";
};

type RuleFormValues = Omit<RuleMutationPayload, "enumOptions" | "branches" | "defaultResult"> & {
  enumConclusion?: RuleEnumConclusionValue;
};

export function RuleFormScene({ mode }: RuleFormSceneProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { message } = useAppServices();
  const { networkId = "", ruleId = "" } = useParams<{ networkId: string; ruleId?: string }>();
  const [searchParams] = useSearchParams();
  const [form] = Form.useForm<RuleFormValues>();
  const [loading, setLoading] = useState(mode === "edit");
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageTitle, setPageTitle] = useState(t("knowledgeNetwork.ruleCreateTitle"));
  const [properties, setProperties] = useState<RulePropertyOption[]>([]);
  const [objectTypeId, setObjectTypeId] = useState(() => searchParams.get("objectTypeId") ?? "");
  const [objectTypeName, setObjectTypeName] = useState("");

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
        setObjectTypeId(rule.objectTypeId);
        form.setFieldsValue({
          name: rule.name,
          tags: rule.tags,
          comment: rule.comment,
          riskTypeId: rule.riskTypeId,
          triggerCondition: rule.triggerCondition,
          enumConclusion: {
            options: rule.enumOptions,
            branches: rule.branches,
            defaultResult: rule.defaultResult,
          },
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
    if (!networkId || !objectTypeId) {
      setProperties([]);
      setObjectTypeName("");
      return;
    }
    let cancelled = false;
    void getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId)
      .then((detail) => {
        if (cancelled) return;
        setObjectTypeName(detail?.name ?? "");
        setProperties(
          (detail?.dataProperties ?? []).map((property) => ({
            name: property.name,
            displayName: property.displayName || property.name,
            type: property.type,
          })),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setObjectTypeName("");
          setProperties([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, objectTypeId]);

  const handleSubmit = async () => {
    let values: RuleFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    const enumConclusion = values.enumConclusion;
    if (!enumConclusion) {
      form.setFields([
        { errors: [t("knowledgeNetwork.ruleEnumOptionRequired")], name: "enumConclusion" },
      ]);
      return;
    }

    const payload: RuleMutationPayload = {
      ...values,
      objectTypeId,
      condition: undefined,
      conclusionType: "enum",
      enumOptions: enumConclusion.options.map((option) => ({
        ...option,
        label: option.label || option.value,
      })),
      branches: enumConclusion.branches,
      defaultResult: enumConclusion.defaultResult,
      titleTemplate: "",
      messageTemplate: "",
      level: "medium",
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
        <AppButton
          disabled={!objectTypeId}
          loading={submitting}
          onClick={() => void handleSubmit()}
          type="primary"
        >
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
      {!objectTypeId ? (
        <Alert
          className={styles.objectTypeMissing}
          message={t("knowledgeNetwork.ruleSelectObjectTypeFirst")}
          showIcon
          type="warning"
        />
      ) : null}
      <div className={styles.formPanel}>
        <Form
          colon={false}
          form={form}
          initialValues={{
            comment: "",
            enumConclusion: emptyRuleEnumConclusion(),
            name: "",
            status: "draft",
            tags: [],
            triggerCondition: "",
          }}
          labelAlign="left"
          labelCol={{ flex: "160px" }}
          wrapperCol={{ flex: "auto" }}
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
          <Form.Item label={t("knowledgeNetwork.ruleObjectTypeLabel")}>
            <Input disabled value={objectTypeName || objectTypeId} />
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
            label={t("knowledgeNetwork.ruleEnumConclusionLabel")}
            name="enumConclusion"
            rules={[
              {
                validator: (_rule, value: RuleEnumConclusionValue | undefined) => {
                  if (!value || value.options.length === 0) {
                    return Promise.reject(new Error(t("knowledgeNetwork.ruleEnumOptionRequired")));
                  }
                  if (value.branches.length === 0) {
                    return Promise.reject(new Error(t("knowledgeNetwork.ruleEnumBranchRequired")));
                  }
                  if (!value.defaultResult) {
                    return Promise.reject(new Error(t("knowledgeNetwork.ruleEnumDefaultRequired")));
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <RuleEnumConclusionEditor properties={properties} />
          </Form.Item>
          <Form.Item label="risk_type_id" name="riskTypeId" hidden>
            <Input />
          </Form.Item>
        </Form>
      </div>
    </KnowledgeNetworkResourceConfigShell>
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
