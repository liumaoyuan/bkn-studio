/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, Button, Input, Modal, Radio, Select, Space, Tag } from "antd";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { getToolDetail } from "@/modules/execution-factory/services/tool.service";
import {
  emptyRuleAction,
  emptyRuleActionValue,
  isRuleActionValueEmpty,
  RULE_ACTION_KINDS,
} from "@/modules/knowledge-network/lib/rule-action";
import { ruleScopeKey } from "@/modules/knowledge-network/lib/rule-condition";
import { getKnowledgeNetworkActionTypeDetail } from "@/modules/knowledge-network/services/action-type.service";
import { getKnowledgeNetworkObjectTypeDetail } from "@/modules/knowledge-network/services/object-type.service";
import type {
  RuleAction,
  RuleActionKind,
  RuleActionPropertyValue,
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
  // The action is absent until the user picks one, so every draft starts without a default.
  const action = value;
  const [targetProperties, setTargetProperties] = useState<RulePropertyOption[]>([]);
  // The object type the loaded properties belong to. Switching types keeps the previous list for a
  // render, and the dialog must not open with properties from the type the user just left.
  const [targetPropertiesObjectTypeId, setTargetPropertiesObjectTypeId] = useState("");
  const [actionTypeParameters, setActionTypeParameters] = useState<string[]>([]);
  const [functionParameters, setFunctionParameters] = useState<string[]>([]);
  const [createPropertyEditorOpen, setCreatePropertyEditorOpen] = useState(false);
  const [createPropertyDraft, setCreatePropertyDraft] = useState<RuleActionPropertyValue[]>([]);
  const [createPropertyError, setCreatePropertyError] = useState<string | null>(null);

  const emit = (next: RuleAction) => onChange?.(next);

  // Both create_object and update_property pick from the target object type's properties; only the
  // latter forbids primary keys, because updating one would change the instance identity.
  const targetObjectTypeId =
    action?.kind === "create_object"
      ? action.objectTypeId
      : action?.kind === "update_property"
        ? action.updateTargetTypeId
        : "";
  useEffect(() => {
    if (!targetObjectTypeId) {
      setTargetProperties([]);
      setTargetPropertiesObjectTypeId("");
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
          setTargetPropertiesObjectTypeId(targetObjectTypeId);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTargetProperties([]);
          setTargetPropertiesObjectTypeId(targetObjectTypeId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, targetObjectTypeId]);

  const actionTypeId = action?.kind === "execute_operation" ? action.actionTypeId : undefined;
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
    action?.kind === "execute_operation" && action.targetType === "function"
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
    action?.kind === "execute_operation"
      ? action.targetType === "function"
        ? functionParameters
        : actionTypeParameters
      : [];

  const updateTargetKey = ruleScopeKey(
    action?.kind === "update_property" ? action.updateTargetRelationTypeId : undefined,
    action?.kind === "update_property" ? action.updateTargetRelationDirection : undefined,
  );
  const updateTargetValid =
    action?.kind === "update_property" &&
    Boolean(action.updateTargetTypeId) &&
    updateTargetOptions.some(
      (option) =>
        option.key === updateTargetKey && option.objectTypeId === action.updateTargetTypeId,
    );
  const updateProperties = targetProperties.filter((property) => !property.primaryKey);

  const createObjectTypeLabel =
    action?.kind === "create_object"
      ? (objectTypes.find((option) => option.value === action.objectTypeId)?.label ??
        action.objectTypeId)
      : "";

  // The create dialog edits one row per data property of the chosen object type. Rows are keyed by
  // property name, and a primary key is the only property the store refuses to create without.
  const openCreatePropertyEditor = () => {
    if (action?.kind !== "create_object" || targetPropertiesObjectTypeId !== action.objectTypeId) {
      return;
    }
    setCreatePropertyDraft(
      targetProperties.map((property) => {
        const configured = action.properties.find(
          (entry) => entry.property === property.name,
        )?.value;
        return {
          property: property.name,
          // The dialog edits constants only; a previously configured property reference starts blank.
          value: configured?.kind === "const" ? configured : emptyRuleActionValue(),
        };
      }),
    );
    setCreatePropertyError(null);
    setCreatePropertyEditorOpen(true);
  };

  const confirmCreatePropertyEditor = () => {
    if (action?.kind !== "create_object") {
      return;
    }
    const propertyName = (entry: RuleActionPropertyValue) =>
      targetProperties.find((property) => property.name === entry.property)?.displayName ||
      entry.property;
    const missing = createPropertyDraft.filter((entry) => {
      const property = targetProperties.find((item) => item.name === entry.property);
      return property?.primaryKey === true && isRuleActionValueEmpty(entry.value);
    });
    if (missing.length > 0) {
      setCreatePropertyError(
        t("knowledgeNetwork.ruleActionCreateObjectRequiredMissing", {
          properties: missing.map(propertyName).join(", "),
        }),
      );
      return;
    }
    // Optional properties left empty are simply not created; the store fills its own defaults.
    emit({
      ...action,
      properties: createPropertyDraft.filter((entry) => !isRuleActionValueEmpty(entry.value)),
    });
    setCreatePropertyEditorOpen(false);
  };

  return (
    <div className={styles.editor}>
      <Select
        className={styles.kindSelect}
        disabled={disabled}
        onChange={(kind: RuleActionKind) => {
          setCreatePropertyEditorOpen(false);
          emit(emptyRuleAction(kind));
        }}
        options={RULE_ACTION_KINDS.map((kind) => ({
          label: t(`knowledgeNetwork.${ACTION_KIND_LABEL_KEY[kind]}`),
          value: kind,
        }))}
        placeholder={t("knowledgeNetwork.ruleActionKindPlaceholder")}
        value={action?.kind}
      />

      {action?.kind === "text" ? (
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

      {action?.kind === "create_object" ? (
        <div className={styles.section}>
          <Select
            disabled={disabled}
            onChange={(objectTypeId) => {
              setCreatePropertyEditorOpen(false);
              emit({ ...action, objectTypeId, properties: [] });
            }}
            options={objectTypes}
            placeholder={t("knowledgeNetwork.ruleActionCreateObjectTypePlaceholder")}
            showSearch
            optionFilterProp="label"
            value={action.objectTypeId || undefined}
          />
          <Space align="center" wrap>
            <Button
              disabled={
                disabled ||
                !action.objectTypeId ||
                targetProperties.length === 0 ||
                targetPropertiesObjectTypeId !== action.objectTypeId
              }
              icon={<EditOutlined />}
              onClick={openCreatePropertyEditor}
              size="small"
            >
              {t("knowledgeNetwork.ruleActionCreateObjectEditProperties")}
            </Button>
            {action.properties.length > 0 ? (
              <Space size={4} wrap>
                {action.properties.map((entry) => (
                  <Tag key={entry.property}>
                    {targetProperties.find((property) => property.name === entry.property)
                      ?.displayName || entry.property}
                  </Tag>
                ))}
              </Space>
            ) : (
              <span className={styles.hint}>
                {t("knowledgeNetwork.ruleActionCreateObjectPropertiesEmpty")}
              </span>
            )}
          </Space>
        </div>
      ) : null}

      {action?.kind === "update_property" ? (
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

      {action?.kind === "execute_operation" ? (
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

      <Modal
        cancelText={t("common.cancel")}
        okText={t("common.confirm")}
        onCancel={() => setCreatePropertyEditorOpen(false)}
        onOk={confirmCreatePropertyEditor}
        open={createPropertyEditorOpen && action?.kind === "create_object"}
        title={t("knowledgeNetwork.ruleActionCreateObjectPropertiesTitle", {
          objectType: createObjectTypeLabel,
        })}
        width={720}
      >
        {createPropertyError ? (
          <Alert
            className={styles.modalAlert}
            message={createPropertyError}
            showIcon
            type="error"
          />
        ) : null}
        <div className={styles.propertyList}>
          {createPropertyDraft.map((entry, index) => {
            const property = targetProperties.find((item) => item.name === entry.property);
            return (
              <div className={styles.propertyRow} key={entry.property}>
                <span className={styles.propertyLabel}>
                  <span>{property?.displayName || entry.property}</span>
                  {property?.primaryKey ? (
                    <span className={styles.requiredMark}>
                      {t("knowledgeNetwork.ruleActionCreateObjectRequired")}
                    </span>
                  ) : null}
                </span>
                <Input
                  disabled={disabled}
                  onChange={(event) =>
                    setCreatePropertyDraft((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index
                          ? {
                              ...item,
                              value: { kind: "const", value: event.target.value },
                            }
                          : item,
                      ),
                    )
                  }
                  placeholder={t("knowledgeNetwork.ruleActionValueConstPlaceholder")}
                  value={
                    entry.value.kind === "const" && entry.value.value != null
                      ? String(entry.value.value)
                      : ""
                  }
                />
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
