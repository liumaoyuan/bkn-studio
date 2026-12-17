/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Form, Input, InputNumber, Modal, Select } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorDetails } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import type { InstanceGraphNode } from "@/modules/knowledge-network/services/instance-graph.service";
import {
  createInstance,
  deleteInstance,
  linkInstanceRelation,
  loadInstanceEditorSchema,
  loadRelationTargets,
  propertyTypeToInput,
  updateInstance,
  type InstanceEditorSchema,
  type InstanceValues,
  type RelationLinkTarget,
} from "@/modules/knowledge-network/services/instance-edit.service";

function editorError(cause: unknown) {
  const { description, details } = extractRequestErrorDetails(cause);
  return details && details !== description ? description + " · " + details : description;
}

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

export function InstanceEditorModal({ networkId, state, relation, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const [form] = Form.useForm<InstanceValues>();
  const [schema, setSchema] = useState<InstanceEditorSchema | null>(null);
  const [link, setLink] = useState<RelationLinkTarget | null>(null);
  const [targets, setTargets] = useState<Array<{ id: string; label: string; value: string }>>([]);
  const [loading, setLoading] = useState(false);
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

  useEffect(() => {
    if (!state || !schema || schema.objectTypeId !== objectTypeId) return;
    form.resetFields();
    if (state.mode === "edit") {
      form.setFieldsValue(
        Object.fromEntries(
          Object.entries(state.node.row).map(([key, value]) => [
            key,
            value === null || value === undefined ? "" : String(value),
          ]),
        ),
      );
    }
  }, [form, state, schema, objectTypeId]);

  const title = useMemo(() => {
    if (relation) {
      return t("knowledgeNetwork.instanceEditorLinkTitle", { name: relation.node.label });
    }
    if (state?.mode === "create") {
      return t("knowledgeNetwork.instanceEditorCreateTitle", { name: state.objectTypeName });
    }
    return t("knowledgeNetwork.instanceEditorEditTitle");
  }, [relation, state, t]);

  const submit = useCallback(async () => {
    if (!schema || loading || saving) {
      return;
    }
    setError(null);
    try {
      if (relation && link) {
        if (!pick) {
          setError(t("knowledgeNetwork.instanceEditorPickTarget"));
          return;
        }
        setSaving(true);
        const chosen = targets.find((item) => item.value === pick);
        if (!chosen) {
          setSaving(false);
          return;
        }
        await updateInstance(schema, relation.node.row, { [link.localField]: chosen.value });
        onSaved();
        onClose();
        return;
      }
      const values = await form.validateFields().catch(() => null);
      if (!values) return;
      setSaving(true);
      if (state?.mode === "edit") {
        await updateInstance(schema, state.node.row, values);
      } else {
        await createInstance(schema, values);
      }
      onSaved();
      onClose();
    } catch (cause) {
      setError(editorError(cause));
    } finally {
      setSaving(false);
    }
  }, [form, link, loading, saving, onClose, onSaved, pick, relation, schema, state, t, targets]);

  const remove = useCallback(() => {
    if (!schema || state?.mode !== "edit") {
      return;
    }
    Modal.confirm({
      content: t("knowledgeNetwork.instanceEditorDeleteConfirm", { name: state.node.label }),
      okText: t("common.delete"),
      okButtonProps: { danger: true },
      cancelText: t("common.cancel"),
      onOk: async () => {
        try {
          await deleteInstance(schema, state.node.row);
        } catch (cause) {
          setError(editorError(cause));
          return;
        }
        onSaved();
        onClose();
      },
      title: t("knowledgeNetwork.instanceEditorDeleteTitle"),
    });
  }, [onClose, onSaved, schema, state, t]);

  return (
    <Modal
      destroyOnHidden
      footer={null}
      open={Boolean(state || relation)}
      title={title}
      width={560}
      onCancel={onClose}
    >
      {error ? <Alert banner message={error} showIcon type="error" /> : null}
      {relation ? (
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
              onClick={() => void submit()}
            >
              {t("common.save")}
            </AppButton>
          </div>
        </div>
      ) : (
        <Form form={form} layout="vertical">
          <div
            style={{
              display: "grid",
              gap: 12,
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            }}
          >
            {(schema?.fields ?? []).map((field) => (
              <Form.Item
                key={field.name}
                label={`${field.displayName} · ${field.type}`}
                name={field.name}
                rules={
                  field.required && state?.mode === "create"
                    ? [{ message: t("knowledgeNetwork.instanceEditorRequired"), required: true }]
                    : undefined
                }
              >
                {propertyTypeToInput(field.type) === "number" ? (
                  <InputNumber
                    stringMode
                    disabled={field.primaryKey && state?.mode === "edit"}
                    style={{ width: "100%" }}
                  />
                ) : propertyTypeToInput(field.type) === "boolean" ? (
                  <Select
                    disabled={field.primaryKey && state?.mode === "edit"}
                    options={[
                      { value: "true", label: "true" },
                      { value: "false", label: "false" },
                      ...(!field.required ? [{ value: "", label: "—" }] : []),
                    ]}
                  />
                ) : (
                  <Input disabled={field.primaryKey && state?.mode === "edit"} />
                )}
              </Form.Item>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            {state?.mode === "edit" ? (
              <AppButton
                disabled={!schema || loading || saving}
                danger
                onClick={() => void remove()}
              >
                {t("common.delete")}
              </AppButton>
            ) : null}
            <AppButton onClick={onClose}>{t("common.cancel")}</AppButton>
            <AppButton
              disabled={!schema || loading}
              loading={saving}
              type="primary"
              onClick={() => void submit()}
            >
              {t("common.save")}
            </AppButton>
          </div>
        </Form>
      )}
    </Modal>
  );
}
