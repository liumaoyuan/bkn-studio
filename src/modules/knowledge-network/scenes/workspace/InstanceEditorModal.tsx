/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, App, Modal, Select } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { editorError } from "../../components/instance-editor/instance-editor-error";
import { ObjectInstanceEditorModal } from "../ObjectInstanceEditorModal";
import { AppButton } from "@/framework/ui/common/AppButton";
import type { InstanceSchema } from "@/modules/knowledge-network/contracts/object-instance";
import type { InstanceGraphNode } from "@/modules/knowledge-network/services/instance-graph.service";
import {
  linkInstanceRelation,
  loadRelationTargets,
  type RelationLinkTarget,
} from "@/modules/knowledge-network/services/instance-edit.service";
import {
  prepareEditor,
  writeEditor,
} from "@/modules/knowledge-network/services/object-instance-editor.service";
import { getInstanceSchema } from "@/modules/knowledge-network/services/object-instance.service";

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

  if (state && !relation) {
    const target =
      state.mode === "create"
        ? {
            mode: "create" as const,
            objectTypeId: state.objectTypeId,
          }
        : {
            mode: "edit" as const,
            objectTypeId: state.node.objectTypeId,
            original: state.node.row,
            label: state.node.label,
            allowDelete: true,
          };
    return (
      <ObjectInstanceEditorModal
        key={
          state.mode === "create"
            ? `create:${state.objectTypeId}`
            : `edit:${state.node.objectTypeId}:${state.node.id}`
        }
        networkId={networkId}
        target={target}
        onClose={props.onClose}
        onSaved={() => props.onSaved()}
      />
    );
  }

  if (!relation) return null;
  return (
    <WorkspaceRelationEditor
      key={JSON.stringify([networkId, relation.relationTypeId, relation.node.id])}
      networkId={networkId}
      relation={relation}
      onClose={props.onClose}
      onSaved={props.onSaved}
    />
  );
}

function WorkspaceRelationEditor({
  networkId,
  relation,
  onClose,
  onSaved,
}: Pick<Props, "networkId" | "onClose" | "onSaved"> & {
  relation: NonNullable<Props["relation"]>;
}) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [schema, setSchema] = useState<InstanceSchema | null>(null);
  const [link, setLink] = useState<RelationLinkTarget | null>(null);
  const [targets, setTargets] = useState<Array<{ id: string; label: string; value: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<string | undefined>();
  const objectTypeId = relation.node.objectTypeId;

  useEffect(() => {
    let cancelled = false;
    setSchema(null);
    setLink(null);
    setTargets([]);
    setPick(undefined);
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const next = await getInstanceSchema({ networkId, objectTypeId }, { skipErrorToast: true });
        const info = await linkInstanceRelation(networkId, relation.relationTypeId, objectTypeId);
        if (cancelled) return;
        if (!next.canUpdate) {
          throw new Error(t("knowledgeNetwork.instanceEditorUnavailable"));
        }
        if (
          info &&
          !next.fields.some(
            (field) => field.name === info.localField && !field.primaryKey && field.editable,
          )
        ) {
          throw new Error(t("knowledgeNetwork.instanceEditorLinkProtected"));
        }
        setSchema(next);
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

  async function submitRelation() {
    if (!schema || !link || loading || saving) return;
    const chosen = targets.find((item) => item.value === pick);
    if (!chosen) {
      setError(t("knowledgeNetwork.instanceEditorPickTarget"));
      return;
    }
    const localField = schema.fields.find(
      (field) => field.name === link.localField && !field.primaryKey && field.editable,
    );
    if (!localField) {
      setError(t("knowledgeNetwork.instanceEditorLinkProtected"));
      return;
    }
    const original = Object.hasOwn(relation.node.row, link.localField)
      ? relation.node.row
      : { ...relation.node.row, [link.localField]: null };
    const target = {
      mode: "edit" as const,
      objectTypeId,
      original,
      label: relation.node.label,
      allowDelete: false,
    };
    setError(null);
    setSaving(true);
    try {
      const prepared = prepareEditor(schema, target);
      const result = await writeEditor(schema, target, "update", {
        ...prepared.initial,
        [link.localField]: chosen.value,
      });
      if (result.eventWarning) {
        void message.warning(t("knowledgeNetwork.instanceEditorEventWarning"));
      }
    } catch (cause) {
      setError(editorError(cause));
      return;
    } finally {
      setSaving(false);
    }
    onSaved();
    onClose();
  }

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
            disabled={loading || !schema?.canUpdate || !link || !pick}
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
