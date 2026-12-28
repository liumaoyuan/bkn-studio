/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useEffect, useState } from "react";
import { Alert, Button, Descriptions, Modal, Popconfirm, Space, Spin, Typography } from "antd";
import { useTranslation } from "react-i18next";
import {
  modelStorage,
  storageError,
  type ModelStorage,
  type StorageOperation,
} from "../../services/managed-storage";

type Props = {
  networkId: string;
  kind: "object" | "relation";
  model: { id: string; name: string };
  editable: boolean;
  onClose: (changed: boolean) => void;
};

export function ModelStorageModal({ networkId, kind, model, editable, onClose }: Props) {
  const { t } = useTranslation();
  const [data, setData] = useState<ModelStorage>();
  const [busy, setBusy] = useState(true);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState("");
  const label = (key: string) => t("knowledgeNetwork.storageDetail." + key, { defaultValue: key });

  useEffect(() => {
    let active = true;
    void modelStorage(networkId, kind, model.id, "inspect")
      .then((next) => { if (active) setData(next); })
      .catch((e) => { if (active) setError(storageError(e)); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [networkId, kind, model.id]);

  const run = async (operation: StorageOperation) => {
    setBusy(true);
    setError("");
    try {
      const next = await modelStorage(networkId, kind, model.id, operation);
      setData(next);
      if (operation !== "inspect") setChanged(true);
    } catch (e) {
      setError(storageError(e));
    } finally {
      setBusy(false);
    }
  };
  const repairable = kind === "object" && data &&
    (data.state === "unbound" || (data.managed && data.state === "missing_fields"));
  const fields = [...(data?.missing_fields ?? []), ...(data?.conflicts ?? [])];
  const close = () => onClose(changed);

  return (
    <Modal
      open
      title={label("title") + " · " + model.name}
      width={620}
      onCancel={close}
      maskClosable={!busy}
      closable={!busy}
      keyboard={!busy}
      footer={
        <Space wrap>
          <Button disabled={busy} onClick={() => void run("inspect")}>{label("inspect")}</Button>
          {editable && repairable && (
            <Popconfirm
              title={label(data.state === "unbound" ? "bindHint" : "repairHint")}
              onConfirm={() => run("repair")}
            >
              <Button disabled={busy}>{label("repair")}</Button>
            </Popconfirm>
          )}
          {editable && data?.managed && data.state === "ready" && (
            <Button disabled={busy || data.queued} onClick={() => void run("rebuild")}>
              {label("rebuild")}
            </Button>
          )}
          <Button type="primary" onClick={close} disabled={busy}>{t("common.close")}</Button>
        </Space>
      }
    >
      <Spin spinning={busy}>
        <Space direction="vertical" size="middle" style={{ width: "100%", minHeight: 70 }}>
          {error && <Alert showIcon type="error" message={error} />}
          {data && (
            <>
              <Alert
                showIcon
                type={data.state === "ready" ? "success" : data.state === "external" ? "info" : "warning"}
                message={label(data.state)}
                description={fields.length ? fields.join(", ") : undefined}
              />
              {(data.queued || data.repaired || data.created) && (
                <Alert showIcon type="info" message={label(data.queued ? "queued" : "repaired")} />
              )}
              <Descriptions bordered size="small" column={1}>
                <Descriptions.Item label={label("resource")}>
                  {data.resource_name || "—"}
                  {data.resource_id && <div><Typography.Text type="secondary" copyable>{data.resource_id}</Typography.Text></div>}
                </Descriptions.Item>
                <Descriptions.Item label={label("connection")}>
                  {[data.catalog_name, data.schema].filter(Boolean).join(" / ") || "—"}
                </Descriptions.Item>
                <Descriptions.Item label={label("table")}>
                  {data.table ? <Typography.Text copyable>{data.table}</Typography.Text> : "—"}
                </Descriptions.Item>
                <Descriptions.Item label={label("primaryKeys")}>{data.primary_keys?.join(", ") || "—"}</Descriptions.Item>
                <Descriptions.Item label={label("columns")}>{data.columns || "—"}</Descriptions.Item>
                <Descriptions.Item label={label("index")}>
                  {data.queued ? label("building") : data.index_status ? label(data.index_status) : "—"}
                </Descriptions.Item>
              </Descriptions>
            </>
          )}
        </Space>
      </Spin>
    </Modal>
  );
}
