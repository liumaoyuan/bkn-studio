/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { PlusOutlined } from "@ant-design/icons";
import { Button, Empty, Space, Table } from "antd";
import type { TableProps } from "antd";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { RuleFormDrawer } from "@/modules/knowledge-network/components/rule/RuleFormDrawer";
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
  properties: RulePropertyOption[];
};

export function ObjectTypeRulesEditor({
  networkId,
  objectTypeId,
  objectTypeName,
  properties,
}: ObjectTypeRulesEditorProps) {
  const { t } = useTranslation();
  const { message, modal } = useAppServices();
  const [rules, setRules] = useState<KnowledgeNetworkRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<KnowledgeNetworkRule | null>(null);

  const loadRules = useCallback(async () => {
    if (!networkId || !objectTypeId) {
      return;
    }
    setLoading(true);
    try {
      const result = await listKnowledgeNetworkRules(networkId, {
        objectTypeId,
        page: 1,
        pageSize: 100,
      });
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
    <div className={styles.editor}>
      <div className={styles.header}>
        <span className={styles.hint}>{t("knowledgeNetwork.ruleListDescription")}</span>
        <AppButton icon={<PlusOutlined />} onClick={openCreate} type="primary">
          {t("knowledgeNetwork.ruleCreateAction")}
        </AppButton>
      </div>
      <div className={styles.body}>
        <Table<KnowledgeNetworkRule>
          columns={columns}
          dataSource={rules}
          loading={loading}
          locale={{ emptyText: <Empty description={t("knowledgeNetwork.ruleListEmpty")} /> }}
          pagination={false}
          rowKey="id"
          size="small"
        />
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
