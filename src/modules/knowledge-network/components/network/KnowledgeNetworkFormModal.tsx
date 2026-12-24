/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Form, Input, Modal } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type {
  KnowledgeNetworkMutationPayload,
  KnowledgeNetworkRecord,
} from "@/modules/knowledge-network/types/knowledge-network";

import styles from "./KnowledgeNetworkFormModal.module.css";
import {
  DEFAULT_RESOURCE_COLOR,
  ResourceColorSelect,
} from "@/modules/knowledge-network/components/shared/ResourceColorSelect";

type KnowledgeNetworkFormModalProps = {
  mode: "create" | "edit";
  onCancel: () => void;
  onSubmit: (values: KnowledgeNetworkMutationPayload) => Promise<void>;
  open: boolean;
  record?: KnowledgeNetworkRecord | null;
};

type FormValues = Omit<KnowledgeNetworkMutationPayload, "tags">;

const IDENTIFIER_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

export function KnowledgeNetworkFormModal({
  mode,
  onCancel,
  onSubmit,
  open,
  record,
}: KnowledgeNetworkFormModalProps) {
  const { t } = useTranslation();
  const [form] = Form.useForm<FormValues>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    form.setFieldsValue({
      color: record?.color ?? DEFAULT_RESOURCE_COLOR,
      description: record?.description ?? "",
      identifier: record?.identifier ?? "",
      name: record?.name ?? "",
    });
  }, [form, open, record]);

  const handleCancel = () => {
    form.resetFields();
    onCancel();
  };

  const buildPayload = (values: FormValues): KnowledgeNetworkMutationPayload => ({
    ...values,
    tags: mode === "edit" ? (record?.tags ?? []) : [],
  });

  return (
    <Modal
      cancelText={t("common.cancel")}
      destroyOnHidden
      okText={mode === "create" ? t("common.create") : t("common.save")}
      onCancel={handleCancel}
      onOk={() => form.submit()}
      confirmLoading={submitting}
      closable={!submitting}
      maskClosable={!submitting}
      keyboard={!submitting}
      cancelButtonProps={{ disabled: submitting }}
      open={open}
      rootClassName={styles.businessModal}
      title={
        mode === "create" ? t("knowledgeNetwork.createTitle") : t("knowledgeNetwork.editTitle")
      }
      width={640}
    >
      <Form<FormValues>
        className={styles.form}
        form={form}
        layout="vertical"
        onFinish={async (values) => {
          if (submitting) return;
          setSubmitting(true);
          try {
            await onSubmit(buildPayload(values));
            form.resetFields();
          } catch {
            // The caller displays the service error. Keep input for retry.
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <Form.Item
          label={t("knowledgeNetwork.name")}
          name="name"
          rules={[
            { required: true, message: t("knowledgeNetwork.nameRequired") },
            { max: 40, message: t("knowledgeNetwork.nameMaxLength", { len: 40 }) },
          ]}
        >
          <Input placeholder={t("knowledgeNetwork.pleaseInput")} />
        </Form.Item>
        <Form.Item
          label={t("knowledgeNetwork.identifier")}
          name="identifier"
          rules={[
            { max: 40, message: t("knowledgeNetwork.identifierMaxLength", { len: 40 }) },
            {
              pattern: IDENTIFIER_PATTERN,
              message: t("knowledgeNetwork.identifierPattern"),
            },
          ]}
        >
          <Input disabled={mode === "edit"} placeholder={t("knowledgeNetwork.pleaseInput")} />
        </Form.Item>
        <Form.Item label={t("knowledgeNetwork.color")} name="color">
          <ResourceColorSelect inModal />
        </Form.Item>
        <Form.Item label={t("knowledgeNetwork.descriptionField")} name="description">
          <Input.TextArea
            maxLength={1000}
            placeholder={t("knowledgeNetwork.pleaseInput")}
            rows={3}
            showCount
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
