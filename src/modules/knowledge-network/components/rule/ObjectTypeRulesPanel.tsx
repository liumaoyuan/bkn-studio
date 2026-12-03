/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Button, Empty, Table } from "antd";
import type { TableProps } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import { listKnowledgeNetworkRules } from "@/modules/knowledge-network/services/rule.service";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";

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
