/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Select, Spin } from "antd";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { instanceScopeKey, type BranchProperty } from "../../lib/rule-action";
import type { RuleRelationScopeSource } from "../../lib/rule-condition";
import {
  getKnowledgeNetworkObjectTypeDetail,
  listObjectTypeInstancesForMount,
} from "../../services/object-type.service";
import { getKnowledgeNetworkRelationTypeDetail } from "../../services/relation-type.service";
import type { ObjectTypeDetail } from "../../types/object-type";
import type { RelationTypeDetail } from "../../types/relation-type";
import type { RuleAction, RuleActionValueSource, RuleInstanceScope } from "../../types/rule";
import type { RuleActionOption } from "./RuleActionEditor";
import styles from "./RuleActionEditor.module.css";

type Props = {
  action: Extract<RuleAction, { kind: "execute_operation" }>;
  networkId?: string;
  objectTypes: RuleActionOption[];
  relations: RuleRelationScopeSource[];
  subjectId: string;
  branchProperties: Array<{ source: BranchProperty }>;
  disabled?: boolean;
  onChange?: (action: RuleAction) => void;
};

function keyLabel(raw: string) {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return raw;
    return Object.entries(parsed as Record<string, unknown>)
      .map(
        ([key, value]) =>
          `${key}=${
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean" ||
            typeof value === "bigint"
              ? String(value)
              : JSON.stringify(value)
          }`,
      )
      .join(", ");
  } catch {
    return raw;
  }
}

function EndpointSelect({
  networkId,
  typeId,
  scopes,
  disabled,
  value,
  onChange,
}: {
  networkId?: string;
  typeId: string;
  scopes: Map<string, { label: string; scope: RuleInstanceScope }>;
  disabled?: boolean;
  value?: RuleActionValueSource;
  onChange: (source: RuleActionValueSource) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const model = useRef<ObjectTypeDetail | null>(null);
  const [rows, setRows] = useState<RuleActionOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const raw = value?.kind === "const" ? String(value.value ?? "") : "";
  const selected = value?.kind === "branch_instance" ? instanceScopeKey(value.scope) : raw;

  useEffect(() => {
    if (!networkId || !typeId || !open) return;
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    setRows([]);
    const loadOptions = async () => {
      try {
        const detail =
          model.current ?? (await getKnowledgeNetworkObjectTypeDetail(networkId, typeId));
        if (cancelled) return;
        if (!detail?.primaryKeys.length) throw new Error("missing instance keys");
        const names = new Set([detail.displayKey, ...detail.primaryKeys]);
        const fields = detail.dataProperties.filter(
          (field) =>
            names.has(field.name) &&
            (!keyword || /string|text|char/i.test(field.type) || Number.isFinite(Number(keyword))),
        );
        const result = await listObjectTypeInstancesForMount(networkId, typeId, {
          limit: 100,
          keyword,
          searchProperties: fields.map((field) => field.name),
          searchFieldTypes: Object.fromEntries(fields.map((field) => [field.name, field.type])),
        });
        if (cancelled) return;
        model.current = detail;
        setRows(
          result.rows.flatMap((row) => {
            if (detail.primaryKeys.some((key) => row[key] == null || row[key] === "")) return [];
            const identity = JSON.stringify(
              Object.fromEntries(detail.primaryKeys.map((key) => [key, row[key]])),
            );
            const display = row[detail.displayKey] ?? row._display;
            const label = (display ? String(display) + " · " : "") + keyLabel(identity);
            if (keyword && !fields.length && !label.includes(keyword)) return [];
            return [{ label, value: identity }];
          }),
        );
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    const timer = window.setTimeout(
      () => {
        void loadOptions();
      },
      keyword ? 300 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, keyword, networkId, typeId]);

  const options = Array.from(scopes, ([key, item]) => ({ value: key, label: item.label }));
  if (raw && !rows.some((item) => item.value === raw))
    options.push({ label: keyLabel(raw), value: raw });
  options.push(...rows);
  const stale = value?.kind === "branch_instance" && !scopes.has(selected);
  return (
    <>
      <Select<string>
        disabled={disabled}
        showSearch
        filterOption={false}
        options={options}
        value={stale ? undefined : selected || undefined}
        status={stale ? "error" : undefined}
        placeholder={t(
          scopes.size
            ? "knowledgeNetwork.linkChooseInstance"
            : "knowledgeNetwork.fixedChooseInstance",
        )}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setKeyword("");
        }}
        onSearch={setKeyword}
        loading={loading && open}
        notFoundContent={loading ? <Spin size="small" /> : t("knowledgeNetwork.linkEmpty")}
        onChange={(key) => {
          const match = scopes.get(key);
          onChange(
            match ? { kind: "branch_instance", scope: match.scope } : { kind: "const", value: key },
          );
        }}
      />
      {failed && <Alert type="warning" message={t("knowledgeNetwork.linkLoadFailed")} />}
    </>
  );
}

export function RelationInstanceInputs({
  networkId,
  objectTypes,
  relations,
  subjectId,
  branchProperties,
  disabled,
  action,
  onChange,
}: Props) {
  const { t } = useTranslation();
  const params = new Map(action.parameters.map((item) => [item.name, item.value]));
  const id = params.get("relation_type_id");
  const side = params.get("write_side");
  const choices = relations.filter((item) => item.type !== "filtered_cross_join");
  const relation = choices.find((item) => id?.kind === "const" && item.id === id.value);
  const direct =
    relation?.type === "direct" || (!relation?.type && relation?.mappingMode === "direct");
  const [detail, setDetail] = useState<RelationTypeDetail | null>(null);
  const typeName = (type: string) => objectTypes.find((item) => item.value === type)?.label || type;
  const relationId = relation?.id;
  useEffect(() => {
    setDetail(null);
    if (!networkId || !relationId) return;
    let cancelled = false;
    void getKnowledgeNetworkRelationTypeDetail(networkId, relationId)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [networkId, relationId]);

  function assign(name: string, value: RuleActionValueSource) {
    const parameters = action.parameters.filter((item) => item.name !== name);
    parameters.push({ name, value });
    onChange?.({ ...action, parameters });
  }

  function endpoint(name: "source_instance" | "target_instance", typeId: string) {
    const scopes = new Map<string, { label: string; scope: RuleInstanceScope }>();
    if (typeId === subjectId) {
      const scope = { object_type_id: typeId };
      scopes.set(instanceScopeKey(scope), { scope, label: t("knowledgeNetwork.linkSubject") });
    }
    for (const { source } of branchProperties) {
      const scope = source.scope;
      if (scope?.object_type_id !== typeId) continue;
      const path = relations.find((item) => item.id === scope.relation_type_id);
      const arrow = scope.relation_direction === "forward" ? "→" : "←";
      scopes.set(instanceScopeKey(scope), {
        scope,
        label: [
          t("knowledgeNetwork.linkRelated"),
          path?.name || scope.relation_type_id,
          arrow,
          typeName(typeId),
        ].join(" "),
      });
    }
    return (
      <div className={styles.row}>
        <strong>
          {t("knowledgeNetwork.fixedInput_" + name)} · {typeName(typeId)} *
        </strong>
        <EndpointSelect
          key={[networkId, relationId, name, typeId].join(":")}
          networkId={networkId}
          typeId={typeId}
          scopes={scopes}
          disabled={disabled}
          value={params.get(name)}
          onChange={(value) => assign(name, value)}
        />
      </div>
    );
  }

  const mapping = direct
    ? detail?.propertyMappings.map((m) => m.sourcePropertyName + " = " + m.targetPropertyName)
    : detail?.resourceMappings.flatMap((m) =>
        [
          m.sourceObjectPropertyName &&
            m.sourceObjectPropertyName + " → " + m.resourceSourcePropertyName,
          m.targetObjectPropertyName &&
            m.targetObjectPropertyName + " → " + m.resourceTargetPropertyName,
        ].filter(Boolean),
      );
  return (
    <>
      <div className={styles.row}>
        <strong>{t("knowledgeNetwork.fixedInput_relation_type_id")} *</strong>
        <Select<string>
          showSearch
          optionFilterProp="label"
          disabled={disabled}
          placeholder={t("knowledgeNetwork.linkChooseRelation")}
          value={relationId}
          options={choices.map((item) => ({
            label:
              (item.name || item.id) +
              " · " +
              typeName(item.sourceObjectTypeId) +
              " → " +
              typeName(item.targetObjectTypeId),
            value: item.id,
          }))}
          onChange={(value) => {
            if (value !== relationId)
              onChange?.({
                ...action,
                parameters: [
                  { name: "relation_type_id", value: { kind: "const", value } },
                  { name: "source_instance", value: { kind: "const", value: "" } },
                  { name: "target_instance", value: { kind: "const", value: "" } },
                ],
              });
          }}
        />
      </div>
      {relation && (
        <>
          {endpoint("source_instance", relation.sourceObjectTypeId)}
          {endpoint("target_instance", relation.targetObjectTypeId)}
          {direct && (
            <div className={styles.row}>
              <strong>{t("knowledgeNetwork.fixedInput_write_side")}</strong>
              <Select<string>
                disabled={disabled}
                value={side?.kind === "const" ? String(side.value) : "auto"}
                onChange={(value) => assign("write_side", { kind: "const", value })}
                options={[
                  { value: "auto", label: t("knowledgeNetwork.linkAuto") },
                  { value: "source", label: t("knowledgeNetwork.linkWriteSource") },
                  { value: "target", label: t("knowledgeNetwork.linkWriteTarget") },
                ]}
              />
            </div>
          )}
          <Alert
            showIcon
            type={direct ? "warning" : "info"}
            message={t(direct ? "knowledgeNetwork.linkDirect" : "knowledgeNetwork.linkIndirect")}
            description={[
              detail?.backingDataSourceName || detail?.backingDataSourceId,
              mapping?.join(" · "),
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        </>
      )}
    </>
  );
}
