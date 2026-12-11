/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  DatabaseOutlined,
  EllipsisOutlined,
  ReloadOutlined,
  TableOutlined,
} from "@ant-design/icons";
import { Alert, Dropdown, Spin, Tag, Tooltip, Tree, type MenuProps } from "antd";
import type { DataNode } from "antd/es/tree";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { listCatalogResourcePage } from "@/modules/data-catalog/services/resource.service";
import type {
  CatalogResource,
} from "@/modules/data-catalog/types/data-catalog";
import type { DdlAction } from "@/modules/data-catalog/types/database-workbench";

import styles from "./DatabaseTreePanel.module.css";

type SchemaEntry = {
  error?: string;
  items: CatalogResource[];
  loaded: boolean;
  loading: boolean;
};

type DatabaseTreePanelProps = {
  canManage: boolean;
  catalogId: string;
  onDdlAction: (action: DdlAction, table?: CatalogResource, schema?: string) => void;
  onRefresh: () => void;
  onSchemaLoaded?: (schema: string, items: CatalogResource[]) => void;
  onSelectResource: (resource: CatalogResource) => void;
  onSelectSchema: (schema: string) => void;
  refreshToken: number;
  schemas: string[];
  selectedResourceId?: string;
  selectedSchema?: string;
};

function schemaKey(schema: string) {
  return `schema:${schema}`;
}

function tableKey(resourceId: string) {
  return `table:${resourceId}`;
}

function tableDisplayName(resource: CatalogResource) {
  if (resource.sourceIdentifier?.includes(".")) {
    const parts = resource.sourceIdentifier.split(".").filter(Boolean);
    return parts.at(-1) ?? resource.name;
  }
  return resource.name;
}

export function DatabaseTreePanel({
  canManage,
  catalogId,
  onDdlAction,
  onRefresh,
  onSchemaLoaded,
  onSelectResource,
  onSelectSchema,
  refreshToken,
  schemas,
  selectedResourceId,
  selectedSchema = "",
}: DatabaseTreePanelProps) {
  const { t } = useTranslation();
  const [expandedKeys, setExpandedKeys] = useState<string[]>(() =>
    selectedSchema ? [schemaKey(selectedSchema)] : [],
  );
  const [entries, setEntries] = useState<Record<string, SchemaEntry>>({});

  const effectiveSchemas = useMemo(() => {
    const values = schemas.map((schema) => schema.trim()).filter(Boolean);
    return [...new Set(values)].sort((left, right) => left.localeCompare(right));
  }, [schemas]);

  useEffect(() => {
    setEntries({});
    setExpandedKeys(selectedSchema ? [schemaKey(selectedSchema)] : []);
  }, [refreshToken, catalogId]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadSchema = useCallback(
    async (schema: string) => {
      setEntries((current) => ({
        ...current,
        [schema]: { ...current[schema], error: undefined, items: [], loaded: false, loading: true },
      }));
      try {
        const page = await listCatalogResourcePage({
          catalogId,
          category: "table",
          limit: 500,
          offset: 0,
          schema: schema || undefined,
          sort: "name",
        });
        setEntries((current) => ({
          ...current,
          [schema]: { items: page.items, loaded: true, loading: false },
        }));
        onSchemaLoaded?.(schema, page.items);
      } catch (error) {
        setEntries((current) => ({
          ...current,
          [schema]: {
            ...current[schema],
            error: extractRequestErrorMessage(error),
            items: [],
            loaded: false,
            loading: false,
          },
        }));
      }
    },
    [catalogId, onSchemaLoaded],
  );

  useEffect(() => {
    if (effectiveSchemas.length === 0) {
      const entry = entries[""];
      if (!entry || (!entry.loaded && !entry.loading && !entry.error)) {
        void loadSchema("");
      }
      return;
    }
    if (selectedSchema) {
      const entry = entries[selectedSchema];
      if (!entry || (!entry.loaded && !entry.loading && !entry.error)) {
        void loadSchema(selectedSchema);
      }
    }
  }, [effectiveSchemas, entries, loadSchema, selectedSchema]);

  const handleExpand = useCallback(
    (keys: React.Key[]) => {
      const nextKeys = keys.map(String);
      setExpandedKeys(nextKeys);
      nextKeys.forEach((key) => {
        if (!key.startsWith("schema:")) {
          return;
        }
        const schema = key.slice("schema:".length);
        const entry = entries[schema];
        if (!entry || (!entry.loaded && !entry.loading)) {
          void loadSchema(schema);
        }
      });
    },
    [entries, loadSchema],
  );

  const schemaMenu = useCallback(
    (schema: string): MenuProps["items"] => [
      { key: "create-table", label: t("dataCatalog.database.tree.createTable") },
      { key: "drop-namespace", danger: true, label: t("dataCatalog.database.tree.dropNamespace") },
    ],
    [t],
  );

  const tableMenu = useCallback(
    (resource: CatalogResource): MenuProps["items"] => [
      { key: "open", label: t("dataCatalog.database.tree.openTable") },
      { key: "add-column", label: t("dataCatalog.database.tree.addColumn") },
      { key: "drop-table", danger: true, label: t("dataCatalog.database.tree.dropTable") },
    ],
    [t],
  );

  const refreshSchema = useCallback(
    (schema: string) => {
      setEntries((current) => {
        const next = { ...current };
        delete next[schema];
        return next;
      });
      if (expandedKeys.includes(schemaKey(schema))) {
        void loadSchema(schema);
      }
    },
    [expandedKeys, loadSchema],
  );

  const treeData = useMemo<DataNode[]>(() => {
    if (effectiveSchemas.length === 0) {
      const entry = entries[""];
      return [
        {
          children: entry?.loaded
            ? entry.items.map((resource) => ({
                icon: <TableOutlined />,
                isLeaf: true,
                key: tableKey(resource.id),
                title: renderTableTitle(resource, onSelectResource, onDdlAction, canManage, t, tableMenu),
              }))
            : [
                {
                  disabled: true,
                  isLeaf: true,
                  key: "default-empty",
                  title: entry?.loading
                    ? t("dataCatalog.database.tree.loadingTables")
                    : t("dataCatalog.database.tree.noSchemas"),
                },
              ],
          icon: <DatabaseOutlined />,
          key: schemaKey(""),
          title: (
            <span className={styles.nodeTitle}>
              {t("dataCatalog.database.tree.defaultSchema")}
              {entry?.loading ? <Spin size="small" /> : null}
            </span>
          ),
        },
      ];
    }

    return effectiveSchemas.map((schema) => {
      const entry = entries[schema];
      const tables = entry?.items ?? [];
      return {
        children: entry?.error
          ? [
              {
                disabled: true,
                isLeaf: true,
                key: `${schemaKey(schema)}:error`,
                title: <span className={styles.errorText}>{entry.error}</span>,
              },
            ]
          : tables.length > 0
            ? tables.map((resource) => ({
                icon: <TableOutlined />,
                isLeaf: true,
                key: tableKey(resource.id),
                title: renderTableTitle(
                  resource,
                  onSelectResource,
                  onDdlAction,
                  canManage,
                  t,
                  tableMenu,
                ),
              }))
            : [
                {
                  disabled: true,
                  isLeaf: true,
                  key: `${schemaKey(schema)}:empty`,
                  title: entry?.loading
                    ? t("dataCatalog.database.tree.loadingTables")
                    : t("dataCatalog.database.tree.emptySchema"),
                },
              ],
        icon: <DatabaseOutlined />,
        key: schemaKey(schema),
        title: (
          <span className={styles.nodeTitle}>
            <span className={styles.nodeName}>{schema}</span>
            {entry?.loading ? <Spin size="small" /> : null}
            {entry?.loaded ? <Tag>{tables.length}</Tag> : null}
            {canManage ? (
              <Dropdown
                menu={{
                  items: schemaMenu(schema),
                  onClick: ({ key, domEvent }) => {
                    domEvent.stopPropagation();
                    if (key === "create-table") {
                      onDdlAction("create-table", undefined, schema);
                    } else if (key === "drop-namespace") {
                      onDdlAction("drop-namespace", undefined, schema);
                    }
                  },
                }}
                trigger={["click"]}
              >
                <AppButton
                  aria-label={t("dataCatalog.actions.more")}
                  icon={<EllipsisOutlined />}
                  onClick={(event) => event.stopPropagation()}
                  size="small"
                  type="text"
                />
              </Dropdown>
            ) : null}
            <Tooltip title={t("dataCatalog.database.tree.refreshSchema")}>
              <AppButton
                aria-label={t("dataCatalog.database.tree.refreshSchema")}
                icon={<ReloadOutlined />}
                onClick={(event) => {
                  event.stopPropagation();
                  refreshSchema(schema);
                }}
                size="small"
                type="text"
              />
            </Tooltip>
          </span>
        ),
      };
    });
  }, [
    canManage,
    effectiveSchemas,
    entries,
    loadSchema, // eslint-disable-line react-hooks/exhaustive-deps
    onDdlAction,
    onSelectResource,
    refreshSchema,
    schemaMenu,
    t,
    tableMenu,
  ]);

  const selectedKeys = selectedResourceId
    ? [tableKey(selectedResourceId)]
    : selectedSchema !== undefined
      ? [schemaKey(selectedSchema)]
      : [];

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>{t("dataCatalog.database.tree.title")}</span>
        <Tooltip title={t("common.refresh")}>
          <AppButton
            aria-label={t("common.refresh")}
            icon={<ReloadOutlined />}
            onClick={() => {
              setEntries({});
              onRefresh();
            }}
            size="small"
            type="text"
          />
        </Tooltip>
      </div>
      {effectiveSchemas.length === 0 ? (
        <Alert
          className={styles.hint}
          message={t("dataCatalog.database.tree.noSchemasHint")}
          showIcon
          type="info"
        />
      ) : null}
      <Tree
        blockNode
        className={styles.tree}
        expandedKeys={expandedKeys}
        onExpand={handleExpand}
        onSelect={(keys) => {
          const key = String(keys[0] ?? "");
          if (key.startsWith("schema:")) {
            const schema = key.slice("schema:".length);
            onSelectSchema(schema);
            const entry = entries[schema];
            if (!entry || (!entry.loaded && !entry.loading)) {
              void loadSchema(schema);
            }
            return;
          }
          if (key.startsWith("table:")) {
            const resourceId = key.slice("table:".length);
            const table = Object.values(entries)
              .flatMap((entry) => entry.items)
              .find((item) => item.id === resourceId);
            if (table) {
              onSelectResource(table);
            }
          }
        }}
        selectedKeys={selectedKeys}
        showIcon
        treeData={treeData}
      />
    </aside>
  );
}

function renderTableTitle(
  resource: CatalogResource,
  onSelectResource: (resource: CatalogResource) => void,
  onDdlAction: (action: DdlAction, table?: CatalogResource, schema?: string) => void,
  canManage: boolean,
  t: TFunction,
  tableMenu: (resource: CatalogResource) => MenuProps["items"],
) {
  return (
    <span className={styles.nodeTitle} onDoubleClick={() => onSelectResource(resource)}>
      <Tooltip placement="right" title={resource.sourceIdentifier || resource.name}>
        <span className={styles.nodeName}>{tableDisplayName(resource)}</span>
      </Tooltip>
      {canManage ? (
        <Dropdown
          menu={{
            items: tableMenu(resource),
            onClick: ({ key, domEvent }) => {
              domEvent.stopPropagation();
              if (key === "open") {
                onSelectResource(resource);
              } else if (key === "add-column") {
                onDdlAction("add-column", resource, resource.schemaName);
              } else if (key === "drop-table") {
                onDdlAction("drop-table", resource, resource.schemaName);
              }
            },
          }}
          trigger={["click"]}
        >
          <AppButton
            aria-label={t("dataCatalog.actions.more")}
            icon={<EllipsisOutlined />}
            onClick={(event) => event.stopPropagation()}
            size="small"
            type="text"
          />
        </Dropdown>
      ) : null}
    </span>
  );
}
