/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Descriptions, Drawer, Input, Select, Space, Table, Tag, Typography } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  fixedActionLabel,
  fixedInputLabel,
  type FixedAction,
  type FixedParameter,
} from "../../lib/fixed-action";
import { listFixedActionTypes } from "../../services/action-type.service";
import listStyles from "../shared/ResourceListPanel.module.css";

export function FixedActionTable({
  actions,
  loading,
  compact,
}: {
  actions: FixedAction[];
  loading: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [detailId, setDetailId] = useState<string>();
  const detail = actions.find((action) => action.id === detailId);
  const actionName = (item: FixedAction) => t(`knowledgeNetwork.fixedAction_${item.id.split(":")[1]}`);
  const scopeName = (item: FixedAction) =>
    item.object_type_name || item.object_type_id || t("knowledgeNetwork.fixedGlobal");

  return (
    <>
      <Table<FixedAction>
        loading={loading}
        size="small"
        rowKey="id"
        dataSource={actions}
        scroll={{ x: 720 }}
        pagination={compact ? false : { defaultPageSize: 12, hideOnSinglePage: true }}
        columns={[
          {
            title: t("knowledgeNetwork.fixedName"),
            width: 160,
            render: (_, item) => actionName(item),
          },
          {
            title: t("knowledgeNetwork.fixedScope"),
            width: 180,
            render: (_, item) => item.object_type_id
              ? scopeName(item)
              : <Tag color="blue">{scopeName(item)}</Tag>,
          },
          {
            title: t("knowledgeNetwork.fixedInputs"),
            render: (_, item) => (
              <Space size={4} wrap>
                {item.parameters.slice(0, 4).map((p) => (
                  <Tag key={p.name}>{fixedInputLabel(p, !item.object_type_id, t)}{p.required && " *"}</Tag>
                ))}
                {item.parameters.length > 4 && <Tag>+{item.parameters.length - 4}</Tag>}
              </Space>
            ),
          },
          {
            title: t("common.actions"),
            key: "actions",
            fixed: "right",
            width: 112,
            render: (_, item) => (
              <Button type="link" size="small" onClick={() => setDetailId(item.id)}>
                {t("common.viewDetails")}
              </Button>
            ),
          },
        ]}
      />
      <Drawer
        destroyOnHidden
        title={t("knowledgeNetwork.actionTypeDetailTitle")}
        placement="right"
        width={640}
        open={!!detail}
        onClose={() => setDetailId(undefined)}
      >
        {detail && (
          <>
            <Descriptions column={1} size="small">
              <Descriptions.Item label={t("knowledgeNetwork.fixedName")}>
                {actionName(detail)}
              </Descriptions.Item>
              <Descriptions.Item label={t("knowledgeNetwork.fixedScope")}>
                {scopeName(detail)}
              </Descriptions.Item>
              <Descriptions.Item label="ID">
                <Typography.Text code copyable>{detail.id}</Typography.Text>
              </Descriptions.Item>
            </Descriptions>
            <Typography.Title level={5}>
              {t("knowledgeNetwork.fixedInputs")} ({detail.parameters.length})
            </Typography.Title>
            <Table<FixedParameter>
              size="small"
              pagination={false}
              rowKey="name"
              scroll={{ x: 440 }}
              dataSource={detail.parameters}
              columns={[
                {
                  title: t("knowledgeNetwork.fixedParam"),
                  render: (_, p) => (
                    <Space wrap>
                      {fixedInputLabel(p, !detail.object_type_id, t)}
                      <Typography.Text code>{p.name}</Typography.Text>
                      {p.primary_key && <Tag color="blue">{t("knowledgeNetwork.fixedKey")}</Tag>}
                    </Space>
                  ),
                },
                { title: t("knowledgeNetwork.fixedType"), dataIndex: "type", width: 120 },
                {
                  title: t("knowledgeNetwork.fixedRequiredTag"),
                  width: 96,
                  render: (_, p) => t(
                    p.required ? "knowledgeNetwork.fixedRequiredTag" : "knowledgeNetwork.fixedOptionalTag",
                  ),
                },
              ]}
            />
          </>
        )}
      </Drawer>
    </>
  );
}

export function ActionTypeListPanel({ networkId }: { networkId: string }) {
  const { t } = useTranslation();
  const [actions, setActions] = useState<FixedAction[]>([]);
  const [keyword, setKeyword] = useState("");
  const [scope, setScope] = useState<string>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setActions([]);
    void listFixedActionTypes(networkId)
      .then((items) => { if (!cancelled) setActions(items); })
      .catch(() => { if (!cancelled) setActions([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [networkId]);

  const scopes = new Map(actions.map((item) => [
    item.object_type_id || "*", item.object_type_name || item.object_type_id || t("knowledgeNetwork.fixedGlobal"),
  ]));
  const visible = actions.filter((item) =>
    (!scope || (item.object_type_id || "*") === scope) &&
    fixedActionLabel(item.id, t, item.object_type_name).toLowerCase().includes(keyword.trim().toLowerCase()),
  );
  const failed = !loading && actions.length === 0;
  return (
    <section className={listStyles.page}>
      <Alert type={failed ? "error" : "info"} showIcon
        message={t(failed ? "knowledgeNetwork.fixedLoadError" : "knowledgeNetwork.fixedInfo")} />
      <Space wrap>
        <Select allowClear showSearch optionFilterProp="label" style={{ width: 220 }}
          placeholder={t("knowledgeNetwork.fixedScope")} value={scope} onChange={setScope}
          options={Array.from(scopes, ([value, label]) => ({ value, label }))} />
        <Input allowClear style={{ width: 260 }} value={keyword} onChange={(event) => setKeyword(event.target.value)}
          placeholder={t("knowledgeNetwork.fixedSearch")} />
      </Space>
      <FixedActionTable actions={visible} loading={loading} />
    </section>
  );
}
