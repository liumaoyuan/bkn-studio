/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Form, Radio, Select } from "antd";
import { useTranslation } from "react-i18next";
import type { KnowledgeNetworkObjectTypeRecord } from "../../types/knowledge-network";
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
