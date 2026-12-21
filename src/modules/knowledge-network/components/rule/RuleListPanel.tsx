/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fixedActionLabel } from "../../lib/fixed-action";
import { PlusOutlined, ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import { Button, Empty, Input, Space, Table, Tag, Tooltip } from "antd";
import type { TableProps } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { useDebouncedValue } from "@/framework/hooks/use-debounced-value";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { AppButton } from "@/framework/ui/common/AppButton";
import { TablePaginationBar } from "@/framework/ui/common/TablePaginationBar";
import listStyles from "@/modules/knowledge-network/components/shared/ResourceListPanel.module.css";
import {
  RULE_ACTION_KIND_LABEL_KEYS,
  RULE_ACTION_KIND_TAG_COLORS,
  ruleInvolvedObjectTypeIds,
} from "@/modules/knowledge-network/lib/rule-action";
import { getKnowledgeNetworkObjectType } from "@/modules/knowledge-network/services/object-type.service";
import {
  deleteKnowledgeNetworkRules,
  listKnowledgeNetworkRules,
} from "@/modules/knowledge-network/services/rule.service";
import { formatTimestamp } from "@/modules/knowledge-network/services/shared/runtime";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";

import styles from "./RuleListPanel.module.css";
import { RuleDetailModal } from "./RuleDetailModal";
import { RuleFormDrawer } from "./RuleFormDrawer";
import type { RuleRunMode } from "./RuleRunModal";
import { RuleRunModal } from "./RuleRunModal";

type RuleListPanelProps = {
  networkId: string;
  networkName?: string;
  onRulesChanged?: () => void;
};

/**
 * Tag colours for object type labels. The colour is derived from the object type id so one object
 * type keeps the same colour across rows and reloads, and the palette uses antd presets that stay
 * readable in both the light and dark themes.
 */
const OBJECT_TYPE_TAG_COLORS = [
  "blue",
  "geekblue",
  "cyan",
  "green",
  "lime",
  "gold",
  "orange",
  "volcano",
  "magenta",
  "purple",
];

function objectTypeTagColor(objectTypeId: string): string {
  let hash = 0;
  for (const char of objectTypeId) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1000003;
  }
  return OBJECT_TYPE_TAG_COLORS[hash % OBJECT_TYPE_TAG_COLORS.length];
}

/** CJK ideographs and full-width punctuation render at twice the width of Latin glyphs. */
function isCjkCharacter(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

/**
 * Width that hugs the row actions in the active language. A single fixed width cannot do that:
 * the English labels are about a quarter wider than the Chinese ones, so the column would leave a
 * gap on one side in Chinese or crowd the buttons in English. CJK glyphs are counted at the 14px
 * link-button font size and Latin ones at roughly half.
 */
function ruleActionsColumnWidth(labels: string[]): number {
  let textWidth = 0;
  for (const label of labels) {
    for (const char of label) {
      textWidth += isCjkCharacter(char) ? 14 : 7.5;
    }
  }
  // 14px inline padding and a 1px transparent border per small link button, a 4px Space gap,
  // and rounding slack.
  return Math.ceil(textWidth + labels.length * 16 + (labels.length - 1) * 4 + 8);
}

export function RuleListPanel({ networkId, networkName, onRulesChanged }: RuleListPanelProps) {
  const { t } = useTranslation();
  const { message, modal } = useAppServices();
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebouncedValue(keyword.trim(), 250);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [rules, setRules] = useState<KnowledgeNetworkRule[]>([]);
  const [rulesTotal, setRulesTotal] = useState(0);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [objectTypeNames, setObjectTypeNames] = useState<Record<string, string>>({});
  const [runTarget, setRunTarget] = useState<{ mode: RuleRunMode; rule: KnowledgeNetworkRule }>();
  const [detailRule, setDetailRule] = useState<KnowledgeNetworkRule | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<KnowledgeNetworkRule | null>(null);
  const objectTypeNameRequests = useRef(new Set<string>());

  const refresh = useCallback(() => setRefreshVersion((current) => current + 1), []);

  useEffect(() => {
    let cancelled = false;
    setRulesLoading(true);
    void listKnowledgeNetworkRules(
      networkId,
      {
        keyword: debouncedKeyword,
        page,
        pageSize,
      },
      { skipErrorToast: true },
    )
      .then((result) => {
        if (cancelled) return;
        setRules(result.entries);
        setRulesTotal(result.totalCount);
      })
      .catch((error) => {
        if (cancelled) return;
        setRules([]);
        setRulesTotal(0);
        void message.error(extractRequestErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setRulesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedKeyword, message, networkId, page, pageSize, refreshVersion]);

  useEffect(() => {
    const missing = [...new Set(rules.flatMap((rule) => ruleInvolvedObjectTypeIds(rule)))].filter(
      (id) => id && !objectTypeNames[id] && !objectTypeNameRequests.current.has(id),
    );
    if (missing.length === 0) {
      return;
    }
    let cancelled = false;
    for (const id of missing) {
      objectTypeNameRequests.current.add(id);
      void getKnowledgeNetworkObjectType(networkId, id)
        .then((item) => {
          if (!cancelled && item) {
            setObjectTypeNames((current) => ({ ...current, [id]: item.name }));
          }
        })
        .catch(() => undefined)
        .finally(() => objectTypeNameRequests.current.delete(id));
    }
    return () => {
      cancelled = true;
    };
  }, [networkId, objectTypeNames, rules]);

  const confirmDelete = useCallback(
    (rule: KnowledgeNetworkRule) => {
      modal.confirm({
        content: t("knowledgeNetwork.ruleDeleteConfirmDescription", { name: rule.name }),
        okButtonProps: { danger: true },
        onOk: async () => {
          await deleteKnowledgeNetworkRules(networkId, [rule.id]);
          void message.success(t("common.success"));
          refresh();
          onRulesChanged?.();
        },
        title: t("knowledgeNetwork.ruleDeleteConfirmTitle"),
      });
    },
    [message, modal, networkId, onRulesChanged, refresh, t],
  );

  const ruleColumns: TableProps<KnowledgeNetworkRule>["columns"] = useMemo(
    () => [
      {
        dataIndex: "name",
        key: "name",
        title: t("knowledgeNetwork.ruleNameLabel"),
        width: 260,
        render: (value: string, record) => (
          <span className={styles.nameCell} title={value || record.id}>
            {value || record.id}
          </span>
        ),
      },
      {
        key: "actionKinds",
        title: t("knowledgeNetwork.ruleActionKindColumnLabel"),
        width: 200,
        render: (_value, record) => {
          const actions = new Map((record.branches ?? []).flatMap(({ action }) => {
            if (!action) return [];
            const id = action.kind === "execute_operation" ? action.actionTypeId : undefined;
            const label = id?.startsWith("builtin:")
              ? fixedActionLabel(id, t, objectTypeNames[id.split(":")[2]])
              : t(RULE_ACTION_KIND_LABEL_KEYS[action.kind]);
            return [[label, action.kind] as const];
          }));
          if (!actions.size) return "--";
          return (
            <Space size={[0, 4]} wrap>
              {Array.from(actions, ([label, kind]) => (
                <Tag color={RULE_ACTION_KIND_TAG_COLORS[kind]} key={label}>
                  {label}
                </Tag>
              ))}
            </Space>
          );
        },
      },
      {
        dataIndex: "comment",
        key: "comment",
        title: t("knowledgeNetwork.ruleDescriptionLabel"),
        render: (value: string) => {
          const comment = value?.trim();
          if (!comment) {
            return "--";
          }
          return (
            <span className={styles.commentCell} title={comment}>
              {comment}
            </span>
          );
        },
      },
      {
        key: "objectTypes",
        title: t("knowledgeNetwork.ruleInvolvedObjectTypes"),
        width: 220,
        render: (_value, record) => {
          const objectTypeIds = ruleInvolvedObjectTypeIds(record);
          if (objectTypeIds.length === 0) {
            return "--";
          }
          return (
            <Space size={[0, 4]} wrap>
              {objectTypeIds.map((objectTypeId) => (
                <Tag color={objectTypeTagColor(objectTypeId)} key={objectTypeId}>
                  {objectTypeNames[objectTypeId] ?? objectTypeId}
                </Tag>
              ))}
            </Space>
          );
        },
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
        // Left-aligned and sized to the buttons: the description column absorbs the remaining
        // width, so the actions never leave a gap on either side of the cell.
        width: ruleActionsColumnWidth([
          t("knowledgeNetwork.ruleDetailAction"),
          t("knowledgeNetwork.ruleEditAction"),
          t("knowledgeNetwork.ruleRunTrialAction"),
          t("knowledgeNetwork.ruleRunExecuteAction"),
          t("knowledgeNetwork.ruleDeleteAction"),
        ]),
        fixed: "right",
        render: (_value, record) => (
          <Space size={4}>
            <Button onClick={() => setDetailRule(record)} size="small" type="link">
              {t("knowledgeNetwork.ruleDetailAction")}
            </Button>
            <Button
              onClick={() => {
                setEditingRule(record);
                setFormOpen(true);
              }}
              size="small"
              type="link"
            >
              {t("knowledgeNetwork.ruleEditAction")}
            </Button>
            <Tooltip
              title={
                record.status === "enabled" ? undefined : t("knowledgeNetwork.ruleRunNotEnabled")
              }
            >
              <Button
                disabled={record.status !== "enabled"}
                onClick={() => setRunTarget({ mode: "trial", rule: record })}
                size="small"
                type="link"
              >
                {t("knowledgeNetwork.ruleRunTrialAction")}
              </Button>
            </Tooltip>
            <Tooltip
              title={
                record.status === "enabled" ? undefined : t("knowledgeNetwork.ruleRunNotEnabled")
              }
            >
              <Button
                danger
                disabled={record.status !== "enabled"}
                onClick={() => setRunTarget({ mode: "execute", rule: record })}
                size="small"
                type="link"
              >
                {t("knowledgeNetwork.ruleRunExecuteAction")}
              </Button>
            </Tooltip>
            <Button danger onClick={() => confirmDelete(record)} size="small" type="link">
              {t("knowledgeNetwork.ruleDeleteAction")}
            </Button>
          </Space>
        ),
      },
    ],
    [confirmDelete, objectTypeNames, t],
  );

  return (
    <section className={`${listStyles.page} ${listStyles.objectTypePage}`}>
      <div className={styles.header}>
        <h2 className={`${listStyles.title} ${styles.titleRow}`}>
          {t("knowledgeNetwork.workspaceRules")}
        </h2>
      </div>

      <div className={listStyles.toolbar}>
        <div className={listStyles.toolbarLeft}>
          <AppButton
            className={listStyles.toolbarButton}
            icon={<PlusOutlined />}
            onClick={() => {
              setEditingRule(null);
              setFormOpen(true);
            }}
            type="primary"
          >
            {t("knowledgeNetwork.ruleCreateAction")}
          </AppButton>
        </div>
        <div className={listStyles.toolbarRight}>
          <Input
            allowClear
            className={listStyles.searchInput}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPage(1);
            }}
            placeholder={t("knowledgeNetwork.ruleSearchPlaceholder")}
            prefix={<SearchOutlined className={listStyles.searchIcon} />}
            value={keyword}
          />
          <AppButton
            className={listStyles.iconButton}
            icon={<ReloadOutlined />}
            onClick={refresh}
            title={t("common.refresh")}
          />
        </div>
      </div>

      <div className={listStyles.tableCard}>
        <Table<KnowledgeNetworkRule>
          columns={ruleColumns}
          dataSource={rules}
          loading={rulesLoading}
          locale={{ emptyText: <Empty description={t("knowledgeNetwork.ruleListEmpty")} /> }}
          pagination={false}
          rowKey="id"
          scroll={{ x: 1470 }}
          size="middle"
        />
        {rulesTotal > 0 ? (
          <TablePaginationBar
            current={page}
            onChange={(nextPage, nextPageSize) => {
              setPage(nextPage);
              setPageSize(nextPageSize);
            }}
            pageSize={pageSize}
            showSizeChanger
            showTotal={(total) => t("common.total", { total })}
            total={rulesTotal}
          />
        ) : null}
      </div>

      <RuleDetailModal
        networkId={networkId}
        onClose={() => setDetailRule(null)}
        open={Boolean(detailRule)}
        rule={detailRule}
      />

      {runTarget ? (
        <RuleRunModal
          mode={runTarget.mode}
          networkId={networkId}
          onClose={() => setRunTarget(undefined)}
          open
          rule={runTarget.rule}
        />
      ) : null}

      <RuleFormDrawer
        networkId={networkId}
        networkName={networkName}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          refresh();
          onRulesChanged?.();
        }}
        open={formOpen}
        rule={editingRule}
      />
    </section>
  );
}
