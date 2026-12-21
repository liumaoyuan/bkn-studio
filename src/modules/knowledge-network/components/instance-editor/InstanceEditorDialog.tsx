/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Form, Input, InputNumber, Modal, Popconfirm, Select, Spin } from "antd";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";

import { editorError } from "./instance-editor-error";

import {
  propertyTypeToInput,
  type EditorField,
  type EditorValues,
} from "../../lib/instance-editor-values";

type Props<Result> = {
  title: string;
  mode: "create" | "edit" | "delete";
  label: string;
  fields: EditorField[];
  initial: EditorValues;
  loading: boolean;
  error?: string | null;
  onClose: () => void;
  onSave?: (values: EditorValues) => Promise<Result>;
  onDelete?: () => Promise<Result>;
  onSaved: (result: Result) => void;
};

export function InstanceEditorDialog<Result>({
  title,
  mode,
  label,
  fields,
  initial,
  loading,
  error,
  onSave,
  onDelete,
  onSaved,
  onClose,
}: Props<Result>) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string>();
  const locked = useRef(false);
  const active = useRef(true);
  const confirm = t("knowledgeNetwork.instanceEditorDeleteConfirm", { name: label });

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function submit(write: () => Promise<Result>) {
    if (locked.current || loading || error) return;
    locked.current = true;
    setSaving(true);
    setFailure(undefined);
    let result: Result;
    try {
      result = await write();
    } catch (cause) {
      locked.current = false;
      if (active.current) {
        setFailure(editorError(cause));
        setSaving(false);
      }
      return;
    }
    // A parent may have switched to a different instance during the request.
    if (!active.current) return;
    try {
      onSaved(result);
    } finally {
      onClose();
    }
  }

  return (
    <Modal
      open
      title={title}
      width={560}
      footer={null}
      closable={!saving}
      keyboard={!saving}
      maskClosable={!saving}
      onCancel={() => {
        if (!locked.current) onClose();
      }}
    >
      {error || failure ? <Alert banner message={error || failure} showIcon type="error" /> : null}
      {loading ? <Spin /> : null}
      {!loading && !error ? (
        <Form<EditorValues>
          layout="vertical"
          disabled={saving}
          initialValues={initial}
          onFinish={(values) => {
            if (onSave) void submit(() => onSave(values));
          }}
        >
          {mode === "delete" ? <Alert type="warning" showIcon message={confirm} /> : null}
          <div
            style={{
              display: "grid",
              columnGap: 12,
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))",
            }}
          >
            {fields.map((field) => {
              const disabled =
                !onSave || (field.primaryKey ? mode === "edit" : field.editable === false);
              const kind = propertyTypeToInput(field.type);
              return (
                <Form.Item
                  key={field.name}
                  label={field.displayName + " · " + field.type}
                  name={field.name}
                  rules={
                    field.required && mode === "create"
                      ? [
                          {
                            required: true,
                            whitespace: true,
                            message: t("knowledgeNetwork.instanceEditorRequired"),
                          },
                        ]
                      : undefined
                  }
                >
                  {kind === "number" ? (
                    <InputNumber
                      stringMode
                      disabled={disabled || saving}
                      style={{ width: "100%" }}
                    />
                  ) : kind === "boolean" ? (
                    <Select
                      disabled={disabled || saving}
                      options={[
                        { value: "true", label: "true" },
                        { value: "false", label: "false" },
                        ...(!field.required ? [{ value: "", label: "—" }] : []),
                      ]}
                    />
                  ) : (
                    <Input disabled={disabled || saving} />
                  )}
                </Form.Item>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            {mode === "edit" && onDelete ? (
              <Popconfirm
                title={confirm}
                okText={t("common.delete")}
                okButtonProps={{ danger: true }}
                cancelText={t("common.cancel")}
                onConfirm={() => void submit(onDelete)}
              >
                <AppButton danger disabled={saving}>
                  {t("common.delete")}
                </AppButton>
              </Popconfirm>
            ) : null}
            <AppButton disabled={saving} onClick={onClose}>
              {t("common.cancel")}
            </AppButton>
            {mode === "delete" && onDelete ? (
              <AppButton
                danger
                loading={saving}
                type="primary"
                onClick={() => void submit(onDelete)}
              >
                {t("common.delete")}
              </AppButton>
            ) : null}
            {onSave ? (
              <AppButton htmlType="submit" loading={saving} type="primary">
                {t("common.save")}
              </AppButton>
            ) : null}
          </div>
        </Form>
      ) : (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <AppButton onClick={onClose}>{t("common.cancel")}</AppButton>
        </div>
      )}
    </Modal>
  );
}
