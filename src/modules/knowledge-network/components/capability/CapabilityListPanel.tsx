/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  CodeOutlined,
  DeleteOutlined,
  ExportOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { Alert, Empty, Input, Space, Table, Tag, Tooltip } from "antd";
import type { TableProps } from "antd";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { hasPermissions } from "@/framework/permission/has-permissions";
import { AppButton } from "@/framework/ui/common/AppButton";
import { TablePaginationBar } from "@/framework/ui/common/TablePaginationBar";
import { executionFactoryViewPermissionByTab } from "@/modules/execution-factory/permissions";
import { buildReturnToState } from "@/modules/execution-factory/utils/back-navigation";
import { CapabilityMountModal } from "@/modules/knowledge-network/components/capability/CapabilityMountModal";
import { usePersistentPageSize } from "@/modules/knowledge-network/components/shared/usePersistentPageSize";
import {
  CAPABILITY_STATUS_MISSING,
  type AttachCapabilityInput,
  type CapabilityBindingListResult,
  type CapabilityBindingRecord,
  type CapabilitySource,
  type CapabilityType,
  type FunctionParameterDetail,
} from "@/modules/knowledge-network/types/knowledge-network";
import styles from "@/modules/knowledge-network/components/shared/ResourceListPanel.module.css";

import { FunctionRunModal } from "./FunctionRunModal";
import panelStyles from "./CapabilityListPanel.module.css";

/**
 * One panel serves four nav entries. SKILLs and tools are different capability types on the wire;
 * "api" and "function" are the same type split by what the owning tool box holds.
 */
export type CapabilitySectionKind = "api" | "function" | "mcp" | "skill";

type CapabilityListPanelProps = {
  canDelete: boolean;
  canExecute?: boolean;
  networkId?: string;
  canModify: boolean;
  data: CapabilityBindingListResult;
  kind: CapabilitySectionKind;
  loading?: boolean;
  /** Only the function section owns function creation; other sections pass nothing. */
  onCreateFunction?: () => void;
  onDeleteFunction: (record: CapabilityBindingRecord) => Promise<"deleted" | "cleanup_failed">;
  onDetach: (bindingIds: string[]) => Promise<void>;
  onMount: (inputs: AttachCapabilityInput[]) => Promise<number>;
  /** Function rows open an in-place editor instead of navigating away from the network. */
  onOpenFunction?: (record: CapabilityBindingRecord) => void;
  onRefresh: () => Promise<void>;
};

/** Locale key fragment per section, so titles and empty states stay one lookup instead of a chain. */
const TITLE_KEY = {
  api: "Apis",
  function: "Functions",
  mcp: "McpTools",
  skill: "Skills",
} as const;

/**
 * A Function row is edited in place from the action column; other capabilities link their name to
 * the execution-factory detail.
 */
const DETAIL_LINK_PERMISSION: Record<CapabilitySectionKind, string> = {
  api: "execution-factory:toolbox:view",
  function: "execution-factory:function:view",
  mcp: "execution-factory:mcp:view",
  skill: "execution-factory:skill:view",
};

/**
 * The execution factory reports two status vocabularies: a tool is enabled/disabled, a SKILL, a
 * toolset and an MCP Server are published/unpublish/offline. Both reach the binding row untranslated,
 * so map them here and fall back to the raw value rather than hiding a status this list does not
 * know yet.
 */
const STATUS_LABEL_KEY: Record<string, string> = {
  disabled: "capabilityStatusDisabled",
  enabled: "capabilityStatusEnabled",
  offline: "capabilityStatusOffline",
  published: "capabilityStatusPublished",
  unpublish: "capabilityStatusUnpublished",
};

/** A dot carries the state without a tag's chrome; the column reads as data, not as badges. */
const STATUS_TONE: Record<string, "muted" | "ok" | "warn"> = {
  disabled: "muted",
  enabled: "ok",
  offline: "muted",
  published: "ok",
  unpublish: "warn",
};

/** One column definition; the function section swaps a few columns for function-specific ones. */
type CapabilityColumn = NonNullable<TableProps<CapabilityBindingRecord>["columns"]>[number];

function parameterDescriptions(details?: FunctionParameterDetail[]) {
  return (
    details
      ?.map((item) => item.description?.trim())
      .filter(Boolean)
      .join(", ") || "-"
  );
}

/**
 * Function metadata wraps instead of truncating: a clipped description or parameter list hides the
 * information the column exists for, and these rows have no detail page to fall back to.
 * `break-word` keeps a long unbroken identifier from widening the column past its share.
 */
const wrapCell = (): { style: CSSProperties } => ({
  style: { whiteSpace: "normal", wordBreak: "break-word" },
});

/**
 * Function metadata wraps and stops after three lines. The cap lives on this inner block because
 * browsers ignore `max-height` on a table cell, and the `title` keeps the full value reachable
 * once the rest is clipped.
 */
function ClampedText({ value }: { value: string }) {
  return (
    <div className={panelStyles.clampedText} title={value}>
      {value}
    </div>
  );
}

/**
 * An entry that is in the list only because an object type or an action type reaches for the tool
 * has no binding row behind it — the backend returns it with an empty id — and nothing to release:
 * the reference has to go first. Anything with an id and a mount of its own can be released.
 */
function hasExplicitBinding(record: CapabilityBindingRecord) {
  return (
    record.id !== "" &&
    (record.sources.length === 0 ||
      record.sources.some((source) => source.kind === "box" || source.kind === "manual"))
  );
}

/**
 * A reference-only entry shares no id with anything, so the table needs an identity of its own:
 * the capability itself, which is unique within one list.
 */
function rowKey(record: CapabilityBindingRecord) {
  return record.id || `${record.capabilityType}:${record.boxId}/${record.capabilityId}`;
}

function referencingSources(record: CapabilityBindingRecord): CapabilitySource[] {
  return record.sources.filter(
    (source) => source.kind === "action_type" || source.kind === "object_type",
  );
}

/**
 * Where the asset itself lives; a binding is only a reference to it. An MCP tool has no page of its
 * own — it is addressed by name inside its Server — so it points at the Server.
 */
function executionFactoryPath(record: CapabilityBindingRecord) {
  switch (record.capabilityType) {
    case "skill":
      return `/execution-factory/skills/${record.capabilityId}`;
    case "mcp_tool":
      return `/execution-factory/mcp/${record.boxId}`;
    default:
      return `/execution-factory/toolboxes/${record.boxId}/tools/${record.capabilityId}/edit`;
  }
}

export function CapabilityListPanel({
  canDelete,
  canExecute,
  networkId,
  canModify,
  data,
  kind,
  loading,
  onCreateFunction,
  onDeleteFunction,
  onDetach,
  onMount,
  onOpenFunction,
  onRefresh,
}: CapabilityListPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { message, modal, runtimeConfig } = useAppServices();
  const [testing, setTesting] = useState<CapabilityBindingRecord | null>(null);
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePersistentPageSize(`capability-${kind}`);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [mountOpen, setMountOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const isSkill = kind === "skill";
  const isMcp = kind === "mcp";
  const capabilityType: CapabilityType = isSkill ? "skill" : isMcp ? "mcp_tool" : "function";
  const factoryTab = isSkill ? "skill" : isMcp ? "mcp" : "toolbox";
  const factoryManagementPermission =
    kind === "function"
      ? "execution-factory:function:view"
      : executionFactoryViewPermissionByTab[factoryTab];
  const canViewExecutionFactory = hasPermissions({
    currentPermissions: runtimeConfig.currentUser.permissions,
    requiredPermissions: factoryManagementPermission,
  });
  const canViewCapabilityDetail = hasPermissions({
    currentPermissions: runtimeConfig.currentUser.permissions,
    requiredPermissions: DETAIL_LINK_PERMISSION[kind],
  });
  const canCreateFunction = hasPermissions({
    currentPermissions: runtimeConfig.currentUser.permissions,
    requiredPermissions: "execution-factory:function:create",
  });
  const canEditFunction = hasPermissions({
    currentPermissions: runtimeConfig.currentUser.permissions,
    requiredPermissions: "execution-factory:function:edit",
  });
  const showFactoryEntry = kind !== "function";

  const filtered = useMemo(() => {
    const trimmed = keyword.trim().toLowerCase();
    if (!trimmed) {
      return data.entries;
    }

    // The owning toolset is no longer shown, so matching on it would surface rows whose visible
    // text does not contain the keyword.
    return data.entries.filter(
      (item) =>
        item.name.toLowerCase().includes(trimmed) ||
        item.capabilityId.toLowerCase().includes(trimmed),
    );
  }, [data.entries, keyword]);

  const pageItems = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  const mountedRefs = useMemo(
    () =>
      new Set(
        data.entries
          .filter(hasExplicitBinding)
          .map((item) =>
            item.capabilityType === "skill"
              ? item.capabilityId
              : `${item.boxId}/${item.capabilityId}`,
          ),
      ),
    [data.entries],
  );

  /** Who reaches for the capability: the object types and action types that point at it. */
  const renderReferences = (record: CapabilityBindingRecord) => {
    const references = referencingSources(record);
    if (references.length === 0) {
      return <span className={panelStyles.mutedCell}>-</span>;
    }

    return (
      <span className={panelStyles.sourceTags}>
        {references.map((source) => (
          <Tag color="blue" key={source.kind}>
            {t(
              source.kind === "action_type"
                ? "knowledgeNetwork.capabilitySourceActionType"
                : "knowledgeNetwork.capabilitySourceObjectType",
              {
                names: source.refs
                  .map((ref) => (ref.property ? `${ref.name}.${ref.property}` : ref.name))
                  .filter(Boolean)
                  .join("、"),
              },
            )}
          </Tag>
        ))}
      </span>
    );
  };

  const runDetach = async (bindingIds: string[]) => {
    // A row that is also referenced stays in the list with only its references left; saying so
    // beforehand is the difference between "it worked" and "nothing happened".
    const staysReferenced = data.entries.some(
      (entry) => bindingIds.includes(entry.id) && referencingSources(entry).length > 0,
    );

    setBusy(true);
    try {
      await onDetach(bindingIds);
      setSelectedRowKeys((keys) => keys.filter((key) => !bindingIds.includes(key)));
      void message.success(
        t(
          staysReferenced
            ? "knowledgeNetwork.capabilityDetachKeptByReference"
            : "knowledgeNetwork.capabilityDetachSuccess",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmDetach = (bindingIds: string[]) => {
    modal.confirm({
      content: t("knowledgeNetwork.capabilityDetachConfirmContent"),
      okButtonProps: { danger: true },
      okText: t("knowledgeNetwork.capabilityDetach"),
      onOk: () => runDetach(bindingIds),
      title: t("knowledgeNetwork.capabilityDetachConfirmTitle"),
    });
  };

  const functionDeleteBlockedHint = (record: CapabilityBindingRecord) => {
    if (!hasExplicitBinding(record) || referencingSources(record).length > 0) {
      return t("knowledgeNetwork.capabilityDeleteFunctionBlockedHint");
    }
    const missing = record.status === CAPABILITY_STATUS_MISSING;
    if (
      !record.boxId ||
      !record.capabilityId ||
      record.capabilityType !== "function" ||
      (record.metadataType !== "function" && !(missing && !record.metadataType))
    ) {
      return t("knowledgeNetwork.capabilityFunctionMetadataUnavailable");
    }
    if (!missing && !canEditFunction) {
      return t("knowledgeNetwork.capabilityDeleteFunctionNoPermission");
    }
    return undefined;
  };

  const confirmDeleteFunction = (record: CapabilityBindingRecord) => {
    modal.confirm({
      title: t("knowledgeNetwork.capabilityDeleteFunctionConfirmTitle", {
        name: record.name || record.capabilityId,
      }),
      content: t(
        record.status === CAPABILITY_STATUS_MISSING
          ? "knowledgeNetwork.capabilityDeleteMissingFunctionContent"
          : "knowledgeNetwork.capabilityDeleteFunctionConfirmContent",
      ),
      okButtonProps: { danger: true },
      okText: t("knowledgeNetwork.capabilityDeleteFunction"),
      onOk: async () => {
        setBusy(true);
        try {
          const result = await onDeleteFunction(record);
          if (result === "cleanup_failed") {
            void message.warning(t("knowledgeNetwork.capabilityDeleteFunctionCleanupFailed"));
          } else {
            void message.success(t("knowledgeNetwork.capabilityDeleteFunctionSuccess"));
            const lastPage = Math.max(1, Math.ceil((filtered.length - 1) / pageSize));
            setPage((current) => Math.min(current, lastPage));
          }
          try {
            await onRefresh();
          } catch {
            void message.warning(t("knowledgeNetwork.capabilityDeleteFunctionRefreshFailed"));
          }
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const columns: TableProps<CapabilityBindingRecord>["columns"] = [
    {
      dataIndex: "name",
      key: "name",
      ellipsis: true,
      title: t("knowledgeNetwork.capabilityColumnName"),
      // The id is shown only when it is all there is: a name plus its id underneath is noise.
      // Function rows are edited in place from the action column, so their name stays plain text;
      // other assets link to their detail only when the matching route is accessible.
      render: (_: string, record) => {
        const label = record.name || record.capabilityId;

        if (kind === "function" && record.status === CAPABILITY_STATUS_MISSING) {
          return (
            <Space>
              <span title={label}>{label}</span>
              <Tag color="error">{t("knowledgeNetwork.capabilityStatusMissing")}</Tag>
            </Space>
          );
        }
        if (kind === "function" || !canViewCapabilityDetail) {
          return <span title={label}>{label}</span>;
        }

        return (
          <AppButton
            className={panelStyles.nameLink}
            onClick={() => {
              // The detail scene's back button returns here rather than to its own list page.
              void navigate(executionFactoryPath(record), {
                state: buildReturnToState(location),
              });
            }}
            title={label}
            type="link"
          >
            <span className={panelStyles.nameText}>{label}</span>
          </AppButton>
        );
      },
    },
    // The function section describes the function itself — what it takes and returns — instead of
    // the binding's lifecycle state and mount comment. Its rows are edited in place, and
    // "enabled/disabled" says little about a function the network manages as a unit.
    ...(kind === "function"
      ? ([
          {
            dataIndex: "description",
            key: "description",
            title: t("knowledgeNetwork.capabilityColumnDescription"),
            width: 300,
            onCell: wrapCell,
            render: (value: string) => <ClampedText value={value || "-"} />,
          },
          {
            dataIndex: "inputParameterDetails",
            key: "inputParameters",
            title: t("knowledgeNetwork.capabilityColumnInputParameters"),
            width: 220,
            onCell: wrapCell,
            render: (details?: FunctionParameterDetail[]) => (
              <ClampedText value={parameterDescriptions(details)} />
            ),
          },
          {
            dataIndex: "outputParameterDetails",
            key: "outputParameters",
            title: t("knowledgeNetwork.capabilityColumnOutputParameters"),
            width: 220,
            onCell: wrapCell,
            render: (details?: FunctionParameterDetail[]) => (
              <ClampedText value={parameterDescriptions(details)} />
            ),
          },
        ] satisfies CapabilityColumn[])
      : ([
          {
            dataIndex: "status",
            key: "status",
            title: t("knowledgeNetwork.capabilityColumnStatus"),
            width: 110,
            onCell: () => ({ style: { whiteSpace: "nowrap" } }),
            render: (value: string) => {
              if (value === CAPABILITY_STATUS_MISSING) {
                return (
                  <Tooltip title={t("knowledgeNetwork.capabilityStatusMissingHint")}>
                    <span className={panelStyles.status}>
                      <span className={`${panelStyles.statusDot} ${panelStyles.statusError}`} />
                      {t("knowledgeNetwork.capabilityStatusMissing")}
                    </span>
                  </Tooltip>
                );
              }

              if (!value) {
                return "-";
              }

              const labelKey = STATUS_LABEL_KEY[value];
              const tone = STATUS_TONE[value] ?? "muted";
              const toneClass =
                tone === "ok"
                  ? panelStyles.statusOk
                  : tone === "warn"
                    ? panelStyles.statusWarn
                    : panelStyles.statusMuted;

              return (
                <span className={panelStyles.status}>
                  <span className={`${panelStyles.statusDot} ${toneClass}`} />
                  {labelKey ? t(`knowledgeNetwork.${labelKey}`) : value}
                </span>
              );
            },
          },
        ] satisfies CapabilityColumn[])),
    {
      key: "references",
      title: t("knowledgeNetwork.capabilityColumnReferences"),
      render: (_: unknown, record) => renderReferences(record),
    },
    ...(kind === "function"
      ? []
      : ([
          {
            dataIndex: "comment",
            key: "comment",
            title: t("knowledgeNetwork.capabilityColumnComment"),
            ellipsis: { showTitle: true },
            render: (value: string) => value || "-",
          },
        ] satisfies CapabilityColumn[])),
    // The function section is about what the function does, not when it was mounted, so its
    // creation time goes the same way as status and comment.
    ...(kind === "function"
      ? []
      : ([
          {
            dataIndex: "createTime",
            key: "createTime",
            title: t("knowledgeNetwork.capabilityColumnCreateTime"),
            width: 180,
            onCell: () => ({ style: { whiteSpace: "nowrap" } }),
          },
        ] satisfies CapabilityColumn[])),
    {
      key: "actions",
      title: t("common.actions"),
      width: kind === "function" ? 248 : 120,
      render: (_: unknown, record) => {
        const isFunctionRow = kind === "function" && Boolean(onOpenFunction);

        const showRun = kind === "function" && Boolean(networkId);
        const runnable = Boolean(
          canExecute &&
          record.id &&
          record.boxId &&
          record.capabilityId &&
          record.status === "enabled",
        );

        if (!isFunctionRow && !showRun && !canDelete) {
          return null;
        }

        let editAction: ReactNode = null;
        if (isFunctionRow && record.status !== CAPABILITY_STATUS_MISSING) {
          editAction = canEditFunction ? (
            <AppButton onClick={() => onOpenFunction?.(record)} type="link">
              {t("knowledgeNetwork.capabilityEditFunctionAction")}
            </AppButton>
          ) : (
            <Tooltip title={t("knowledgeNetwork.capabilityEditFunctionNoPermission")}>
              <span>
                <AppButton disabled type="link">
                  {t("knowledgeNetwork.capabilityEditFunctionAction")}
                </AppButton>
              </span>
            </Tooltip>
          );
        }

        let deleteAction: ReactNode = null;
        if (canDelete) {
          const isFunction = kind === "function";
          const blockedHint = isFunction
            ? functionDeleteBlockedHint(record)
            : hasExplicitBinding(record)
              ? undefined
              : t("knowledgeNetwork.capabilityDetachBlockedHint");
          deleteAction = (
            <Tooltip title={blockedHint}>
              <span>
                <AppButton
                  danger
                  disabled={Boolean(blockedHint)}
                  onClick={() =>
                    isFunction ? confirmDeleteFunction(record) : confirmDetach([record.id])
                  }
                  type="link"
                >
                  {t(
                    isFunction
                      ? "knowledgeNetwork.capabilityDeleteFunction"
                      : "knowledgeNetwork.capabilityDetach",
                  )}
                </AppButton>
              </span>
            </Tooltip>
          );
        }

        return (
          <Space size={4}>
            {showRun && (
              <Tooltip
                title={
                  !canExecute
                    ? t("knowledgeNetwork.functionRunDenied")
                    : !runnable
                      ? t("knowledgeNetwork.functionRunUnavailable")
                      : undefined
                }
              >
                <span>
                  <AppButton disabled={!runnable} onClick={() => setTesting(record)} type="link">
                    {t("knowledgeNetwork.functionTest")}
                  </AppButton>
                </span>
              </Tooltip>
            )}
            {editAction}
            {deleteAction}
          </Space>
        );
      },
    },
  ];

  const topUpBoxes = showFactoryEntry
    ? data.boxes.filter((item) => item.unmountedTools > 0 || item.boxMissing)
    : [];

  return (
    <>
      {/* objectTypePage carries the console's list-page scale: 16px title, square controls, 14px
          table text. Without it this page renders a size larger than metrics or object types. */}
      <section className={`${styles.page} ${styles.objectTypePage}`}>
        <div className={panelStyles.header}>
          <h2 className={`${styles.title} ${panelStyles.titleRow}`}>
            {t(`knowledgeNetwork.capability${TITLE_KEY[kind]}Title`)}
          </h2>
          {canViewExecutionFactory && showFactoryEntry ? (
            <AppButton
              className={panelStyles.manageLink}
              icon={<ExportOutlined />}
              onClick={() => {
                void navigate(
                  isSkill
                    ? "/execution-factory/units?activeTab=skill"
                    : isMcp
                      ? "/execution-factory/units?activeTab=mcp"
                      : "/execution-factory/units?activeTab=toolbox",
                );
              }}
              type="link"
            >
              {t("knowledgeNetwork.capabilityManageInFactory")}
            </AppButton>
          ) : null}
        </div>

        {data.metadataAvailable ? null : (
          <Alert
            className={styles.noticeBanner}
            message={t(
              kind === "function"
                ? "knowledgeNetwork.capabilityFunctionMetadataUnavailable"
                : "knowledgeNetwork.capabilityMetadataUnavailable",
            )}
            showIcon
            type="warning"
          />
        )}

        {topUpBoxes.map((box) => (
          <Alert
            action={
              box.boxMissing || !canModify ? null : (
                <AppButton
                  loading={busy}
                  onClick={() => {
                    void (async () => {
                      setBusy(true);
                      try {
                        const created = await onMount([
                          { allTools: true, boxId: box.boxId, capabilityType: "function" },
                        ]);
                        void message.success(
                          t("knowledgeNetwork.capabilityMountSuccess", { count: created }),
                        );
                      } finally {
                        setBusy(false);
                      }
                    })();
                  }}
                  size="small"
                  type="link"
                >
                  {t("knowledgeNetwork.capabilityBoxTopUpAction", {
                    count: box.unmountedTools,
                  })}
                </AppButton>
              )
            }
            className={styles.noticeBanner}
            key={box.boxId}
            message={
              box.boxMissing
                ? t("knowledgeNetwork.capabilityBoxMissing")
                : t("knowledgeNetwork.capabilityBoxTopUpTitle", {
                    boxName: box.boxName || box.boxId,
                    mounted: box.mountedTools,
                    total: box.totalTools,
                  })
            }
            showIcon
            type={box.boxMissing ? "error" : "info"}
          />
        ))}

        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            {canModify && kind === "function" ? (
              canCreateFunction ? (
                <AppButton
                  className={styles.toolbarButton}
                  icon={<CodeOutlined />}
                  onClick={onCreateFunction}
                  type="primary"
                >
                  {t("knowledgeNetwork.capabilityCreateFunction")}
                </AppButton>
              ) : (
                <Tooltip title={t("knowledgeNetwork.capabilityCreateFunctionNoPermission")}>
                  <span>
                    <AppButton className={styles.toolbarButton} disabled icon={<CodeOutlined />}>
                      {t("knowledgeNetwork.capabilityCreateFunction")}
                    </AppButton>
                  </span>
                </Tooltip>
              )
            ) : null}
            {canModify && showFactoryEntry ? (
              <AppButton
                className={styles.toolbarButton}
                icon={<PlusOutlined />}
                onClick={() => setMountOpen(true)}
                type="primary"
              >
                {t(`knowledgeNetwork.capabilityMount${TITLE_KEY[kind]}`)}
              </AppButton>
            ) : null}
            {canDelete && kind !== "function" ? (
              <AppButton
                className={styles.toolbarButton}
                danger
                disabled={selectedRowKeys.length === 0}
                icon={<DeleteOutlined />}
                onClick={() => confirmDetach(selectedRowKeys)}
              >
                {t("knowledgeNetwork.capabilityDetachSelected")}
              </AppButton>
            ) : null}
          </div>
          <div className={styles.toolbarRight}>
            <Input
              allowClear
              className={styles.searchInput}
              onChange={(event) => {
                setKeyword(event.target.value);
                setPage(1);
              }}
              placeholder={t("knowledgeNetwork.capabilitySearchPlaceholder")}
              prefix={<SearchOutlined className={styles.searchIcon} />}
              value={keyword}
            />
            <AppButton
              className={styles.iconButton}
              icon={<ReloadOutlined />}
              onClick={() => {
                void onRefresh();
              }}
              title={t("knowledgeNetwork.capabilityRefresh")}
            />
          </div>
        </div>

        <div className={styles.tableCard}>
          {filtered.length === 0 ? (
            <Empty
              className={styles.emptyPanel}
              description={t(
                data.entries.length > 0
                  ? "knowledgeNetwork.capabilitySearchNoResult"
                  : `knowledgeNetwork.${canModify ? "capabilityEmpty" : "capabilityNoVisible"}${TITLE_KEY[kind]}`,
              )}
            />
          ) : (
            <Table
              columns={columns}
              dataSource={pageItems}
              loading={loading || busy}
              pagination={false}
              rowKey={rowKey}
              rowSelection={
                canDelete && showFactoryEntry
                  ? {
                      getCheckboxProps: (record) => ({
                        disabled: !hasExplicitBinding(record),
                        name: rowKey(record),
                      }),
                      onChange: (keys) => setSelectedRowKeys(keys as string[]),
                      selectedRowKeys,
                    }
                  : undefined
              }
              // The function section carries three extra columns; give them room instead of
              // squeezing the description into the same fixed total as the other sections.
              scroll={{ x: kind === "function" ? 1360 : 1100 }}
              size="middle"
            />
          )}
          {filtered.length > 0 ? (
            <TablePaginationBar
              current={page}
              onChange={(nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              }}
              pageSize={pageSize}
              showSizeChanger
              total={filtered.length}
            />
          ) : null}
        </div>
      </section>

      {kind === "function" && networkId && testing && (
        <FunctionRunModal
          key={networkId + ":" + rowKey(testing)}
          networkId={networkId}
          record={testing}
          onClose={() => setTesting(null)}
        />
      )}
      {showFactoryEntry && (
        <CapabilityMountModal
          capabilityType={capabilityType}
          toolKind={kind === "api" ? "api" : undefined}
          mountedRefs={mountedRefs}
          onCancel={() => setMountOpen(false)}
          onSubmit={async (inputs) => {
            const created = await onMount(inputs);
            if (created === 0) {
              void message.info(t("knowledgeNetwork.capabilityMountNothingNew"));
            } else {
              void message.success(
                t("knowledgeNetwork.capabilityMountSuccess", { count: created }),
              );
            }
            setMountOpen(false);
          }}
          open={mountOpen}
        />
      )}
    </>
  );
}
