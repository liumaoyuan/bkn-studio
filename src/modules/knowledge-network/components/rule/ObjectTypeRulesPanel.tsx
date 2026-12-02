/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { PlusOutlined } from "@ant-design/icons";
import { Button, Empty, Space, Table, Tag } from "antd";
import type { TableProps } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import { listKnowledgeNetworkRules } from "@/modules/knowledge-network/services/rule.service";
import type {
  KnowledgeNetworkRule,
  RuleLevel,
  RuleStatus,
} from "@/modules/knowledge-network/types/rule";

const LEVEL_TAG_COLORS: Record<RuleLevel, string> = {
  critical: "red",
  high: "orange",
  low: "blue",
  medium: "gold",
};

const STATUS_TAG_COLORS: Record<RuleStatus, string> = {
  disabled: "default",
  draft: "default",
  enabled: "success",
};

type ObjectTypeRulesPanelProps = {
  networkId: string;
  objectTypeId: string;
};

export function ObjectTypeRulesPanel({ networkId, objectTypeId }: ObjectTypeRulesPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [rules, setRules] = useState<KnowledgeNetworkRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listPath = `/knowledge-network/workspace/${networkId}/rules`;

  useEffect(() => {
    if (!networkId || !objectTypeId) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void listKnowledgeNetworkRules(networkId, {
      objectTypeId,
      page: 1,
      pageSize: 100,
    })
      .then((result) => {
        if (!cancelled) setRules(result.entries);
      })
      .catch((nextError) => {
        if (!cancelled) {
          setRules([]);
          setError(extractRequestErrorMessage(nextError));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [networkId, objectTypeId]);

  const columns: TableProps<KnowledgeNetworkRule>["columns"] = [
    {
      dataIndex: "name",
      key: "name",
      title: t("knowledgeNetwork.ruleNameLabel"),
      width: 260,
      render: (value: string, record) => (
        <Button
          onClick={() =>
            void navigate(`${listPath}/${record.id}/detail`, {
              state: {
                knowledgeNetworkReturnTo: `/knowledge-network/workspace/${networkId}/object-types/${objectTypeId}/detail?tab=rules`,
              },
            })
          }
          type="link"
        >
          {value || record.id}
        </Button>
      ),
    },
    {
      dataIndex: "level",
      key: "level",
      title: t("knowledgeNetwork.ruleLevelLabel"),
      width: 110,
      render: (value: RuleLevel) => (
        <Tag color={LEVEL_TAG_COLORS[value]}>
          {t(`knowledgeNetwork.ruleLevel${value[0].toUpperCase()}${value.slice(1)}`)}
        </Tag>
      ),
    },
    {
      dataIndex: "status",
      key: "status",
      title: t("knowledgeNetwork.ruleStatusLabel"),
      width: 110,
      render: (value: RuleStatus) => (
        <Tag color={STATUS_TAG_COLORS[value]}>
          {t(`knowledgeNetwork.ruleStatus${value[0].toUpperCase()}${value.slice(1)}`)}
        </Tag>
      ),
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
  ];

  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <Space>
          <AppButton
            icon={<PlusOutlined />}
            onClick={() =>
              void navigate(`${listPath}/create?objectTypeId=${encodeURIComponent(objectTypeId)}`, {
                state: {
                  knowledgeNetworkReturnTo: `/knowledge-network/workspace/${networkId}/object-types/${objectTypeId}/detail?tab=rules`,
                },
              })
            }
            type="primary"
          >
            {t("knowledgeNetwork.ruleObjectTypeRuleCreate")}
          </AppButton>
        </Space>
      </div>
      <Table<KnowledgeNetworkRule>
        columns={columns}
        dataSource={rules}
        loading={loading}
        locale={{
          emptyText: (
            <Empty description={error ? error : t("knowledgeNetwork.ruleObjectTypeRulesEmpty")} />
          ),
        }}
        pagination={false}
        rowKey="id"
        size="small"
      />
    </>
  );
}
