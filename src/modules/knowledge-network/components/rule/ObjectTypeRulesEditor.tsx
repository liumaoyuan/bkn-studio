/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { PlusOutlined } from "@ant-design/icons";
import { Button, Empty, Input, Space, Table } from "antd";
import type { TableProps } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { RuleFormDrawer } from "@/modules/knowledge-network/components/rule/RuleFormDrawer";
import { DEFAULT_RESOURCE_COLOR } from "@/modules/knowledge-network/components/shared/ResourceColorSelect";
import { renderResourceIcon } from "@/modules/knowledge-network/components/shared/ResourceIconSelect";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import {
  deleteKnowledgeNetworkRules,
  listKnowledgeNetworkRules,
} from "@/modules/knowledge-network/services/rule.service";
import type {
  KnowledgeNetworkRule,
  RulePropertyOption,
} from "@/modules/knowledge-network/types/rule";

import styles from "./ObjectTypeRulesEditor.module.css";

type ObjectTypeRulesEditorProps = {
  networkId: string;
  objectTypeId: string;
  objectTypeName?: string;
  objectTypeIcon?: string;
  objectTypeColor?: string;
  properties: RulePropertyOption[];
};

export function ObjectTypeRulesEditor({
  networkId,
  objectTypeId,
  objectTypeName,
  objectTypeIcon,
  objectTypeColor,
  properties,
}: ObjectTypeRulesEditorProps) {
  const { t } = useTranslation();
  const { message, modal } = useAppServices();
  const [rules, setRules] = useState<KnowledgeNetworkRule[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<KnowledgeNetworkRule | null>(null);

  const loadRules = useCallback(async () => {
    if (!networkId || !objectTypeId) {
      return;
    }
    setLoading(true);
    try {
      const result = await listKnowledgeNetworkRules(
        networkId,
        {
          objectTypeId,
          page: 1,
          pageSize: 100,
        },
        { skipErrorToast: true },
      );
      setRules(result.entries);
    } catch (error) {
      setRules([]);
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [message, networkId, objectTypeId]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const openCreate = () => {
    setEditingRule(null);
    setDrawerOpen(true);
  };

  const openEdit = (rule: KnowledgeNetworkRule) => {
    setEditingRule(rule);
    setDrawerOpen(true);
  };

  const confirmDelete = (rule: KnowledgeNetworkRule) => {
    modal.confirm({
      content: t("knowledgeNetwork.ruleDeleteConfirmDescription", { name: rule.name }),
      okButtonProps: { danger: true },
      onOk: async () => {
        await deleteKnowledgeNetworkRules(networkId, [rule.id]);
        void message.success(t("common.success"));
        await loadRules();
      },
      title: t("knowledgeNetwork.ruleDeleteConfirmTitle"),
    });
  };

  const filteredRules = useMemo(() => {
    const keyword = searchInput.trim().toLowerCase();
    if (!keyword) {
      return rules;
    }
    return rules.filter(
      (rule) =>
        rule.name.toLowerCase().includes(keyword) || rule.id.toLowerCase().includes(keyword),
    );
  }, [rules, searchInput]);

  const columns: TableProps<KnowledgeNetworkRule>["columns"] = [
    {
      dataIndex: "name",
      key: "name",
      title: t("knowledgeNetwork.ruleNameLabel"),
      render: (value: string, record) => value || record.id,
    },
    {
      dataIndex: "ruleVersion",
      key: "ruleVersion",
      title: t("knowledgeNetwork.ruleVersionLabel"),
      width: 90,
      render: (value: number) => `v${value}`,
    },
    {
      dataIndex: "updateTime",
      key: "updateTime",
      title: t("knowledgeNetwork.ruleUpdateTimeLabel"),
      width: 190,
      render: (value: number) => formatTimestamp(value),
    },
    {
      key: "actions",
      title: t("common.actions"),
      width: 160,
      render: (_value, record) => (
        <Space size={4}>
          <Button onClick={() => openEdit(record)} size="small" type="link">
            {t("knowledgeNetwork.ruleEditAction")}
          </Button>
          <Button danger onClick={() => confirmDelete(record)} size="small" type="link">
            {t("knowledgeNetwork.ruleDeleteAction")}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div className={styles.root}>
      <div className={styles.infoBar}>
        <span
          className={styles.infoIcon}
          style={{ backgroundColor: objectTypeColor || DEFAULT_RESOURCE_COLOR }}
        >
          {renderResourceIcon(objectTypeIcon)}
        </span>
        <span className={styles.infoName}>{objectTypeName || objectTypeId}</span>
      </div>
      <div className={styles.content}>
        <div className={styles.header}>
          <div className={styles.title}>{t("knowledgeNetwork.ruleSectionRules")}</div>
        </div>
        <div className={styles.tableContainer}>
          <div className={styles.toolbar}>
            <div className={styles.toolbarActions}>
              <AppButton icon={<PlusOutlined />} onClick={openCreate} type="primary">
                {t("knowledgeNetwork.ruleCreateAction")}
              </AppButton>
            </div>
            <Input
              allowClear
              className={styles.searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={t("common.search")}
              value={searchInput}
            />
          </div>
          <Table<KnowledgeNetworkRule>
            className={styles.propertyTable}
            columns={columns}
            dataSource={filteredRules}
            loading={loading}
            locale={{ emptyText: <Empty description={t("knowledgeNetwork.ruleListEmpty")} /> }}
            pagination={false}
            rowKey="id"
            size="small"
          />
        </div>
      </div>
      <RuleFormDrawer
        networkId={networkId}
        objectTypeId={objectTypeId}
        objectTypeName={objectTypeName}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => void loadRules()}
        open={drawerOpen}
        properties={properties}
        rule={editingRule}
      />
    </div>
  );
}
