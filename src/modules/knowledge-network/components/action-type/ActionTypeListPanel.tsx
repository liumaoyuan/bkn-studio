/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { GlobalOutlined, SearchOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { fixedInputLabel, type FixedAction, type FixedParameter } from "../../lib/fixed-action";
import { listFixedActionTypes } from "../../services/action-type.service";
import { listKnowledgeNetworkObjectTypes } from "../../services/object-type.service";
import type { KnowledgeNetworkObjectTypeRecord } from "../../types/knowledge-network";
import { ObjectTypeGraphSidebar } from "../shared/ObjectTypeGraphSidebar";
import graphStyles from "../shared/ResourceGraphExplorer.module.css";
import listStyles from "../shared/ResourceListPanel.module.css";
import { FixedActionRunModal } from "./FixedActionRunModal";
import styles from "./ActionTypeListPanel.module.css";

const OBJECT_PAGE_SIZE = 10;
type ObjectAppearance = Pick<KnowledgeNetworkObjectTypeRecord, "icon" | "color">;

export function FixedActionTable({
  networkId,
  canModify,
  actions,
  loading,
  compact,
}: {
  networkId: string;
  canModify: boolean;
  actions: FixedAction[];
  loading: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [runningAction, setRunningAction] = useState<FixedAction>();
  const [detailId, setDetailId] = useState<string>();
  const detail = actions.find((action) => action.id === detailId);
  const actionName = (item: FixedAction) =>
    t(`knowledgeNetwork.fixedAction_${item.id.split(":")[1]}`);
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
            render: (_, item) =>
              item.object_type_id ? scopeName(item) : <Tag color="blue">{scopeName(item)}</Tag>,
          },
          {
            title: t("knowledgeNetwork.fixedInputs"),
            render: (_, item) => (
              <div className={styles.inputTags}>
                {item.parameters.map((p) => (
                  <Tag key={p.name}>
                    {fixedInputLabel(p, !item.object_type_id, t)}
                    {p.required && " *"}
                  </Tag>
                ))}
              </div>
            ),
          },
          {
            title: t("common.actions"),
            key: "actions",
            fixed: "right",
            width: canModify ? 168 : 112,
            render: (_, item) => (
              <Space size={0}>
                <Button type="link" size="small" onClick={() => setDetailId(item.id)}>
                  {t("common.viewDetails")}
                </Button>
                {canModify && (
                  <Button type="link" size="small" onClick={() => setRunningAction(item)}>
                    {t("knowledgeNetwork.fixedRun")}
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />
      {runningAction && canModify && (
        <FixedActionRunModal
          action={runningAction}
          networkId={networkId}
          onClose={() => setRunningAction(undefined)}
        />
      )}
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
                <Typography.Text code copyable>
                  {detail.id}
                </Typography.Text>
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
                  render: (_, p) =>
                    t(
                      p.required
                        ? "knowledgeNetwork.fixedRequiredTag"
                        : "knowledgeNetwork.fixedOptionalTag",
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

export function ActionTypeListPanel({
  networkId,
  canModify = false,
}: {
  networkId: string;
  canModify?: boolean;
}) {
  const { t } = useTranslation();
  const [actions, setActions] = useState<FixedAction[]>([]);
  const [appearances, setAppearances] = useState<Map<string, ObjectAppearance>>(new Map());
  const [keyword, setKeyword] = useState("");
  const [objectKeyword, setObjectKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setActions([]);
    setAppearances(new Map());
    setScope("");
    setPage(1);
    setKeyword("");
    setObjectKeyword("");
    // Fixed actions determine membership. Load object artwork independently so a
    // missing object-type permission does not prevent browsing available actions.
    void listKnowledgeNetworkObjectTypes(networkId, { skipErrorToast: true })
      .then((items) => {
        if (!cancelled) {
          setAppearances(new Map(items.map(({ id, color, icon }) => [id, { color, icon }])));
        }
      })
      .catch(() => {
        if (!cancelled) setAppearances(new Map());
      });
    void listFixedActionTypes(networkId)
      .then((items) => {
        if (!cancelled) setActions(items);
      })
      .catch(() => {
        if (!cancelled) setActions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [networkId]);

  const { objects, counts, groups } = useMemo(() => {
    const groups = new Map<string, FixedAction[]>();
    const names = new Map<string, string>();
    for (const action of actions) {
      const id = action.object_type_id || "";
      const group = groups.get(id) ?? [];
      group.push(action);
      groups.set(id, group);
      if (id) names.set(id, action.object_type_name || id);
    }
    return {
      objects: Array.from(names, ([id, name]) => ({ id, name })),
      counts: Object.fromEntries(Array.from(groups, ([id, group]) => [id, group.length])),
      groups,
    };
  }, [actions]);

  const objectFilter = objectKeyword.trim().toLowerCase();
  const filtered = objects.filter(
    ({ name, id }) =>
      name.toLowerCase().includes(objectFilter) || id.toLowerCase().includes(objectFilter),
  );
  const offset = (page - 1) * OBJECT_PAGE_SIZE;
  const globalName = t("knowledgeNetwork.fixedGlobal");
  const selected = groups.get(scope) ?? [];
  const scopeName = selected[0]?.object_type_name || scope || globalName;
  const actionFilter = keyword.trim().toLowerCase();
  const visible = selected.filter((item) => {
    const operation = item.id.split(":")[1];
    return (
      operation.includes(actionFilter) ||
      t(`knowledgeNetwork.fixedAction_${operation}`).toLowerCase().includes(actionFilter)
    );
  });

  const selectScope = (id: string) => {
    setScope(id);
    setKeyword("");
  };

  const failed = !loading && actions.length === 0;
  return (
    <section
      className={`${listStyles.page} ${listStyles.objectTypePage} ${graphStyles.panelPage} ${styles.page}`}
    >
      {failed && <Alert type="error" showIcon message={t("knowledgeNetwork.fixedLoadError")} />}
      <div className={`${graphStyles.graphLayout} ${styles.layout}`}>
        <ObjectTypeGraphSidebar
          beforeList={
            <div className={styles.scopeControls}>
              <button
                aria-label={globalName}
                aria-pressed={scope === ""}
                className={`${graphStyles.objectButton} ${scope === "" ? graphStyles.objectButtonSelected : ""}`}
                onClick={() => selectScope("")}
                type="button"
              >
                <span className={`${listStyles.objectIconSquare} ${styles.globalIcon}`}>
                  <GlobalOutlined />
                </span>
                <span className={graphStyles.objectButtonName}>{globalName}</span>
                <span className={graphStyles.objectResourceCount}>{counts[""] ?? 0}</span>
              </button>
              <Input
                allowClear
                aria-label={t("knowledgeNetwork.fixedObjectSearch")}
                onChange={(event) => {
                  setObjectKeyword(event.target.value);
                  setPage(1);
                }}
                placeholder={t("knowledgeNetwork.fixedObjectSearch")}
                prefix={<SearchOutlined className={listStyles.searchIcon} />}
                value={objectKeyword}
              />
            </div>
          }
          emptyContent={<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />}
          items={filtered.slice(offset, offset + OBJECT_PAGE_SIZE).map((item) => ({
            ...item,
            ...appearances.get(item.id),
          }))}
          loading={loading}
          onPageChange={setPage}
          onSelect={(item) => selectScope(item.id)}
          page={page}
          pageSize={OBJECT_PAGE_SIZE}
          resourceCountLabel={t("knowledgeNetwork.objectTypeGraphActions")}
          resourceCounts={counts}
          selectedId={scope}
          totalCount={filtered.length}
        />
        <div className={`${graphStyles.graphContent} ${styles.actions}`}>
          <div className={styles.actionHeader}>
            <strong className={styles.scopeTitle} title={scopeName}>
              {scopeName} · {t("knowledgeNetwork.actionTypes")} ({selected.length})
            </strong>
            <Input
              allowClear
              aria-label={t("knowledgeNetwork.fixedSearch")}
              className={listStyles.searchInput}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={t("knowledgeNetwork.fixedSearch")}
              prefix={<SearchOutlined className={listStyles.searchIcon} />}
              value={keyword}
            />
          </div>
          <div className={styles.actionBody}>
            <div className={`${listStyles.tableCard} ${styles.actionTable}`}>
              <FixedActionTable
                key={scope}
                networkId={networkId}
                canModify={canModify}
                actions={visible}
                loading={loading}
                compact
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
