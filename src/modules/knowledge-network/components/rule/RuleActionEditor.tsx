/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Input, Radio, Select, Space } from "antd";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { getToolDetail } from "@/modules/execution-factory/services/tool.service";
import {
  emptyRuleAction,
  emptyRuleActionValue,
  RULE_ACTION_KINDS,
} from "@/modules/knowledge-network/lib/rule-action";
import { ruleScopeKey } from "@/modules/knowledge-network/lib/rule-condition";
import { getKnowledgeNetworkActionTypeDetail } from "@/modules/knowledge-network/services/action-type.service";
import { getKnowledgeNetworkObjectTypeDetail } from "@/modules/knowledge-network/services/object-type.service";
import type {
  RuleAction,
  RuleActionKind,
  RuleActionValueSource,
  RulePropertyOption,
  RuleRelationDirection,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleActionEditor.module.css";

export type RuleActionOption = { label: string; value: string };

export type RuleActionFunctionOption = {
  boxId: string;
  label: string;
  toolId: string;
  toolName: string;
};

/** A scope an update action may target: the subject or a scope referenced by the condition. */
export type RuleActionUpdateTargetOption = {
  key: string;
  /** Rendered label; related targets show the class name first and a muted relation suffix. */
  label: ReactNode;
  objectTypeId: string;
  relationTypeId?: string;
  relationDirection?: RuleRelationDirection;
};

type Props = {
  actionTypes: RuleActionOption[];
  branchProperties: RulePropertyOption[];
  disabled?: boolean;
  functions: RuleActionFunctionOption[];
  networkId: string;
  objectTypes: RuleActionOption[];
  onChange?: (action: RuleAction) => void;
  /** Scopes the branch condition already uses; an update target must be one of them. */
  updateTargetOptions?: RuleActionUpdateTargetOption[];
  value?: RuleAction;
};

const ACTION_KIND_LABEL_KEY: Record<RuleActionKind, string> = {
  create_object: "ruleActionKindCreateObject",
  execute_operation: "ruleActionKindExecuteOperation",
  text: "ruleActionKindText",
  update_property: "ruleActionKindUpdateProperty",
};

/** A constant or a property of the matched subject instance. */
function ActionValueEditor({
  disabled,
  onChange,
  subjectProperties,
  value,
}: {
  disabled?: boolean;
  onChange: (value: RuleActionValueSource) => void;
  subjectProperties: RulePropertyOption[];
  value: RuleActionValueSource;
}) {
  const { t } = useTranslation();
  return (
    <Space.Compact>
      <Radio.Group
        disabled={disabled}
        onChange={(event) => {
          const kind = event.target.value as RuleActionValueSource["kind"];
          onChange(kind === "const" ? emptyRuleActionValue() : { kind, property: "" });
        }}
        optionType="button"
        options={[
          { label: t("knowledgeNetwork.ruleActionValueConst"), value: "const" },
          {
            label: t("knowledgeNetwork.ruleActionValueInstanceProperty"),
            value: "instance_property",
          },
        ]}
        size="small"
        value={value.kind}
      />
      {value.kind === "const" ? (
        <Input
          disabled={disabled}
          onChange={(event) => onChange({ kind: "const", value: event.target.value })}
          placeholder={t("knowledgeNetwork.ruleActionValueConstPlaceholder")}
          value={value.value === null ? "" : String(value.value)}
        />
      ) : (
        <Select
          disabled={disabled}
          onChange={(property) => onChange({ kind: "instance_property", property })}
          options={subjectProperties.map((property) => ({
            label: property.displayName || property.name,
            value: property.name,
          }))}
          placeholder={t("knowledgeNetwork.ruleActionValuePropertyPlaceholder")}
          showSearch
          optionFilterProp="label"
          value={value.property || undefined}
        />
      )}
    </Space.Compact>
  );
}

export function RuleActionEditor({
  actionTypes,
  branchProperties,
  disabled,
  functions,
  networkId,
  objectTypes,
  onChange,
  updateTargetOptions = [],
  value,
}: Props) {
  const { t } = useTranslation();
  const action = value ?? emptyRuleAction();
  const [targetProperties, setTargetProperties] = useState<RulePropertyOption[]>([]);
  const [actionTypeParameters, setActionTypeParameters] = useState<string[]>([]);
  const [functionParameters, setFunctionParameters] = useState<string[]>([]);

  const emit = (next: RuleAction) => onChange?.(next);

  // Both create_object and update_property pick from the target object type's properties; only the
  // latter forbids primary keys, because updating one would change the instance identity.
  const targetObjectTypeId =
    action.kind === "create_object"
      ? action.objectTypeId
      : action.kind === "update_property"
        ? action.updateTargetTypeId
        : "";
  useEffect(() => {
    if (!targetObjectTypeId) {
      setTargetProperties([]);
      return;
    }
    let cancelled = false;
    void getKnowledgeNetworkObjectTypeDetail(networkId, targetObjectTypeId)
      .then((detail) => {
        if (!cancelled) {
          setTargetProperties(
            (detail?.dataProperties ?? []).map((property) => ({
              displayName: property.displayName || property.name,
              name: property.name,
              primaryKey: property.primaryKey,
              type: property.type,
            })),
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTargetProperties([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, targetObjectTypeId]);

  const actionTypeId = action.kind === "execute_operation" ? action.actionTypeId : undefined;
  useEffect(() => {
    if (!actionTypeId) {
      setActionTypeParameters([]);
      return;
    }
    let cancelled = false;
    void getKnowledgeNetworkActionTypeDetail(networkId, actionTypeId)
      .then((detail) => {
        if (!cancelled) {
          setActionTypeParameters(
            (detail?.executionConfig.parameters ?? [])
              .map((parameter) => parameter.name)
              .filter(Boolean),
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setActionTypeParameters([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [actionTypeId, networkId]);

  const functionRef =
    action.kind === "execute_operation" && action.targetType === "function"
      ? action.function
      : undefined;
  useEffect(() => {
    if (!functionRef?.boxId || !functionRef.toolId) {
      setFunctionParameters([]);
      return;
    }
    let cancelled = false;
    void getToolDetail(functionRef.boxId, functionRef.toolId, { skipErrorToast: true })
      .then((detail) => {
        if (!cancelled) {
          setFunctionParameters(
            (detail.functionInput?.inputs ?? []).map((input) => input.name ?? "").filter(Boolean),
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFunctionParameters([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [functionRef?.boxId, functionRef?.toolId]);

  const functionOptions = useMemo(
    () =>
      functions.map((item) => ({
        label: item.label,
        value: `${item.boxId}:${item.toolId}`,
      })),
    [functions],
  );

  const parameterNames =
    action.kind === "execute_operation"
      ? action.targetType === "function"
        ? functionParameters
        : actionTypeParameters
      : [];

  const updateTargetKey = ruleScopeKey(
    action.kind === "update_property" ? action.updateTargetRelationTypeId : undefined,
    action.kind === "update_property" ? action.updateTargetRelationDirection : undefined,
  );
  const updateTargetValid =
    action.kind === "update_property" &&
    Boolean(action.updateTargetTypeId) &&
    updateTargetOptions.some(
      (option) =>
        option.key === updateTargetKey && option.objectTypeId === action.updateTargetTypeId,
    );
  const updateProperties = targetProperties.filter((property) => !property.primaryKey);

  return (
    <div className={styles.editor}>
      <Select
        className={styles.kindSelect}
        disabled={disabled}
        onChange={(kind: RuleActionKind) => emit(emptyRuleAction(kind))}
        options={RULE_ACTION_KINDS.map((kind) => ({
          label: t(`knowledgeNetwork.${ACTION_KIND_LABEL_KEY[kind]}`),
          value: kind,
        }))}
        value={action.kind}
      />

      {action.kind === "text" ? (
        <div className={styles.section}>
          <Input.TextArea
            autoSize={{ maxRows: 4, minRows: 2 }}
            disabled={disabled}
            onChange={(event) => emit({ kind: "text", template: event.target.value })}
            placeholder={t("knowledgeNetwork.ruleActionTextPlaceholder")}
            value={action.template}
          />
          <span className={styles.hint}>{t("knowledgeNetwork.ruleActionTemplateHint")}</span>
        </div>
      ) : null}

      {action.kind === "create_object" ? (
        <div className={styles.section}>
          <Select
            disabled={disabled}
            onChange={(objectTypeId) => emit({ ...action, objectTypeId, properties: [] })}
            options={objectTypes}
            placeholder={t("knowledgeNetwork.ruleActionCreateObjectTypePlaceholder")}
            showSearch
            optionFilterProp="label"
            value={action.objectTypeId || undefined}
          />
          {action.properties.map((entry, index) => (
            <Space align="start" className={styles.mappingRow} key={index} wrap>
              <Select
                disabled={disabled}
                onChange={(property) =>
                  emit({
                    ...action,
                    properties: action.properties.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, property } : item,
                    ),
                  })
                }
                options={targetProperties.map((property) => ({
                  label: property.displayName || property.name,
                  value: property.name,
                }))}
                placeholder={t("knowledgeNetwork.ruleActionCreateObjectPropertyLabel")}
                showSearch
                optionFilterProp="label"
                value={entry.property || undefined}
              />
              <ActionValueEditor
                disabled={disabled}
                onChange={(nextValue) =>
                  emit({
                    ...action,
                    properties: action.properties.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, value: nextValue } : item,
                    ),
                  })
                }
                subjectProperties={branchProperties}
                value={entry.value}
              />
              <Button
                danger
                disabled={disabled}
                icon={<DeleteOutlined />}
                onClick={() =>
                  emit({
                    ...action,
                    properties: action.properties.filter((_, itemIndex) => itemIndex !== index),
                  })
                }
                size="small"
                type="text"
              />
            </Space>
          ))}
          <Button
            disabled={disabled}
            icon={<PlusOutlined />}
            onClick={() =>
              emit({
                ...action,
                properties: [...action.properties, { property: "", value: emptyRuleActionValue() }],
              })
            }
            size="small"
            type="link"
          >
            {t("knowledgeNetwork.ruleActionCreateObjectAddProperty")}
          </Button>
        </div>
      ) : null}

      {action.kind === "update_property" ? (
        <div className={styles.section}>
          <Select
            disabled={disabled}
            onChange={(key: string) => {
              const option = updateTargetOptions.find((item) => item.key === key);
              emit({
                ...action,
                properties: [],
                updateTargetRelationDirection: option?.relationDirection,
                updateTargetRelationTypeId: option?.relationTypeId,
                updateTargetTypeId: option?.objectTypeId ?? "",
              });
            }}
            options={updateTargetOptions.map((option) => ({
              label: option.label,
              value: option.key,
            }))}
            placeholder={t("knowledgeNetwork.ruleActionUpdateTargetPlaceholder")}
            status={updateTargetValid ? undefined : "error"}
            value={
              updateTargetValid
                ? updateTargetKey
                : action.updateTargetTypeId
                  ? updateTargetKey
                  : undefined
            }
          />
          {action.properties.map((entry, index) => (
            <Space align="start" className={styles.mappingRow} key={index} wrap>
              <Select
                className={styles.propertySelect}
                disabled={disabled}
                onChange={(property) =>
                  emit({
                    ...action,
                    properties: action.properties.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, property } : item,
                    ),
                  })
                }
                options={updateProperties.map((property) => ({
                  label: property.displayName || property.name,
                  value: property.name,
                }))}
                placeholder={t("knowledgeNetwork.ruleActionCreateObjectPropertyLabel")}
                showSearch
                optionFilterProp="label"
                value={entry.property || undefined}
              />
              <Input
                className={styles.valueInput}
                disabled={disabled}
                onChange={(event) =>
                  emit({
                    ...action,
                    properties: action.properties.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, value: { kind: "const", value: event.target.value } }
                        : item,
                    ),
                  })
                }
                placeholder={t("knowledgeNetwork.ruleActionValueConstPlaceholder")}
                value={
                  entry.value.kind === "const" && entry.value.value != null
                    ? String(entry.value.value)
                    : ""
                }
              />
              <Button
                danger
                disabled={disabled}
                icon={<DeleteOutlined />}
                onClick={() =>
                  emit({
                    ...action,
                    properties: action.properties.filter((_, itemIndex) => itemIndex !== index),
                  })
                }
                size="small"
                type="text"
              />
            </Space>
          ))}
          <Button
            disabled={disabled}
            icon={<PlusOutlined />}
            onClick={() =>
              emit({
                ...action,
                properties: [...action.properties, { property: "", value: emptyRuleActionValue() }],
              })
            }
            size="small"
            type="link"
          >
            {t("knowledgeNetwork.ruleActionUpdateAddProperty")}
          </Button>
          <span className={styles.hint}>{t("knowledgeNetwork.ruleActionUpdateTargetHint")}</span>
        </div>
      ) : null}

      {action.kind === "execute_operation" ? (
        <div className={styles.section}>
          <Radio.Group
            disabled={disabled}
            onChange={(event) => {
              const targetType = event.target.value as "action_type" | "function";
              emit({ ...action, actionTypeId: undefined, function: undefined, targetType });
            }}
            optionType="button"
            options={[
              {
                label: t("knowledgeNetwork.ruleActionExecuteTargetActionType"),
                value: "action_type",
              },
              { label: t("knowledgeNetwork.ruleActionExecuteTargetFunction"), value: "function" },
            ]}
            value={action.targetType}
          />
          {action.targetType === "action_type" ? (
            <Select
              disabled={disabled}
              onChange={(actionTypeId) => emit({ ...action, actionTypeId, parameters: [] })}
              options={actionTypes}
              placeholder={t("knowledgeNetwork.ruleActionExecuteActionTypePlaceholder")}
              showSearch
              optionFilterProp="label"
              value={action.actionTypeId || undefined}
            />
          ) : (
            <Select
              disabled={disabled}
              notFoundContent={t("knowledgeNetwork.ruleActionExecuteFunctionEmpty")}
              onChange={(key: string) => {
                const selected = functions.find((item) => `${item.boxId}:${item.toolId}` === key);
                emit({
                  ...action,
                  function: selected
                    ? {
                        boxId: selected.boxId,
                        toolId: selected.toolId,
                        toolName: selected.toolName,
                      }
                    : undefined,
                  parameters: [],
                });
              }}
              options={functionOptions}
              placeholder={t("knowledgeNetwork.ruleActionExecuteFunctionPlaceholder")}
              showSearch
              optionFilterProp="label"
              value={
                action.function ? `${action.function.boxId}:${action.function.toolId}` : undefined
              }
            />
          )}
          {action.parameters.map((entry, index) => (
            <Space align="start" className={styles.mappingRow} key={index} wrap>
              <Select
                disabled={disabled}
                onChange={(name) =>
                  emit({
                    ...action,
                    parameters: action.parameters.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, name } : item,
                    ),
                  })
                }
                options={parameterNames.map((name) => ({ label: name, value: name }))}
                placeholder={t("knowledgeNetwork.ruleActionParameterNameLabel")}
                showSearch
                optionFilterProp="label"
                value={entry.name || undefined}
              />
              <ActionValueEditor
                disabled={disabled}
                onChange={(nextValue) =>
                  emit({
                    ...action,
                    parameters: action.parameters.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, value: nextValue } : item,
                    ),
                  })
                }
                subjectProperties={branchProperties}
                value={entry.value}
              />
              <Button
                danger
                disabled={disabled}
                icon={<DeleteOutlined />}
                onClick={() =>
                  emit({
                    ...action,
                    parameters: action.parameters.filter((_, itemIndex) => itemIndex !== index),
                  })
                }
                size="small"
                type="text"
              />
            </Space>
          ))}
          <Button
            disabled={disabled}
            icon={<PlusOutlined />}
            onClick={() =>
              emit({
                ...action,
                parameters: [...action.parameters, { name: "", value: emptyRuleActionValue() }],
              })
            }
            size="small"
            type="link"
          >
            {t("knowledgeNetwork.ruleActionAddParameter")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
