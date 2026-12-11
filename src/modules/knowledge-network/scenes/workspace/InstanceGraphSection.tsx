/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  AimOutlined,
  CloseOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  NodeIndexOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Checkbox,
  Dropdown,
  Empty,
  Input,
  Modal,
  Popover,
  Radio,
  Select,
  Spin,
  Tag,
} from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { AppButton } from "@/framework/ui/common/AppButton";

import { InstanceGraphCanvas } from "@/modules/knowledge-network/components/copilot/InstanceGraphCanvas";
import { InstanceGraphEdgePanel } from "@/modules/knowledge-network/components/copilot/InstanceGraphEdgePanel";
import {
  expandInstanceNeighbors,
  filterInstanceNodes,
  loadInstanceGraph,
  type InstanceGraphData,
  type InstanceGraphEdge,
  type InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";
import {
  deleteInstanceRelation,
  updateInstanceRelationProperties,
} from "@/modules/knowledge-network/services/instance-relations.service";
import {
  formatRelationProperties,
  parseRelationProperties,
} from "@/modules/knowledge-network/services/instance-relation-properties";
import {
  advanceTimeline,
  filterEdgesByTimeline,
  timelineBounds,
  timelineSnapshots,
} from "@/modules/knowledge-network/services/instance-graph.timeline";
import { paletteFor } from "@/modules/knowledge-network/components/copilot/ontology-graph.palette";

import styles from "./InstanceGraphSection.module.css";
import { InstanceEditorModal } from "./InstanceEditorModal";
import {
  clearLayoutStore,
  DEFAULT_VIEW,
  loadLayoutStore,
  saveLayoutStore,
  type InstanceGraphLayoutStore,
} from "./instance-graph.layout-storage";

const GRAPH_WIDTH = 1040;
const GRAPH_HEIGHT = 640;

function timelineDateValue(value: number | null): string {
  return value === null ? "" : new Date(value).toISOString().slice(0, 10);
}

function timelineDateTimestamp(value: string): number | null {
  const timestamp = new Date(`${value}T00:00:00.000Z`).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

type Props = {
  networkId: string;
  networkName: string;
};

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: InstanceGraphData };

type ExtraGraph = {
  edges: InstanceGraphEdge[];
  nodes: InstanceGraphNode[];
};

const EMPTY_EXTRA: ExtraGraph = { edges: [], nodes: [] };

function mergeGraph(data: InstanceGraphData, extra: ExtraGraph): InstanceGraphData {
  const seenNodes = new Set(data.nodes.map((node) => node.id));
  const seenEdges = new Set(data.edges.map((edge) => edge.id));
  const nodes = [...data.nodes, ...extra.nodes.filter((node) => !seenNodes.has(node.id))];
  const edges = [...data.edges, ...extra.edges.filter((edge) => !seenEdges.has(edge.id))];
  return {
    ...data,
    nodes,
    edges,
    stats: { ...data.stats, edges: edges.length, instances: nodes.length },
  };
}

function isHiddenColumn(key: string): boolean {
  return key.startsWith("_");
}

/**
 * Read-only instance graph: joins bound object-type instances through relation
 * property mappings on the client. M2 adds "expand neighbors" (on-demand
 * server query by mapped value), a node detail panel and a local-only view.
 */
export function InstanceGraphSection({ networkId }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [extra, setExtra] = useState<ExtraGraph>(EMPTY_EXTRA);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [focusOnly, setFocusOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [timeEnabled, setTimeEnabled] = useState(false);
  const [timeAt, setTimeAt] = useState<number | null>(null);
  const [timeMode, setTimeMode] = useState<"point" | "range">("point");
  const [timeFrom, setTimeFrom] = useState<number | null>(null);
  const [timeTo, setTimeTo] = useState<number | null>(null);
  const [timePlaying, setTimePlaying] = useState(false);
  const [typeFilters, setTypeFilters] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"net" | "tree">("net");
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [expanding, setExpanding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const graphWrapRef = useRef<HTMLDivElement | null>(null);
  const [graphSize, setGraphSize] = useState({ width: GRAPH_WIDTH, height: GRAPH_HEIGHT });
  const [layoutStore, setLayoutStore] = useState<InstanceGraphLayoutStore>(() =>
    loadLayoutStore(networkId),
  );
  const [resetToken, setResetToken] = useState(0);
  const [editor, setEditor] = useState<
    | { mode: "create"; objectTypeId: string; objectTypeName: string }
    | { mode: "edit"; node: InstanceGraphNode }
    | null
  >(null);
  const [relationEdit, setRelationEdit] = useState<{
    relationTypeId: string;
    node: InstanceGraphNode;
  } | null>(null);
  const layoutRef = useRef(layoutStore);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const next = loadLayoutStore(networkId);
    layoutRef.current = next;
    setLayoutStore(next);
  }, [networkId]);

  const persistLayout = useCallback(
    (patch: Partial<InstanceGraphLayoutStore>) => {
      const next = { ...layoutRef.current, ...patch };
      layoutRef.current = next;
      setLayoutStore(next);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveLayoutStore(networkId, next);
      }, 200);
    },
    [networkId],
  );

  const handleOffsetsChange = useCallback(
    (offsets: Record<string, { x: number; y: number }>) => {
      persistLayout({ offsets });
    },
    [persistLayout],
  );

  const handleViewChange = useCallback(
    (view: { zoom: number; pan: { x: number; y: number } }) => {
      persistLayout({ view });
    },
    [persistLayout],
  );

  const resetLayout = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    const next: InstanceGraphLayoutStore = { offsets: {}, view: DEFAULT_VIEW };
    layoutRef.current = next;
    setLayoutStore(next);
    clearLayoutStore(networkId);
    setResetToken((current) => current + 1);
  }, [networkId]);

  useEffect(() => {
    const element = graphWrapRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width < 320 || rect.height < 240) return;
      setGraphSize({
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [state.status]);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    setExtra(EMPTY_EXTRA);
    setSelectedId(null);
    setFocusOnly(false);
    setQuery("");
    setTypeFilters([]);
    setTimeEnabled(false);
    setTimeAt(null);
    setTimeMode("point");
    setTimeFrom(null);
    setTimeTo(null);
    setTimePlaying(false);
    setNotice(null);
    try {
      const data = await loadInstanceGraph(networkId);
      setState({ status: "ready", data });
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, [networkId]);

  useEffect(() => {
    void load();
  }, [load]);

  const data = state.status === "ready" ? state.data : null;

  const merged = useMemo(() => (data ? mergeGraph(data, extra) : null), [data, extra]);

  const hierarchy = useMemo(() => {
    if (!merged) {
      return null;
    }
    const edges = merged.edges.filter((edge) => /下辖|隶属|上级|归属|包含|辖/.test(edge.name));
    if (edges.length === 0) {
      return null;
    }
    const children = new Map<
      string,
      Array<{ edge: (typeof merged.edges)[number]; node: (typeof merged.nodes)[number] }>
    >();
    const parented = new Set<string>();
    const byId = new Map(merged.nodes.map((node) => [node.id, node]));
    edges.forEach((edge) => {
      // 本体系里「下辖 / 隶属」统一按 child -> parent 存（source 是下级）。
      const parentId = edge.target;
      const childId = edge.source;
      const child = byId.get(childId);
      if (!child || parentId === childId || !byId.has(parentId)) {
        return;
      }
      parented.add(childId);
      children.set(parentId, [...(children.get(parentId) ?? []), { edge, node: child }]);
    });
    const roots = merged.nodes.filter(
      (node) => !parented.has(node.id) && (children.get(node.id)?.length ?? 0) > 0,
    );
    return { children, roots };
  }, [merged]);

  const selected = useMemo(
    () => (selectedId ? (merged?.nodes.find((node) => node.id === selectedId) ?? null) : null),
    [merged, selectedId],
  );
  const selectedEdge = useMemo(
    () =>
      selectedEdgeId ? (merged?.edges.find((edge) => edge.id === selectedEdgeId) ?? null) : null,
    [merged, selectedEdgeId],
  );

  const neighborIds = useMemo(() => {
    if (!merged || !selectedId) {
      return new Set<string>();
    }
    const ids = new Set<string>([selectedId]);
    merged.edges.forEach((edge) => {
      if (edge.source === selectedId) {
        ids.add(edge.target);
      } else if (edge.target === selectedId) {
        ids.add(edge.source);
      }
    });
    return ids;
  }, [merged, selectedId]);

  const filteredNodes = useMemo(
    () => filterInstanceNodes(merged?.nodes ?? [], { objectTypeIds: typeFilters, query }),
    [merged, query, typeFilters],
  );

  const timelineEdges = useMemo(() => merged?.edges ?? [], [merged?.edges]);
  const timeBounds = useMemo(() => timelineBounds(timelineEdges), [timelineEdges]);
  const timeSnapshots = useMemo(
    () => timelineSnapshots(timelineEdges, timeBounds),
    [timelineEdges, timeBounds],
  );

  const timeEdges = useMemo(() => {
    if (!timeEnabled) return filterEdgesByTimeline(timelineEdges, { enabled: false });
    return timeMode === "range"
      ? filterEdgesByTimeline(timelineEdges, {
          enabled: true,
          mode: "range",
          from: timeFrom ?? timeBounds.min,
          to: timeTo ?? timeBounds.max,
        })
      : filterEdgesByTimeline(timelineEdges, {
          enabled: true,
          mode: "point",
          at: timeAt ?? timeBounds.max,
        });
  }, [timeAt, timeBounds, timeEnabled, timeFrom, timeMode, timeTo, timelineEdges]);

  useEffect(() => {
    if (!timeEnabled) {
      setTimePlaying(false);
      return;
    }
    setTimeAt((current) => current ?? timeBounds.max);
    setTimeFrom((current) => current ?? timeBounds.min);
    setTimeTo((current) => current ?? timeBounds.max);
  }, [timeBounds, timeEnabled]);

  useEffect(() => {
    if (!selectedEdgeId) return;
    if (!timeEdges.some((edge) => edge.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
  }, [selectedEdgeId, timeEdges]);

  useEffect(() => {
    if (!timeEnabled || !timePlaying) return undefined;
    const timer = window.setInterval(() => {
      if (timeMode === "range") {
        const from = timeFrom ?? timeBounds.min;
        const to = timeTo ?? timeBounds.max;
        const span = Math.max(0, to - from);
        const nextFrom = advanceTimeline(
          from,
          timeBounds.min,
          Math.max(timeBounds.min, timeBounds.max - span),
        );
        setTimeFrom(nextFrom);
        setTimeTo(nextFrom + span);
        if (nextFrom >= timeBounds.max - span) setTimePlaying(false);
      } else {
        const next = advanceTimeline(timeAt ?? timeBounds.max, timeBounds.min, timeBounds.max);
        setTimeAt(next);
        if (next >= timeBounds.max) setTimePlaying(false);
      }
    }, 700);
    return () => window.clearInterval(timer);
  }, [timeAt, timeBounds, timeEnabled, timeFrom, timeMode, timePlaying, timeTo]);

  const visibleCanvasGraph = useMemo(() => {
    if (!merged) {
      return { edges: [], nodes: [] };
    }
    const visibleNodeIds = new Set(filteredNodes.map((node) => node.id));
    if (focusOnly && selectedId) {
      visibleNodeIds.forEach((id) => {
        if (!neighborIds.has(id)) {
          visibleNodeIds.delete(id);
        }
      });
    }
    return {
      nodes: merged.nodes.filter((node) => visibleNodeIds.has(node.id)),
      edges: timeEdges.filter(
        (edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
      ),
    };
  }, [filteredNodes, focusOnly, merged, neighborIds, selectedId, timeEdges]);

  const expand = useCallback(
    async (depth: 1 | 2 = 1) => {
      if (!data || !merged || !selected || expanding) {
        return;
      }
      setExpanding(true);
      setNotice(null);
      try {
        const result = await expandInstanceNeighbors(
          networkId,
          selected,
          data.relations.map((relation) => ({
            id: relation.id,
            name: relation.name,
            sourceObjectTypeId: relation.sourceObjectTypeId,
            targetObjectTypeId: relation.targetObjectTypeId,
            sourceObjectTypeName: relation.sourceObjectTypeName,
            targetObjectTypeName: relation.targetObjectTypeName,
          })),
          merged.nodes.map((node) => node.id),
          merged.edges.map((edge) => edge.id),
          { depth },
        );
        if (result.nodes.length > 0 || result.edges.length > 0) {
          setExtra((prev) => ({
            edges: [...prev.edges, ...result.edges],
            nodes: [...prev.nodes, ...result.nodes],
          }));
          setNotice(
            result.truncated
              ? t("knowledgeNetwork.instanceGraphExpandTruncated", {
                  count: result.nodes.length,
                })
              : t("knowledgeNetwork.instanceGraphExpanded", { count: result.nodes.length }),
          );
        } else {
          const existing = result.perRelation.reduce((total, item) => total + item.matched, 0);
          setNotice(
            existing > 0
              ? t("knowledgeNetwork.instanceGraphNeighborsExist", { count: existing })
              : t("knowledgeNetwork.instanceGraphExpandEmpty"),
          );
        }
      } catch (error) {
        setNotice(error instanceof Error ? error.message : String(error));
      } finally {
        setExpanding(false);
      }
    },
    [data, expanding, merged, networkId, selected, t],
  );

  const selectedEdgeList = useMemo(() => {
    if (!merged || !selectedId) {
      return [];
    }
    return merged.edges
      .filter((edge) => edge.source === selectedId || edge.target === selectedId)
      .slice(0, 30)
      .map((edge) => {
        const outgoing = edge.source === selectedId;
        const otherId = outgoing ? edge.target : edge.source;
        const other = merged.nodes.find((node) => node.id === otherId);
        return {
          id: edge.id,
          name: edge.name,
          direction: outgoing ? "out" : "in",
          otherLabel: other?.label ?? otherId,
          otherType: other?.objectTypeName ?? "",
          manual: edge.manual,
          properties: edge.properties,
        };
      });
  }, [merged, selectedId]);

  const selectedProperties = useMemo(() => {
    if (!selected) {
      return [];
    }
    return Object.entries(selected.row)
      .filter(([key]) => !isHiddenColumn(key))
      .slice(0, 14);
  }, [selected]);

  const stats = merged?.stats;

  const handleDeleteManualEdge = async (edgeId: string) => {
    const id = edgeId.startsWith("manual:") ? edgeId.slice("manual:".length) : edgeId;
    try {
      await deleteInstanceRelation(networkId, id);
      setSelectedEdgeId(null);
      setNotice(t("knowledgeNetwork.instanceRelationDeleted"));
      await load();
    } catch (error) {
      setNotice(
        t("knowledgeNetwork.instanceRelationDeleteFailed", {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  };

  const [edgePropsEditor, setEdgePropsEditor] = useState<{ draft: string; id: string } | null>(
    null,
  );

  const handleSaveEdgeProps = async () => {
    if (!edgePropsEditor) {
      return;
    }
    try {
      const properties = parseRelationProperties(edgePropsEditor.draft);
      await updateInstanceRelationProperties(networkId, edgePropsEditor.id, properties);
      setNotice(t("knowledgeNetwork.instanceRelationPropsSaved"));
      setEdgePropsEditor(null);
      await load();
    } catch (error) {
      setNotice(
        t("knowledgeNetwork.instanceRelationPropsFailed", {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  };

  const loadedRelations = merged?.relations.filter((item) => item.loaded) ?? [];
  const emptyRelations = loadedRelations.filter((item) => item.edges === 0);
  const linkableRelations = selected
    ? loadedRelations.filter(
        (item) =>
          item.sourceObjectTypeId === selected.objectTypeId ||
          item.targetObjectTypeId === selected.objectTypeId,
      )
    : [];

  const renderTreeRow = (nodeId: string, depth: number, seen: Set<string>): ReactNode => {
    if (seen.has(nodeId)) {
      return null;
    }
    seen.add(nodeId);
    const node = merged?.nodes.find((item) => item.id === nodeId);
    if (!node) {
      return null;
    }
    const kids = hierarchy?.children.get(nodeId) ?? [];
    const open = !collapsedIds.has(nodeId);
    return (
      <div key={nodeId}>
        <div
          className={`${styles.treeRow} ${selectedId === nodeId ? styles.treeRowActive : ""}`}
          onClick={() => setSelectedId(nodeId)}
          style={{ paddingLeft: depth * 18 }}
        >
          {kids.length > 0 ? (
            <button
              className={styles.treeToggle}
              onClick={(event) => {
                event.stopPropagation();
                setCollapsedIds((current) => {
                  const next = new Set(current);
                  if (next.has(nodeId)) {
                    next.delete(nodeId);
                  } else {
                    next.add(nodeId);
                  }
                  return next;
                });
              }}
              type="button"
            >
              {open ? "▾" : "▸"}
            </button>
          ) : (
            <span className={styles.treeToggle} />
          )}
          <span className={styles.treeName}>{node.label}</span>
          <span className={styles.treeType}>{node.objectTypeName}</span>
          {kids.length > 0 ? <span className={styles.treeCount}>{kids.length}</span> : null}
        </div>
        {open ? kids.map((kid) => renderTreeRow(kid.node.id, depth + 1, seen)) : null}
      </div>
    );
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h2 className={styles.title}>{t("knowledgeNetwork.workspaceInstanceGraph")}</h2>
          <p className={styles.subtitle}>
            {t("knowledgeNetwork.instanceGraphSubtitle")}
            <span style={{ marginLeft: 8, color: "#94a3b8", fontSize: 11 }}>
              · build 2026-12-10T15:20
            </span>
          </p>
        </div>
        <div className={styles.headerActions}>
          <Popover
            content={
              <div className={styles.sideCard}>
                {loadedRelations.length === 0 ? (
                  <p className={styles.hint}>{t("knowledgeNetwork.instanceGraphNoRelations")}</p>
                ) : (
                  <ul className={styles.relationList}>
                    {loadedRelations.map((relation) => (
                      <li
                        className={`${styles.relationItem} ${
                          relation.edges === 0 ? styles.relationEmpty : ""
                        }`}
                        key={relation.id}
                      >
                        <div className={styles.relationName}>{relation.name}</div>
                        <div className={styles.relationPath}>
                          {relation.sourceObjectTypeName} → {relation.targetObjectTypeName}
                        </div>
                        <div className={styles.relationCount}>
                          {relation.edges === 0 ? (
                            <Tag>{t("knowledgeNetwork.instanceGraphEmptyTag")}</Tag>
                          ) : (
                            <span>
                              {t("knowledgeNetwork.instanceGraphEdgeCount", {
                                count: relation.edges,
                              })}
                            </span>
                          )}
                          {relation.droppedKeys > 0 ? (
                            <span className={styles.relationDropped}>
                              {t("knowledgeNetwork.instanceGraphDroppedKeys", {
                                count: relation.droppedKeys,
                              })}
                            </span>
                          ) : null}
                          {relation.joinColumns?.length ? (
                            <span className={styles.relationDropped}>
                              连接列：{relation.joinColumns.join("；")}
                            </span>
                          ) : (
                            <span className={styles.relationDropped}>
                              连接列：未识别（关系未配置映射，且两侧无同名列/可重叠值）
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            }
            placement="bottomRight"
            trigger="click"
          >
            <AppButton icon={<NodeIndexOutlined />} size="small">
              {t("knowledgeNetwork.instanceGraphRelations")} ({loadedRelations.length})
            </AppButton>
          </Popover>
          <AppButton icon={<UndoOutlined />} onClick={resetLayout} size="small">
            {t("knowledgeNetwork.instanceGraphResetLayout")}
          </AppButton>
          <AppButton icon={<ReloadOutlined />} onClick={() => void load()} size="small">
            {t("knowledgeNetwork.instanceGraphRefresh")}
          </AppButton>
        </div>
      </header>

      {state.status === "loading" ? (
        <div className={styles.center}>
          <Spin />
        </div>
      ) : state.status === "error" ? (
        <Alert
          action={
            <AppButton onClick={() => void load()} size="small" type="primary">
              {t("knowledgeNetwork.instanceGraphReload")}
            </AppButton>
          }
          message={t("knowledgeNetwork.instanceGraphLoadFailed")}
          description={state.message}
          showIcon
          type="error"
        />
      ) : !stats ? null : stats.boundObjectTypes === 0 ? (
        <Empty
          description={
            <div className={styles.emptyCopy}>
              <strong>{t("knowledgeNetwork.instanceGraphNoBound")}</strong>
              <span>{t("knowledgeNetwork.instanceGraphNoBoundHint")}</span>
            </div>
          }
        >
          <AppButton
            onClick={() => {
              void navigate(
                `/knowledge-network/workspace/${encodeURIComponent(networkId)}/object-types`,
              );
            }}
            type="primary"
          >
            {t("knowledgeNetwork.instanceGraphGoBind")}
          </AppButton>
        </Empty>
      ) : (
        <>
          <div className={styles.statRow}>
            <span className={styles.statChip}>
              {t("knowledgeNetwork.instanceGraphBound")}
              <b>
                {stats.boundObjectTypes}/{stats.objectTypes}
              </b>
            </span>
            <span className={styles.statChip}>
              {t("knowledgeNetwork.instanceGraphInstances")}
              <b>{stats.instances}</b>
            </span>
            <span className={styles.statChip}>
              {t("knowledgeNetwork.instanceGraphConnectable")}
              <b>
                {stats.connectableRelations}/{loadedRelations.length}
              </b>
            </span>
            <span className={`${styles.statChip} ${styles.statWarn}`}>
              {t("knowledgeNetwork.instanceGraphEmptyRelations")}
              <b>{emptyRelations.length}</b>
            </span>
            <span className={styles.statChip}>
              {t("knowledgeNetwork.instanceGraphEdges")}
              <b>{stats.edges}</b>
            </span>
            {stats.truncated ? (
              <Tag color="orange">
                {t("knowledgeNetwork.instanceGraphTruncated", { count: stats.objectTypes })}
              </Tag>
            ) : null}
            {stats.truncatedInstances ? (
              <Tag color="orange">
                {t("knowledgeNetwork.instanceGraphTruncatedInstances", { per: 100 })}
              </Tag>
            ) : null}
            {stats.truncatedEdges ? (
              <Tag color="orange">
                {t("knowledgeNetwork.instanceGraphTruncatedEdges", { max: 600 })}
              </Tag>
            ) : null}
          </div>

          <div className={styles.toolbar}>
            <Input
              allowClear
              className={styles.search}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("knowledgeNetwork.instanceGraphSearch")}
              prefix={<SearchOutlined />}
              size="small"
              value={query}
            />
            <Select
              allowClear
              className={styles.typeFilter}
              mode="multiple"
              onChange={(value: string[]) => setTypeFilters(value)}
              options={merged.objectTypes
                .filter((item) => item.loaded)
                .map((item) => ({
                  label: `${item.name} (${item.instanceCount})`,
                  value: item.id,
                }))}
              placeholder={t("knowledgeNetwork.instanceGraphTypeFilter")}
              size="small"
              value={typeFilters}
            />
            <AppButton
              onClick={() => {
                setQuery("");
                setTypeFilters([]);
                setFocusOnly(false);
                setSelectedId(null);
                setSelectedEdgeId(null);
              }}
              size="small"
            >
              {t("knowledgeNetwork.instanceGraphShowAll")}
            </AppButton>
            <AppButton
              disabled={!hierarchy}
              onClick={() => setViewMode((mode) => (mode === "net" ? "tree" : "net"))}
              size="small"
              title={
                hierarchy
                  ? t("knowledgeNetwork.instanceGraphTreeHint")
                  : t("knowledgeNetwork.instanceGraphTreeUnavailable")
              }
            >
              {viewMode === "net"
                ? t("knowledgeNetwork.instanceGraphTreeView")
                : t("knowledgeNetwork.instanceGraphNetView")}
            </AppButton>
            <span className={styles.showing}>
              {t("knowledgeNetwork.instanceGraphShowing", {
                total: merged.nodes.length,
                visible: visibleCanvasGraph.nodes.length,
              })}
            </span>
            <Dropdown
              menu={{
                items: merged.objectTypes
                  .filter((item) => item.loaded)
                  .map((item) => ({ key: item.id, label: item.name })),
                onClick: ({ key }) => {
                  const target = merged.objectTypes.find((item) => item.id === key);
                  if (target) {
                    setEditor({
                      mode: "create",
                      objectTypeId: target.id,
                      objectTypeName: target.name,
                    });
                  }
                },
              }}
            >
              <AppButton icon={<PlusOutlined />} size="small">
                {t("knowledgeNetwork.instanceEditorCreate")}
              </AppButton>
            </Dropdown>
          </div>

          {focusOnly && selected ? (
            <div className={styles.focusBar}>
              <span className={styles.focusText}>
                {t("knowledgeNetwork.instanceGraphFocusBar", { name: selected.label })}
              </span>
              <AppButton
                onClick={() => {
                  setFocusOnly(false);
                  setSelectedId(null);
                }}
                size="small"
              >
                {t("knowledgeNetwork.instanceGraphShowAll")}
              </AppButton>
            </div>
          ) : null}

          <div className={styles.body}>
            <section
              className={`${styles.graphCard} ${selected || selectedEdge ? styles.withPanel : ""}`}
            >
              <div className={styles.legend}>
                {merged?.objectTypes
                  .filter((type) => type.loaded)
                  .map((type) => (
                    <span className={styles.legendItem} key={type.id}>
                      <i
                        className={styles.legendDot}
                        style={{ background: paletteFor(type.name).dot }}
                      />
                      {type.name}
                      <span className={styles.legendCount}>({type.instanceCount})</span>
                    </span>
                  ))}
              </div>
              <div className={styles.timeBar}>
                <Checkbox
                  checked={timeEnabled}
                  onChange={(event) => {
                    setTimeEnabled(event.target.checked);
                    if (!event.target.checked) setTimePlaying(false);
                  }}
                >
                  {t("knowledgeNetwork.instanceGraphTimeToggle")}
                </Checkbox>
                {timeEnabled ? (
                  <>
                    <Radio.Group
                      onChange={(event) => {
                        const mode = event.target.value as "point" | "range";
                        setTimeMode(mode);
                        setTimePlaying(false);
                        if (mode === "range") {
                          setTimeFrom((current) => current ?? timeBounds.min);
                          setTimeTo((current) => current ?? timeBounds.max);
                        }
                      }}
                      options={[
                        {
                          label: t("knowledgeNetwork.instanceGraphTimePoint"),
                          value: "point",
                        },
                        {
                          label: t("knowledgeNetwork.instanceGraphTimeRange"),
                          value: "range",
                        },
                      ]}
                      optionType="button"
                      size="small"
                      value={timeMode}
                    />
                    {timeMode === "point" ? (
                      <>
                        <input
                          aria-label={t("knowledgeNetwork.instanceGraphTimeline")}
                          className={styles.timeSlider}
                          max={timeBounds.max}
                          min={timeBounds.min}
                          onChange={(event) => setTimeAt(Number(event.target.value))}
                          step={24 * 3600 * 1000}
                          type="range"
                          value={timeAt ?? timeBounds.max}
                        />
                        <span className={styles.legendCount}>
                          {timelineDateValue(timeAt ?? timeBounds.max)}
                        </span>
                      </>
                    ) : (
                      <>
                        <input
                          aria-label={t("knowledgeNetwork.instanceGraphTimeStart")}
                          className={styles.timeInput}
                          max={timelineDateValue(timeTo ?? timeBounds.max)}
                          min={timelineDateValue(timeBounds.min)}
                          onChange={(event) => {
                            const next = timelineDateTimestamp(event.target.value);
                            if (next !== null) {
                              setTimeFrom(Math.min(next, timeTo ?? timeBounds.max));
                            }
                          }}
                          type="date"
                          value={timelineDateValue(timeFrom ?? timeBounds.min)}
                        />
                        <span className={styles.legendCount}>→</span>
                        <input
                          aria-label={t("knowledgeNetwork.instanceGraphTimeEnd")}
                          className={styles.timeInput}
                          max={timelineDateValue(timeBounds.max)}
                          min={timelineDateValue(timeFrom ?? timeBounds.min)}
                          onChange={(event) => {
                            const next = timelineDateTimestamp(event.target.value);
                            if (next !== null) {
                              setTimeTo(Math.max(next, timeFrom ?? timeBounds.min));
                            }
                          }}
                          type="date"
                          value={timelineDateValue(timeTo ?? timeBounds.max)}
                        />
                      </>
                    )}
                    <Select
                      aria-label={t("knowledgeNetwork.instanceGraphTimeSnapshot")}
                      onChange={(value) => {
                        const timestamp = timelineDateTimestamp(value);
                        if (timestamp === null) return;
                        setTimeMode("point");
                        setTimeAt(timestamp);
                        setTimePlaying(false);
                      }}
                      options={timeSnapshots.map((value) => ({
                        label: timelineDateValue(value),
                        value: timelineDateValue(value),
                      }))}
                      size="small"
                      value={timelineDateValue(timeAt ?? timeBounds.max)}
                    />
                    <AppButton
                      icon={timePlaying ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                      onClick={() => {
                        if (!timePlaying) {
                          if (timeMode === "range") {
                            const span = Math.max(
                              0,
                              (timeTo ?? timeBounds.max) - (timeFrom ?? timeBounds.min),
                            );
                            if (timeBounds.max - (timeTo ?? timeBounds.max) < 1) {
                              setTimeFrom(timeBounds.min);
                              setTimeTo(Math.min(timeBounds.max, timeBounds.min + span));
                            }
                          } else if ((timeAt ?? timeBounds.max) >= timeBounds.max) {
                            setTimeAt(timeBounds.min);
                          }
                        }
                        setTimePlaying((current) => !current);
                      }}
                      size="small"
                    >
                      {timePlaying
                        ? t("knowledgeNetwork.instanceGraphTimePause")
                        : t("knowledgeNetwork.instanceGraphTimePlay")}
                    </AppButton>
                    <span className={styles.legendCount}>
                      {t("knowledgeNetwork.instanceGraphTimeCount", {
                        edges: timeEdges.length,
                        total: merged?.edges.length ?? 0,
                      })}
                    </span>
                  </>
                ) : null}
              </div>
              <div className={styles.graphWrap} ref={graphWrapRef}>
                {viewMode === "tree" && hierarchy ? (
                  <div className={styles.tree}>
                    {hierarchy.roots.length === 0 ? (
                      <Empty description={t("knowledgeNetwork.instanceGraphEmpty")} />
                    ) : (
                      (() => {
                        const seen = new Set<string>();
                        return hierarchy.roots.map((root) => renderTreeRow(root.id, 0, seen));
                      })()
                    )}
                  </div>
                ) : merged.nodes.length === 0 ? (
                  <Empty description={t("knowledgeNetwork.instanceGraphEmpty")} />
                ) : visibleCanvasGraph.nodes.length === 0 ? (
                  <Empty description={t("knowledgeNetwork.instanceGraphNoMatch")} />
                ) : (
                  <InstanceGraphCanvas
                    edges={visibleCanvasGraph.edges}
                    emptyText={t("knowledgeNetwork.instanceGraphEmpty")}
                    height={graphSize.height}
                    initialOffsets={layoutStore.offsets}
                    initialView={layoutStore.view}
                    key={networkId}
                    nodes={visibleCanvasGraph.nodes}
                    onEdgeSelect={(edge) => {
                      setSelectedEdgeId(edge ? edge.id : null);
                      setSelectedId(null);
                      setFocusOnly(false);
                    }}
                    onNodeSelect={(node) => {
                      setSelectedId(node ? node.id : null);
                      setSelectedEdgeId(null);
                      const related =
                        node && merged
                          ? merged.edges.some(
                              (edge) => edge.source === node.id || edge.target === node.id,
                            )
                          : false;
                      setFocusOnly(Boolean(node) && related);
                    }}
                    onPositionsChange={handleOffsetsChange}
                    onViewChange={handleViewChange}
                    rootEntityId={focusOnly ? (selectedId ?? undefined) : undefined}
                    resetToken={resetToken}
                    selectedEdgeId={selectedEdgeId ?? undefined}
                    selectedNodeId={selectedId ?? undefined}
                    width={graphSize.width}
                  />
                )}
              </div>
              {notice ? <p className={styles.notice}>{notice}</p> : null}
              {focusOnly && selected && visibleCanvasGraph.nodes.length <= 1 ? (
                <p className={styles.hint}>{t("knowledgeNetwork.instanceGraphFocusEmpty")}</p>
              ) : null}
              {!focusOnly &&
              selected &&
              merged &&
              !merged.edges.some(
                (edge) => edge.source === selected.id || edge.target === selected.id,
              ) ? (
                <p className={styles.hint}>{t("knowledgeNetwork.instanceGraphFocusEmpty")}</p>
              ) : null}
              <p className={styles.limitNote}>
                {stats.truncatedInstances || stats.truncatedEdges
                  ? t("knowledgeNetwork.instanceGraphLimitNoteTruncated", { per: 100, total: 600 })
                  : t("knowledgeNetwork.instanceGraphLimitNote", { per: 100, total: 600 })}
              </p>
              {selected ? (
                <div className={styles.selectionPanel}>
                  <div className={styles.selectionHead}>
                    <div className={styles.sideTitle}>
                      {t("knowledgeNetwork.instanceGraphSelected")}
                    </div>
                    <button
                      aria-label={t("knowledgeNetwork.instanceGraphClose")}
                      className={styles.selectionClose}
                      onClick={() => setSelectedId(null)}
                      type="button"
                    >
                      <CloseOutlined />
                    </button>
                  </div>
                  <div className={styles.relationName}>{selected.label}</div>
                  <div className={styles.relationPath}>{selected.objectTypeName}</div>
                  <code className={styles.instanceId}>{selected.id}</code>

                  <div className={styles.detailActions}>
                    <Dropdown.Button
                      icon={<DownOutlined />}
                      loading={expanding}
                      menu={{
                        items: [
                          {
                            key: "1",
                            label: t("knowledgeNetwork.instanceGraphExpandOneHop"),
                          },
                          {
                            key: "2",
                            label: t("knowledgeNetwork.instanceGraphExpandTwoHop"),
                          },
                        ],
                        onClick: ({ key }) => void expand(key === "2" ? 2 : 1),
                      }}
                      onClick={() => void expand(1)}
                      size="small"
                      type="primary"
                    >
                      {expanding
                        ? t("knowledgeNetwork.instanceGraphExpanding")
                        : t("knowledgeNetwork.instanceGraphExpand")}
                    </Dropdown.Button>
                    <AppButton
                      icon={<AimOutlined />}
                      onClick={() => setFocusOnly((prev) => !prev)}
                      size="small"
                    >
                      {focusOnly
                        ? t("knowledgeNetwork.instanceGraphFocusAll")
                        : t("knowledgeNetwork.instanceGraphFocusOnly")}
                    </AppButton>
                    <AppButton
                      icon={<EditOutlined />}
                      onClick={() => setEditor({ mode: "edit", node: selected })}
                      size="small"
                    >
                      {t("knowledgeNetwork.instanceEditorEdit")}
                    </AppButton>
                  </div>

                  <div className={styles.detailTitle}>
                    {t("knowledgeNetwork.instanceGraphProperties")}
                  </div>
                  {selectedProperties.length === 0 ? (
                    <p className={styles.hint}>{t("knowledgeNetwork.instanceGraphNoProperties")}</p>
                  ) : (
                    <dl className={styles.propTable}>
                      {selectedProperties.map(([key, value]) => (
                        <div className={styles.propRow} key={key}>
                          <dt>{key}</dt>
                          <dd>{String(value)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  <div className={styles.detailTitle}>
                    {t("knowledgeNetwork.instanceGraphConnections")}
                  </div>
                  {selectedEdgeList.length === 0 ? (
                    <p className={styles.hint}>
                      {t("knowledgeNetwork.instanceGraphNoConnections")}
                    </p>
                  ) : (
                    <ul className={styles.connectionList}>
                      {selectedEdgeList.map((item) => (
                        <li className={styles.connectionItem} key={item.id}>
                          <span className={styles.connectionName}>{item.name}</span>
                          <span className={styles.connectionDirection}>
                            {item.direction === "out" ? "→" : "←"} {item.otherLabel}
                          </span>
                          <span className={styles.connectionType}>{item.otherType}</span>
                          {item.manual ? (
                            <>
                              <AppButton
                                aria-label={t("knowledgeNetwork.instanceRelationEditProps")}
                                icon={<EditOutlined />}
                                size="small"
                                type="text"
                                onClick={() =>
                                  setEdgePropsEditor({
                                    id: item.id.startsWith("manual:")
                                      ? item.id.slice("manual:".length)
                                      : item.id,
                                    draft: formatRelationProperties(item.properties),
                                  })
                                }
                              />
                              <AppButton
                                aria-label={t("knowledgeNetwork.instanceRelationDelete")}
                                icon={<DeleteOutlined />}
                                size="small"
                                type="text"
                                onClick={() => void handleDeleteManualEdge(item.id)}
                              />
                            </>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className={styles.detailTitle}>
                    {t("knowledgeNetwork.instanceEditorLinkSection")}
                  </div>
                  {linkableRelations.length === 0 ? (
                    <p className={styles.hint}>
                      {t("knowledgeNetwork.instanceEditorLinkUnmapped")}
                    </p>
                  ) : (
                    <ul className={styles.connectionList}>
                      {linkableRelations.map((item) => (
                        <li className={styles.connectionItem} key={item.id}>
                          <span className={styles.connectionName}>{item.name}</span>
                          <AppButton
                            icon={<PlusOutlined />}
                            size="small"
                            type="text"
                            onClick={() =>
                              setRelationEdit({
                                relationTypeId: item.id,
                                node: selected,
                              })
                            }
                          >
                            {t("knowledgeNetwork.instanceEditorLinkAdd")}
                          </AppButton>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : selectedEdge ? (
                <InstanceGraphEdgePanel
                  edge={selectedEdge}
                  nodes={merged.nodes}
                  onClose={() => setSelectedEdgeId(null)}
                  onDelete={(edgeId) => void handleDeleteManualEdge(edgeId)}
                  onEdit={(edgeId) =>
                    setEdgePropsEditor({
                      draft: formatRelationProperties(selectedEdge.properties),
                      id: edgeId.startsWith("manual:") ? edgeId.slice("manual:".length) : edgeId,
                    })
                  }
                />
              ) : null}
            </section>
          </div>
        </>
      )}
      <Modal
        cancelText={t("common.cancel")}
        okText={t("knowledgeNetwork.instanceRelationPropsSave")}
        onCancel={() => setEdgePropsEditor(null)}
        onOk={() => void handleSaveEdgeProps()}
        open={Boolean(edgePropsEditor)}
        title={t("knowledgeNetwork.instanceRelationPropsTitle")}
      >
        <p className={styles.hint}>{t("knowledgeNetwork.instanceRelationPropsHint")}</p>
        <Input.TextArea
          autoSize={{ maxRows: 8, minRows: 4 }}
          onChange={(event) =>
            setEdgePropsEditor((current) =>
              current ? { ...current, draft: event.target.value } : current,
            )
          }
          placeholder='{"vessel_count": 2, "note": "..."}'
          value={edgePropsEditor?.draft ?? ""}
        />
      </Modal>
      <InstanceEditorModal
        networkId={networkId}
        onClose={() => {
          setEditor(null);
          setRelationEdit(null);
        }}
        onSaved={() => {
          void load();
        }}
        relation={relationEdit}
        state={editor}
      />
    </div>
  );
}
