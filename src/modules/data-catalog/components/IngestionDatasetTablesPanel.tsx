/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  listIngestionDatasetTableSummaries,
  type IngestionDatasetTableSummary,
} from "@/modules/data-catalog/services/ingestion-catalog.service";

const { Text } = Typography;

export type IngestionDatasetTableTargetTab = "detail" | "index" | "preview";

type IngestionDatasetTablesPanelProps = {
  onOpenTable: (resourceId: string, tab: IngestionDatasetTableTargetTab) => void;
  resourceId: string;
};

export function IngestionDatasetTablesPanel({
  onOpenTable,
  resourceId,
}: IngestionDatasetTablesPanelProps) {
  const { t } = useTranslation();
  const [tables, setTables] = useState<IngestionDatasetTableSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTables = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setTables(await listIngestionDatasetTableSummaries(resourceId));
    } catch (loadError) {
      setTables([]);
      setError(extractRequestErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [resourceId]);

  useEffect(() => {
    void loadTables();
  }, [loadTables]);

  const columns: ColumnsType<IngestionDatasetTableSummary> = [
    {
      dataIndex: "displayName",
      key: "name",
      title: t("dataCatalog.resourceWorkspace.ingestionTableColumns.name"),
      render: (value: string, table) => (
        <Space size={6} wrap>
          <Text strong>{value}</Text>
          {table.isDefault ? (
            <Tag color="blue">{t("dataCatalog.resourceWorkspace.defaultTable")}</Tag>
          ) : null}
        </Space>
      ),
    },
    {
      dataIndex: "fieldCount",
      key: "fields",
      title: t("dataCatalog.resourceWorkspace.ingestionTableColumns.fields"),
      width: 110,
      render: (value: number) =>
        t("dataCatalog.resourceWorkspace.fieldCount", {
          count: value,
        }),
    },
    {
      dataIndex: "recordCount",
      key: "records",
      title: t("dataCatalog.resourceWorkspace.ingestionTableColumns.records"),
      width: 120,
      render: (value: number) =>
        t("dataCatalog.resourceWorkspace.recordCount", {
          count: value,
        }),
    },
    {
      align: "right",
      key: "actions",
      title: t("common.actions"),
      width: 250,
      render: (_, table) => (
        <Space size={0} wrap>
          <Button onClick={() => onOpenTable(table.resourceId, "detail")} size="small" type="link">
            {t("dataCatalog.resourceWorkspace.viewTable")}
          </Button>
          <Button onClick={() => onOpenTable(table.resourceId, "preview")} size="small" type="link">
            {t("dataCatalog.actions.preview")}
          </Button>
          <Button onClick={() => onOpenTable(table.resourceId, "index")} size="small" type="link">
            {t("dataCatalog.resourceWorkspace.buildTableIndex")}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Alert
        action={
          error ? (
            <Button onClick={() => void loadTables()} size="small" type="link">
              {t("common.retry")}
            </Button>
          ) : undefined
        }
        description={
          error
            ? t("dataCatalog.resourceWorkspace.loadIngestionTablesFailed", {
                message: error,
              })
            : t("dataCatalog.resourceWorkspace.multiTableDescription")
        }
        message={t("dataCatalog.resourceWorkspace.multiTableTitle")}
        showIcon
        type={error ? "error" : "info"}
      />
      <Table
        columns={columns}
        dataSource={tables}
        loading={loading}
        pagination={false}
        rowKey="id"
        scroll={{ x: 760 }}
        size="small"
      />
    </Space>
  );
}
