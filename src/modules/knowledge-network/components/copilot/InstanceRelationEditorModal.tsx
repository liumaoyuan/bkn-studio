/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Input, Modal, Select } from "antd";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import type {
  InstanceGraphEdge,
  InstanceGraphNode,
  InstanceGraphRelationStat,
} from "@/modules/knowledge-network/services/instance-graph.service";
import {
  formatRelationProperties,
  parseRelationProperties,
} from "@/modules/knowledge-network/services/instance-relation-properties";
import {
  restoreInstanceRelation,
  updateInstanceRelation,
} from "@/modules/knowledge-network/services/instance-relations.service";

type Props = {
  edge: InstanceGraphEdge;
  networkId: string;
  nodes: readonly InstanceGraphNode[];
  relations: readonly InstanceGraphRelationStat[];
  onClose: () => void;
  onSaved: () => void;
};

function toDateInput(value?: string | null): string {
  return value ? value.slice(0, 10) : "";
}

export function InstanceRelationEditorModal({
  edge,
  networkId,
  nodes,
  relations,
  onClose,
  onSaved,
}: Props) {
  const { t } = useTranslation();
  const recordId = edge.id.startsWith("manual:") ? edge.id.slice("manual:".length) : edge.id;
  const [relationTypeId, setRelationTypeId] = useState(edge.relationTypeId);
  const [sourceId, setSourceId] = useState(edge.source);
  const [targetId, setTargetId] = useState(edge.target);
  const [validFrom, setValidFrom] = useState(toDateInput(edge.validFrom));
  const [validTo, setValidTo] = useState(toDateInput(edge.validTo));
  const [propertiesDraft, setPropertiesDraft] = useState(formatRelationProperties(edge.properties));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const selectedRelation = relations.find((relation) => relation.id === relationTypeId) ?? null;
  const sourceNodes = useMemo(
    () =>
      selectedRelation
        ? nodes.filter((node) => node.objectTypeId === selectedRelation.sourceObjectTypeId)
        : [],
    [nodes, selectedRelation],
  );
  const targetNodes = useMemo(
    () =>
      selectedRelation
        ? nodes.filter((node) => node.objectTypeId === selectedRelation.targetObjectTypeId)
        : [],
    [nodes, selectedRelation],
  );

  useEffect(() => {
    if (sourceNodes.length > 0 && !sourceNodes.some((node) => node.id === sourceId)) {
      setSourceId(sourceNodes[0].id);
    }
    if (targetNodes.length > 0 && !targetNodes.some((node) => node.id === targetId)) {
      setTargetId(targetNodes[0].id);
    }
  }, [sourceId, sourceNodes, targetId, targetNodes]);

  const save = async () => {
    setError("");
    if (!selectedRelation || !sourceId || !targetId) {
      setError(t("knowledgeNetwork.instanceRelationEditorRequired"));
      return;
    }
    try {
      setSaving(true);
      await updateInstanceRelation(networkId, recordId, {
        relationTypeId,
        sourceTypeId: selectedRelation.sourceObjectTypeId,
        sourceInstanceId: sourceId,
        targetTypeId: selectedRelation.targetObjectTypeId,
        targetInstanceId: targetId,
        validFrom: validFrom || null,
        validTo: validTo || null,
        properties: parseRelationProperties(propertiesDraft),
      });
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  const restore = async () => {
    setError("");
    try {
      setSaving(true);
      await restoreInstanceRelation(networkId, recordId);
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      footer={null}
      open
      title={t("knowledgeNetwork.instanceRelationEditorTitle")}
      width={680}
      onCancel={onClose}
    >
      {error ? <Alert banner message={error} showIcon type="error" /> : null}
      <div className="form-stack">
        <label>
          <span>{t("knowledgeNetwork.instanceRelationEditorType")}</span>
          <Select
            aria-label={t("knowledgeNetwork.instanceRelationEditorType")}
            options={relations.map((relation) => ({
              label: relation.name,
              value: relation.id,
            }))}
            style={{ width: "100%" }}
            value={relationTypeId}
            onChange={setRelationTypeId}
          />
        </label>
        <label>
          <span>{t("knowledgeNetwork.instanceRelationEditorSource")}</span>
          <Select
            aria-label={t("knowledgeNetwork.instanceRelationEditorSource")}
            options={sourceNodes.map((node) => ({ label: node.label, value: node.id }))}
            showSearch
            style={{ width: "100%" }}
            value={sourceId}
            onChange={setSourceId}
          />
        </label>
        <label>
          <span>{t("knowledgeNetwork.instanceRelationEditorTarget")}</span>
          <Select
            aria-label={t("knowledgeNetwork.instanceRelationEditorTarget")}
            options={targetNodes.map((node) => ({ label: node.label, value: node.id }))}
            showSearch
            style={{ width: "100%" }}
            value={targetId}
            onChange={setTargetId}
          />
        </label>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "1fr 1fr" }}>
          <label>
            <span>{t("knowledgeNetwork.instanceRelationEditorValidFrom")}</span>
            <Input
              aria-label={t("knowledgeNetwork.instanceRelationEditorValidFrom")}
              type="date"
              value={validFrom}
              onChange={(event) => setValidFrom(event.target.value)}
            />
          </label>
          <label>
            <span>{t("knowledgeNetwork.instanceRelationEditorValidTo")}</span>
            <Input
              aria-label={t("knowledgeNetwork.instanceRelationEditorValidTo")}
              type="date"
              value={validTo}
              onChange={(event) => setValidTo(event.target.value)}
            />
          </label>
        </div>
        <label>
          <span>{t("knowledgeNetwork.instanceRelationEditorProperties")}</span>
          <Input.TextArea
            aria-label={t("knowledgeNetwork.instanceRelationEditorProperties")}
            autoSize={{ maxRows: 10, minRows: 4 }}
            value={propertiesDraft}
            onChange={(event) => setPropertiesDraft(event.target.value)}
          />
        </label>
        {edge.sourceValues ? (
          <Alert
            description={
              <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                {JSON.stringify(edge.sourceValues, null, 2)}
              </pre>
            }
            message={t("knowledgeNetwork.instanceRelationEditorRecognizedValues")}
            showIcon
            type="info"
          />
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          {edge.manualEdited ? (
            <AppButton disabled={saving} onClick={() => void restore()}>
              {t("knowledgeNetwork.instanceRelationEditorRestore")}
            </AppButton>
          ) : null}
          <AppButton disabled={saving} onClick={onClose}>
            {t("common.cancel")}
          </AppButton>
          <AppButton loading={saving} type="primary" onClick={() => void save()}>
            {t("common.save")}
          </AppButton>
        </div>
      </div>
    </Modal>
  );
}
