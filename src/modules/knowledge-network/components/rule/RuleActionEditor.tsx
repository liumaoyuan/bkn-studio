/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Input, Select, Space, Tag } from "antd";
import { useTranslation } from "react-i18next";

import type { RuleRelationScopeSource } from "../../lib/rule-condition";
import { RelationInstanceInputs } from "./RelationInstanceInputs";
import {
  CREATE_RELATION_INSTANCE,
  fixedInputLabel,
  type FixedActionOption,
  type FixedParameter,
} from "../../lib/fixed-action";
import { branchPropertyKey, canBindSubjectKey, type BranchProperty } from "../../lib/rule-action";
import type { RuleAction, RuleActionValueSource } from "../../types/rule";

import styles from "./RuleActionEditor.module.css";

export type RuleActionOption = { label: string; value: string };

const JSON_EXAMPLES: Record<string, string> = {
  data_source: '{"type":"resource","id":"resource_id"}',
  data_properties: '[{"name":"id","display_name":"ID","type":"string"}]',
  primary_keys: '["id"]',
  mapping_rules: '[{"source_property":{"name":"customer_id"},"target_property":{"name":"id"}}]',
};

type Props = {
  manual?: boolean;
  networkId?: string;
  relations?: RuleRelationScopeSource[];
  actionTypes: FixedActionOption[];
  branchProperties: Array<RuleActionOption & { source: BranchProperty }>;
  disabled?: boolean;
  objectTypes: RuleActionOption[];
  subjectId: string;
  onChange?: (action: RuleAction) => void;
  value?: RuleAction;
};

export function RuleActionEditor({
  manual = false,
  networkId,
  relations = [],
  actionTypes,
  branchProperties,
  disabled,
  objectTypes,
  subjectId,
  onChange,
  value,
}: Props) {
  const { t } = useTranslation();
  const action =
    value?.kind === "execute_operation" && value.targetType === "action_type" ? value : undefined;
  const selected = actionTypes.find((item) => item.value === action?.actionTypeId);
  const global = !selected?.objectTypeId;
  const params = action?.parameters ?? [];
  const mapped = new Map(params.map((entry) => [entry.name, entry.value]));
  const optional = selected?.inputs.filter((p) => !p.required) ?? [];

  function assign(name: string, source?: RuleActionValueSource) {
    if (!action) return;
    const parameters = params.filter((item) => item.name !== name);
    if (source) parameters.push({ name, value: source });
    onChange?.({ ...action, parameters });
  }

  function changeOptional(names: string[]) {
    if (!action) return;
    const chosen = new Set(names);
    const parameters = params.filter(
      ({ name }) => chosen.has(name) || !optional.some((item) => item.name === name),
    );
    for (const name of chosen) {
      if (!mapped.has(name)) parameters.push({ name, value: { kind: "const", value: "" } });
    }
    onChange?.({ ...action, parameters });
  }

  function input(p: FixedParameter, source?: RuleActionValueSource) {
    const constant = (v: string) => assign(p.name, { kind: "const", value: v });
    if (source?.kind === "instance_property") {
      const current = branchProperties.find((item) => item.value === branchPropertyKey(source));
      return (
        <Select
          disabled={disabled}
          showSearch
          aria-label={`${fixedInputLabel(p, global, t)} · ${t("knowledgeNetwork.ruleActionValueInstanceProperty")}`}
          optionFilterProp="label"
          options={branchProperties}
          onChange={(key) =>
            assign(p.name, branchProperties.find((item) => item.value === key)?.source)
          }
          placeholder={t("knowledgeNetwork.ruleActionValuePropertyPlaceholder")}
          status={source.property && !current ? "error" : undefined}
          value={current?.value}
        />
      );
    }
    const raw = source?.kind === "const" ? source.value : "";
    const text = raw == null ? "" : typeof raw === "object" ? JSON.stringify(raw) : String(raw);
    let options: RuleActionOption[] | undefined;
    if (global && p.name.endsWith("_object_type_id")) options = objectTypes;
    if (global && p.name === "reference_side") {
      options = [
        { label: t("knowledgeNetwork.storageManyOne") + " (source)", value: "source" },
        { label: t("knowledgeNetwork.storageOneMany") + " (target)", value: "target" },
      ];
    }
    if (global && p.name === "type") {
      options = ["direct", "indirect", "filtered_cross_join"].map((id) => ({
        label: id,
        value: id,
      }));
    }
    if (["boolean", "bool"].includes(p.type)) {
      options = ["true", "false"].map((id) => ({ label: id, value: id }));
    }
    if (options) {
      return (
        <Select
          disabled={disabled}
          showSearch
          optionFilterProp="label"
          options={options}
          onChange={constant}
          value={text || undefined}
        />
      );
    }
    if (global && ["array", "object", "json"].includes(p.type)) {
      return (
        <Input.TextArea
          autoSize={{ minRows: 2, maxRows: 8 }}
          disabled={disabled}
          value={text}
          placeholder={
            p.name === "mapping_rules" &&
            mapped.get("type")?.kind === "const" &&
            params.some(
              ({ name, value }) =>
                name === "type" && value.kind === "const" && value.value !== "direct",
            )
              ? t("knowledgeNetwork.fixedJSONHint")
              : (JSON_EXAMPLES[p.name] ?? t("knowledgeNetwork.fixedJSONHint"))
          }
          onChange={(event) => constant(event.target.value)}
        />
      );
    }
    return (
      <Input
        disabled={disabled}
        value={text}
        onChange={(event) => constant(event.target.value)}
        placeholder={t("knowledgeNetwork.ruleActionValueConstPlaceholder")}
      />
    );
  }

  return (
    <div className={styles.editor}>
      {value && (!action || action.actionTypeId) && !selected && actionTypes.length > 0 && (
        <Alert showIcon type="warning" message={t("knowledgeNetwork.fixedLegacy")} />
      )}
      {!manual && (
        <Select
          disabled={disabled}
          options={actionTypes}
          value={selected?.value}
          placeholder={t("knowledgeNetwork.ruleActionExecuteActionTypePlaceholder")}
          showSearch
          optionFilterProp="label"
          onChange={(id: string) => {
            const next = actionTypes.find((item) => item.value === id);
            if (!next || id === selected?.value) return;
            onChange?.({
              kind: "execute_operation",
              targetType: "action_type",
              actionTypeId: id,
              parameters: next.inputs
                .filter((p) => p.required)
                .map((p) => ({
                  name: p.name,
                  value: { kind: "const", value: "" },
                })),
            });
          }}
        />
      )}
      {selected?.value === CREATE_RELATION_INSTANCE && action ? (
        <RelationInstanceInputs
          networkId={networkId}
          relations={relations}
          subjectId={subjectId}
          objectTypes={objectTypes}
          branchProperties={branchProperties}
          disabled={disabled}
          action={action}
          onChange={onChange}
        />
      ) : (
        <>
          {!manual && selected?.value.startsWith("builtin:delete_instance:") && (
            <Alert showIcon type="warning" message={t("knowledgeNetwork.fixedDeleteInfo")} />
          )}
          {optional.length > 0 && (
            <Select
              mode="multiple"
              aria-label={t("knowledgeNetwork.ruleActionParametersLabel")}
              disabled={disabled}
              showSearch
              optionFilterProp="label"
              value={optional.filter((p) => mapped.has(p.name)).map((p) => p.name)}
              placeholder={t(
                selected?.value.startsWith("builtin:update_instance:")
                  ? "knowledgeNetwork.fixedUpdateFields"
                  : "knowledgeNetwork.fixedOptional",
              )}
              options={optional.map((p) => ({
                value: p.name,
                label: `${fixedInputLabel(p, global, t)} (${p.name})`,
              }))}
              onChange={changeOptional}
            />
          )}
          {selected &&
            params
              .filter((entry) => !selected.inputs.some((p) => p.name === entry.name))
              .map((entry) => (
                <Alert
                  key={entry.name}
                  type="warning"
                  showIcon
                  message={t("knowledgeNetwork.fixedStaleInput", { name: entry.name })}
                  action={
                    <Button disabled={disabled} onClick={() => assign(entry.name)}>
                      {t("common.delete")}
                    </Button>
                  }
                />
              ))}
          {selected?.inputs
            .filter((p) => p.required || mapped.has(p.name))
            .map((p) => {
              const source = mapped.get(p.name);
              const allowKey = canBindSubjectKey(selected, subjectId, p.primary_key);
              const boundKey =
                allowKey &&
                source?.kind === "instance_property" &&
                !source.scope &&
                source.property === p.name;
              return (
                <div key={p.name} className={styles.row}>
                  <Space size={4} wrap>
                    <strong>
                      {fixedInputLabel(p, global, t)}
                      {p.required ? " *" : ""}
                    </strong>
                    <span>
                      {p.name} · {p.type}
                    </span>
                    {p.primary_key && <Tag color="blue">{t("knowledgeNetwork.fixedKey")}</Tag>}
                    {!p.required && (
                      <Button
                        size="small"
                        type="link"
                        disabled={disabled}
                        onClick={() => assign(p.name)}
                      >
                        {t("common.delete")}
                      </Button>
                    )}
                  </Space>
                  <div className={styles.controls}>
                    {!manual && (
                      <Select<string>
                        disabled={disabled}
                        value={boundKey ? "subject_key" : source?.kind || "const"}
                        options={[
                          { value: "const", label: t("knowledgeNetwork.ruleActionValueConst") },
                          ...(p.primary_key && p.type === "string" &&
                          selected?.value.startsWith("builtin:create_instance:") &&
                          selected.inputs.filter((item) => item.primary_key).length === 1
                            ? [{ value: "auto_id", label: t("knowledgeNetwork.ruleAutoId") }]
                            : []),
                          {
                            value: "instance_property",
                            label: t("knowledgeNetwork.ruleActionValueInstanceProperty"),
                          },
                          ...(allowKey
                            ? [
                                {
                                  value: "subject_key",
                                  label: t("knowledgeNetwork.fixedSubjectKey"),
                                },
                              ]
                            : []),
                        ]}
                        onChange={(kind) =>
                          assign(
                            p.name,
                            kind === "auto_id"
                              ? { kind }
                              : kind === "const"
                              ? { kind, value: "" }
                              : {
                                  kind: "instance_property",
                                  property: kind === "subject_key" ? p.name : "",
                                },
                          )
                        }
                      />
                    )}
                    {!boundKey && source?.kind !== "auto_id" && input(p, source)}
                  </div>
                </div>
              );
            })}
        </>
      )}
    </div>
  );
}
