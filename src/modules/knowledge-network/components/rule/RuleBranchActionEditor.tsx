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
import { Button, Checkbox, Empty, Modal, Space, Tag, Typography } from "antd";
import { useTranslation } from "react-i18next";

import { RuleActionEditor } from "@/modules/knowledge-network/components/rule/RuleActionEditor";
import {
  branchPropertyKey,
  branchRelatedScopes,
  supportsRuleTransition,
  type BranchProperty,
} from "../../lib/rule-action";
import type { FixedActionOption } from "../../lib/fixed-action";
import type { RuleActionOption } from "./RuleActionEditor";
import { RuleConditionBuilder } from "@/modules/knowledge-network/components/rule/RuleConditionBuilder";
import {
  buildRuleScopeOptions,
  collectRuleConditionLeaves,
  deriveRuleSubjectObjectTypeId,
} from "@/modules/knowledge-network/lib/rule-condition";
import type { RuleRelationScopeSource } from "@/modules/knowledge-network/lib/rule-condition";
import type {
  RuleAction,
  RuleBranchDraft,
  RuleCondition,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleBranchActionEditor.module.css";

type Props = {
  networkId?: string;
  actionTypes: FixedActionOption[];
  disabled?: boolean;
  deleteRule?: boolean;
  objectTypes: RuleActionOption[];
  onChange?: (branches: RuleBranchDraft[]) => void;
  propertiesByObjectType: Record<string, RulePropertyOption[]>;
  /** Conditions use direct relations. Relation actions also use resource mappings. */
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
  networkId,
  actionTypes,
  disabled,
  deleteRule,
  objectTypes,
  onChange,
  propertiesByObjectType,
  relations = [],
  value,
}: Props) {
  const { t } = useTranslation();
  const branches = value ?? [];

  const emit = (next: RuleBranchDraft[]) =>
    onChange?.(
      deleteRule ? next.map((branch) => ({ ...branch, triggerEvent: "delete" as const })) : next,
    );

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
                    action: undefined,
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
            const actions = [branch.action, ...(branch.additionalActions ?? [])];
            const setActions = (next: (RuleAction | undefined)[]) => {
              const [action, ...rest] = next;
              updateBranch(index, {
                action,
                additionalActions: rest.filter((item) => item !== undefined),
              });
            };
            const moveAction = (from: number, to: number) => {
              const next = [...actions];
              [next[from], next[to]] = [next[to], next[from]];
              setActions(next);
            };
            const supportsTransition = supportsRuleTransition(branch.condition);
            const subjectId = subjectObjectTypeId ?? branch.objectTypeId;
            const relatedScopes = branchRelatedScopes(branch.condition);
            const branchProperties = [undefined, ...relatedScopes.values()].flatMap(
              (scope) => {
                const owner = scope?.object_type_id ?? subjectId;
                const relation = relations.find((item) => item.id === scope?.relation_type_id);
                const path = scope
                  ? `${relation?.name || scope.relation_type_id} ${scope.relation_direction === "forward" ? "→" : "←"} `
                  : "";
                const label = path + objectTypeLabel(owner);
                return (propertiesByObjectType[owner] ?? []).map(({ name, displayName }) => {
                  const source: BranchProperty = { kind: "instance_property", property: name };
                  if (scope) source.scope = scope;
                  const field = displayName && displayName !== name ? `${displayName} (${name})` : name;
                  return { value: branchPropertyKey(source), source, label: `${label} · ${field}` };
                });
              },
            );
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
                  {!deleteRule && branch.triggerEvent !== "delete" && (
                    <>
                      <Checkbox
                        checked={Boolean(branch.onlyOnEnter)}
                        disabled={disabled || (!supportsTransition && !branch.onlyOnEnter)}
                        onChange={(event) =>
                          updateBranch(index, { onlyOnEnter: event.target.checked })
                        }
                      >
                        {t("knowledgeNetwork.ruleOnlyOnEnter")}
                      </Checkbox>
                      <Typography.Text
                        type={branch.onlyOnEnter && !supportsTransition ? "warning" : "secondary"}
                      >
                        {supportsTransition
                          ? t("knowledgeNetwork.ruleOnlyOnEnterHint")
                          : t("knowledgeNetwork.ruleTransitionUnsupported")}
                      </Typography.Text>
                    </>
                  )}
                  <span className={styles.blockLabel}>{t("knowledgeNetwork.ruleActionLabel")}</span>
                  {actions.length > 1 && (
                    <Typography.Text type="secondary">
                      {t("knowledgeNetwork.ruleActionOrderHint")}
                    </Typography.Text>
                  )}
                  {actions.map((value, position) => (
                    <div key={position} style={{ minWidth: 0, paddingBlock: 6 }}>
                      {actions.length > 1 && (
                        <Space>
                          <Tag>#{position + 1}</Tag>
                          <Button
                            type="text"
                            size="small"
                            icon={<ArrowUpOutlined />}
                            aria-label={t("knowledgeNetwork.ruleBranchMoveUp")}
                            disabled={disabled || position === 0}
                            onClick={() => moveAction(position, position - 1)}
                          />
                          <Button
                            type="text"
                            size="small"
                            icon={<ArrowDownOutlined />}
                            aria-label={t("knowledgeNetwork.ruleBranchMoveDown")}
                            disabled={disabled || position === actions.length - 1}
                            onClick={() => moveAction(position, position + 1)}
                          />
                          <Button
                            danger
                            type="text"
                            size="small"
                            icon={<DeleteOutlined />}
                            aria-label={t("knowledgeNetwork.ruleRemoveAction")}
                            disabled={disabled}
                            onClick={() => setActions(actions.filter((_, i) => i !== position))}
                          />
                        </Space>
                      )}
                      <RuleActionEditor
                        networkId={networkId}
                        relations={relations}
                        actionTypes={actionTypes}
                        branchProperties={branchProperties}
                        disabled={disabled}
                        subjectId={subjectId}
                        objectTypes={objectTypes}
                        onChange={(action) =>
                          setActions(actions.map((item, i) => (i === position ? action : item)))
                        }
                        value={value}
                      />
                    </div>
                  ))}
                  <Button
                    type="dashed"
                    icon={<PlusOutlined />}
                    disabled={
                      disabled ||
                      actions.some(
                        (item) =>
                          !item || (item.kind === "execute_operation" && !item.actionTypeId),
                      )
                    }
                    onClick={() =>
                      setActions([
                        ...actions,
                        { kind: "execute_operation", targetType: "action_type", parameters: [] },
                      ])
                    }
                  >
                    {t("knowledgeNetwork.ruleAddAction")}
                  </Button>
                </div>
              </div>
            );
          })}
        </Space>
      )}
    </div>
  );
}
