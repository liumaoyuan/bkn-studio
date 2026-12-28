/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { UploadOutlined } from "@ant-design/icons";
import { Alert, Form, Input, Modal, Upload } from "antd";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import {
  storageError,
  newStorageRequest,
  useCreatedResources,
} from "../../services/managed-storage";
import { AppButton } from "@/framework/ui/common/AppButton";
import { validateKnowledgeNetworkImportJson } from "@/modules/knowledge-network/lib/knowledge-network-import-json";
import {
  importManagedNetwork,
  KnowledgeNetworkImportConflictError,
} from "@/modules/knowledge-network/services/knowledge-network.service";
import {
  readFileReaderText,
  stringFromUnknown,
} from "@/modules/knowledge-network/services/shared/runtime";
type KnowledgeNetworkImportButtonProps = {
  className?: string;
  onImported: () => void | Promise<void>;
};

type ImportPayload = Record<string, unknown>;

// This matches the bundled gateway body limit, not a guaranteed browser parsing limit.
const DEFAULT_IMPORT_MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024;
const configuredImportMaxFileSizeBytes = Number(
  import.meta.env.VITE_KNOWLEDGE_NETWORK_IMPORT_MAX_FILE_SIZE_BYTES,
);
const IMPORT_MAX_FILE_SIZE_BYTES =
  Number.isFinite(configuredImportMaxFileSizeBytes) && configuredImportMaxFileSizeBytes > 0
    ? configuredImportMaxFileSizeBytes
    : DEFAULT_IMPORT_MAX_FILE_SIZE_BYTES;
const IMPORT_MAX_FILE_SIZE_MB = Math.floor(IMPORT_MAX_FILE_SIZE_BYTES / (1024 * 1024));

export function KnowledgeNetworkImportButton({
  className,
  onImported,
}: KnowledgeNetworkImportButtonProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [form] = Form.useForm<{ identifier: string; name: string }>();
  const [requestId, setRequestId] = useState("");
  const [conflict, setConflict] = useState(false);
  const [archive, setArchive] = useState<File | null>(null);
  const [pendingPayload, setPendingPayload] = useState<ImportPayload | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);
  const created = useCreatedResources(isSubmitting ? requestId : "");
  const [failure, setFailure] = useState("");

  const start = (payload: ImportPayload, file: File | null) => {
    setRequestId(newStorageRequest());
    setArchive(file);
    setPendingPayload(payload);
    setFailure("");
    setConflict(false);
  };

  const finishImport = async () => {
    if (!pendingPayload || isSubmitting) return;
    const target = conflict ? await form.validateFields().catch(() => null) : undefined;
    if (target === null) return;
    setSubmitting(true);
    setFailure("");
    try {
      const skipped = await importManagedNetwork(pendingPayload, archive, requestId, target);
      if (skipped)
        void message.warning(t("knowledgeNetwork.importSkippedCapabilities", { count: skipped }));
      else void message.success(t("knowledgeNetwork.storagePending"));
      setPendingPayload(null);
      setArchive(null);
      await onImported();
    } catch (error) {
      if (error instanceof KnowledgeNetworkImportConflictError) {
        const suffix = newStorageRequest().slice(0, 6);
        setRequestId(newStorageRequest());
        setConflict(true);
        form.setFieldsValue({
          name:
            (stringFromUnknown(pendingPayload.name) || archive?.name || "BKN").slice(0, 30) +
            "_" +
            suffix,
          identifier: "kn_" + newStorageRequest().replaceAll("-", ""),
        });
      } else setFailure(storageError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const parseUploadFile = (file: File) => {
    if (/\.(tar|tar\.gz|tgz|zip)$/i.test(file.name)) {
      start({}, file);
      return;
    }
    setArchive(null);
    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const payload = JSON.parse(readFileReaderText(event.target?.result)) as ImportPayload;
        const validation = validateKnowledgeNetworkImportJson(payload);
        if (!validation.ok) {
          void message.error(
            validation.reason === "evidence"
              ? t("knowledgeNetwork.importEvidenceJsonNotModel")
              : t("knowledgeNetwork.importInvalidKnowledgeNetworkJson"),
          );
          return;
        }
        start(payload, null);
      } catch {
        void message.error(t("knowledgeNetwork.importInvalidJson"));
      }
    };

    reader.readAsText(file);
  };

  return (
    <>
      <Upload
        accept=".json,.tar,.tar.gz,.tgz,.zip"
        beforeUpload={(file) => {
          if (file.size > IMPORT_MAX_FILE_SIZE_BYTES) {
            void message.error(
              t("knowledgeNetwork.importFileTooLarge", { maxSizeMB: IMPORT_MAX_FILE_SIZE_MB }),
            );
            return false;
          }
          parseUploadFile(file);
          return false;
        }}
        showUploadList={false}
      >
        <AppButton className={className} icon={<UploadOutlined />} loading={isSubmitting}>
          {t("knowledgeNetwork.importButton")}
        </AppButton>
      </Upload>

      <Modal
        open={pendingPayload !== null}
        title={t("knowledgeNetwork.importButton")}
        closable={!isSubmitting}
        maskClosable={!isSubmitting}
        keyboard={!isSubmitting}
        cancelButtonProps={{ disabled: isSubmitting }}
        confirmLoading={isSubmitting}
        onCancel={() => {
          setPendingPayload(null);
          setArchive(null);
        }}
        okText={t("knowledgeNetwork.importButton")}
        onOk={() => void finishImport()}
      >
        <Alert type="warning" showIcon message={t("knowledgeNetwork.storageImport")} />
        {isSubmitting && (
          <Alert
            type="info"
            showIcon
            message={
              created
                ? t("knowledgeNetwork.storageCreated", { count: created })
                : t("knowledgeNetwork.storageImporting")
            }
          />
        )}
        {failure && <Alert type="error" showIcon message={failure} />}
        <Form form={form} layout="vertical" hidden={!conflict}>
          <Alert type="info" message={t("knowledgeNetwork.storageConflict")} />
          <Form.Item
            label={t("knowledgeNetwork.name")}
            name="name"
            rules={[{ required: true, whitespace: true, max: 40 }]}
          >
            <Input maxLength={40} />
          </Form.Item>
          <Form.Item
            label={t("knowledgeNetwork.identifier")}
            name="identifier"
            rules={[{ required: true, pattern: /^[a-z0-9_-]{1,40}$/ }]}
          >
            <Input maxLength={40} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
