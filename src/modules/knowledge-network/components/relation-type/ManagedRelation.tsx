/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Form, Radio, Select } from "antd";
import { useTranslation } from "react-i18next";
import i18n from "@/app/locales/i18n";
import type {
  KnowledgeNetworkObjectTypeRecord,
  ObjectTypeDataProperty,
} from "../../types/knowledge-network";
import {
  findObjectResource,
  getKnowledgeNetworkObjectTypeDetail,
  updateKnowledgeNetworkObjectType,
} from "../../services/knowledge-network.service";
import { canSyncObjectResource } from "../object-type/data-attribute/object-resource-sync";
import type { RelationTypeMappingFormValues } from "./mapping-utils";

export type JoinKind = "source" | "target" | "bridge";

export function ManagedRelation({
  objects,
  value,
  onChange,
  kind,
  setKind,
}: {
  objects: KnowledgeNetworkObjectTypeRecord[];
  value: RelationTypeMappingFormValues;
  onChange: (v: RelationTypeMappingFormValues) => void;
  kind: JoinKind;
  setKind: (v: JoinKind) => void;
}) {
  const { t } = useTranslation();
  const options = objects.map((o) => ({ label: o.name, value: o.id }));
  return (
    <Form layout="vertical" component="div">
      {(["sourceObjectTypeId", "targetObjectTypeId"] as const).map((key) => (
        <Form.Item
          key={key}
          label={t(
            key === "sourceObjectTypeId"
              ? "knowledgeNetwork.relationTypeSourceObject"
              : "knowledgeNetwork.relationTypeTargetObject",
          )}
        >
          <Select
            options={options}
            showSearch
            optionFilterProp="label"
            value={value.mappingRules[key] || undefined}
            onChange={(id: string) =>
              onChange({ ...value, mappingRules: { ...value.mappingRules, [key]: id } })
            }
          />
        </Form.Item>
      ))}
      <Form.Item>
        <Radio.Group
          value={kind}
          onChange={(e) => {
            const next = e.target.value as JoinKind;
            setKind(next);
            onChange({ ...value, mappingMode: next === "bridge" ? "resource" : "direct" });
          }}
        >
          <Radio value="source">{t("knowledgeNetwork.storageManyOne")}</Radio>
          <Radio value="target">{t("knowledgeNetwork.storageOneMany")}</Radio>
          <Radio value="bridge">{t("knowledgeNetwork.storageManyMany")}</Radio>
        </Radio.Group>
      </Form.Item>
      <Alert
        type="info"
        showIcon
        message={t(
          kind === "bridge" ? "knowledgeNetwork.storageBridge" : "knowledgeNetwork.storageDirect",
        )}
      />
    </Form>
  );
}

// Direct links store the referenced primary key on the many side. The same
// relation request reuses its own additions after an interrupted save.
export async function prepareDirectLink(
  networkId: string,
  value: RelationTypeMappingFormValues,
  side: JoinKind,
  requestId: string,
) {
  const rules = value.mappingRules;
  const [source, target] = await Promise.all(
    [rules.sourceObjectTypeId, rules.targetObjectTypeId].map((id) =>
      getKnowledgeNetworkObjectTypeDetail(networkId, id, true),
    ),
  );
  const owner = side === "source" ? source : target;
  const ref = side === "source" ? target : source;
  const invalid = () => new Error(i18n.t("knowledgeNetwork.storageErrors.invalid_mapping"));
  if (!owner?.dataSource || !ref?.primaryKeys.length) throw invalid();
  const additions: ObjectTypeDataProperty[] = [];
  const propertyMappings = ref.primaryKeys.map((key, n) => {
    const prop = ref.dataProperties.find((p) => p.name === key);
    if (!prop) throw invalid();
    const generated = "ref_" + requestId.replaceAll("-", "").slice(0, 16) + "_" + n;
    const existing = owner.dataProperties.find(
      (p) =>
        p.name === generated ||
        (p.name === key &&
          !p.primaryKey &&
          key !== "id" &&
          !key.startsWith("bkn_instance_id") &&
          p.type === prop.type),
    );
    if (existing && existing.type !== prop.type) throw invalid();
    const name = existing?.name ?? generated;
    if (!existing) {
      const displayName = (ref.name + " " + prop.displayName).slice(0, 40);
      additions.push({
        name,
        displayName,
        type: prop.type,
        primaryKey: false,
        displayKey: false,
        incrementalKey: false,
        mappedField: { name, displayName, type: prop.type },
      });
    }
    return side === "source"
      ? { sourcePropertyName: name, targetPropertyName: key }
      : { sourcePropertyName: key, targetPropertyName: name };
  });
  if (additions.length) {
    const binding = await findObjectResource(networkId, owner.dataSource.id);
    if (
      !binding ||
      !canSyncObjectResource(owner, binding.source, networkId) ||
      !owner.revision ||
      !binding.source.revision
    )
      throw invalid();
    await updateKnowledgeNetworkObjectType(networkId, owner.id, {
      ...owner,
      dataProperties: [...owner.dataProperties, ...additions],
      resourceSync: {
        object_version: owner.revision,
        resource_version: binding.source.revision,
        add_fields: additions.map((p) => p.name),
      },
    });
  }
  return propertyMappings;
}
