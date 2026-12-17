/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  AppstoreOutlined,
  CloseOutlined,
  DatabaseOutlined,
  DownOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Checkbox,
  Dropdown,
  Empty,
  Input,
  Modal,
  Pagination,
  Splitter,
  Table,
} from "antd";
import type { DataNode } from "antd/es/tree";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { BusinessTree } from "@/framework/ui/common/BusinessTreePanel";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  getObjectTypeResourcePreview,
  listObjectTypeResourceGroups,
  queryObjectTypeResources,
} from "@/modules/knowledge-network/services/knowledge-network.service";
import type {
  ObjectTypeDataSource,
  ObjectTypeResourceGroup,
  ObjectTypeResourcePreview,
} from "@/modules/knowledge-network/types/knowledge-network";

import styles from "./ObjectTypeResourceSelectModal.module.css";

const RESOURCE_SEARCH_DEBOUNCE_MS = 300;

type ObjectTypeResourceSelectModalProps = {
  groupBySchema?: boolean;
  networkId: string;
  onCancel: () => void;
  onOk: (resource: ObjectTypeDataSource) => void;
  open: boolean;
  physicalOnly?: boolean;
  selectedId?: string;
};

function getGroupIcon(group: ObjectTypeResourceGroup) {
  if (group.schema) return <DatabaseOutlined className={styles.groupIcon} />;
  if (group.type === "other") {
    return <AppstoreOutlined className={styles.groupIconLogical} />;
  }

  if (group.type === "mysql" || group.type === "mariadb") {
    return <span className={`${styles.groupBadge} ${styles.groupBadgeMysql}`}>My</span>;
  }

  if (group.type === "postgresql" || group.type === "postgres") {
    return <span className={`${styles.groupBadge} ${styles.groupBadgeMysql}`}>PG</span>;
  }

  if (group.type === "opensearch" || group.type === "index_base") {
    return <DatabaseOutlined className={styles.groupIcon} />;
  }

  return <span className={`${styles.groupBadge} ${styles.groupBadgeDefault}`}>DB</span>;
}

export function ObjectTypeResourceSelectModal({
  groupBySchema = false,
  networkId,
  onCancel,
  onOk,
  open,
  physicalOnly = false,
  selectedId,
}: ObjectTypeResourceSelectModalProps) {
  const { t } = useTranslation();
  const [catalogGroups, setCatalogGroups] = useState<ObjectTypeResourceGroup[]>([]);
  const groups = useMemo(() => {
    if (!groupBySchema) return catalogGroups;
    return catalogGroups.flatMap((group): ObjectTypeResourceGroup[] => {
      if (!group.schemas?.length) return [group];
      return [
        { ...group, selectable: false },
        ...group.schemas.map((schema) => ({
          id: JSON.stringify([group.id, schema]),
          parentId: group.id,
          type: group.type,
          name: schema,
          schema,
        })),
      ];
    });
  }, [catalogGroups, groupBySchema]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const selectedGroup = useMemo(() => {
    const choices = groups.filter((group) => group.selectable !== false);
    return groupBySchema && choices.length === 1
      ? choices[0]
      : choices.find((group) => group.id === selectedGroupId);
  }, [groups, groupBySchema, selectedGroupId]);
  const needsSelection = groupBySchema && !selectedGroup;
  const [searchValue, setSearchValue] = useState("");
  const [debouncedSearchValue, setDebouncedSearchValue] = useState("");
  const [checkedItem, setCheckedItem] = useState<ObjectTypeDataSource | null>(null);
  const [previewId, setPreviewId] = useState("");
  const [preview, setPreview] = useState<ObjectTypeResourcePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [listItems, setListItems] = useState<ObjectTypeDataSource[]>([]);
  const [listTotal, setListTotal] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10 });
  const [groupError, setGroupError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const renderGroupTitle = useCallback(
    (group: ObjectTypeResourceGroup) => {
      const displayName =
        !physicalOnly && group.id === "source-type:other"
          ? t("knowledgeNetwork.objectTypeLogicalDataCatalog")
          : group.name;

      return (
        <span className={styles.groupNodeTitle}>
          <span className={styles.groupNodeIcon}>{getGroupIcon(group)}</span>
          <span className={styles.groupNodeText} title={displayName}>
            {displayName}
          </span>
        </span>
      );
    },
    [physicalOnly, t],
  );

  const treeData = useMemo<DataNode[]>(() => {
    const nodeMap = new Map<string, DataNode>();
    const roots: DataNode[] = [];

    groups.forEach((group) => {
      nodeMap.set(group.id, {
        children: [],
        key: group.id,
        selectable: group.selectable !== false,
        title: renderGroupTitle(group),
      });
    });

    groups.forEach((group) => {
      const node = nodeMap.get(group.id);
      if (!node) {
        return;
      }

      if (group.parentId) {
        const parent = nodeMap.get(group.parentId);
        if (parent) {
          const nextChildren = parent.children ?? [];
          nextChildren.push(node);
          parent.children = nextChildren;
          return;
        }
      }

      roots.push(node);
    });

    return roots;
  }, [groups, renderGroupTitle]);

  const dropdownItems = useMemo(() => {
    if (!checkedItem) {
      return [];
    }

    return [
      {
        key: "header",
        label: (
          <div className={styles.checkedBoxTitle} onClick={(event) => event.stopPropagation()}>
            <span>{t("knowledgeNetwork.objectTypeResourceCheckedCount", { count: 1 })}</span>
            <button
              className={styles.checkedBoxClear}
              onClick={() => setCheckedItem(null)}
              type="button"
            >
              {t("knowledgeNetwork.objectTypeResourceClearAll")}
            </button>
          </div>
        ),
      },
      {
        key: checkedItem.id,
        label: (
          <div className={styles.checkedBoxItem} onClick={(event) => event.stopPropagation()}>
            <span className={styles.checkedBoxText} title={checkedItem.name}>
              {checkedItem.name}
            </span>
            <CloseOutlined onClick={() => setCheckedItem(null)} />
          </div>
        ),
      },
    ];
  }, [checkedItem, t]);

  const physicalCatalogIds = useMemo(
    () =>
      physicalOnly
        ? catalogGroups.filter((group) => group.selectable !== false).map((group) => group.id)
        : undefined,
    [catalogGroups, physicalOnly],
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    let active = true;
    setGroupError(null);
    void listObjectTypeResourceGroups(networkId, physicalOnly)
      .then((nextGroups) => {
        if (active) setCatalogGroups(nextGroups);
      })
      .catch((error) => {
        if (active) setGroupError(extractRequestErrorMessage(error));
      });
    return () => {
      active = false;
      setCatalogGroups([]);
    };
  }, [networkId, open, physicalOnly]);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (selectedId) {
      setPreviewId(selectedId);
    }
  }, [open, selectedId]);

  useEffect(() => {
    if (open) {
      return;
    }

    setCheckedItem(null);
    setPreviewId("");
    setPreview(null);
    setPreviewError(null);
    setSearchValue("");
    setDebouncedSearchValue("");
    setSelectedGroupId("");
    setListItems([]);
    setListTotal(0);
    setPagination({ page: 1, pageSize: 10 });
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const timer = window.setTimeout(() => {
      setDebouncedSearchValue(searchValue.trim());
      setPagination((current) => (current.page === 1 ? current : { ...current, page: 1 }));
    }, RESOURCE_SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [open, searchValue]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const controller = new AbortController();
    setListError(null);
    const loadList = async () => {
      if (needsSelection || (physicalCatalogIds && !physicalCatalogIds.length)) {
        setListItems([]);
        setListTotal(0);
        return;
      }
      const result = await queryObjectTypeResources(networkId, {
        dataSourceId: selectedGroup?.schema ? selectedGroup.parentId : selectedGroup?.id,
        schema: selectedGroup?.schema,
        dataSourceIds: physicalCatalogIds,
        name: debouncedSearchValue,
        page: pagination.page,
        pageSize: pagination.pageSize,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }

      setListItems(result.items);
      setListTotal(result.total);
    };

    void loadList().catch((error) => {
      if (controller.signal.aborted) return;
      setListItems([]);
      setListTotal(0);
      setListError(extractRequestErrorMessage(error));
    });

    return () => {
      controller.abort();
    };
  }, [
    debouncedSearchValue,
    networkId,
    open,
    pagination.page,
    pagination.pageSize,
    physicalCatalogIds,
    needsSelection,
    selectedGroup,
  ]);

  useEffect(() => {
    let active = true;
    setPreview(null);
    setPreviewError(null);
    setPreviewLoading(Boolean(open && previewId));
    if (!open || !previewId) return;
    void getObjectTypeResourcePreview(networkId, previewId)
      .then((value) => {
        if (active) setPreview(value);
      })
      .catch((error) => {
        if (active) setPreviewError(extractRequestErrorMessage(error));
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [networkId, open, previewId]);

  const handleToggleItem = (item: ObjectTypeDataSource) => {
    if (checkedItem?.id === item.id) {
      setCheckedItem(null);
      return;
    }

    setCheckedItem(item);
    setPreviewId(item.id);
  };

  const footer = (
    <div className={styles.footerBox}>
      {!checkedItem ? (
        <div className={styles.footerText}>
          {t("knowledgeNetwork.objectTypeResourceCheckedCount", { count: 0 })}
        </div>
      ) : (
        <Dropdown menu={{ items: dropdownItems }} trigger={["click"]}>
          <div className={styles.footerTextActive}>
            {t("knowledgeNetwork.objectTypeResourceCheckedCount", { count: 1 })}
            <DownOutlined />
          </div>
        </Dropdown>
      )}
      <div className={styles.footerActions}>
        <Button
          disabled={!checkedItem}
          onClick={() => {
            if (checkedItem) {
              onOk(checkedItem);
            }
          }}
          type="primary"
        >
          {t("common.ok")}
        </Button>
        <Button onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </div>
  );

  return (
    <Modal
      className={styles.modal}
      footer={footer}
      maskClosable={false}
      onCancel={onCancel}
      open={open}
      title={
        <div className={styles.titleBox}>
          <span className={styles.titleText}>{t("knowledgeNetwork.objectTypeSelectResource")}</span>
        </div>
      }
      width={1080}
    >
      <Splitter className={styles.splitter}>
        <Splitter.Panel className={styles.panelBox} defaultSize={210} max={280} min={150}>
          <div className={styles.groupBox}>
            {!groupBySchema && (
              <div
                className={`${styles.allItem} ${selectedGroupId ? "" : styles.allItemActive}`}
                onClick={() => {
                  setSelectedGroupId("");
                  setPagination((current) => ({ ...current, page: 1 }));
                }}
              >
                {t("knowledgeNetwork.objectTypeResourceAll")}
              </div>
            )}
            {groupError ? <Alert message={groupError} showIcon type="error" /> : null}
            {treeData.length > 0 && (
              <BusinessTree
                blockNode
                className={styles.groupTree}
                defaultExpandAll
                onSelect={(keys, info) => {
                  if (info.node.selectable === false) {
                    return;
                  }

                  const nextGroupId = String(keys[0] ?? "");
                  if (
                    !nextGroupId ||
                    nextGroupId === selectedGroup?.id ||
                    nextGroupId.startsWith("source-type:")
                  ) {
                    return;
                  }

                  setSelectedGroupId(nextGroupId);
                  if (groupBySchema) setCheckedItem(null);
                  setListItems([]);
                  setListTotal(0);
                  setPreviewId("");
                  setPreview(null);
                  setPreviewError(null);
                  setPagination((current) => ({ ...current, page: 1 }));
                }}
                selectedKeys={selectedGroup ? [selectedGroup.id] : []}
                switcherIcon={<DownOutlined style={{ fontSize: 12 }} />}
                treeData={treeData}
              />
            )}
          </div>
        </Splitter.Panel>

        <Splitter.Panel className={styles.panelBox} defaultSize={252} min={150}>
          <div className={styles.listBox}>
            <div className={styles.searchInput}>
              <Input
                allowClear
                disabled={needsSelection}
                onChange={(event) => {
                  setSearchValue(event.target.value);
                  setPagination((current) => ({ ...current, page: 1 }));
                }}
                placeholder={t("common.search")}
                prefix={
                  <SearchOutlined style={{ color: "var(--color-text-disabled)", fontSize: 16 }} />
                }
                value={searchValue}
              />
            </div>
            <div className={styles.listContainer}>
              {needsSelection && groups.length > 0 ? (
                <div className={styles.previewEmpty}>
                  <Empty description={t("knowledgeNetwork.objectTypeChooseResourceDatabase")} />
                </div>
              ) : listError ? (
                <Alert message={listError} showIcon type="error" />
              ) : listItems.length > 0 ? (
                listItems.map((item) => {
                  const isChecked = checkedItem?.id === item.id;
                  const isDisabled = selectedId === item.id;
                  return (
                    <div
                      className={`${styles.listItem} ${previewId === item.id ? styles.listItemActive : ""}`}
                      key={item.id}
                    >
                      {isDisabled ? (
                        <Checkbox checked disabled />
                      ) : (
                        <Checkbox checked={isChecked} onChange={() => handleToggleItem(item)} />
                      )}
                      <div
                        className={styles.listItemContent}
                        onClick={() => {
                          setPreviewId(item.id);
                        }}
                      >
                        <span className={styles.listItemIconBox}>
                          <span className={styles.listItemIconGrid}>
                            <span />
                            <span />
                            <span />
                            <span />
                            <span />
                            <span />
                          </span>
                        </span>
                        <div className={styles.listItemTitle}>{item.name}</div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className={styles.previewEmpty}>
                  <Empty description={t("knowledgeNetwork.objectTypeEmptyNoSearchResult")} />
                </div>
              )}
            </div>
            <div className={styles.paginationBox}>
              <Pagination
                current={pagination.page}
                onChange={(page, pageSize) => {
                  setPagination({ page, pageSize });
                }}
                pageSize={pagination.pageSize}
                showSizeChanger={false}
                simple
                total={listTotal}
              />
            </div>
          </div>
        </Splitter.Panel>

        <Splitter.Panel className={styles.panelBox}>
          {previewError ? (
            <Alert message={previewError} showIcon type="error" />
          ) : preview?.queryDenied ? (
            <Alert
              description={t("knowledgeNetwork.objectTypeProxyReadForbiddenDescription")}
              message={t("knowledgeNetwork.objectTypeProxyReadForbidden")}
              showIcon
              type="warning"
            />
          ) : preview ? (
            <div className={styles.previewContainer}>
              <div className={styles.previewTitle}>
                <span>{preview.name}</span>
                <span className={styles.previewTip}>
                  {t("knowledgeNetwork.objectTypeResourcePreviewTip")}
                </span>
              </div>
              <Table
                columns={preview.columns.map((column) => ({
                  ...column,
                  ellipsis: true,
                  width: 120,
                }))}
                dataSource={preview.rows.map((row, index) => ({
                  ...row,
                  key: String(index),
                }))}
                loading={previewLoading}
                pagination={false}
                scroll={{ x: 720, y: 380 }}
                size="small"
              />
            </div>
          ) : (
            <div className={styles.previewEmpty}>
              {t("knowledgeNetwork.objectTypeResourcePreviewEmpty")}
            </div>
          )}
        </Splitter.Panel>
      </Splitter>
    </Modal>
  );
}
