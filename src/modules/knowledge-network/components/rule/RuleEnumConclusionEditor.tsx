/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Empty, Input, Select, Space } from "antd";
import { useTranslation } from "react-i18next";

import { RuleConditionBuilder } from "@/modules/knowledge-network/components/rule/RuleConditionBuilder";
import {
  emptyRuleEnumConclusion,
  type RuleEnumConclusionValue,
} from "@/modules/knowledge-network/lib/rule-enum";
import type {
  RuleBranch,
  RuleCondition,
  RuleEnumOption,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleEnumConclusionEditor.module.css";

const EMPTY_BRANCH_CONDITION: RuleCondition = { operation: "and", sub_conditions: [] };

type Props = {
  disabled?: boolean;
  onChange?: (value: RuleEnumConclusionValue) => void;
  properties: RulePropertyOption[];
  value?: RuleEnumConclusionValue;
};

export function RuleEnumConclusionEditor({ disabled, onChange, properties, value }: Props) {
  const { t } = useTranslation();
  const current = value ?? emptyRuleEnumConclusion();

  const emit = (next: RuleEnumConclusionValue) => onChange?.(next);

  const updateOption = (index: number, patch: Partial<RuleEnumOption>) => {
    emit({
      ...current,
      options: current.options.map((option, optionIndex) =>
        optionIndex === index ? { ...option, ...patch } : option,
      ),
    });
  };

  const removeOption = (index: number) => {
    const removed = current.options[index];
    const options = current.options.filter((_, optionIndex) => optionIndex !== index);
    emit({
      options,
      // Drop branches that referenced the removed value so the form cannot submit a dangling code.
      branches: current.branches.map((branch) =>
        branch.result === removed?.value ? { ...branch, result: "" } : branch,
      ),
      defaultResult: current.defaultResult === removed?.value ? "" : current.defaultResult,
    });
  };

  const updateBranch = (index: number, patch: Partial<RuleBranch>) => {
    emit({
      ...current,
      branches: current.branches.map((branch, branchIndex) =>
        branchIndex === index ? { ...branch, ...patch } : branch,
      ),
    });
  };

  const moveBranch = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= current.branches.length) return;
    const branches = [...current.branches];
    [branches[index], branches[target]] = [branches[target], branches[index]];
    emit({ ...current, branches });
  };

  const removeBranch = (index: number) => {
    emit({
      ...current,
      branches: current.branches.filter((_, branchIndex) => branchIndex !== index),
    });
  };

  const resultOptions = current.options
    .filter((option) => option.value.trim())
    .map((option) => ({ label: option.label || option.value, value: option.value }));

  return (
    <div className={styles.editor}>
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionTitle}>{t("knowledgeNetwork.ruleEnumOptionsLabel")}</span>
          <Button
            disabled={disabled}
            icon={<PlusOutlined />}
            onClick={() =>
              emit({
                ...current,
                options: [...current.options, { value: "", label: "", color: "" }],
              })
            }
            size="small"
            type="link"
          >
            {t("knowledgeNetwork.ruleEnumAddOption")}
          </Button>
        </div>
        {current.options.length === 0 ? (
          <Empty
            description={t("knowledgeNetwork.ruleEnumOptionRequired")}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : (
          <Space direction="vertical" size={8} style={{ width: "100%" }}>
            {current.options.map((option, index) => (
              <Space align="start" key={index} size={8} wrap>
                <Input
                  disabled={disabled}
                  onChange={(event) => updateOption(index, { value: event.target.value })}
                  placeholder={t("knowledgeNetwork.ruleEnumValueLabel")}
                  style={{ width: 180 }}
                  value={option.value}
                />
                <Input
                  disabled={disabled}
                  onChange={(event) => updateOption(index, { label: event.target.value })}
                  placeholder={t("knowledgeNetwork.ruleEnumLabelLabel")}
                  style={{ width: 220 }}
                  value={option.label}
                />
                <Button
                  danger
                  disabled={disabled}
                  icon={<DeleteOutlined />}
                  onClick={() => removeOption(index)}
                  size="small"
                  type="text"
                />
              </Space>
            ))}
          </Space>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionTitle}>{t("knowledgeNetwork.ruleEnumBranchesLabel")}</span>
          <Button
            disabled={disabled}
            icon={<PlusOutlined />}
            onClick={() =>
              emit({
                ...current,
                branches: [
                  ...current.branches,
                  { condition: { ...EMPTY_BRANCH_CONDITION }, result: "" },
                ],
              })
            }
            size="small"
            type="link"
          >
            {t("knowledgeNetwork.ruleEnumAddBranch")}
          </Button>
        </div>
        {current.branches.length === 0 ? (
          <Empty
            description={t("knowledgeNetwork.ruleEnumBranchRequired")}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : (
          <Space direction="vertical" size={8} style={{ width: "100%" }}>
            {current.branches.map((branch, index) => (
              <div className={styles.branchRow} key={index}>
                <span className={styles.branchIndex}>{index + 1}</span>
                <div className={styles.branchCondition}>
                  <RuleConditionBuilder
                    disabled={disabled}
                    onChange={(condition) => updateBranch(index, { condition })}
                    properties={properties}
                    value={branch.condition}
                  />
                </div>
                <Select
                  className={styles.resultSelect}
                  disabled={disabled}
                  onChange={(result) => updateBranch(index, { result })}
                  options={resultOptions}
                  placeholder={t("knowledgeNetwork.ruleEnumResultPlaceholder")}
                  value={branch.result || undefined}
                />
                <Space size={0}>
                  <Button
                    disabled={disabled || index === 0}
                    icon={<ArrowUpOutlined />}
                    onClick={() => moveBranch(index, -1)}
                    size="small"
                    type="text"
                  />
                  <Button
                    disabled={disabled || index === current.branches.length - 1}
                    icon={<ArrowDownOutlined />}
                    onClick={() => moveBranch(index, 1)}
                    size="small"
                    type="text"
                  />
                  <Button
                    danger
                    disabled={disabled}
                    icon={<DeleteOutlined />}
                    onClick={() => removeBranch(index)}
                    size="small"
                    type="text"
                  />
                </Space>
              </div>
            ))}
          </Space>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionTitle}>{t("knowledgeNetwork.ruleEnumDefaultLabel")}</span>
        </div>
        <Select
          className={styles.resultSelect}
          disabled={disabled}
          onChange={(defaultResult) => emit({ ...current, defaultResult })}
          options={resultOptions}
          placeholder={t("knowledgeNetwork.ruleEnumDefaultPlaceholder")}
          value={current.defaultResult || undefined}
        />
      </section>
    </div>
  );
}
