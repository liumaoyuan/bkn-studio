/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Input, Segmented, Select, Space } from "antd";
import { useTranslation } from "react-i18next";

import { RuleScopeOptionLabel } from "@/modules/knowledge-network/components/rule/RuleScopeOptionLabel";
import {
  RULE_OPERATORS,
  coerceRuleConditionValue,
  comparisonText,
  collectRuleConditionLeaves,
  createRuleGroup,
  createRuleLeaf,
  deriveRuleSubjectObjectTypeId,
  isRuleLogicalOperation,
  normalizeRuleCondition,
  ruleOperatorKind,
  ruleScopeKey,
  ruleScopeOptionText,
} from "@/modules/knowledge-network/lib/rule-condition";
import type { RuleScopeOption } from "@/modules/knowledge-network/lib/rule-condition";
import type {
  RuleCondition,
  RuleConditionValue,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleConditionBuilder.module.css";

export type RuleConditionObjectTypeOption = { label: string; value: string };

type RuleConditionBuilderProps = {
  /** Subject used when the branch already knows it but has no condition leaf yet. */
  defaultSubjectObjectTypeId?: string;
  disabled?: boolean;
  /** Every object type of the knowledge network; used to pick the branch subject. */
  objectTypes: RuleConditionObjectTypeOption[];
  propertiesByObjectType: Record<string, RulePropertyOption[]>;
  /** Subject scope plus one entry per direct relation; empty until the subject is known. */
  scopeOptions?: RuleScopeOption[];
  value?: RuleCondition;
  onChange?: (condition: RuleCondition) => void;
};

type GroupEditorProps = {
  disabled?: boolean;
  depth: number;
  /** The depth-first first leaf: it is the only row allowed to (re)select the subject. */
  firstLeaf?: RuleCondition;
  node: RuleCondition;
  objectTypes: RuleConditionObjectTypeOption[];
  propertiesByObjectType: Record<string, RulePropertyOption[]>;
  scopeOptions: RuleScopeOption[];
  subjectObjectTypeId?: string;
  onChange: (condition: RuleCondition) => void;
};

type LeafEditorProps = {
  disabled?: boolean;
  firstLeaf?: RuleCondition;
  node: RuleCondition;
  objectTypes: RuleConditionObjectTypeOption[];
  propertiesByObjectType: Record<string, RulePropertyOption[]>;
  scopeOptions: RuleScopeOption[];
  onChange: (condition: RuleCondition) => void;
};

function pairValueAt(value: RuleConditionValue[], index: number): string | number | boolean {
  const item = value[index];
  if (Array.isArray(item) || item === null || item === undefined) {
    return "";
  }
  return item;
}

function objectTypeLabel(objectTypes: RuleConditionObjectTypeOption[], id?: string): string {
  if (!id) {
    return "";
  }
  return objectTypes.find((item) => item.value === id)?.label ?? id;
}

/** Clears the field/operator/value of a leaf while keeping its scope; used when the scope changes. */
function withScope(
  node: RuleCondition,
  scope: Pick<RuleCondition, "object_type_id" | "relation_type_id" | "relation_direction">,
): RuleCondition {
  return {
    ...node,
    ...scope,
    value_from: "const",
    compare_property: undefined,
    field: undefined,
    operation: undefined,
    value: undefined,
  };
}

function RuleLeafEditor({
  disabled,
  firstLeaf,
  node,
  objectTypes,
  propertiesByObjectType,
  scopeOptions,
  onChange,
}: LeafEditorProps) {
  const { t } = useTranslation();
  const properties = propertiesByObjectType[node.object_type_id ?? ""] ?? [];
  const property = properties.find((item) => item.name === node.field);
  const kind = ruleOperatorKind(node.operation);
  const value: RuleConditionValue[] = Array.isArray(node.value) ? node.value : [];

  // The first row defines the branch subject, so it always offers every object type. Other rows
  // choose a scope: the subject itself or one directly related object type.
  const useObjectTypePicker = node === firstLeaf || scopeOptions.length === 0;
  const currentScopeKey =
    node.relation_type_id || node.object_type_id
      ? ruleScopeKey(node.relation_type_id, node.relation_direction)
      : undefined;

  const selectableScopes = scopeOptions;
  const scopeOptionsForSelect = selectableScopes.map((option) => {
    const labels = { objectType: objectTypeLabel(objectTypes, option.objectTypeId) };
    return {
      label: <RuleScopeOptionLabel objectType={labels.objectType} option={option} />,
      // Search still matches plain text because the label is a node.
      searchText: ruleScopeOptionText(option, labels),
      value: option.key,
    };
  });

  const changeField = (field: string) => {
    onChange({ ...node, field, value: undefined, value_from: "const", compare_property: undefined });
  };

  const changeOperation = (operation: string) => {
    const nextKind = ruleOperatorKind(operation);
    const nextValue = nextKind === "list" ? [] : nextKind === "pair" ? ["", ""] : undefined;
    if (node.compare_property && ["==", "!=", ">", ">=", "<", "<="].includes(operation)) {
      onChange({ ...node, operation });
    } else {
      onChange({ ...node, operation, value: nextValue, value_from: "const", compare_property: undefined });
    }
  };

  return (
    <Space align="start" className={styles.leafRow} size={8} wrap>
      {useObjectTypePicker ? (
        <Select
          className={styles.scopeSelect}
          disabled={disabled}
          onChange={(objectTypeId) =>
            onChange(
              withScope(node, {
                object_type_id: objectTypeId,
                relation_direction: undefined,
                relation_type_id: undefined,
              }),
            )
          }
          optionFilterProp="label"
          options={objectTypes}
          placeholder={t("knowledgeNetwork.ruleConditionScopePlaceholder")}
          showSearch
          value={node.object_type_id || undefined}
        />
      ) : (
        <Select
          className={styles.scopeSelect}
          disabled={disabled}
          onChange={(key: string) => {
            const option = selectableScopes.find((item) => item.key === key);
            if (!option) {
              return;
            }
            onChange(
              withScope(node, {
                object_type_id: option.objectTypeId,
                relation_direction: option.relationDirection,
                relation_type_id: option.relationTypeId,
              }),
            );
          }}
          filterOption={(input, option) =>
            String(option?.searchText ?? "")
              .toLowerCase()
              .includes(input.toLowerCase())
          }
          options={scopeOptionsForSelect}
          placeholder={t("knowledgeNetwork.ruleConditionScopePlaceholder")}
          showSearch
          value={currentScopeKey}
        />
      )}
      <Select
        className={styles.fieldSelect}
        disabled={disabled}
        onChange={changeField}
        options={properties.map((item) => ({
          label: item.displayName || item.name,
          value: item.name,
        }))}
        optionFilterProp="label"
        placeholder={t("knowledgeNetwork.ruleConditionField")}
        showSearch
        value={node.field}
      />
      <Select
        className={styles.operatorSelect}
        disabled={disabled}
        onChange={changeOperation}
        options={RULE_OPERATORS.map((item) => ({ label: t(item.labelKey), value: item.value }))}
        placeholder={t("knowledgeNetwork.ruleConditionOperator")}
        value={node.operation}
      />
      {node.compare_property ? (
        <Space wrap>
          <code>{comparisonText(node.compare_property, { objectName: (id) => objectTypeLabel(objectTypes, id) })}</code>
          <Button type="link" disabled={disabled} onClick={() =>
            onChange({ ...node, compare_property: undefined, value_from: "const", value: undefined })
          }>{t("knowledgeNetwork.ruleUseConstant")}</Button>
        </Space>
      ) : kind === "none" ? null : kind === "list" ? (
        <Select
          className={styles.valueSelect}
          disabled={disabled}
          mode="tags"
          onChange={(nextValue: string[]) =>
            onChange({
              ...node,
              value: nextValue.map((item) => coerceRuleConditionValue(property?.type, item)),
            })
          }
          placeholder={t("knowledgeNetwork.ruleConditionValueListPlaceholder")}
          value={(value ?? []).map((item) => String(item))}
        />
      ) : kind === "pair" ? (
        <Space size={4}>
          <Input
            className={styles.pairInput}
            disabled={disabled}
            onChange={(event) => {
              const next: Array<string | number | boolean> = [
                coerceRuleConditionValue(property?.type, event.target.value),
                pairValueAt(value, 1),
              ];
              onChange({ ...node, value: next });
            }}
            placeholder={t("knowledgeNetwork.ruleConditionValue")}
            value={String(pairValueAt(value, 0))}
          />
          <span className={styles.pairSeparator}>-</span>
          <Input
            className={styles.pairInput}
            disabled={disabled}
            onChange={(event) => {
              const next: Array<string | number | boolean> = [
                pairValueAt(value, 0),
                coerceRuleConditionValue(property?.type, event.target.value),
              ];
              onChange({ ...node, value: next });
            }}
            placeholder={t("knowledgeNetwork.ruleConditionValue")}
            value={String(pairValueAt(value, 1))}
          />
        </Space>
      ) : (
        <Input
          className={styles.valueInput}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...node,
              value: coerceRuleConditionValue(property?.type, event.target.value),
            })
          }
          placeholder={t("knowledgeNetwork.ruleConditionValue")}
          value={value === undefined ? "" : String(node.value ?? "")}
        />
      )}
    </Space>
  );
}

function RuleGroupEditor({
  disabled,
  depth,
  firstLeaf,
  node,
  objectTypes,
  propertiesByObjectType,
  scopeOptions,
  subjectObjectTypeId,
  onChange,
}: GroupEditorProps) {
  const { t } = useTranslation();
  const children = node.sub_conditions ?? [];

  const updateChild = (index: number, next: RuleCondition) => {
    onChange({
      ...node,
      sub_conditions: children.map((child, childIndex) => (childIndex === index ? next : child)),
    });
  };

  const removeChild = (index: number) => {
    onChange({
      ...node,
      sub_conditions: children.filter((_, childIndex) => childIndex !== index),
    });
  };

  const addChild = (logical: boolean) => {
    onChange({
      ...node,
      operation: node.operation === "or" ? "or" : "and",
      sub_conditions: [
        ...children,
        logical ? createRuleGroup("and", subjectObjectTypeId) : createRuleLeaf(subjectObjectTypeId),
      ],
    });
  };

  return (
    <div className={depth > 0 ? styles.nestedGroup : styles.rootGroup}>
      <div className={styles.groupHeader}>
        <Segmented
          disabled={disabled}
          onChange={(nextOperation) => onChange({ ...node, operation: nextOperation })}
          options={[
            { label: t("knowledgeNetwork.ruleConditionAnd"), value: "and" },
            { label: t("knowledgeNetwork.ruleConditionOr"), value: "or" },
          ]}
          size="small"
          value={isRuleLogicalOperation(node.operation) ? node.operation : "and"}
        />
        <Space size={4}>
          <Button
            disabled={disabled}
            icon={<PlusOutlined />}
            onClick={() => addChild(false)}
            size="small"
            type="link"
          >
            {t("knowledgeNetwork.ruleConditionAdd")}
          </Button>
          <Button
            disabled={disabled}
            icon={<PlusOutlined />}
            onClick={() => addChild(true)}
            size="small"
            type="link"
          >
            {t("knowledgeNetwork.ruleConditionAddGroup")}
          </Button>
        </Space>
      </div>
      {children.length === 0 ? (
        <div className={styles.emptyHint}>{t("knowledgeNetwork.ruleConditionEmpty")}</div>
      ) : null}
      <div className={styles.children}>
        {children.map((child, index) =>
          isRuleLogicalOperation(child.operation) ? (
            <div className={styles.nestedRow} key={index}>
              <RuleGroupEditor
                depth={depth + 1}
                disabled={disabled}
                firstLeaf={firstLeaf}
                node={child}
                objectTypes={objectTypes}
                onChange={(next) => updateChild(index, next)}
                propertiesByObjectType={propertiesByObjectType}
                scopeOptions={scopeOptions}
                subjectObjectTypeId={subjectObjectTypeId}
              />
              <Button
                className={styles.removeGroupButton}
                danger
                disabled={disabled}
                icon={<DeleteOutlined />}
                onClick={() => removeChild(index)}
                size="small"
                type="text"
              />
            </div>
          ) : (
            <div className={styles.leafContainer} key={index}>
              <RuleLeafEditor
                disabled={disabled}
                firstLeaf={firstLeaf}
                node={child}
                objectTypes={objectTypes}
                onChange={(next) => updateChild(index, next)}
                propertiesByObjectType={propertiesByObjectType}
                scopeOptions={scopeOptions}
              />
              <Button
                aria-label={t("knowledgeNetwork.ruleConditionRemove")}
                className={styles.removeLeafButton}
                danger
                disabled={disabled}
                icon={<DeleteOutlined />}
                onClick={() => removeChild(index)}
                size="small"
                type="text"
              />
            </div>
          ),
        )}
      </div>
    </div>
  );
}

export function RuleConditionBuilder({
  defaultSubjectObjectTypeId,
  disabled,
  objectTypes,
  propertiesByObjectType,
  scopeOptions = [],
  value,
  onChange,
}: RuleConditionBuilderProps) {
  const root = normalizeRuleCondition(value);
  const firstLeaf = collectRuleConditionLeaves(root)[0];
  const subjectObjectTypeId = deriveRuleSubjectObjectTypeId(root) ?? defaultSubjectObjectTypeId;
  return (
    <RuleGroupEditor
      depth={0}
      disabled={disabled}
      firstLeaf={firstLeaf}
      node={root}
      objectTypes={objectTypes}
      onChange={onChange ?? (() => undefined)}
      propertiesByObjectType={propertiesByObjectType}
      scopeOptions={scopeOptions}
      subjectObjectTypeId={subjectObjectTypeId}
    />
  );
}
