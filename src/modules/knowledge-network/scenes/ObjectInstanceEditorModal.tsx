/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { App } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { InstanceEditorDialog } from "../components/instance-editor/InstanceEditorDialog";
import { editorError } from "../components/instance-editor/instance-editor-error";
import type {
  ObjectInstanceEditorProps,
  ObjectInstanceEditorTarget,
  ObjectInstanceMutation,
} from "../contracts/instance-editor";
import type { InstanceSchema } from "../contracts/object-instance";
import { prepareEditor, writeEditor } from "../services/object-instance-editor.service";
import { getInstanceSchema } from "../services/object-instance.service";

export function ObjectInstanceEditorModal(props: ObjectInstanceEditorProps) {
  if (!props.target) return null;
  const branch = props.branch?.trim() || "main";
  return (
    <EditorSession
      key={JSON.stringify([props.networkId, branch, props.target.objectTypeId])}
      {...props}
      branch={branch}
      target={props.target}
    />
  );
}

function EditorSession({
  networkId,
  branch,
  target,
  onSaved,
  onClose,
}: ObjectInstanceEditorProps & { branch: string; target: ObjectInstanceEditorTarget }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [schema, setSchema] = useState<InstanceSchema>();
  const [loadError, setLoadError] = useState<string>();
  const { mode, objectTypeId } = target;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void getInstanceSchema(
      { networkId, branch, objectTypeId },
      { signal, skipErrorToast: true },
    ).then(
      (next) => {
        if (!signal.aborted) setSchema(next);
      },
      (cause: unknown) => {
        if (!signal.aborted) setLoadError(editorError(cause));
      },
    );
    return () => controller.abort();
  }, [networkId, branch, objectTypeId]);

  let prepared: ReturnType<typeof prepareEditor> | undefined;
  let error = loadError;
  if (schema) {
    try {
      prepared = prepareEditor(schema, target);
    } catch (cause) {
      error = editorError(cause);
    }
  }
  const canSave =
    mode === "create"
      ? schema?.canCreate
      : mode === "edit" && schema?.canUpdate && prepared?.fields.some((field) => field.editable);
  const canDelete =
    schema?.canDelete &&
    (target.mode === "delete" || (target.mode === "edit" && target.allowDelete));
  if (schema && !error && !canSave && !canDelete) {
    error = t("knowledgeNetwork.instanceEditorUnavailable");
  }
  const name = schema?.objectTypeName || objectTypeId;
  const identity = prepared?.fields
    .filter((field) => field.primaryKey)
    .map((field) => field.name + "=" + prepared?.initial[field.name])
    .join(", ");
  const label = mode === "create" ? name : target.label || identity || name;
  const title =
    mode === "create"
      ? t("knowledgeNetwork.instanceEditorCreateTitle", { name })
      : mode === "delete"
        ? t("knowledgeNetwork.instanceEditorDeleteTitle")
        : t("knowledgeNetwork.instanceEditorEditTitle") + " · " + label;

  return (
    <InstanceEditorDialog<ObjectInstanceMutation>
      key={JSON.stringify([mode, prepared?.initial])}
      title={title}
      mode={mode}
      label={label}
      fields={prepared?.fields ?? []}
      initial={prepared?.initial ?? {}}
      loading={!schema && !loadError}
      error={error}
      onClose={onClose}
      onSave={
        schema && canSave
          ? (values) => writeEditor(schema, target, mode === "create" ? "create" : "update", values)
          : undefined
      }
      onDelete={schema && canDelete ? () => writeEditor(schema, target, "delete") : undefined}
      onSaved={(result) => {
        if (result.eventWarning) {
          void message.warning(t("knowledgeNetwork.instanceEditorEventWarning"));
        }
        onSaved(result);
      }}
    />
  );
}
