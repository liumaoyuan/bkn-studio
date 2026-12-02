/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Input, Segmented, Select, Space } from "antd";
import { useTranslation } from "react-i18next";

import {
  RULE_OPERATORS,
  coerceRuleConditionValue,
  createRuleGroup,
  createRuleLeaf,
  isRuleLogicalOperation,
  normalizeRuleCondition,
  ruleOperatorKind,
} from "@/modules/knowledge-network/lib/rule-condition";
import type {
  RuleCondition,
  RuleConditionValue,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleConditionBuilder.module.css";

type RuleConditionBuilderProps = {
  disabled?: boolean;
  properties: RulePropertyOption[];
  value?: RuleCondition;
  onChange?: (condition: RuleCondition) => void;
};

type GroupEditorProps = {
  disabled?: boolean;
  depth: number;
  node: RuleCondition;
  properties: RulePropertyOption[];
  onChange: (condition: RuleCondition) => void;
};

function pairValueAt(value: RuleConditionValue[], index: number): string | number | boolean {
  const item = value[index];
  if (Array.isArray(item) || item === null || item === undefined) {
    return "";
  }
  return item;
}

function RuleLeafEditor({
  disabled,
  node,
  properties,
  onChange,
}: {
  disabled?: boolean;
  node: RuleCondition;
  properties: RulePropertyOption[];
  onChange: (condition: RuleCondition) => void;
}) {
  const { t } = useTranslation();
  const property = properties.find((item) => item.name === node.field);
  const kind = ruleOperatorKind(node.operation);
  const value: RuleConditionValue[] = Array.isArray(node.value) ? node.value : [];

  const changeField = (field: string) => {
    onChange({ ...node, field, value: undefined });
  };

  const changeOperation = (operation: string) => {
    const nextKind = ruleOperatorKind(operation);
    const nextValue = nextKind === "list" ? [] : nextKind === "pair" ? ["", ""] : undefined;
    onChange({ ...node, operation, value: nextValue });
  };

  return (
    <Space align="start" className={styles.leafRow} size={8} wrap>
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
      {kind === "none" ? null : kind === "list" ? (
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

function RuleGroupEditor({ disabled, depth, node, properties, onChange }: GroupEditorProps) {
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
      sub_conditions: [...children, logical ? createRuleGroup() : createRuleLeaf()],
    });
  };

  return (
    <div className={depth > 0 ? styles.nestedGroup : styles.rootGroup}>
      <div className={styles.groupHeader}>
        <Segmented
          disabled={disabled}
          onChange={(nextOperation) =>
            onChange({ ...node, operation: nextOperation as "and" | "or" })
          }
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
                node={child}
                onChange={(next) => updateChild(index, next)}
                properties={properties}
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
                node={child}
                onChange={(next) => updateChild(index, next)}
                properties={properties}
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
  disabled,
  properties,
  value,
  onChange,
}: RuleConditionBuilderProps) {
  return (
    <RuleGroupEditor
      depth={0}
      disabled={disabled}
      node={normalizeRuleCondition(value)}
      onChange={onChange ?? (() => undefined)}
      properties={properties}
    />
  );
}
