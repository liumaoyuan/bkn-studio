/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Modal, Select } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  editorError,
  InstanceEditorDialog,
} from "../../components/instance-editor/InstanceEditorDialog";
import { AppButton } from "@/framework/ui/common/AppButton";
import type { InstanceGraphNode } from "@/modules/knowledge-network/services/instance-graph.service";
import {
  createInstance,
  deleteInstance,
  linkInstanceRelation,
  loadInstanceEditorSchema,
  loadRelationTargets,
  updateInstance,
  type InstanceEditorSchema,
  type RelationLinkTarget,
} from "@/modules/knowledge-network/services/instance-edit.service";

type EditorState =
  | { mode: "create"; objectTypeId: string; objectTypeName: string }
  | { mode: "edit"; node: InstanceGraphNode };

type Props = {
  networkId: string;
  state: EditorState | null;
  relation: { relationTypeId: string; node: InstanceGraphNode } | null;
  onClose: () => void;
  onSaved: () => void;
};

export function InstanceEditorModal(props: Props) {
  const { state, relation, networkId } = props;
  if (!state && !relation) return null;
  const typeId = state?.mode === "create" ? state.objectTypeId : (state?.node ?? relation?.node)?.objectTypeId;
  const nodeId = state?.mode === "edit" ? state.node.id : relation?.node.id;
  return (
    <WorkspaceEditor
      key={JSON.stringify([networkId, typeId, state?.mode, nodeId, relation?.relationTypeId])}
      {...props}
    />
  );
}

function WorkspaceEditor({ networkId, state, relation, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const [schema, setSchema] = useState<InstanceEditorSchema | null>(null);
  const [link, setLink] = useState<RelationLinkTarget | null>(null);
  const [targets, setTargets] = useState<Array<{ id: string; label: string; value: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<string | undefined>();

  const objectTypeId = state
    ? state.mode === "create"
      ? state.objectTypeId
      : state.node.objectTypeId
    : relation?.node.objectTypeId;

  useEffect(() => {
    setSchema(null);
    setLink(null);
    setTargets([]);
    setPick(undefined);
    if (!objectTypeId) {
      setLoading(false);
      setError(t("knowledgeNetwork.instanceEditorUnsupported"));
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const next = await loadInstanceEditorSchema(networkId, objectTypeId);
        if (cancelled) return;
        if (!next) throw new Error(t("knowledgeNetwork.instanceEditorUnsupported"));
        setSchema(next);
        if (relation) {
          const info = await linkInstanceRelation(networkId, relation.relationTypeId, objectTypeId);
          if (cancelled) return;
          if (
            info &&
            !next.fields.some((field) => field.name === info.localField && !field.primaryKey)
          ) {
            throw new Error(t("knowledgeNetwork.instanceEditorLinkProtected"));
          }
          setLink(info);
          if (info) {
            const options = await loadRelationTargets(
              networkId,
              info.targetObjectTypeId,
              info.remoteField,
            );
            if (!cancelled) {
              setTargets(options);
            }
          }
        }
      } catch (cause) {
        if (!cancelled) {
          setError(editorError(cause));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [networkId, objectTypeId, relation, t]);

  // Keep the graph's current storage adapter until its owner migrates the write path.
  if (!relation && state) {
    const initial = state.mode === "edit"
      ? Object.fromEntries(Object.entries(state.node.row).map(([key, value]) => [key, String(value ?? "")]))
      : {};
    return (
      <InstanceEditorDialog<void>
        title={state.mode === "create"
          ? t("knowledgeNetwork.instanceEditorCreateTitle", { name: state.objectTypeName })
          : t("knowledgeNetwork.instanceEditorEditTitle")}
        label={state.mode === "edit" ? state.node.label : state.objectTypeName}
        mode={state.mode}
        fields={schema?.fields ?? []}
        initial={initial}
        loading={loading}
        error={error}
        onClose={onClose}
        onSaved={onSaved}
        onSave={schema
          ? (values) => state.mode === "edit"
            ? updateInstance(schema, state.node.row, values)
            : createInstance(schema, values)
          : undefined}
        onDelete={schema && state.mode === "edit" ? () => deleteInstance(schema, state.node.row) : undefined}
      />
    );
  }

  async function submitRelation() {
    if (!relation || !schema || !link || loading || saving) return;
    const chosen = targets.find((item) => item.value === pick);
    if (!chosen) {
      setError(t("knowledgeNetwork.instanceEditorPickTarget"));
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await updateInstance(schema, relation.node.row, { [link.localField]: chosen.value });
    } catch (cause) {
      setError(editorError(cause));
      return;
    } finally {
      setSaving(false);
    }
    onSaved();
    onClose();
  }

  if (!relation) return null;
  return (
    <Modal
      destroyOnHidden
      footer={null}
      open
      title={t("knowledgeNetwork.instanceEditorLinkTitle", { name: relation.node.label })}
      width={560}
      onCancel={onClose}
    >
      {error ? <Alert banner message={error} showIcon type="error" /> : null}
      <div className="form-stack">
        <p>
          {link
            ? `${link.relationName}：${link.localField} → ${link.remoteField}`
            : t("knowledgeNetwork.instanceEditorLinkUnmapped")}
        </p>
        <Select
          loading={loading}
          options={targets.map((item) => ({ label: item.label, value: item.value }))}
          placeholder={t("knowledgeNetwork.instanceEditorPickTarget")}
          showSearch
          style={{ width: "100%" }}
          value={pick}
          onChange={setPick}
        />
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <AppButton onClick={onClose}>{t("common.cancel")}</AppButton>
          <AppButton
            disabled={loading || !schema || !link || !pick}
            loading={saving}
            type="primary"
            onClick={() => void submitRelation()}
          >
            {t("common.save")}
          </AppButton>
        </div>
      </div>
    </Modal>
  );
}
