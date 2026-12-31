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
  DownloadOutlined,
  DownOutlined,
  EditOutlined,
  NodeIndexOutlined,
  PauseCircleOutlined,
  PictureOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import { Alert, Checkbox, Dropdown, Empty, Input, Popover, Radio, Select, Spin, Tag } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { AppButton } from "@/framework/ui/common/AppButton";

import { InstanceGraphCanvas } from "@/modules/knowledge-network/components/copilot/InstanceGraphCanvas";
import { InstanceGraphEdgePanel } from "@/modules/knowledge-network/components/copilot/InstanceGraphEdgePanel";
import { InstanceEvidenceCard } from "@/modules/knowledge-network/components/copilot/InstanceEvidenceCard";
import { InstanceRelationEditorModal } from "@/modules/knowledge-network/components/copilot/InstanceRelationEditorModal";
import { InstanceEvidenceGallery } from "@/modules/knowledge-network/components/instance-mount/InstanceEvidenceGallery";
import { BatchImageEvidenceModal } from "@/modules/knowledge-network/components/instance-mount/BatchImageEvidenceModal";
import {
  InstanceSituationView,
  type SituationMarker,
} from "@/modules/knowledge-network/components/copilot/InstanceSituationView";
import {
  expandInstanceNeighbors,
  filterInstanceNodes,
  INSTANCE_GRAPH_LIMITS,
  loadInstanceGraph,
  type InstanceGraphData,
  type InstanceGraphEdge,
  type InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";
import { collectLinkedFlowNodeIds } from "@/modules/knowledge-network/services/instance-graph.flow";
import { deleteInstanceRelation } from "@/modules/knowledge-network/services/instance-relations.service";
import {
  advanceTimeline,
  buildNodeVisibility,
  edgeFirstVisibleTime,
  filterEdgesByTimeline,
  filterEdgesByTimelineAndVisibility,
  nextTimelineSnapshot,
  nodeVisibleAt,
  timelineBounds,
  timelinePlaybackSnapshots,
} from "@/modules/knowledge-network/services/instance-graph.timeline";
import {
  expandEventTimelineGraphForFrame,
  projectEventTimelineGraph,
  SHIP_CURRENT_AT_RELATION_ID,
} from "@/modules/knowledge-network/services/instance-graph.projection";
import { extractInstanceEvidence } from "@/modules/knowledge-network/services/instance-evidence";
import { instancePaletteFor } from "@/modules/knowledge-network/components/copilot/ontology-graph.palette";
import { downloadInstanceData } from "@/modules/knowledge-network/services/instance-data-export.service";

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

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

function timelineDateValue(value: number | null): string {
  if (value === null) return "";
  const date = new Date(value);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

function timelineDateTimeLabel(value: number): string {
  const date = new Date(value);
  return `${timelineDateValue(value)} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

function timelineDateTimestamp(value: string): number | null {
  const timestamp = new Date(`${value}T00:00:00`).getTime();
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
  const [batchEvidenceOpen, setBatchEvidenceOpen] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [evidenceRefreshKey, setEvidenceRefreshKey] = useState(0);
  const [focusOnly, setFocusOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [searchFocus, setSearchFocus] = useState<{ nodeId: string; version: number }>({
    nodeId: "",
    version: 0,
  });
  const [timeEnabled, setTimeEnabled] = useState(false);
  const [timeAt, setTimeAt] = useState<number | null>(null);
  const [timeMode, setTimeMode] = useState<"point" | "range">("point");
  const [timeFrom, setTimeFrom] = useState<number | null>(null);
  const [timeTo, setTimeTo] = useState<number | null>(null);
  const [timePlaying, setTimePlaying] = useState(false);
  const [showFrameEvents, setShowFrameEvents] = useState(false);
  const [typeFilters, setTypeFilters] = useState<string[]>([]);
  const typeFilterResetKey = typeFilters.join("\u0000");
  const previousTypeFilterResetKeyRef = useRef(typeFilterResetKey);
  const [viewMode, setViewMode] = useState<"net" | "tree" | "situation">("net");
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
    reverse?: boolean;
    node: InstanceGraphNode;
  } | null>(null);
  const [relationEditorEdge, setRelationEditorEdge] = useState<InstanceGraphEdge | null>(null);
  const layoutRef = useRef(layoutStore);
  const saveTimerRef = useRef<number | null>(null);
  const autoTimeInitializedRef = useRef(false);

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

  const load = useCallback(async (restoreNode?: InstanceGraphNode) => {
    autoTimeInitializedRef.current = false;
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
    setShowFrameEvents(false);
    setNotice(null);
    try {
      const data = await loadInstanceGraph(networkId);
      setState({ status: "ready", data });
      if (restoreNode && data.nodes.some((item) =>
        item.id === restoreNode.id && item.objectTypeId === restoreNode.objectTypeId
      )) {
        setSelectedId(restoreNode.id);
      }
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

  const rawMerged = useMemo(() => (data ? mergeGraph(data, extra) : null), [data, extra]);
  const handleExportData = useCallback(async () => {
    if (!rawMerged || exportingData) return;
    setExportingData(true);
    setNotice(null);
    try {
      const result = await downloadInstanceData(networkId, rawMerged);
      setNotice(
        t("knowledgeNetwork.instanceExportDataDone", {
          objects: result.objectCount,
          relations: result.relationshipCount,
        }),
      );
    } catch (error) {
      setNotice(
        error instanceof Error && error.message
          ? error.message
          : t("knowledgeNetwork.instanceExportDataFailed"),
      );
    } finally {
      setExportingData(false);
    }
  }, [exportingData, networkId, rawMerged, t]);
  const projection = useMemo(
    () => (rawMerged ? projectEventTimelineGraph(rawMerged) : null),
    [rawMerged],
  );
  const projectedGraph = projection?.graph ?? null;
  const projectedEventCount = projection?.eventCount ?? 0;
  const timelineEdges = useMemo(() => projectedGraph?.edges ?? [], [projectedGraph?.edges]);
  const nodeVisibleFrom = useMemo(
    () => buildNodeVisibility(projectedGraph?.nodes ?? [], timelineEdges),
    [projectedGraph?.nodes, timelineEdges],
  );
  // 节点自身时间（如库存快照时间）可能晚于所有关系时间，需要补进播放帧里，
  // 否则库存、仓库等快照节点永远不会在时间回放中出现。
  const extraTimelineTimes = useMemo(() => {
    let latestEdgeTime = Number.NEGATIVE_INFINITY;
    for (const edge of timelineEdges) {
      for (const value of [edge.validFrom, edge.validTo]) {
        if (!value) continue;
        const time = new Date(value).getTime();
        if (Number.isFinite(time)) latestEdgeTime = Math.max(latestEdgeTime, time);
      }
    }
    const extras = new Set<number>();
    for (const time of nodeVisibleFrom.values()) {
      if (typeof time === "number" && Number.isFinite(time) && time > latestEdgeTime) {
        extras.add(time);
      }
    }
    for (const edge of timelineEdges) {
      if (edge.validFrom || edge.validTo) continue;
      const time = edgeFirstVisibleTime(edge, nodeVisibleFrom);
      if (time !== null && time > latestEdgeTime) extras.add(time);
    }
    return Array.from(extras).sort((left, right) => left - right);
  }, [nodeVisibleFrom, timelineEdges]);
  const timeBounds = useMemo(
    () => timelineBounds(timelineEdges, Date.now(), extraTimelineTimes),
    [extraTimelineTimes, timelineEdges],
  );
  const timeSnapshots = useMemo(
    () => timelinePlaybackSnapshots(timelineEdges, timeBounds, extraTimelineTimes),
    [extraTimelineTimes, timelineEdges, timeBounds],
  );
  const timeMin = timeSnapshots[0] ?? timeBounds.min;
  const timeMax = timeSnapshots[timeSnapshots.length - 1] ?? timeBounds.max;
  const hasTemporalEdges = useMemo(
    () => timelineEdges.some((edge) => Boolean(edge.validFrom || edge.validTo)),
    [timelineEdges],
  );
  const activeFrameIndex = useMemo(() => {
    const at = timeAt ?? timeMin;
    let index = 0;
    for (let cursor = 0; cursor < timeSnapshots.length; cursor += 1) {
      if ((timeSnapshots[cursor] ?? Number.POSITIVE_INFINITY) <= at) {
        index = cursor;
      } else {
        break;
      }
    }
    return index;
  }, [timeAt, timeMin, timeSnapshots]);
  const activeFrameTime = timeSnapshots[activeFrameIndex] ?? timeMin;
  const merged = useMemo(() => {
    if (!projectedGraph || !rawMerged || !showFrameEvents || !timeEnabled || timeMode !== "point") {
      return projectedGraph;
    }
    return expandEventTimelineGraphForFrame(projectedGraph, rawMerged, activeFrameTime);
  }, [activeFrameTime, projectedGraph, rawMerged, showFrameEvents, timeEnabled, timeMode]);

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

  const relatedIds = useMemo(() => {
    if (!merged || !selectedId) return new Set<string>();
    const root = merged.nodes.find((node) => node.id === selectedId);
    return collectLinkedFlowNodeIds(merged.edges, selectedId, {
      rootTypeId: root?.objectTypeId,
      typeById: new Map(merged.nodes.map((node) => [node.id, node.objectTypeId])),
    });
  }, [merged, selectedId]);

  const filteredNodes = useMemo(
    () => filterInstanceNodes(merged?.nodes ?? [], { objectTypeIds: typeFilters, query }),
    [merged, query, typeFilters],
  );
  const searchResults = useMemo(
    () => (query.trim() ? filteredNodes.slice(0, 8) : []),
    [filteredNodes, query],
  );
  const focusSearchResult = (node: InstanceGraphNode) => {
    if (timeEnabled) {
      const current = timeAt ?? timeMin;
      const incident = (merged?.edges ?? []).filter(
        (edge) =>
          (edge.validFrom || edge.validTo) && (edge.source === node.id || edge.target === node.id),
      );
      const activeNow = incident.some((edge) => {
        const start = edge.validFrom ? Date.parse(edge.validFrom) : Number.NEGATIVE_INFINITY;
        const end = edge.validTo ? Date.parse(edge.validTo) : Number.POSITIVE_INFINITY;
        return start <= current && end > current;
      });
      if (incident.length > 0 && !activeNow) {
        const starts = incident
          .map((edge) => (edge.validFrom ? Date.parse(edge.validFrom) : Number.NaN))
          .filter(Number.isFinite);
        if (starts.length > 0) {
          // 搜索到历史实例时跳到它实际有效的帧，避免回放模式下点到节点却看不到。
          setTimeMode("point");
          setTimeAt(Math.max(...starts));
          setTimePlaying(false);
        }
      }
    }
    setViewMode("net");
    setQuery("");
    setTypeFilters([]);
    setSelectedId(node.id);
    setSelectedEdgeId(null);
    setFocusOnly(false);
    setSearchFocus((current) => ({
      nodeId: node.id,
      version: current.version + 1,
    }));
  };

  useEffect(() => {
    if (!projectedGraph || autoTimeInitializedRef.current) return;
    autoTimeInitializedRef.current = true;
    if (!hasTemporalEdges || timeSnapshots.length === 0) return;
    setTimeEnabled(true);
    setTimeMode("point");
    // 事件态势按第一帧开始回放；普通业务数据（如天气快照）默认展示最新一帧，
    // 避免打开页面时把全年实例和关系全部铺在同一张图上。
    setTimeAt(projectedEventCount > 0 ? timeMin : timeMax);
    setTimeFrom(timeBounds.min);
    setTimeTo(timeBounds.max);
  }, [
    hasTemporalEdges,
    projectedGraph,
    timeBounds.max,
    timeBounds.min,
    timeMax,
    timeMin,
    projectedEventCount,
    timeSnapshots.length,
  ]);

  useEffect(() => {
    if (previousTypeFilterResetKeyRef.current === typeFilterResetKey) {
      return;
    }
    previousTypeFilterResetKeyRef.current = typeFilterResetKey;
    setResetToken((current) => current + 1);
  }, [typeFilterResetKey]);

  const timeEdges = useMemo(() => {
    const edges = (merged?.edges ?? []).filter(
      (edge) => edge.relationTypeId !== SHIP_CURRENT_AT_RELATION_ID,
    );
    if (!timeEnabled) {
      return edges;
    }
    // 按“节点出现时间 + 关系有效时间”展示当前帧子图：第一帧只有最早出现的
    // 节点，随着时间推进逐步增长，到最后一帧恢复完整图谱。
    const filter =
      timeMode === "range"
        ? {
            enabled: true as const,
            mode: "range" as const,
            from: timeFrom ?? timeBounds.min,
            to: timeTo ?? timeBounds.max,
          }
        : { enabled: true as const, mode: "point" as const, at: timeAt ?? timeMin };
    return filterEdgesByTimelineAndVisibility(edges, nodeVisibleFrom, filter);
  }, [
    merged?.edges,
    nodeVisibleFrom,
    timeAt,
    timeBounds,
    timeEnabled,
    timeFrom,
    timeMin,
    timeMode,
    timeTo,
  ]);
  const projectedTimeEdges = useMemo(() => {
    if (!timeEnabled) {
      return timelineEdges.filter((edge) => edge.relationTypeId !== SHIP_CURRENT_AT_RELATION_ID);
    }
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
          at: timeAt ?? timeMin,
        });
  }, [timeAt, timeBounds, timeEnabled, timeFrom, timeMin, timeMode, timeTo, timelineEdges]);

  useEffect(() => {
    if (!timeEnabled) {
      setTimePlaying(false);
      return;
    }
    setTimeAt((current) => current ?? timeMin);
    setTimeFrom((current) => current ?? timeBounds.min);
    setTimeTo((current) => current ?? timeBounds.max);
  }, [timeBounds, timeEnabled, timeMin]);

  useEffect(() => {
    if (!selectedEdgeId) return;
    if (!timeEdges.some((edge) => edge.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
  }, [selectedEdgeId, timeEdges]);
  useEffect(() => {
    if (selectedId && merged && !merged.nodes.some((node) => node.id === selectedId)) {
      setSelectedId(null);
    }
  }, [merged, selectedId]);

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
        const current = timeAt ?? timeMin;
        const next = nextTimelineSnapshot(current, timeSnapshots, timeMax);
        if (next <= current) {
          setTimePlaying(false);
          return;
        }
        setTimeAt(next);
        if (next >= timeMax) setTimePlaying(false);
      }
    }, 700);
    return () => window.clearInterval(timer);
  }, [
    timeAt,
    timeBounds,
    timeEnabled,
    timeFrom,
    timeMax,
    timeMin,
    timeMode,
    timePlaying,
    timeSnapshots,
    timeTo,
  ]);

  const frameChangeItems = useMemo(() => {
    if (!timeEnabled || !merged) return [];
    const nodeById = new Map(merged.nodes.map((node) => [node.id, node]));
    const locationByBusinessId = new Map(
      merged.nodes
        .filter((node) => node.objectTypeId === "navy_port_harbor_area")
        .map((node) => [String(node.row.location_id ?? ""), node]),
    );
    return timelineEdges
      .filter((edge) => {
        const start = edgeFirstVisibleTime(edge, nodeVisibleFrom);
        return start !== null && Math.abs(start - activeFrameTime) <= 1000;
      })
      .map((edge) => {
        const evidence = extractInstanceEvidence(edge);
        const propertyText = (value: unknown) =>
          typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
        const eventType = propertyText(edge.properties?.event_type);
        const eventName =
          propertyText(edge.properties?.event_name) || evidence?.eventName || edge.name;
        const fromLocationId = propertyText(edge.properties?.from_location_id);
        const fromLocation = fromLocationId ? locationByBusinessId.get(fromLocationId) : undefined;
        return {
          activity: eventName,
          annotationHeight: evidence?.annotationHeight,
          annotationWidth: evidence?.annotationWidth,
          eventNodeId: propertyText(edge.properties?.eventSourceNodeId),
          eventName,
          eventType,
          frameId: evidence?.frameId ?? "",
          fromLabel: fromLocation?.label ?? fromLocationId,
          id: edge.id,
          imageHeight: evidence?.imageHeight ?? undefined,
          imageUrl: evidence?.imageUrl ?? "",
          imageWidth: evidence?.imageWidth ?? undefined,
          source: nodeById.get(edge.source)?.label ?? edge.source,
          sourceId: edge.source,
          target: nodeById.get(edge.target)?.label ?? edge.target,
        };
      });
  }, [activeFrameTime, merged, nodeVisibleFrom, timeEnabled, timelineEdges]);
  const currentFrameId = frameChangeItems.find((item) => item.frameId)?.frameId ?? "";
  const currentFrameEvidence =
    frameChangeItems.find((item) => item.frameId === currentFrameId && item.imageUrl) ??
    frameChangeItems[0];
  const currentFrameImageUrl = currentFrameEvidence?.imageUrl ?? "";
  const emphasizedNodeIds = useMemo(
    () =>
      frameChangeItems.flatMap((item) =>
        showFrameEvents && item.eventNodeId ? [item.sourceId, item.eventNodeId] : [item.sourceId],
      ),
    [frameChangeItems, showFrameEvents],
  );
  const totalShipCount = useMemo(
    () =>
      merged?.nodes.filter((node) =>
        /舰艇|舰船|ship|vessel/i.test(`${node.objectTypeId} ${node.objectTypeName}`),
      ).length ?? 0,
    [merged],
  );
  const frameEndedCount = useMemo(() => {
    if (!timeEnabled) return 0;
    return timelineEdges.filter((edge) => {
      const end = edge.validTo ? new Date(edge.validTo).getTime() : Number.NaN;
      return Number.isFinite(end) && Math.abs(end - activeFrameTime) <= 1000;
    }).length;
  }, [activeFrameTime, timeEnabled, timelineEdges]);
  const situationMarkers = useMemo<SituationMarker[]>(() => {
    if (!merged) return [];
    const nodeById = new Map(merged.nodes.map((node) => [node.id, node]));
    return timeEdges.flatMap((edge) => {
      if (edge.relationTypeId !== SHIP_CURRENT_AT_RELATION_ID) return [];
      const evidence = extractInstanceEvidence(edge);
      const node = nodeById.get(edge.source);
      if (!evidence?.bbox || !node) return [];
      const frameId = typeof edge.properties?.frame_id === "string" ? edge.properties.frame_id : "";
      return [
        {
          activity: evidence.activity,
          annotationHeight: evidence.annotationHeight,
          annotationWidth: evidence.annotationWidth,
          bbox: evidence.bbox,
          currentFrame: frameId === currentFrameId,
          id: edge.id,
          label: node.label,
          nodeId: node.id,
        },
      ];
    });
  }, [currentFrameId, merged, timeEdges]);

  const goToFrame = (index: number) => {
    if (timeSnapshots.length === 0) return;
    const nextIndex = Math.max(0, Math.min(timeSnapshots.length - 1, index));
    setTimeMode("point");
    setTimeAt(timeSnapshots[nextIndex]);
    setTimePlaying(false);
  };
  const togglePlayback = () => {
    if (!timePlaying) {
      if (timeMode === "range") {
        const span = Math.max(0, (timeTo ?? timeBounds.max) - (timeFrom ?? timeBounds.min));
        if (timeBounds.max - (timeTo ?? timeBounds.max) < 1) {
          setTimeFrom(timeBounds.min);
          setTimeTo(Math.min(timeBounds.max, timeBounds.min + span));
        }
      } else if ((timeAt ?? timeMin) >= timeMax) {
        setTimeAt(timeMin);
      }
    }
    setTimePlaying((current) => !current);
  };

  const visibleNodes = useMemo(() => {
    if (!merged) {
      return [];
    }
    let baseNodes = filteredNodes;
    if (timeEnabled) {
      const cutoff = timeMode === "point" ? (timeAt ?? timeMin) : (timeTo ?? timeBounds.max);
      const activeNodeIds = new Set<string>();
      for (const edge of timeEdges) {
        activeNodeIds.add(edge.source);
        activeNodeIds.add(edge.target);
      }
      const temporalNodeIds = new Set<string>();
      for (const edge of merged.edges) {
        if (!edge.validFrom && !edge.validTo) continue;
        temporalNodeIds.add(edge.source);
        temporalNodeIds.add(edge.target);
      }
      baseNodes = baseNodes.filter(
        (node) =>
          nodeVisibleAt(nodeVisibleFrom, node.id, cutoff) &&
          (!temporalNodeIds.has(node.id) || activeNodeIds.has(node.id)),
      );
    }
    const visibleNodeIds = new Set(baseNodes.map((node) => node.id));
    if (focusOnly && selectedId) {
      visibleNodeIds.forEach((id) => {
        if (!relatedIds.has(id)) {
          visibleNodeIds.delete(id);
        }
      });
    }
    return merged.nodes.filter((node) => visibleNodeIds.has(node.id));
  }, [
    filteredNodes,
    focusOnly,
    merged,
    nodeVisibleFrom,
    relatedIds,
    selectedId,
    timeAt,
    timeBounds.max,
    timeEnabled,
    timeEdges,
    timeMin,
    timeMode,
    timeTo,
  ]);

  // 回放只对当前帧实际出现的节点布局，避免 274 天的天气实例同时参与布局。
  const layoutSourceNodes = timeEnabled || focusOnly ? visibleNodes : filteredNodes;
  const layoutEdges = useMemo(() => {
    const visibleNodeIds = new Set(layoutSourceNodes.map((node) => node.id));
    return (merged?.edges ?? []).filter(
      (edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
    );
  }, [layoutSourceNodes, merged?.edges]);

  const visibleCanvasGraph = useMemo(() => {
    const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
    const edges = timeEdges.filter(
      (edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
    );
    return { edges, layoutEdges, layoutNodes: layoutSourceNodes, nodes: visibleNodes };
  }, [layoutEdges, layoutSourceNodes, timeEdges, visibleNodes]);

  const expand = useCallback(
    async (depth: 1 | 2 = 1) => {
      if (!data || !rawMerged || !selected || expanding) {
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
          rawMerged.nodes.map((node) => node.id),
          rawMerged.edges.map((edge) => edge.id),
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
    [data, expanding, networkId, rawMerged, selected, t],
  );

  const selectedEdgeList = useMemo(() => {
    if (!merged || !selectedId) {
      return [];
    }
    return timeEdges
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
  }, [merged, selectedId, timeEdges]);

  const selectedProperties = useMemo(() => {
    if (!selected) {
      return [];
    }
    return Object.entries(selected.row)
      .filter(([key]) => !isHiddenColumn(key))
      .slice(0, 14);
  }, [selected]);
  const selectedEvidence = useMemo(() => {
    if (!merged || !selected) return null;
    const edge = projectedTimeEdges.find(
      (item) =>
        extractInstanceEvidence(item) &&
        item.relationTypeId === SHIP_CURRENT_AT_RELATION_ID &&
        (item.source === selected.id || item.properties?.eventSourceNodeId === selected.id),
    );
    if (!edge) return null;
    const evidence = extractInstanceEvidence(edge);
    if (!evidence) return null;
    const target = merged.nodes.find((node) => node.id === edge.target);
    return {
      evidence,
      locationLabel: target?.label ?? evidence.subLocation,
    };
  }, [merged, projectedTimeEdges, selected]);
  // 本帧事件面板按需展开（勾选「展开本帧事件」），不再一开启时间回放就挤占画布。
  const showFrameSummary =
    timeEnabled && timeMode === "point" && showFrameEvents && !selected && !selectedEdge;
  const hasSidePanel = Boolean(selected || selectedEdge);

  const stats = merged?.stats;
  const creatableObjectTypes = data?.objectTypes ?? merged?.objectTypes ?? [];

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
          <AppButton
            disabled={!rawMerged}
            icon={<DownloadOutlined />}
            loading={exportingData}
            onClick={() => void handleExportData()}
            size="small"
          >
            {t("knowledgeNetwork.instanceExportData")}
          </AppButton>
          <AppButton
            icon={<PictureOutlined />}
            onClick={() => setBatchEvidenceOpen(true)}
            size="small"
          >
            {t("knowledgeNetwork.instanceMount.batch.entry")}
          </AppButton>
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
      ) : !stats ? null : stats.objectTypes === 0 ? (
        <Empty
          description={
            <div className={styles.emptyCopy}>
              <strong>{t("knowledgeNetwork.instanceGraphNoObjectTypes")}</strong>
              <span>{t("knowledgeNetwork.instanceGraphNoObjectTypesHint")}</span>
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
            {loadedRelations.some((item) => item.linkReadFailed) ? (
              <Tag color="warning">
                {t("knowledgeNetwork.linkReadFailed", {
                  names: loadedRelations.filter((item) => item.linkReadFailed).map((item) => item.name).join(", "),
                })}
              </Tag>
            ) : null}
            {stats.truncated ? (
              <Tag color="orange">
                {t("knowledgeNetwork.instanceGraphTruncated", { count: stats.objectTypes })}
              </Tag>
            ) : null}
            {stats.truncatedInstances ? (
              <Tag color="orange">
                {t("knowledgeNetwork.instanceGraphTruncatedInstances", {
                  per: INSTANCE_GRAPH_LIMITS.maxInstancesPerType,
                })}
              </Tag>
            ) : null}
            {stats.truncatedEdges ? (
              <Tag color="orange">
                {t("knowledgeNetwork.instanceGraphTruncatedEdges", {
                  max: INSTANCE_GRAPH_LIMITS.maxEdges,
                })}
              </Tag>
            ) : null}
          </div>

          <div className={styles.toolbar}>
            <div className={styles.searchBox}>
              <Input
                allowClear
                aria-label={t("knowledgeNetwork.instanceGraphSearch")}
                className={styles.search}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("knowledgeNetwork.instanceGraphSearch")}
                prefix={<SearchOutlined />}
                size="small"
                value={query}
              />
              {query.trim() && searchResults.length > 0 ? (
                <div
                  aria-label={t("knowledgeNetwork.instanceGraphSearch")}
                  className={styles.searchResults}
                  role="listbox"
                >
                  {searchResults.map((node) => (
                    <button
                      className={styles.searchResult}
                      key={node.id}
                      onClick={() => focusSearchResult(node)}
                      role="option"
                      type="button"
                    >
                      <span className={styles.searchResultName}>{node.label}</span>
                      <span className={styles.searchResultMeta}>{node.objectTypeName}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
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
                setSearchFocus({ nodeId: "", version: 0 });
              }}
              size="small"
            >
              {t("knowledgeNetwork.instanceGraphShowAll")}
            </AppButton>
            <AppButton
              disabled={!hierarchy}
              onClick={() => setViewMode((mode) => (mode === "tree" ? "net" : "tree"))}
              size="small"
              title={
                hierarchy
                  ? t("knowledgeNetwork.instanceGraphTreeHint")
                  : t("knowledgeNetwork.instanceGraphTreeUnavailable")
              }
            >
              {viewMode === "tree"
                ? t("knowledgeNetwork.instanceGraphNetView")
                : t("knowledgeNetwork.instanceGraphTreeView")}
            </AppButton>
            <AppButton
              disabled={projectedEventCount === 0 || !timeEnabled}
              onClick={() => setViewMode((mode) => (mode === "situation" ? "net" : "situation"))}
              size="small"
            >
              {viewMode === "situation"
                ? t("knowledgeNetwork.instanceGraphBackToRelationGraph")
                : t("knowledgeNetwork.instanceGraphSituationView")}
            </AppButton>
            <span className={styles.showing}>
              {t("knowledgeNetwork.instanceGraphShowing", {
                total: merged.nodes.length,
                visible: visibleCanvasGraph.nodes.length,
              })}
            </span>
            <Dropdown
              menu={{
                items: creatableObjectTypes.map((item) => ({ key: item.id, label: item.name })),
                onClick: ({ key }) => {
                  const target = creatableObjectTypes.find((item) => item.id === key);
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
            <section className={`${styles.graphCard} ${hasSidePanel ? styles.withPanel : ""}`}>
              <div className={styles.legend}>
                {merged?.objectTypes
                  .filter((type) => type.loaded)
                  .map((type) => (
                    <span className={styles.legendItem} key={type.id}>
                      <i
                        className={styles.legendDot}
                        style={{ background: type.color || instancePaletteFor(type.name).dot }}
                      />
                      {type.name}
                      <span className={styles.legendCount}>({type.instanceCount})</span>
                    </span>
                  ))}
              </div>
              <div className={styles.timeBar}>
                <Checkbox
                  checked={timeEnabled}
                  disabled={!hasTemporalEdges}
                  onChange={(event) => {
                    setTimeEnabled(event.target.checked);
                    if (!event.target.checked) {
                      setTimePlaying(false);
                      setShowFrameEvents(false);
                      setViewMode((mode) => (mode === "situation" ? "net" : mode));
                    }
                  }}
                >
                  {t("knowledgeNetwork.instanceGraphTimeToggle")}
                </Checkbox>
                {timeEnabled ? (
                  <span className={styles.legendCount}>
                    {t("knowledgeNetwork.instanceGraphTimeFilterHint")}
                  </span>
                ) : null}
                <Checkbox
                  checked={showFrameEvents && timeEnabled && timeMode === "point"}
                  disabled={!timeEnabled || timeMode !== "point"}
                  onChange={(event) => setShowFrameEvents(event.target.checked)}
                >
                  {t("knowledgeNetwork.instanceGraphExpandFrameEvents")}
                </Checkbox>
                {timeEnabled ? (
                  <>
                    <Radio.Group
                      onChange={(event) => {
                        const mode = event.target.value as "point" | "range";
                        setTimeMode(mode);
                        setTimePlaying(false);
                        if (mode !== "point") setShowFrameEvents(false);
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
                      <input
                        aria-label={t("knowledgeNetwork.instanceGraphTimeline")}
                        className={styles.timeSlider}
                        max={Math.max(0, timeSnapshots.length - 1)}
                        min={0}
                        onChange={(event) => goToFrame(Number(event.target.value))}
                        step={1}
                        type="range"
                        value={activeFrameIndex}
                      />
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
                        setTimeMode("point");
                        setTimeAt(Number(value));
                        setTimePlaying(false);
                      }}
                      options={timeSnapshots.map((value, index) => ({
                        label: t("knowledgeNetwork.instanceGraphFrameOption", {
                          current: index + 1,
                          time: timelineDateTimeLabel(value),
                          total: timeSnapshots.length,
                        }),
                        value: String(value),
                      }))}
                      size="small"
                      value={String(activeFrameTime)}
                    />
                    {timeMode === "point" ? (
                      <AppButton
                        disabled={activeFrameIndex <= 0}
                        onClick={() => goToFrame(activeFrameIndex - 1)}
                        size="small"
                      >
                        {t("knowledgeNetwork.instanceGraphPreviousFrame")}
                      </AppButton>
                    ) : null}
                    <AppButton
                      icon={timePlaying ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                      onClick={togglePlayback}
                      size="small"
                    >
                      {timePlaying
                        ? t("knowledgeNetwork.instanceGraphTimePause")
                        : t("knowledgeNetwork.instanceGraphTimePlay")}
                    </AppButton>
                    {timeMode === "point" ? (
                      <AppButton
                        disabled={activeFrameIndex >= timeSnapshots.length - 1}
                        onClick={() => goToFrame(activeFrameIndex + 1)}
                        size="small"
                      >
                        {t("knowledgeNetwork.instanceGraphNextFrame")}
                      </AppButton>
                    ) : null}
                    <span className={styles.legendCount}>
                      {t(
                        timeMode === "point"
                          ? "knowledgeNetwork.instanceGraphTimePointCount"
                          : "knowledgeNetwork.instanceGraphTimeCount",
                        {
                          edges: timeEdges.length,
                          total: merged?.edges.length ?? 0,
                        },
                      )}
                    </span>
                  </>
                ) : null}
              </div>
              {projectedEventCount > 0 ? (
                <div className={styles.projectionNote}>
                  {showFrameEvents
                    ? t("knowledgeNetwork.instanceGraphEventProjectionExpanded")
                    : timeEnabled
                      ? t("knowledgeNetwork.instanceGraphEventProjection", {
                          count: projectedEventCount,
                        })
                      : t("knowledgeNetwork.instanceGraphEventProjectionHidden")}
                </div>
              ) : null}
              {timeEnabled && timeMode === "point" ? (
                <div className={styles.frameChanges}>
                  <strong className={styles.frameTitle}>
                    {t("knowledgeNetwork.instanceGraphFrameTitle", {
                      current: activeFrameIndex + 1,
                      time: timelineDateTimeLabel(activeFrameTime),
                      total: timeSnapshots.length,
                    })}
                  </strong>
                  {frameChangeItems.length === 0 ? (
                    <span className={styles.legendCount}>
                      {t("knowledgeNetwork.instanceGraphFrameNoChanges")}
                    </span>
                  ) : (
                    <>
                      <span className={styles.changeChip}>
                        {t("knowledgeNetwork.instanceGraphFrameChangesCount", {
                          count: frameChangeItems.length,
                        })}
                      </span>
                      <span className={styles.changeChip}>
                        {t("knowledgeNetwork.instanceGraphFrameNewRelations", {
                          count: frameChangeItems.length,
                        })}
                      </span>
                      {frameEndedCount > 0 ? (
                        <span className={styles.changeChip}>
                          {t("knowledgeNetwork.instanceGraphFrameEndedRelations", {
                            count: frameEndedCount,
                          })}
                        </span>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
              <div className={styles.graphWrap} ref={graphWrapRef}>
                {viewMode === "situation" && projectedEventCount > 0 && currentFrameImageUrl ? (
                  <InstanceSituationView
                    annotationHeight={currentFrameEvidence?.annotationHeight}
                    annotationWidth={currentFrameEvidence?.annotationWidth}
                    backgroundImageUrl={currentFrameImageUrl}
                    canGoNext={activeFrameIndex < timeSnapshots.length - 1}
                    canGoPrevious={activeFrameIndex > 0}
                    frameLabel={t("knowledgeNetwork.instanceGraphFrameOption", {
                      current: activeFrameIndex + 1,
                      time: timelineDateTimeLabel(activeFrameTime),
                      total: timeSnapshots.length,
                    })}
                    imageHeight={currentFrameEvidence?.imageHeight}
                    imageWidth={currentFrameEvidence?.imageWidth}
                    markers={situationMarkers}
                    observedShipCount={situationMarkers.length}
                    onNext={() => goToFrame(activeFrameIndex + 1)}
                    onPlayPause={togglePlayback}
                    onPrevious={() => goToFrame(activeFrameIndex - 1)}
                    onSelectNode={(nodeId) => {
                      setSelectedId(nodeId);
                      setSelectedEdgeId(null);
                      setSearchFocus({ nodeId: "", version: 0 });
                    }}
                    playing={timePlaying}
                    selectedNodeId={selectedId ?? undefined}
                    totalShipCount={totalShipCount}
                  />
                ) : viewMode === "tree" && hierarchy ? (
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
                    defaultShowIsolatedNodes={
                      !timeEnabled &&
                      (projectedEventCount > 0 || visibleCanvasGraph.edges.length === 0)
                    }
                    emphasizedNodeIds={emphasizedNodeIds}
                    edges={visibleCanvasGraph.edges}
                    emptyText={t("knowledgeNetwork.instanceGraphEmpty")}
                    focusNodeId={searchFocus.nodeId || undefined}
                    focusVersion={searchFocus.version || undefined}
                    height={graphSize.height}
                    initialOffsets={layoutStore.offsets}
                    initialView={layoutStore.view}
                    isolatedContext={timeEnabled && timeMode === "range" ? "frame" : "graph"}
                    key={networkId}
                    layoutEdges={visibleCanvasGraph.layoutEdges}
                    layoutNodes={visibleCanvasGraph.layoutNodes}
                    nodes={visibleCanvasGraph.nodes}
                    onEdgeSelect={(edge) => {
                      setSelectedEdgeId(edge ? edge.id : null);
                      setSelectedId(null);
                      setFocusOnly(false);
                    }}
                    onNodeSelect={(node) => {
                      setSelectedId(node ? node.id : null);
                      setSelectedEdgeId(null);
                      setSearchFocus({ nodeId: "", version: 0 });
                      setFocusOnly(false);
                    }}
                    onManualOffsetsChange={handleOffsetsChange}
                    onViewChange={handleViewChange}
                    rootEntityId={focusOnly ? (selectedId ?? undefined) : undefined}
                    resetToken={resetToken}
                    selectedEdgeId={selectedEdgeId ?? undefined}
                    selectedNodeId={selectedId ?? undefined}
                    validityAt={
                      timeEnabled && timeMode === "point" ? (timeAt ?? timeMin) : undefined
                    }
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
                  ? t("knowledgeNetwork.instanceGraphLimitNoteTruncated", {
                      per: INSTANCE_GRAPH_LIMITS.maxInstancesPerType,
                      total: INSTANCE_GRAPH_LIMITS.maxEdges,
                    })
                  : t("knowledgeNetwork.instanceGraphLimitNote", {
                      per: INSTANCE_GRAPH_LIMITS.maxInstancesPerType,
                      total: INSTANCE_GRAPH_LIMITS.maxEdges,
                    })}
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
                      onClick={() => {
                        setSelectedId(null);
                        setFocusOnly(false);
                      }}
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

                  <InstanceEvidenceGallery
                    instanceDisplay={selected.label}
                    instanceId={selected.id}
                    instanceRow={selected.row}
                    networkId={networkId}
                    objectTypeId={selected.objectTypeId}
                    objectTypeName={selected.objectTypeName}
                    refreshKey={evidenceRefreshKey}
                  />

                  {selectedEvidence ? (
                    <InstanceEvidenceCard
                      evidence={selectedEvidence.evidence}
                      locationLabel={selectedEvidence.locationLabel}
                      nodeLabel={selected.label}
                    />
                  ) : null}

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
                                aria-label={t("knowledgeNetwork.instanceRelationEdit")}
                                icon={<EditOutlined />}
                                size="small"
                                type="text"
                                onClick={() =>
                                  setRelationEditorEdge(
                                    merged?.edges.find((edge) => edge.id === item.id) ?? null,
                                  )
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
                      {t("knowledgeNetwork.linkNone")}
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
                          {item.sourceObjectTypeId === item.targetObjectTypeId ? (
                            <AppButton
                              size="small"
                              type="text"
                              onClick={() => setRelationEdit({
                                relationTypeId: item.id, node: selected, reverse: true,
                              })}
                            >
                              {t("knowledgeNetwork.linkReverse")}
                            </AppButton>
                          ) : null}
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
                  onEdit={() => setRelationEditorEdge(selectedEdge)}
                />
              ) : showFrameSummary ? (
                <aside className={styles.selectionPanel}>
                  <div className={styles.selectionHead}>
                    <div className={styles.sideTitle}>
                      {t("knowledgeNetwork.instanceGraphFrameSummaryTitle")}
                    </div>
                  </div>
                  <div className={styles.relationName}>
                    {t("knowledgeNetwork.instanceGraphFrameOption", {
                      current: activeFrameIndex + 1,
                      time: timelineDateTimeLabel(activeFrameTime),
                      total: timeSnapshots.length,
                    })}
                  </div>
                  <div className={styles.frameChangeStats}>
                    <span className={styles.changeChip}>
                      {t("knowledgeNetwork.instanceGraphFrameChangesCount", {
                        count: frameChangeItems.length,
                      })}
                    </span>
                    <span className={styles.changeChip}>
                      {t("knowledgeNetwork.instanceGraphFrameNewRelations", {
                        count: frameChangeItems.length,
                      })}
                    </span>
                    {frameEndedCount > 0 ? (
                      <span className={styles.changeChip}>
                        {t("knowledgeNetwork.instanceGraphFrameEndedRelations", {
                          count: frameEndedCount,
                        })}
                      </span>
                    ) : null}
                  </div>
                  {frameChangeItems.length === 0 ? (
                    <p className={styles.hint}>
                      {t("knowledgeNetwork.instanceGraphFrameNoChanges")}
                    </p>
                  ) : (
                    <ul className={styles.frameChangeList}>
                      {frameChangeItems.map((item) => (
                        <li key={item.id}>
                          <button
                            className={styles.frameChangeItem}
                            onClick={() => {
                              const nodeId =
                                showFrameEvents && item.eventNodeId
                                  ? item.eventNodeId
                                  : item.sourceId;
                              setSelectedId(nodeId);
                              setSelectedEdgeId(null);
                              setFocusOnly(false);
                              setSearchFocus((current) => ({
                                nodeId,
                                version: current.version + 1,
                              }));
                            }}
                            type="button"
                          >
                            <span className={styles.frameChangeRoute}>
                              {item.eventType ? `${item.eventType} · ` : ""}
                              {item.source} {item.fromLabel ? `${item.fromLabel} → ` : "→ "}
                              {item.target}
                            </span>
                            <span className={styles.frameChangeActivity}>{item.eventName}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </aside>
              ) : null}
            </section>
          </div>
        </>
      )}
      {relationEditorEdge ? (
        <InstanceRelationEditorModal
          edge={relationEditorEdge}
          networkId={networkId}
          nodes={merged?.nodes ?? []}
          relations={data?.relations ?? []}
          onClose={() => setRelationEditorEdge(null)}
          onSaved={() => void load()}
        />
      ) : null}
      {batchEvidenceOpen ? (
        <BatchImageEvidenceModal
          initialObjectTypeId={selected?.objectTypeId}
          networkId={networkId}
          onCancel={() => setBatchEvidenceOpen(false)}
          onCompleted={() => {
            setEvidenceRefreshKey((current) => current + 1);
            setBatchEvidenceOpen(false);
          }}
          open
        />
      ) : null}
      <InstanceEditorModal
        nodes={rawMerged?.nodes}
        networkId={networkId}
        onClose={() => {
          setEditor(null);
          setRelationEdit(null);
        }}
        onSaved={() => {
          void load(relationEdit?.node);
        }}
        relation={relationEdit}
        state={editor}
      />
    </div>
  );
}
