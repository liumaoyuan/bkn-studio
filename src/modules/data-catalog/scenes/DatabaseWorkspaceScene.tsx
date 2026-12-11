/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  ArrowLeftOutlined,
  DatabaseOutlined,
  DownOutlined,
  PlusOutlined,
  ReloadOutlined,
  TableOutlined,
  UpOutlined,
} from "@ant-design/icons";
import { Alert, Dropdown, Spin, Tag, Tooltip, type MenuProps } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { EmptyStatePanel } from "@/framework/ui/common/EmptyStatePanel";
import { DatabaseDdlModal } from "@/modules/data-catalog/components/DatabaseDdlModal";
import { DatabaseTreePanel } from "@/modules/data-catalog/components/DatabaseTreePanel";
import { EditableDataGrid } from "@/modules/data-catalog/components/EditableDataGrid";
import { SqlConsolePanel } from "@/modules/data-catalog/components/SqlConsolePanel";
import { isCatalogPhysical } from "@/modules/data-catalog/lib/index-state";
import { resourceCountForPagination } from "@/modules/data-catalog/lib/resource-count";
import {
  getCatalogResource,
  listCatalogDiscovers,
  previewCatalogResource,
} from "@/modules/data-catalog/services/resource.service";
import type {
  CatalogResource,
} from "@/modules/data-catalog/types/data-catalog";
import type {
  CatalogDdlResult,
  DdlAction,
  TableRow,
} from "@/modules/data-catalog/types/database-workbench";
import { hasCatalogResourceOperation } from "@/modules/data-catalog/utils/resource-operations";
import { getCatalog, hasCatalogOperation, type CatalogRecord } from "@/shared/catalog";

import styles from "./DatabaseWorkspaceScene.module.css";

const DEFAULT_PAGE_SIZE = 100;
const SYNC_POLL_INTERVAL_MS = 2000;
const SYNC_POLL_MAX_ATTEMPTS = 30;

export type DatabaseWorkspaceSceneProps = {
  catalogId: string;
  initialSchema?: string;
  initialTableResourceId?: string;
};

type DdlModalState = {
  action: DdlAction;
  schema?: string;
  table?: CatalogResource;
};

function primaryKeysOf(resource: CatalogResource | null) {
  if (!resource) {
    return [];
  }
  const keys = resource.sourceMetadata?.primaryKeys ?? resource.indexConfig?.primaryKeyFields ?? [];
  return keys.filter((key) => typeof key === "string" && key.trim().length > 0);
}

export function DatabaseWorkspaceScene({
  catalogId,
  initialSchema,
  initialTableResourceId,
}: DatabaseWorkspaceSceneProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { message } = useAppServices();
  const [catalog, setCatalog] = useState<CatalogRecord | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedSchema, setSelectedSchema] = useState(initialSchema ?? "");
  const [selectedResourceId, setSelectedResourceId] = useState<string | undefined>(
    initialTableResourceId,
  );
  const [selectedResource, setSelectedResource] = useState<CatalogResource | null>(null);
  const [rows, setRows] = useState<TableRow[]>([]);
  const [rowTotal, setRowTotal] = useState(0);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [rowsError, setRowsError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [treeRefreshToken, setTreeRefreshToken] = useState(0);
  const [schemaResources, setSchemaResources] = useState<Record<string, CatalogResource[]>>({});
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [ddlState, setDdlState] = useState<DdlModalState | null>(null);
  const [syncTaskId, setSyncTaskId] = useState<string | null>(null);
  const initializedSchemaRef = useRef(false);

  const canManage = Boolean(catalog && hasCatalogOperation(catalog, "resource_manage"));
  const canManageNamespace = Boolean(
    catalog && canManage && hasCatalogOperation(catalog, "modify"),
  );
  const catalogUsable = Boolean(catalog && !catalog.builtin && catalog.enabled && isCatalogPhysical(catalog));

  const loadCatalog = useCallback(
    async (initial: boolean) => {
      if (initial) {
        setCatalogLoading(true);
        setCatalogError(null);
      }
      try {
        const record = await getCatalog(catalogId, { skipErrorToast: true });
        setCatalog(record);
        if (!record) {
          setCatalogError(t("dataCatalog.catalog.notFound"));
        }
      } catch (error) {
        setCatalogError(extractRequestErrorMessage(error));
      } finally {
        if (initial) {
          setCatalogLoading(false);
        }
      }
    },
    [catalogId, t],
  );

  useEffect(() => {
    initializedSchemaRef.current = false;
    setSelectedSchema(initialSchema ?? "");
    setSelectedResourceId(initialTableResourceId);
    setSelectedResource(null);
    void loadCatalog(true);
  }, [catalogId, initialSchema, initialTableResourceId, loadCatalog]);

  useEffect(() => {
    if (!catalog || initializedSchemaRef.current) {
      return;
    }
    initializedSchemaRef.current = true;
    if (!selectedSchema) {
      setSelectedSchema(catalog.schemas?.[0] ?? "");
    }
  }, [catalog, selectedSchema]);

  useEffect(() => {
    if (!selectedResourceId) {
      setSelectedResource(null);
      setRows([]);
      setRowTotal(0);
      setRowsError(null);
      return;
    }
    let cancelled = false;
    setRowsLoading(true);
    setRowsError(null);
    void (async () => {
      try {
        const detail = await getCatalogResource(selectedResourceId);
        if (cancelled) {
          return;
        }
        if (!detail) {
          setSelectedResource(null);
          setRowsError(t("dataCatalog.catalog.notFound"));
          setRows([]);
          return;
        }
        setSelectedResource(detail);
        if (detail.schemaName) {
          setSelectedSchema((current) => current || detail.schemaName || current);
        }
        const preview = await previewCatalogResource(selectedResourceId, {
          ignoreLocalIndex: true,
          limit: pageSize,
          offset: (page - 1) * pageSize,
        });
        if (cancelled) {
          return;
        }
        setRows(preview.rows);
        setRowTotal(resourceCountForPagination(preview.total));
      } catch (error) {
        if (!cancelled) {
          setRows([]);
          setRowsError(extractRequestErrorMessage(error));
        }
      } finally {
        if (!cancelled) {
          setRowsLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page, pageSize, reloadVersion, selectedResourceId, t]);

  useEffect(() => {
    if (!syncTaskId) {
      return;
    }
    let cancelled = false;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      void listCatalogDiscovers(catalogId)
        .then((records) => {
          if (cancelled) {
            return;
          }
          const record = records.find((item) => item.id === syncTaskId);
          if (record?.status === "succeeded") {
            window.clearInterval(timer);
            setSyncTaskId(null);
            message.success(t("dataCatalog.database.sync.completed"));
            void loadCatalog(false);
            setTreeRefreshToken((value) => value + 1);
            setReloadVersion((value) => value + 1);
            return;
          }
          if (record?.status === "failed") {
            window.clearInterval(timer);
            setSyncTaskId(null);
            message.warning(t("dataCatalog.database.sync.failed"));
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (attempts >= SYNC_POLL_MAX_ATTEMPTS) {
            window.clearInterval(timer);
            if (!cancelled) {
              setSyncTaskId(null);
            }
          }
        });
    }, SYNC_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [catalogId, loadCatalog, message, syncTaskId, t]);

  const refreshAll = useCallback(() => {
    void loadCatalog(false);
    setTreeRefreshToken((value) => value + 1);
    setReloadVersion((value) => value + 1);
  }, [loadCatalog]);

  const openDdl = useCallback(
    (action: DdlAction, table?: CatalogResource, schema?: string) => {
      if (!catalogUsable) {
        message.warning(t("dataCatalog.database.readOnlyCatalog"));
        return;
      }
      if ((action === "drop-table" || action === "add-column") && !table) {
        message.info(t("dataCatalog.database.selectTableFirst"));
        return;
      }
      setDdlState({ action, schema: schema ?? table?.schemaName ?? selectedSchema, table });
    },
    [catalogUsable, message, selectedSchema, t],
  );

  const handleDdlCompleted = (result: CatalogDdlResult) => {
    if (result.discover_task_id) {
      setSyncTaskId(result.discover_task_id);
    }
    setSchemaResources({});
    setTreeRefreshToken((value) => value + 1);
    setReloadVersion((value) => value + 1);
    void loadCatalog(false);
    if (result.object_type === "table" && result.table && !result.column) {
      // A created table has no Resource id yet and a dropped one no longer
      // exists; an ALTER carries the column name and keeps the selection.
      setSelectedResourceId(undefined);
      setSelectedResource(null);
    }
    if (result.object_type === "namespace" && result.namespace === selectedSchema) {
      setSelectedSchema("");
      setSelectedResourceId(undefined);
      setSelectedResource(null);
      setRows([]);
      setRowTotal(0);
    }
  };

  const selectResource = (resource: CatalogResource) => {
    setSelectedResourceId(resource.id);
    setSelectedResource(resource);
    setPage(1);
    if (resource.schemaName) {
      setSelectedSchema(resource.schemaName);
    }
  };

  const selectSchema = (schema: string) => {
    setSelectedSchema(schema);
    setSelectedResourceId(undefined);
    setSelectedResource(null);
    setRows([]);
    setRowTotal(0);
    setPage(1);
  };

  const consoleTables = useMemo(
    () => schemaResources[selectedSchema] ?? [],
    [schemaResources, selectedSchema],
  );

  const writableResource = useMemo(() => {
    if (!selectedResource || !catalogUsable) {
      return false;
    }
    if (hasCatalogResourceOperation(selectedResource, "data_write")) {
      return true;
    }
    // Older list responses may omit operations; let the backend be the judge
    // when the account can manage this catalog.
    return (selectedResource.operations?.length ?? 0) === 0 && canManage;
  }, [catalogUsable, canManage, selectedResource]);

  const headerMenu = useMemo<MenuProps>(() => {
    const namespaceItems = [
      { key: "create-namespace", label: t("dataCatalog.database.menu.createNamespace") },
      {
        danger: true,
        disabled: !selectedSchema,
        key: "drop-namespace",
        label: t("dataCatalog.database.menu.dropNamespace"),
      },
    ];
    const tableItems = [
      { key: "create-table", label: t("dataCatalog.database.menu.createTable") },
      {
        disabled: !selectedResourceId,
        key: "add-column",
        label: t("dataCatalog.database.menu.addColumn"),
      },
      {
        danger: true,
        disabled: !selectedResourceId,
        key: "drop-table",
        label: t("dataCatalog.database.menu.dropTable"),
      },
    ];
    return {
      items: [
        ...(canManageNamespace
          ? [{ children: namespaceItems, key: "namespace", label: t("dataCatalog.database.menu.namespace") }]
          : []),
        ...(canManage
          ? [{ children: tableItems, key: "table", label: t("dataCatalog.database.menu.table") }]
          : []),
      ],
      onClick: ({ key }) => {
        if (key === "drop-table" || key === "add-column") {
          openDdl(key, selectedResource ?? undefined, selectedSchema);
          return;
        }
        openDdl(key as DdlAction, undefined, selectedSchema);
      },
    };
  }, [
    canManage,
    canManageNamespace,
    openDdl,
    selectedResource,
    selectedResourceId,
    selectedSchema,
    t,
  ]);

  if (catalogLoading) {
    return (
      <div className={styles.placeholder}>
        <Spin />
      </div>
    );
  }

  if (catalogError || !catalog) {
    return (
      <EmptyStatePanel
        action={
          <AppButton onClick={() => void navigate("/data-catalog")}>
            {t("dataCatalog.backToCatalog")}
          </AppButton>
        }
        description={catalogError ?? ""}
        icon={<DatabaseOutlined />}
        title={t("dataCatalog.catalog.notFound")}
      />
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.identity}>
          <Tooltip title={t("dataCatalog.database.backToCatalog")}>
            <AppButton
              aria-label={t("dataCatalog.database.backToCatalog")}
              icon={<ArrowLeftOutlined />}
              onClick={() => void navigate(`/data-catalog/catalog/${catalogId}`)}
              type="text"
            />
          </Tooltip>
          <DatabaseOutlined className={styles.headerIcon} />
          <span className={styles.catalogName}>{catalog.name}</span>
          <Tag>{catalog.connectorType}</Tag>
          {catalog.builtin ? <Tag color="default">{t("dataCatalog.database.builtin")}</Tag> : null}
          {!catalog.enabled ? <Tag color="red">{t("dataCatalog.database.disabled")}</Tag> : null}
          {syncTaskId ? (
            <Tag className={styles.syncTag} color="processing" icon={<Spin size="small" />}>
              {t("dataCatalog.database.sync.running")}
            </Tag>
          ) : null}
        </div>
        <div className={styles.actions}>
          {canManage || canManageNamespace ? (
            <Dropdown disabled={!catalogUsable} menu={headerMenu} trigger={["click"]}>
              <AppButton disabled={!catalogUsable} icon={<PlusOutlined />} type="primary">
                {t("dataCatalog.database.menu.new")} <DownOutlined />
              </AppButton>
            </Dropdown>
          ) : null}
          <Tooltip title={t("common.refresh")}>
            <AppButton
              aria-label={t("common.refresh")}
              icon={<ReloadOutlined />}
              onClick={refreshAll}
            />
          </Tooltip>
          <AppButton
            icon={consoleOpen ? <DownOutlined /> : <UpOutlined />}
            onClick={() => setConsoleOpen((value) => !value)}
          >
            {consoleOpen
              ? t("dataCatalog.database.console.collapse")
              : t("dataCatalog.database.console.expand")}
          </AppButton>
        </div>
      </header>

      {!catalogUsable ? (
        <Alert
          className={styles.catalogAlert}
          message={
            catalog.builtin
              ? t("dataCatalog.database.builtinReadOnly")
              : !catalog.enabled
                ? t("dataCatalog.database.disabledReadOnly")
                : t("dataCatalog.database.readOnlyCatalog")
          }
          showIcon
          type="warning"
        />
      ) : null}

      <div className={styles.body}>
        <DatabaseTreePanel
          canManage={catalogUsable && canManage}
          catalogId={catalogId}
          onDdlAction={openDdl}
          onRefresh={refreshAll}
          onSchemaLoaded={(schema, items) =>
            setSchemaResources((current) => ({ ...current, [schema]: items }))
          }
          onSelectResource={selectResource}
          onSelectSchema={selectSchema}
          refreshToken={treeRefreshToken}
          schemas={catalog.schemas ?? []}
          selectedResourceId={selectedResourceId}
          selectedSchema={selectedSchema}
        />

        <div className={styles.main}>
          {selectedResource ? (
            <div className={styles.gridArea}>
              <EditableDataGrid
                canWrite={writableResource}
                loading={rowsLoading}
                onPageChange={(nextPage, nextPageSize) => {
                  setPage(nextPage);
                  if (nextPageSize !== pageSize) {
                    setPageSize(nextPageSize);
                    setPage(1);
                  }
                }}
                onReload={() => setReloadVersion((value) => value + 1)}
                page={page}
                pageSize={pageSize}
                primaryKeys={primaryKeysOf(selectedResource)}
                resource={selectedResource}
                rows={rows}
                total={rowTotal}
              />
              {rowsError ? (
                <Alert className={styles.rowAlert} message={rowsError} showIcon type="error" />
              ) : null}
            </div>
          ) : (
            <div className={styles.placeholder}>
              {rowsError ? (
                <Alert message={rowsError} showIcon type="error" />
              ) : (
                <EmptyStatePanel
                  description={t("dataCatalog.database.selectTableDescription")}
                  icon={<TableOutlined />}
                  title={t("dataCatalog.database.selectTable")}
                />
              )}
            </div>
          )}

          {consoleOpen ? (
            <div className={styles.consoleArea}>
              <SqlConsolePanel connectorType={catalog.connectorType} tables={consoleTables} />
            </div>
          ) : null}
        </div>
      </div>

      <DatabaseDdlModal
        action={ddlState?.action ?? null}
        catalogId={catalogId}
        onClose={() => setDdlState(null)}
        onCompleted={handleDdlCompleted}
        presetSchema={ddlState?.schema ?? selectedSchema}
        schemas={catalog.schemas ?? []}
        table={ddlState?.table}
      />
    </div>
  );
}
