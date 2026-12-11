/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DatabaseOutlined, LeftOutlined } from "@ant-design/icons";
import { Tooltip } from "antd";
import type { DataNode } from "antd/es/tree";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { BusinessTree, BusinessTreePanel } from "@/framework/ui/common/BusinessTreePanel";
import type { CatalogConnectorTypeStat, CatalogRecord } from "@/shared/catalog";

import styles from "./CatalogTreePanel.module.css";

export type CatalogTreeSelection = { id: string; type: "catalog" };

type CatalogTreePanelProps = {
  activeSchema?: string;
  catalogs: CatalogRecord[];
  connectorTypeStats?: CatalogConnectorTypeStat[];
  collapsed?: boolean;
  keyword?: string;
  searchLoading?: boolean;
  searchValue?: string;
  onRefresh: () => Promise<void> | void;
  onLoadCatalogsByConnectorType?: (connectorType: string, offset?: number) => Promise<void>;
  onSearch?: () => void;
  onSearchChange?: (keyword: string) => void;
  onSelectCatalog: (catalogId: string) => void;
  onSelectScope?: (scope: { schema: string } | null) => void;
  onToggleCollapsed?: () => void;
  resourceCount: number;
  discoveringCatalogIds: string[];
  selection: CatalogTreeSelection | null;
  schemaCounts?: Record<string, Record<string, number>>;
};

type TreeNodeMeta =
  | { catalogId?: never; key: string; type: "group" }
  | {
      catalogId?: never;
      connectorType: string;
      key: string;
      loadedCatalogCount: number;
      type: "connector" | "load-more";
    }
  | { catalogId: string; key: string; type: "catalog" }
  | {
      catalogId: string;
      key: string;
      schema: string;
      type: "schema";
    };

const PHYSICAL_GROUP_KEY = "group:physical";
function connectorKey(type: string) {
  return `connector:${type || "unknown"}`;
}

function catalogKey(catalogId: string) {
  return `catalog:${catalogId}`;
}

function schemaKey(catalogId: string, schema: string) {
  return `schema:${catalogId}:${schema}`;
}

function loadMoreKey(connectorType: string) {
  return `catalog-load-more:${connectorType || "unknown"}`;
}

function connectorLoadingKey(connectorType: string) {
  return `catalog-loading:${connectorType || "unknown"}`;
}

function catalogSchemas(schemas: string[], locale?: string) {
  return [...new Set(schemas.filter((schema) => schema.trim().length > 0))]
    .map((schema) => schema.trim())
    .sort((left, right) => left.localeCompare(right, locale));
}

export function CatalogTreePanel({
  activeSchema = "",
  catalogs,
  connectorTypeStats = [],
  collapsed = false,
  keyword = "",
  searchLoading = false,
  searchValue = keyword,
  onLoadCatalogsByConnectorType = async () => {},
  onSearch,
  onSearchChange = () => {},
  onSelectCatalog,
  onSelectScope,
  onToggleCollapsed,
  resourceCount,
  discoveringCatalogIds,
  selection,
  schemaCounts = {},
}: CatalogTreePanelProps) {
  const { t, i18n } = useTranslation();
  const { message } = useAppServices();
  const messageRef = useRef(message);
  const [expandedKeys, setExpandedKeys] = useState<string[]>([PHYSICAL_GROUP_KEY]);
  const [loadingConnectorTypeKeys, setLoadingConnectorTypeKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const expandedKeysRef = useRef(expandedKeys);
  const loadingConnectorTypeKeysRef = useRef(loadingConnectorTypeKeys);

  const sortLocale = i18n.language || undefined;
  useEffect(() => {
    messageRef.current = message;
  }, [message]);

  useEffect(() => {
    expandedKeysRef.current = expandedKeys;
  }, [expandedKeys]);

  useEffect(() => {
    const rootKeys = [PHYSICAL_GROUP_KEY];
    setExpandedKeys(rootKeys);
    expandedKeysRef.current = rootKeys;
  }, [keyword]);

  useEffect(() => {
    loadingConnectorTypeKeysRef.current = loadingConnectorTypeKeys;
  }, [loadingConnectorTypeKeys]);

  const loadCatalogsByConnectorType = useCallback(
    (connectorType: string, offset: number) => {
      const loadingKey = connectorLoadingKey(connectorType);
      if (loadingConnectorTypeKeysRef.current.has(loadingKey)) {
        return;
      }
      loadingConnectorTypeKeysRef.current = new Set(loadingConnectorTypeKeysRef.current).add(
        loadingKey,
      );
      setLoadingConnectorTypeKeys(loadingConnectorTypeKeysRef.current);
      void onLoadCatalogsByConnectorType(connectorType, offset)
        .catch((error) => {
          void messageRef.current.error(extractRequestErrorMessage(error));
        })
        .finally(() => {
          const nextKeys = new Set(loadingConnectorTypeKeysRef.current);
          nextKeys.delete(loadingKey);
          loadingConnectorTypeKeysRef.current = nextKeys;
          setLoadingConnectorTypeKeys(nextKeys);
        });
    },
    [onLoadCatalogsByConnectorType],
  );

  const selectedCatalogId = selection?.id;

  const selectedKey = useMemo(() => {
    if (selectedCatalogId && activeSchema) {
      return schemaKey(selectedCatalogId, activeSchema);
    }
    if (selectedCatalogId) {
      return catalogKey(selectedCatalogId);
    }
    return undefined;
  }, [activeSchema, selectedCatalogId]);

  const query = keyword.trim().toLowerCase();
  const catalogCount =
    connectorTypeStats.length > 0
      ? connectorTypeStats.reduce(
          (total, stat) => total + (stat.catalogType === "physical" ? stat.catalogCount : 0),
          0,
        )
      : catalogs.filter((catalog) => catalog.type !== "logical").length;

  const physicalCatalogs = useMemo(
    () =>
      catalogs.filter((catalog) => {
        if (catalog.type === "logical") {
          return false;
        }
        if (!query) {
          return true;
        }
        return (
          catalog.name.toLowerCase().includes(query) ||
          catalog.id.toLowerCase().includes(query) ||
          catalog.connectorType.toLowerCase().includes(query)
        );
      }),
    [catalogs, query],
  );

  const treeModel = useMemo(() => {
    const metaMap = new Map<string, TreeNodeMeta>();
    const requiredExpanded = new Set<string>([PHYSICAL_GROUP_KEY]);

    const attachCatalogChildren = (catalog: CatalogRecord): DataNode[] | undefined => {
      const schemas = catalogSchemas(catalog.schemas ?? [], sortLocale).filter(
        (schema) => schemaCounts[catalog.id]?.[schema] !== 0,
      );
      if (schemas.length === 0) {
        return undefined;
      }
      if (selectedCatalogId === catalog.id) {
        requiredExpanded.add(catalogKey(catalog.id));
      }
      return schemas.map((schema) => {
        const nodeKey = schemaKey(catalog.id, schema);
        metaMap.set(nodeKey, {
          catalogId: catalog.id,
          key: nodeKey,
          schema,
          type: "schema",
        });
        return {
          isLeaf: true,
          key: nodeKey,
          title: (
            <span className={styles.scopeLeafTitle}>
              <span className={styles.scopeLeafName} title={schema}>
                {schema}
              </span>
            </span>
          ),
        };
      });
    };

    const effectiveConnectorTypeStats =
      connectorTypeStats.length > 0
        ? connectorTypeStats
        : [...new Set(physicalCatalogs.map((catalog) => catalog.connectorType || "unknown"))].map(
            (connectorType) => ({
              catalogType: "physical" as const,
              catalogCount: physicalCatalogs.filter(
                (catalog) => (catalog.connectorType || "unknown") === connectorType,
              ).length,
              connectorType,
            }),
          );
    const physicalGroups = effectiveConnectorTypeStats
      .filter((stat) => stat.catalogType === "physical" && stat.connectorType)
      .map((stat) => ({
        catalogs: physicalCatalogs.filter(
          (catalog) => (catalog.connectorType || "unknown") === stat.connectorType,
        ),
        count: stat.catalogCount,
        connectorType: stat.connectorType,
        key: connectorKey(stat.connectorType),
        label: t(`dataCatalog.tree.connectorTypes.${stat.connectorType}`, {
          defaultValue: stat.connectorType,
        }),
      }))
      .sort((left, right) => left.label.localeCompare(right.label, sortLocale));
    const physicalCatalogCount =
      connectorTypeStats.length > 0
        ? connectorTypeStats.reduce(
            (total, stat) => total + (stat.catalogType === "physical" ? stat.catalogCount : 0),
            0,
          )
        : physicalCatalogs.length;

    const physicalChildren = physicalGroups.map((group) => {
      const isLoading = loadingConnectorTypeKeys.has(connectorLoadingKey(group.connectorType));
      metaMap.set(group.key, {
        connectorType: group.connectorType,
        key: group.key,
        loadedCatalogCount: group.catalogs.length,
        type: "connector",
      });
      if (selectedCatalogId) {
        const selected = group.catalogs.find((item) => item.id === selectedCatalogId);
        if (selected) {
          requiredExpanded.add(group.key);
        }
      }
      return {
        children: [
          ...group.catalogs.map((catalog) => {
            const nodeKey = catalogKey(catalog.id);
            metaMap.set(nodeKey, { catalogId: catalog.id, key: nodeKey, type: "catalog" });
            const children = attachCatalogChildren(catalog);
            return {
              children,
              isLeaf: !children,
              key: nodeKey,
              title: (
                <span className={styles.catalogNodeTitle}>
                  <span className={styles.catalogNodeIcon}>
                    <DatabaseOutlined className={styles.catalogIcon} />
                  </span>
                  <span className={styles.catalogNodeName} title={catalog.name}>
                    {catalog.name}
                  </span>
                  {discoveringCatalogIds.includes(catalog.id) ? (
                    <span className={[styles.treeMiniTag, styles.treeMiniTagScan].join(" ")}>
                      {t("dataCatalog.tree.discovering")}
                    </span>
                  ) : null}
                  <span
                    className={[
                      styles.treeMiniTag,
                      catalog.enabled ? styles.treeMiniTagEnabled : undefined,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {t(catalog.enabled ? "common.enabled" : "common.disabled")}
                  </span>
                </span>
              ),
            };
          }),
          ...(group.catalogs.length < group.count
            ? [
                (() => {
                  const nodeKey = loadMoreKey(group.connectorType);
                  metaMap.set(nodeKey, {
                    connectorType: group.connectorType,
                    key: nodeKey,
                    loadedCatalogCount: group.catalogs.length,
                    type: "load-more",
                  });
                  return {
                    disabled: isLoading,
                    isLeaf: true,
                    key: nodeKey,
                    title: t(isLoading ? "dataCatalog.tree.loading" : "dataCatalog.tree.loadMore"),
                  };
                })(),
              ]
            : []),
        ],
        disabled: isLoading,
        key: group.key,
        selectable: true,
        title: (
          <span className={styles.groupNodeTitle}>
            <span className={styles.groupNodeName}>{group.label}</span>
            <span className={styles.groupCount}>{group.count}</span>
          </span>
        ),
      };
    });

    metaMap.set(PHYSICAL_GROUP_KEY, { key: PHYSICAL_GROUP_KEY, type: "group" });

    const treeData: DataNode[] = [
      {
        children: physicalChildren,
        key: PHYSICAL_GROUP_KEY,
        selectable: false,
        title: (
          <span className={styles.rootNodeTitle}>
            <span className={styles.rootNodeIcon}>
              <DatabaseOutlined className={styles.rootIcon} />
            </span>
            <span className={styles.rootNodeName}>{t("dataCatalog.tree.physicalGroup")}</span>
            <span className={styles.rootCount}>{physicalCatalogCount}</span>
          </span>
        ),
      },
    ];

    return {
      metaMap,
      requiredExpandedKeys: [...requiredExpanded],
      treeData,
    };
  }, [
    connectorTypeStats,
    physicalCatalogs,
    query,
    loadingConnectorTypeKeys,
    discoveringCatalogIds,
    schemaCounts,
    selectedCatalogId,
    sortLocale,
    t,
  ]);

  useEffect(() => {
    setExpandedKeys((current) => {
      const next = new Set(current);
      treeModel.requiredExpandedKeys.forEach((key) => next.add(key));
      const nextKeys = [...next];
      return nextKeys.length === current.length &&
        nextKeys.every((key, index) => key === current[index])
        ? current
        : nextKeys;
    });
  }, [treeModel.requiredExpandedKeys]);

  if (collapsed) {
    return (
      <BusinessTreePanel
        collapsed
        collapsedIcon={<DatabaseOutlined />}
        expandAriaLabel={t("dataCatalog.tree.expand")}
        onExpandPanel={() => onToggleCollapsed?.()}
        title={t("dataCatalog.title")}
      >
        {null}
      </BusinessTreePanel>
    );
  }

  return (
    <BusinessTreePanel
      empty={
        treeModel.treeData.length === 0
          ? query
            ? t("dataCatalog.tree.noMatch")
            : t("dataCatalog.tree.empty")
          : undefined
      }
      footer={
        <span>
          {t("dataCatalog.tree.summary", {
            catalogCount: catalogCount as never,
            count: catalogCount,
            resourceCount: resourceCount as never,
          })}
        </span>
      }
      headerActions={
        <Tooltip title={t("dataCatalog.tree.collapse")}>
          <AppButton
            aria-label={t("dataCatalog.tree.collapse")}
            className={styles.treeActionBtn}
            icon={<LeftOutlined />}
            onClick={() => onToggleCollapsed?.()}
          />
        </Tooltip>
      }
      onSearch={onSearch}
      onSearchChange={onSearchChange}
      searchLoading={searchLoading}
      searchPlaceholder={t("dataCatalog.tree.searchPlaceholder")}
      searchValue={searchValue}
      title={t("dataCatalog.title")}
      treeScrollClassName={styles.catalogTreeScroll}
    >
      <BusinessTree
        className={styles.catalogTree}
        expandedKeys={expandedKeys}
        onExpand={(keys) => {
          const nextKeys = keys.map(String);
          setExpandedKeys(nextKeys);
          expandedKeysRef.current = nextKeys;
          for (const key of nextKeys) {
            if (expandedKeys.includes(key)) {
              continue;
            }
            const meta = treeModel.metaMap.get(key);
            if (meta?.type === "connector" && meta.loadedCatalogCount === 0) {
              loadCatalogsByConnectorType(meta.connectorType, 0);
              continue;
            }
          }
        }}
        onSelect={(keys) => {
          const key = String(keys[0] ?? "");
          if (!key) {
            return;
          }
          const meta = treeModel.metaMap.get(key);
          if (!meta) {
            return;
          }
          if (meta.type === "connector") {
            const currentKeys = expandedKeysRef.current;
            const nextKeys = currentKeys.includes(key)
              ? currentKeys.filter((expandedKey) => expandedKey !== key)
              : [...currentKeys, key];
            setExpandedKeys(nextKeys);
            expandedKeysRef.current = nextKeys;
            if (!currentKeys.includes(key) && meta.loadedCatalogCount === 0) {
              loadCatalogsByConnectorType(meta.connectorType, 0);
            }
            return;
          }
          if (meta.type === "load-more") {
            loadCatalogsByConnectorType(meta.connectorType, meta.loadedCatalogCount);
            return;
          }
          if (meta.type === "catalog") {
            if (!expandedKeysRef.current.includes(key)) {
              const nextKeys = [...expandedKeysRef.current, key];
              setExpandedKeys(nextKeys);
              expandedKeysRef.current = nextKeys;
            }
            onSelectScope?.(null);
            onSelectCatalog(meta.catalogId);
            return;
          }
          if (meta.type === "schema") {
            onSelectCatalog(meta.catalogId);
            onSelectScope?.({ schema: meta.schema });
          }
        }}
        selectedKeys={selectedKey ? [selectedKey] : []}
        treeData={treeModel.treeData}
      />
    </BusinessTreePanel>
  );
}
