/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ClearOutlined, PlayCircleOutlined } from "@ant-design/icons";
import { Alert, Select, Space, Table, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { MonacoEditor } from "@/framework/monaco/MonacoEditor";
import { AppButton } from "@/framework/ui/common/AppButton";
import { validateConsoleSql, type SqlGuardFailure } from "@/modules/data-catalog/lib/sql-guard";
import { executeConsoleSql } from "@/modules/data-catalog/services/query-console.service";
import type { CatalogResource } from "@/modules/data-catalog/types/data-catalog";
import type { SqlQueryResult } from "@/modules/data-catalog/types/database-workbench";

import styles from "./SqlConsolePanel.module.css";

const CONSOLE_PAGE_SIZE = 100;

type SqlConsolePanelProps = {
  connectorType: string;
  tables: CatalogResource[];
};

const GUARD_KEYS: Record<SqlGuardFailure, string> = {
  empty: "dataCatalog.database.console.guardEmpty",
  "multiple-statements": "dataCatalog.database.console.guardMultiple",
  "not-a-select": "dataCatalog.database.console.guardNotSelect",
  "write-keyword": "dataCatalog.database.console.guardWrite",
  "missing-resource": "dataCatalog.database.console.guardMissingResource",
};

function formatCell(value: unknown) {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

function tableLabel(resource: CatalogResource) {
  const identifier = (resource.sourceIdentifier ?? "").replace(/[`"[\]]/g, "");
  return identifier || resource.name;
}

export function SqlConsolePanel({ connectorType, tables }: SqlConsolePanelProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [sql, setSql] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SqlQueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [selectedTable, setSelectedTable] = useState<string | undefined>();

  const run = async (nextOffset: number) => {
    const guarded = validateConsoleSql(sql);
    if (!guarded.ok) {
      message.error(t(GUARD_KEYS[guarded.reason]));
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const data = await executeConsoleSql(guarded.sql, connectorType, {
        limit: CONSOLE_PAGE_SIZE,
        offset: nextOffset,
        skipErrorToast: true,
      });
      setResult(data);
      setOffset(nextOffset);
    } catch (requestError) {
      setResult(null);
      setError(extractRequestErrorMessage(requestError));
    } finally {
      setRunning(false);
    }
  };

  const columns = useMemo<ColumnsType<Record<string, unknown>>>(() => {
    if (!result) {
      return [];
    }
    const names =
      result.columns?.length > 0
        ? result.columns.map((column) => column.name)
        : Object.keys(result.entries?.[0] ?? {});
    return names.map((name) => {
      const column = result.columns?.find((item) => item.name === name);
      return {
        dataIndex: name,
        key: name,
        render: (value: unknown) => {
          const text = formatCell(value);
          return (
            <span className={value === null || value === undefined ? styles.nullCell : styles.cellText}>
              {text}
            </span>
          );
        },
        title: (
          <span className={styles.columnTitle}>
            <span>{name}</span>
            {column?.type ? <span className={styles.columnType}>{column.type}</span> : null}
          </span>
        ),
        width: 180,
      };
    });
  }, [result]);

  const total = Number(result?.total_count ?? 0);
  const entries = result?.entries ?? [];

  const insertTable = (resourceId: string) => {
    const resource = tables.find((item) => item.id === resourceId);
    if (!resource) {
      return;
    }
    const comment = `-- ${tableLabel(resource)}\n`;
    setSql((current) => `${current.trimEnd()}${current.trim() ? "\n" : ""}${comment}{{${resourceId}}}\n`);
  };

  return (
    <section className={styles.root}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <span className={styles.title}>{t("dataCatalog.database.console.title")}</span>
          <Tag color="blue">{t("dataCatalog.database.console.readOnly")}</Tag>
          <span className={styles.hint}>{t("dataCatalog.database.console.placeholderHint")}</span>
        </div>
        <Space>
          <Select
            className={styles.tableSelect}
            onChange={(value) => {
              insertTable(value);
              setSelectedTable(undefined);
            }}
            options={tables.map((resource) => ({
              label: tableLabel(resource),
              value: resource.id,
            }))}
            placeholder={t("dataCatalog.database.console.insertTable")}
            showSearch
            value={selectedTable}
          />
          <AppButton icon={<ClearOutlined />} onClick={() => setSql("")}>
            {t("dataCatalog.database.console.clear")}
          </AppButton>
          <AppButton
            disabled={running || !sql.trim()}
            icon={<PlayCircleOutlined />}
            loading={running}
            onClick={() => void run(0)}
            type="primary"
          >
            {t("dataCatalog.database.console.run")}
          </AppButton>
        </Space>
      </div>

      <div className={styles.editor}>
        <MonacoEditor
          automaticLayout
          height="100%"
          language="sql"
          onChange={(value) => setSql(value ?? "")}
          options={{
            automaticLayout: true,
            fontSize: 12,
            lineNumbersMinChars: 3,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: "on",
          }}
          value={sql}
        />
      </div>

      {error ? (
        <Alert className={styles.resultAlert} message={error} showIcon type="error" />
      ) : null}
      {result?.warnings?.length ? (
        <Alert
          className={styles.resultAlert}
          message={result.warnings.join("；")}
          showIcon
          type="warning"
        />
      ) : null}

      {result ? (
        <div className={styles.result}>
          <div className={styles.resultHeader}>
            <span>
              {t("dataCatalog.database.console.resultSummary", {
                count: entries.length,
                total: String(result.total_count ?? "-"),
              })}
            </span>
            <Space>
              <AppButton
                disabled={offset === 0}
                onClick={() => void run(Math.max(0, offset - CONSOLE_PAGE_SIZE))}
                size="small"
              >
                {t("dataCatalog.database.console.previous")}
              </AppButton>
              <AppButton
                disabled={offset + CONSOLE_PAGE_SIZE >= total}
                onClick={() => void run(offset + CONSOLE_PAGE_SIZE)}
                size="small"
              >
                {t("dataCatalog.database.console.next")}
              </AppButton>
            </Space>
          </div>
          <Table<Record<string, unknown>>
            columns={columns}
            dataSource={entries.map((entry, index) => ({ ...entry, __rowKey: index + offset }))}
            pagination={false}
            rowKey="__rowKey"
            scroll={{ x: "max-content" }}
            size="small"
          />
        </div>
      ) : (
        <div className={styles.placeholder}>{t("dataCatalog.database.console.emptyResult")}</div>
      )}
    </section>
  );
}
