/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Form, Input, Modal, Select } from "antd";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useAppServices } from "@/framework/context/use-app-services";
import {
  defaultStorage,
  saveStorage,
  storageInventory,
  storageChoices,
  storageError,
  useManagedStorage,
  type Destination,
} from "../../services/managed-storage";

export function StorageSettings() {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [form] = Form.useForm<Destination>();
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof defaultStorage>>>();
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof storageChoices>>>([]);
  const [inventory, setInventory] = useState<Awaited<ReturnType<typeof storageInventory>>>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const catalog = Form.useWatch("catalog_id", form);
  const schemas = choices.find((c) => c.id === catalog)?.schemas ?? [];
  useEffect(() => {
    void defaultStorage()
      .then(setSettings)
      .catch(() => undefined);
  }, []);
  if (!settings) return null;
  if (!settings.editable)
    return settings.configured ? null : <span>{t("knowledgeNetwork.storageDefaultMissing")}</span>;
  return (
    <>
      <Button
        type={settings.configured ? "default" : "primary"}
        onClick={() => {
          setOpen(true);
          setInventory([]);
          void storageInventory()
            .then(setInventory)
            .catch((e) => message.error(storageError(e)));
          void storageChoices()
            .then(setChoices)
            .catch((e) => message.error(storageError(e)));
        }}
      >
        {t("knowledgeNetwork.storageTitle")}
      </Button>
      <Modal
        open={open}
        destroyOnHidden
        title={t("knowledgeNetwork.storageTitle")}
        onCancel={() => setOpen(false)}
        confirmLoading={saving}
        onOk={() => form.submit()}
      >
        <Alert type="info" showIcon message={t("knowledgeNetwork.storageHelp")} />
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={settings}
          onFinish={async (values: Destination) => {
            setSaving(true);
            try {
              await saveStorage(values);
              setSettings({ ...values, configured: true, editable: true });
              setOpen(false);
              void message.success(t("common.success"));
            } catch (error) {
              void message.error(storageError(error));
            } finally {
              setSaving(false);
            }
          }}
        >
          <Form.Item
            name="catalog_id"
            label={t("knowledgeNetwork.storageCatalog")}
            rules={[{ required: true }]}
          >
            <Select
              options={choices.map((c) => ({ label: c.name, value: c.id }))}
              onChange={(id) => {
                const names = choices.find((c) => c.id === id)?.schemas;
                form.setFieldValue("schema", names?.length === 1 ? names[0] : undefined);
              }}
            />
          </Form.Item>
          <Form.Item
            name="schema"
            label={t("knowledgeNetwork.storageSchema")}
            rules={[{ required: true, whitespace: true }]}
          >
            {schemas.length ? (
              <Select options={schemas.map((name) => ({ value: name }))} />
            ) : (
              <Input maxLength={128} />
            )}
          </Form.Item>
        </Form>
        {inventory.length > 0 && (
          <details>
            <summary>{t("knowledgeNetwork.storageInventory", { count: inventory.length })}</summary>
            <ul style={{ maxHeight: 220, overflow: "auto", overflowWrap: "anywhere" }}>
              {inventory.map((row) => (
                <li key={[row.request, row.kind, row.model].join("/")}>
                  {row.network} / {row.kind} / {row.model} · {row.state}
                  <div>{row.resource || row.request}</div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Modal>
    </>
  );
}

function subscribeToStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function isReadyNoticeDismissed(key: string) {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function StorageProgress({ id, canRetry }: { id: string; canRetry: boolean }) {
  const { t } = useTranslation();
  const { message, runtimeConfig } = useAppServices();
  const state = useManagedStorage(id, true);
  const closable = { closeIcon: true, "aria-label": t("knowledgeNetwork.closeStorageProgress") };
  const storageKey = `knowledge-network:closed-index-progress:${JSON.stringify([runtimeConfig.currentUser.id, id])}`;
  const [closedKey, setClosedKey] = useState<string>();
  const dismissed = useSyncExternalStore(
    subscribeToStorage,
    () => isReadyNoticeDismissed(storageKey),
    () => false,
  );
  if (state.error)
    return (
      <Alert
        key={state.error}
        closable={closable}
        type="warning"
        message={state.error}
        action={
          <Button size="small" onClick={state.reload}>
            {t("common.retry")}
          </Button>
        }
      />
    );
  if (!state.managed || !state.total) return null;
  const ready = !state.failed && state.ready === state.total;
  if (ready && (dismissed || closedKey === storageKey)) return null;
  return (
    <Alert
      key={JSON.stringify([id, state.ready, state.total, state.failed, state.reasons])}
      closable={closable}
      onClose={() => {
        if (!ready) return;
        setClosedKey(storageKey);
        try {
          window.localStorage.setItem(storageKey, "1");
        } catch {
          // The current page can still hide the notice when browser storage is unavailable.
        }
      }}
      type={state.failed ? "warning" : ready ? "success" : "info"}
      showIcon
      message={t("knowledgeNetwork.storageProgress", {
        ready: state.ready,
        total: state.total,
        failed: state.failed,
      })}
      description={state.reasons
        ?.map((reason) => t("knowledgeNetwork.storageErrors." + reason, { defaultValue: reason }))
        .join(" ")}
      action={
        state.failed && canRetry ? (
          <Button
            size="small"
            onClick={() => {
              void state.retry().catch((e) => message.error(storageError(e)));
            }}
          >
            {t("common.retry")}
          </Button>
        ) : undefined
      }
    />
  );
}
