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
import { Button, Empty, Modal, Space, Tag } from "antd";
import { useTranslation } from "react-i18next";

import { RuleActionEditor } from "@/modules/knowledge-network/components/rule/RuleActionEditor";
import type {
  RuleActionFunctionOption,
  RuleActionOption,
  RuleActionUpdateTargetOption,
} from "@/modules/knowledge-network/components/rule/RuleActionEditor";
import { RuleConditionBuilder } from "@/modules/knowledge-network/components/rule/RuleConditionBuilder";
import { RuleScopeOptionLabel } from "@/modules/knowledge-network/components/rule/RuleScopeOptionLabel";
import { emptyRuleAction } from "@/modules/knowledge-network/lib/rule-action";
import {
  buildRuleScopeOptions,
  collectRuleConditionLeaves,
  deriveRuleSubjectObjectTypeId,
} from "@/modules/knowledge-network/lib/rule-condition";
import type { RuleRelationScopeSource } from "@/modules/knowledge-network/lib/rule-condition";
import type {
  RuleBranchDraft,
  RuleCondition,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleBranchActionEditor.module.css";

type Props = {
  actionTypes: RuleActionOption[];
  disabled?: boolean;
  functions: RuleActionFunctionOption[];
  networkId: string;
  objectTypes: RuleActionOption[];
  onChange?: (branches: RuleBranchDraft[]) => void;
  propertiesByObjectType: Record<string, RulePropertyOption[]>;
  /** Direct relations offered as condition scopes; non-direct relations are ignored. */
  relations?: RuleRelationScopeSource[];
  value?: RuleBranchDraft[];
};

// A new branch has no action yet: the user must choose one, and validation refuses to save
// without it, so a branch can never reach the backend with a silently defaulted action.
function emptyBranch(): RuleBranchDraft {
  return {
    condition: { operation: "and", sub_conditions: [] },
    objectTypeId: "",
  };
}

export function RuleBranchActionEditor({
  actionTypes,
  disabled,
  functions,
  networkId,
  objectTypes,
  onChange,
  propertiesByObjectType,
  relations = [],
  value,
}: Props) {
  const { t } = useTranslation();
  const branches = value ?? [];

  const emit = (next: RuleBranchDraft[]) => onChange?.(next);

  const objectTypeLabel = (objectTypeId: string) =>
    objectTypes.find((item) => item.value === objectTypeId)?.label ?? objectTypeId;

  const updateBranch = (index: number, patch: Partial<RuleBranchDraft>) => {
    emit(
      branches.map((branch, branchIndex) =>
        branchIndex === index ? { ...branch, ...patch } : branch,
      ),
    );
  };

  const changeCondition = (index: number, condition: RuleCondition) => {
    const branch = branches[index];
    const previousSubject = deriveRuleSubjectObjectTypeId(branch.condition);
    const nextSubject = deriveRuleSubjectObjectTypeId(condition);
    // Selecting another subject invalidates every associated condition and subject-bound action
    // value. Ask first and then reset instead of silently rewriting the branch.
    if (previousSubject && nextSubject && previousSubject !== nextSubject) {
      Modal.confirm({
        content: t("knowledgeNetwork.ruleBranchSubjectChangeDescription"),
        okText: t("knowledgeNetwork.ruleBranchSubjectChangeConfirm"),
        onOk: () => {
          const first = collectRuleConditionLeaves(condition)[0];
          emit(
            branches.map((item, branchIndex) =>
              branchIndex === index
                ? {
                    action: item.action ? emptyRuleAction(item.action.kind) : undefined,
                    condition: { operation: "and", sub_conditions: first ? [first] : [] },
                    objectTypeId: nextSubject,
                  }
                : item,
            ),
          );
        },
        title: t("knowledgeNetwork.ruleBranchSubjectChangeTitle"),
      });
      return;
    }
    updateBranch(index, { condition, objectTypeId: nextSubject ?? "" });
  };

  const moveBranch = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= branches.length) return;
    const next = [...branches];
    [next[index], next[target]] = [next[target], next[index]];
    emit(next);
  };

  return (
    <div className={styles.editor}>
      <div className={styles.sectionHeader}>
        <span className={styles.sectionTitle}>{t("knowledgeNetwork.ruleBranchesLabel")}</span>
        <Button
          disabled={disabled}
          icon={<PlusOutlined />}
          onClick={() => emit([...branches, emptyBranch()])}
          size="small"
          type="link"
        >
          {t("knowledgeNetwork.ruleBranchAdd")}
        </Button>
      </div>

      {branches.length === 0 ? (
        <Empty
          description={t("knowledgeNetwork.ruleBranchesRequired")}
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      ) : (
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          {branches.map((branch, index) => {
            const subjectObjectTypeId = deriveRuleSubjectObjectTypeId(branch.condition);
            const scopeOptions = subjectObjectTypeId
              ? buildRuleScopeOptions(subjectObjectTypeId, relations)
              : [];
            // An update action may target any object type directly related to the subject, not just
            // the scopes its branch condition already references.
            const updateTargetOptions: RuleActionUpdateTargetOption[] = scopeOptions.map(
              (option) => ({
                key: option.key,
                label: (
                  <RuleScopeOptionLabel
                    objectType={objectTypeLabel(option.objectTypeId)}
                    option={option}
                  />
                ),
                objectTypeId: option.objectTypeId,
                relationDirection: option.relationDirection,
                relationTypeId: option.relationTypeId,
              }),
            );
            const branchProperties =
              propertiesByObjectType[subjectObjectTypeId ?? branch.objectTypeId] ?? [];
            return (
              <div className={styles.branchCard} key={index}>
                <div className={styles.branchHeader}>
                  <span className={styles.branchIndex}>
                    {t("knowledgeNetwork.ruleBranchLabel", { index: index + 1 })}
                  </span>
                  <span className={styles.subject}>
                    <Tag color="blue">{t("knowledgeNetwork.ruleBranchSubjectLabel")}</Tag>
                    <span className={styles.subjectValue}>
                      {subjectObjectTypeId
                        ? objectTypeLabel(subjectObjectTypeId)
                        : t("knowledgeNetwork.ruleBranchSubjectHint")}
                    </span>
                  </span>
                  <Space size={0}>
                    <Button
                      disabled={disabled || index === 0}
                      icon={<ArrowUpOutlined />}
                      onClick={() => moveBranch(index, -1)}
                      size="small"
                      title={t("knowledgeNetwork.ruleBranchMoveUp")}
                      type="text"
                    />
                    <Button
                      disabled={disabled || index === branches.length - 1}
                      icon={<ArrowDownOutlined />}
                      onClick={() => moveBranch(index, 1)}
                      size="small"
                      title={t("knowledgeNetwork.ruleBranchMoveDown")}
                      type="text"
                    />
                    <Button
                      danger
                      disabled={disabled}
                      icon={<DeleteOutlined />}
                      onClick={() =>
                        emit(branches.filter((_, branchIndex) => branchIndex !== index))
                      }
                      size="small"
                      title={t("knowledgeNetwork.ruleBranchRemove")}
                      type="text"
                    />
                  </Space>
                </div>

                <div className={styles.block}>
                  <RuleConditionBuilder
                    defaultSubjectObjectTypeId={
                      (subjectObjectTypeId ?? branch.objectTypeId) || undefined
                    }
                    disabled={disabled}
                    objectTypes={objectTypes}
                    onChange={(condition) => changeCondition(index, condition)}
                    propertiesByObjectType={propertiesByObjectType}
                    scopeOptions={scopeOptions}
                    value={branch.condition}
                  />
                </div>

                <div className={styles.block}>
                  <span className={styles.blockLabel}>{t("knowledgeNetwork.ruleActionLabel")}</span>
                  <RuleActionEditor
                    actionTypes={actionTypes}
                    branchProperties={branchProperties}
                    disabled={disabled}
                    functions={functions}
                    networkId={networkId}
                    objectTypes={objectTypes}
                    onChange={(action) => updateBranch(index, { action })}
                    updateTargetOptions={updateTargetOptions}
                    value={branch.action}
                  />
                </div>
              </div>
            );
          })}
        </Space>
      )}
    </div>
  );
}
