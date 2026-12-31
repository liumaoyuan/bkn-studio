/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { EmptyStatePanel } from "@/framework/ui/common/EmptyStatePanel";
import { entityTypeLabel } from "@/modules/report-graph/scenes/display-labels";
import {
  edgeTemporalState,
  type SharedTemporalContext,
} from "@/modules/report-graph/scenes/temporal";
import type {
  GraphEdge,
  GraphNode,
  ReportDerivedState,
} from "@/modules/report-graph/types/report-graph";

import styles from "./ReportGraphGraph.module.css";

const TYPE_COLORS: Record<string, string> = {
  Person: "#1677ff",
  Organization: "#722ed1",
  Location: "#13c2c2",
  Facility: "#fa8c16",
  Equipment: "#eb2f96",
  Event: "#52c41a",
  Report: "#595959",
  Role: "#d48806",
  Evidence: "#8c8c8c",
  Assertion: "#597ef7",
  ReportChunk: "#a0d911",
  Alias: "#d4b106",
  TimePoint: "#08979c",
  Other: "#8c8c8c",
};

const VIEW_WIDTH = 900;
const VIEW_HEIGHT = 540;

type Position = {
  x: number;
  y: number;
};

type ViewTransform = {
  x: number;
  y: number;
  zoom: number;
};

type DragState =
  | {
      kind: "node";
      nodeId: string;
      offsetX: number;
      offsetY: number;
      startClientX: number;
      startClientY: number;
      dragging: boolean;
    }
  | {
      kind: "canvas";
      clientX: number;
      clientY: number;
      originX: number;
      originY: number;
      startClientX: number;
      startClientY: number;
      dragging: boolean;
    };

type ReportGraphGraphProps = {
  alwaysVisibleNodeIds?: ReadonlySet<string>;
  derivedStates?: ReportDerivedState[];
  emptyText: string;
  edges: GraphEdge[];
  layoutKey?: string;
  nodes: GraphNode[];
  onEdgeSelect?: (edge: GraphEdge) => void;
  onNodeSelect?: (node: GraphNode) => void;
  rootEntityId: string;
  selectedEdgeId?: string;
  showAllNodes?: boolean;
  temporalContext?: SharedTemporalContext;
  temporalHint?: string;
};

function graphDegrees(nodes: GraphNode[], edges: GraphEdge[]) {
  const degrees = new Map(nodes.map((node) => [node.id, 0]));
  for (const edge of edges) {
    if (degrees.has(edge.source)) {
      degrees.set(edge.source, (degrees.get(edge.source) ?? 0) + 1);
    }
    if (edge.target && degrees.has(edge.target)) {
      degrees.set(edge.target, (degrees.get(edge.target) ?? 0) + 1);
    }
  }
  return degrees;
}

function selectLayoutRoot(nodes: GraphNode[], edges: GraphEdge[], rootEntityId: string) {
  const explicit = rootEntityId ? nodes.find((node) => node.id === rootEntityId) : undefined;
  if (explicit) {
    return explicit;
  }
  const degrees = graphDegrees(nodes, edges);
  return (
    [...nodes].sort(
      (left, right) =>
        (degrees.get(right.id) ?? 0) - (degrees.get(left.id) ?? 0) ||
        right.confidence - left.confidence,
    )[0] ?? nodes[0]
  );
}

function splitLabelLines(label: string, maxCharacters: number) {
  const characters = Array.from(label.trim());
  if (characters.length === 0) {
    return [""];
  }
  const lines: string[] = [];
  for (let index = 0; index < characters.length; index += maxCharacters) {
    lines.push(characters.slice(index, index + maxCharacters).join(""));
  }
  return lines;
}

function truncateLabel(label: string, maxCharacters: number) {
  const characters = Array.from(label.trim());
  if (characters.length <= maxCharacters) {
    return label.trim();
  }
  return `${characters.slice(0, maxCharacters).join("")}…`;
}

function layoutNodes(
  nodes: GraphNode[],
  edges: GraphEdge[],
  rootEntityId: string,
): Record<string, Position> {
  const root = selectLayoutRoot(nodes, edges, rootEntityId);
  if (!root) {
    return {};
  }
  const result: Record<string, Position> = {
    [root.id]: { x: VIEW_WIDTH / 2, y: VIEW_HEIGHT / 2 },
  };
  const others = nodes.filter((node) => node.id !== root.id);
  const radiusX = others.length > 14 ? 355 : others.length > 7 ? 305 : 225;
  const radiusY = others.length > 14 ? 220 : others.length > 7 ? 185 : 140;
  let ringStart = 0;
  let ringIndex = 0;
  const rings =
    others.length > 16
      ? [
          { size: 10, scale: 0.62 },
          { size: 16, scale: 0.9 },
          { size: Number.POSITIVE_INFINITY, scale: 1.16 },
        ]
      : [{ size: Number.POSITIVE_INFINITY, scale: 1 }];
  let ring = rings[0];
  others.forEach((node, index) => {
    while (ringStart + ring.size <= index) {
      ringStart += ring.size;
      ringIndex += 1;
      ring = rings[Math.min(rings.length - 1, ringIndex)];
    }
    const ringNodes = Math.min(ring.size, others.length - ringStart);
    const itemIndex = index - ringStart;
    const itemAngle = -Math.PI / 2 + (itemIndex / Math.max(1, ringNodes)) * Math.PI * 2;
    result[node.id] = {
      x: VIEW_WIDTH / 2 + Math.cos(itemAngle) * radiusX * ring.scale,
      y: VIEW_HEIGHT / 2 + Math.sin(itemAngle) * radiusY * ring.scale,
    };
  });
  return result;
}

function organicLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  rootEntityId: string,
): Record<string, Position> {
  const result = layoutNodes(nodes, edges, rootEntityId);
  const root = selectLayoutRoot(nodes, edges, rootEntityId);
  if (!root) {
    return result;
  }
  const nodeIds = new Set(nodes.map((node) => node.id));
  const graphEdges = edges.filter(
    (edge) =>
      nodeIds.has(edge.source) && Boolean(edge.target) && nodeIds.has(edge.target as string),
  );
  const iterations = nodes.length > 60 ? 24 : nodes.length > 28 ? 42 : 72;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const forces = Object.fromEntries(nodes.map((node) => [node.id, { x: 0, y: 0 }])) as Record<
      string,
      Position
    >;
    for (let leftIndex = 0; leftIndex < nodes.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < nodes.length; rightIndex += 1) {
        const left = nodes[leftIndex];
        const right = nodes[rightIndex];
        const deltaX = result[right.id].x - result[left.id].x;
        const deltaY = result[right.id].y - result[left.id].y;
        const distance = Math.max(1, Math.hypot(deltaX, deltaY));
        const push = distance < 82 ? (82 - distance) * 0.14 : 1300 / (distance * distance);
        const unitX = deltaX / distance;
        const unitY = deltaY / distance;
        forces[left.id].x -= unitX * push;
        forces[left.id].y -= unitY * push;
        forces[right.id].x += unitX * push;
        forces[right.id].y += unitY * push;
      }
    }
    for (const edge of graphEdges) {
      const targetId = edge.target as string;
      const deltaX = result[targetId].x - result[edge.source].x;
      const deltaY = result[targetId].y - result[edge.source].y;
      const distance = Math.max(1, Math.hypot(deltaX, deltaY));
      const pull = (distance - 145) * 0.016;
      const unitX = deltaX / distance;
      const unitY = deltaY / distance;
      forces[edge.source].x += unitX * pull;
      forces[edge.source].y += unitY * pull;
      forces[targetId].x -= unitX * pull;
      forces[targetId].y -= unitY * pull;
    }
    for (const node of nodes) {
      if (node.id === root.id) {
        result[node.id] = { x: VIEW_WIDTH / 2, y: VIEW_HEIGHT / 2 };
        continue;
      }
      const force = forces[node.id];
      const centerPullX = (VIEW_WIDTH / 2 - result[node.id].x) * 0.003;
      const centerPullY = (VIEW_HEIGHT / 2 - result[node.id].y) * 0.003;
      result[node.id] = {
        x: Math.max(
          74,
          Math.min(VIEW_WIDTH - 74, result[node.id].x + (force.x + centerPullX) * 0.55),
        ),
        y: Math.max(
          62,
          Math.min(VIEW_HEIGHT - 68, result[node.id].y + (force.y + centerPullY) * 0.55),
        ),
      };
    }
  }
  return result;
}

function isEvidenceSourceNode(node: GraphNode) {
  return ["evidence", "report", "report_chunk"].includes(node.kind);
}

function evidenceLaneLayout(nodes: GraphNode[]): Record<string, Position> {
  const evidenceNodes = nodes.filter(isEvidenceSourceNode);
  const assertionNodes = nodes.filter((node) => ["assertion", "alias", "time"].includes(node.kind));
  const semanticNodes = nodes.filter(
    (node) => !isEvidenceSourceNode(node) && !["assertion", "alias", "time"].includes(node.kind),
  );
  const result: Record<string, Position> = {};

  const placeInLane = (group: GraphNode[], top: number, bottom: number, maxColumns: number) => {
    if (group.length === 0) {
      return;
    }
    const columns = Math.min(maxColumns, Math.max(1, Math.ceil(Math.sqrt(group.length * 2))));
    const rows = Math.ceil(group.length / columns);
    const horizontalStep = 820 / columns;
    const verticalStep = (bottom - top) / Math.max(1, rows);
    group.forEach((node, index) => {
      const row = Math.floor(index / columns);
      const column = index % columns;
      result[node.id] = {
        x: 40 + horizontalStep * (column + 0.5),
        y: top + verticalStep * (row + 0.5),
      };
    });
  };

  placeInLane(evidenceNodes, 42, 178, 9);
  placeInLane(assertionNodes, 218, 354, 9);
  placeInLane(semanticNodes, 394, 526, 10);
  return result;
}

export function ReportGraphGraph({
  alwaysVisibleNodeIds,
  derivedStates = [],
  edges,
  emptyText,
  layoutKey = "",
  nodes,
  onEdgeSelect,
  onNodeSelect,
  rootEntityId,
  selectedEdgeId,
  showAllNodes = false,
  temporalContext,
  temporalHint,
}: ReportGraphGraphProps) {
  const { t, i18n } = useTranslation();
  const displayLocale = i18n.language || "zh-CN";
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pointerSelectedNodeRef = useRef("");
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [view, setView] = useState<ViewTransform>({ x: 0, y: 0, zoom: 1 });
  const [hoveredNodeId, setHoveredNodeId] = useState("");
  const [showAllLabels, setShowAllLabels] = useState(true);
  const [showIsolatedNodes, setShowIsolatedNodes] = useState(showAllNodes);
  const lastLayoutKeyRef = useRef("");
  const evidenceExpandedGraph = nodes.some((node) => !["entity", "event"].includes(node.kind));
  const evidenceOverviewLayout = evidenceExpandedGraph && !rootEntityId;
  const currentNodeIds = new Set(nodes.map((node) => node.id));
  const edgeLayerKey = edges.map((edge) => edge.id).join("|");
  const nodeLayerKey = nodes.map((node) => node.id).join("|");

  useEffect(() => {
    const identity =
      layoutKey ||
      [
        rootEntityId,
        evidenceOverviewLayout ? "evidence" : "organic",
        showAllNodes ? "all" : "visible",
      ].join("|");
    const structuralChange = lastLayoutKeyRef.current !== identity;
    setPositions((current) => {
      if (structuralChange || Object.keys(current).length === 0) {
        return evidenceOverviewLayout
          ? evidenceLaneLayout(nodes)
          : organicLayout(nodes, edges, rootEntityId);
      }
      // Playback and auto-refresh preserve existing positions. Only genuinely
      // new nodes need a deterministic incremental position.
      const fallbackLayout = evidenceOverviewLayout
        ? evidenceLaneLayout(nodes)
        : layoutNodes(nodes, edges, rootEntityId);
      const merged: Record<string, Position> = {};
      for (const node of nodes) {
        merged[node.id] = current[node.id] ??
          fallbackLayout[node.id] ?? {
            x: VIEW_WIDTH / 2,
            y: VIEW_HEIGHT / 2,
          };
      }
      return merged;
    });
    if (structuralChange) {
      setView({ x: 0, y: 0, zoom: 1 });
      setHoveredNodeId("");
      setShowAllLabels(true);
      setShowIsolatedNodes(showAllNodes);
      pointerSelectedNodeRef.current = "";
      lastLayoutKeyRef.current = identity;
    }
  }, [
    edges,
    edgeLayerKey,
    evidenceExpandedGraph,
    evidenceOverviewLayout,
    layoutKey,
    nodes,
    nodeLayerKey,
    rootEntityId,
    showAllNodes,
  ]);

  if (nodes.length === 0) {
    return <EmptyStatePanel title={emptyText} />;
  }

  const layoutRoot = selectLayoutRoot(nodes, edges, rootEntityId) ?? nodes[0];
  const visualRoot = rootEntityId ? nodes.find((node) => node.id === rootEntityId) : undefined;
  const denseGraph = evidenceExpandedGraph || nodes.length > 20 || edges.length > 18;
  const nodeDegrees = graphDegrees(nodes, edges);
  const displayNodes = showIsolatedNodes
    ? nodes
    : nodes.filter(
        (node) =>
          node.id === rootEntityId ||
          (node.is_manual && (!alwaysVisibleNodeIds || alwaysVisibleNodeIds.has(node.id))) ||
          (nodeDegrees.get(node.id) ?? 0) > 0,
      );
  const labelCandidates = evidenceExpandedGraph
    ? displayNodes.filter((node) => !isEvidenceSourceNode(node))
    : displayNodes;
  const defaultLabelIds = new Set(
    [...labelCandidates]
      .filter((node) => (nodeDegrees.get(node.id) ?? 0) > 0)
      .sort(
        (left, right) =>
          (nodeDegrees.get(right.id) ?? 0) - (nodeDegrees.get(left.id) ?? 0) ||
          right.confidence - left.confidence,
      )
      .slice(0, evidenceExpandedGraph ? 20 : 16)
      .map((node) => node.id),
  );
  const isolatedCount = nodes.filter(
    (node) => !node.is_manual && (nodeDegrees.get(node.id) ?? 0) === 0,
  ).length;
  const highlightedNodeIds = new Set<string>();
  if (hoveredNodeId) {
    highlightedNodeIds.add(hoveredNodeId);
    for (const edge of edges) {
      if (edge.source === hoveredNodeId && edge.target) {
        highlightedNodeIds.add(edge.target);
      }
      if (edge.target === hoveredNodeId) {
        highlightedNodeIds.add(edge.source);
      }
    }
  }
  const viewportPadding = 80 / view.zoom;
  const viewportLeft = -view.x / view.zoom - viewportPadding;
  const viewportTop = -view.y / view.zoom - viewportPadding;
  const viewportRight = (VIEW_WIDTH - view.x) / view.zoom + viewportPadding;
  const viewportBottom = (VIEW_HEIGHT - view.y) / view.zoom + viewportPadding;
  const viewportNodes = displayNodes.filter((node) => {
    if (node.id === layoutRoot.id) {
      return true;
    }
    const position = positions[node.id];
    return Boolean(
      position &&
      position.x >= viewportLeft &&
      position.x <= viewportRight &&
      position.y >= viewportTop &&
      position.y <= viewportBottom,
    );
  });
  const viewportNodeIds = new Set(viewportNodes.map((node) => node.id));
  const visibleDerivedStates = derivedStates.filter((state) =>
    currentNodeIds.has(state.subject_entity_id),
  );
  const derivedBySubject = new Map<string, ReportDerivedState[]>();
  for (const state of visibleDerivedStates) {
    const items = derivedBySubject.get(state.subject_entity_id) ?? [];
    if (items.length < 2) {
      items.push(state);
      derivedBySubject.set(state.subject_entity_id, items);
    }
  }

  const clientToGraph = (clientX: number, clientY: number): Position => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) {
      return { x: 0, y: 0 };
    }
    const x = ((clientX - rect.left) / rect.width) * VIEW_WIDTH;
    const y = ((clientY - rect.top) / rect.height) * VIEW_HEIGHT;
    return {
      x: (x - view.x) / view.zoom,
      y: (y - view.y) / view.zoom,
    };
  };

  const zoomBy = (factor: number) => {
    setView((current) => {
      const nextZoom = Math.max(0.5, Math.min(2.5, current.zoom * factor));
      const centerX = VIEW_WIDTH / 2;
      const centerY = VIEW_HEIGHT / 2;
      const graphX = (centerX - current.x) / current.zoom;
      const graphY = (centerY - current.y) / current.zoom;
      return {
        zoom: nextZoom,
        x: centerX - graphX * nextZoom,
        y: centerY - graphY * nextZoom,
      };
    });
  };

  const fitView = () => {
    const points = displayNodes
      .map((node) => positions[node.id])
      .filter((position): position is Position => Boolean(position));
    if (!points.length) {
      setView({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const minX = Math.min(...points.map((point) => point.x));
    const maxX = Math.max(...points.map((point) => point.x));
    const minY = Math.min(...points.map((point) => point.y));
    const maxY = Math.max(...points.map((point) => point.y));
    const padding = 86;
    const width = Math.max(1, maxX - minX + padding * 2);
    const height = Math.max(1, maxY - minY + padding * 2);
    const zoom = Math.max(0.5, Math.min(2.5, VIEW_WIDTH / width, VIEW_HEIGHT / height));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setView({
      zoom,
      x: VIEW_WIDTH / 2 - centerX * zoom,
      y: VIEW_HEIGHT / 2 - centerY * zoom,
    });
  };

  const beginNodeDrag = (node: GraphNode, event: React.PointerEvent<SVGGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const position = positions[node.id];
    if (!position) {
      return;
    }
    const point = clientToGraph(event.clientX, event.clientY);
    dragRef.current = {
      kind: "node",
      nodeId: node.id,
      offsetX: point.x - position.x,
      offsetY: point.y - position.y,
      startClientX: event.clientX,
      startClientY: event.clientY,
      dragging: false,
    };
    svgRef.current?.setPointerCapture?.(event.pointerId);
  };

  const beginCanvasDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) {
      return;
    }
    dragRef.current = {
      kind: "canvas",
      clientX: event.clientX,
      clientY: event.clientY,
      originX: view.x,
      originY: view.y,
      startClientX: event.clientX,
      startClientY: event.clientY,
      dragging: false,
    };
    svgRef.current?.setPointerCapture?.(event.pointerId);
  };

  const movePointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    if (
      !drag.dragging &&
      Math.hypot(event.clientX - drag.startClientX, event.clientY - drag.startClientY) < 4
    ) {
      return;
    }
    drag.dragging = true;
    if (drag.kind === "canvas") {
      setView((current) => ({
        ...current,
        x: drag.originX + event.clientX - drag.clientX,
        y: drag.originY + event.clientY - drag.clientY,
      }));
      return;
    }
    const point = clientToGraph(event.clientX, event.clientY);
    setPositions((current) => ({
      ...current,
      [drag.nodeId]: {
        x: point.x - drag.offsetX,
        y: point.y - drag.offsetY,
      },
    }));
  };

  const endPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (svgRef.current?.hasPointerCapture?.(event.pointerId)) {
      svgRef.current.releasePointerCapture?.(event.pointerId);
    }
    dragRef.current = null;
    if (drag?.kind === "node") {
      if (drag.dragging) {
        pointerSelectedNodeRef.current = drag.nodeId;
      } else {
        const node = nodes.find((item) => item.id === drag.nodeId);
        if (node) {
          pointerSelectedNodeRef.current = node.id;
          onNodeSelect?.(node);
        }
      }
    }
  };

  const renderedEdges = edges.flatMap((edge) => {
    const source = positions[edge.source];
    const target = edge.target ? positions[edge.target] : null;
    if (
      !currentNodeIds.has(edge.source) ||
      !edge.target ||
      !currentNodeIds.has(edge.target) ||
      !source ||
      !target ||
      !viewportNodeIds.has(edge.source) ||
      !viewportNodeIds.has(edge.target)
    ) {
      return [];
    }
    const midpoint = {
      x: (source.x + target.x) / 2,
      y: (source.y + target.y) / 2,
    };
    const deltaX = target.x - source.x;
    const deltaY = target.y - source.y;
    const distance = Math.max(1, Math.hypot(deltaX, deltaY));
    const curveDirection =
      [...edge.id].reduce((total, character) => total + character.charCodeAt(0), 0) % 2 === 0
        ? 1
        : -1;
    const curveOffset =
      Math.min(
        evidenceOverviewLayout ? 14 : 32,
        (evidenceOverviewLayout ? 5 : 12) + distance * 0.035,
      ) * curveDirection;
    const control = {
      x: midpoint.x + (-deltaY / distance) * curveOffset,
      y: midpoint.y + (deltaX / distance) * curveOffset,
    };
    const labelPoint = {
      x: source.x * 0.25 + control.x * 0.5 + target.x * 0.25,
      y: source.y * 0.25 + control.y * 0.5 + target.y * 0.25,
    };
    const edgeHighlighted =
      Boolean(hoveredNodeId) && (edge.source === hoveredNodeId || edge.target === hoveredNodeId);
    const sourceLabel = nodes.find((node) => node.id === edge.source)?.label ?? edge.source;
    const targetLabel = nodes.find((node) => node.id === edge.target)?.label ?? edge.target ?? "";
    const temporalState = temporalContext ? edgeTemporalState(edge, temporalContext) : undefined;
    const validityText = edge.valid_from
      ? `${new Date(edge.valid_from).toLocaleString()} – ${
          edge.valid_to ? new Date(edge.valid_to).toLocaleString() : "…"
        }`
      : edge.occurred_at
        ? new Date(edge.occurred_at).toLocaleString()
        : "";
    return [
      {
        edge,
        source,
        target,
        control,
        labelPoint,
        edgeSelected: edge.id === selectedEdgeId,
        edgeHighlighted,
        sourceLabel,
        targetLabel,
        temporalState,
        validityText,
      },
    ];
  });

  return (
    <div className={styles.graphShell}>
      <div className={styles.graphToolbar} aria-label={t("reportGraph.graph.toolbarLabel")}>
        <button
          aria-label={t("reportGraph.graph.zoomIn")}
          type="button"
          onClick={() => zoomBy(1.2)}
        >
          +
        </button>
        <button
          aria-label={t("reportGraph.graph.zoomOut")}
          type="button"
          onClick={() => zoomBy(1 / 1.2)}
        >
          −
        </button>
        <button
          aria-label={t("reportGraph.graph.fitAllNodes")}
          className={styles.labelToggle}
          type="button"
          onClick={fitView}
        >
          {t("reportGraph.graph.fitView")}
        </button>
        {denseGraph ? (
          <button
            aria-pressed={showAllLabels}
            className={styles.labelToggle}
            type="button"
            onClick={() => setShowAllLabels((current) => !current)}
          >
            {showAllLabels
              ? t("reportGraph.graph.compactLabels")
              : t("reportGraph.graph.showAllNames")}
          </button>
        ) : null}
        {isolatedCount ? (
          <button
            aria-pressed={showIsolatedNodes}
            className={styles.labelToggle}
            type="button"
            onClick={() => setShowIsolatedNodes((current) => !current)}
          >
            {showIsolatedNodes
              ? t("reportGraph.graph.hideIsolated")
              : t("reportGraph.graph.showIsolated", { count: isolatedCount })}
          </button>
        ) : null}
        <button
          className={styles.resetButton}
          type="button"
          onClick={() => {
            setPositions(organicLayout(nodes, edges, rootEntityId));
            setView({ x: 0, y: 0, zoom: 1 });
          }}
        >
          {t("reportGraph.graph.resetLayout")}
        </button>
      </div>
      <svg
        ref={svgRef}
        aria-label={t("reportGraph.graph.canvasLabel")}
        preserveAspectRatio="xMidYMid meet"
        className={`${styles.graph} ${evidenceOverviewLayout ? styles.evidenceGraph : ""} ${
          denseGraph ? styles.denseGraph : ""
        }`}
        role="img"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        onPointerDown={beginCanvasDrag}
        onPointerMove={movePointer}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onWheel={(event) => {
          event.preventDefault();
          zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1);
        }}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {evidenceOverviewLayout ? (
            <g className={styles.evidenceLanes} aria-hidden="true">
              <rect x={20} y={20} width={860} height={176} rx={12} />
              <rect x={20} y={198} width={860} height={174} rx={12} />
              <rect x={20} y={374} width={860} height={156} rx={12} />
              <text x={34} y={38}>
                {t("reportGraph.graph.evidenceLane")}
              </text>
              <text x={34} y={216}>
                {t("reportGraph.graph.relationLane")}
              </text>
              <text x={34} y={392}>
                {t("reportGraph.graph.entityLane")}
              </text>
            </g>
          ) : null}
          <g key={`edges:${edgeLayerKey}`} className={styles.edges}>
            {renderedEdges.map(
              ({
                edge,
                source,
                target,
                control,
                edgeSelected,
                edgeHighlighted,
                sourceLabel,
                targetLabel,
                temporalState,
                validityText,
              }) => (
                <g
                  aria-label={t("reportGraph.graph.edgeSelectLabel", {
                    source: sourceLabel,
                    relation: edge.label,
                    target: targetLabel,
                  })}
                  className={`${styles.edge} ${edgeSelected ? styles.edgeSelected : ""}`}
                  data-edge-id={edge.id}
                  key={edge.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    onEdgeSelect?.(edge);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onEdgeSelect?.(edge);
                    }
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  role="button"
                  tabIndex={0}
                >
                  <path
                    className={styles.edgeHitArea}
                    d={`M ${source.x} ${source.y} Q ${control.x} ${control.y} ${target.x} ${target.y}`}
                  />
                  <path
                    className={`${styles.edgeLine} ${edgeSelected ? styles.edgeFocused : ""} ${
                      hoveredNodeId
                        ? edgeHighlighted
                          ? styles.edgeFocused
                          : styles.edgeDimmed
                        : ""
                    }`}
                    data-kind={edge.kind}
                    data-validity={temporalState}
                    d={`M ${source.x} ${source.y} Q ${control.x} ${control.y} ${target.x} ${target.y}`}
                  >
                    <title>
                      {edge.label} · {edge.confidence.toFixed(2)} · {edge.modality} ·{" "}
                      {validityText || t("reportGraph.graph.edgeNoTime")}
                      {temporalState ? ` · ${temporalState}` : ""}
                      {edge.evidence_ids?.length === 1
                        ? ` · ${t("reportGraph.graph.edgeOneEvidence")}`
                        : edge.evidence_ids?.length
                          ? ` · ${t("reportGraph.graph.edgeEvidenceAvailable")}`
                          : edge.assertion_id
                            ? ` · ${t("reportGraph.graph.edgeEvidenceFromDetail")}`
                            : ""}
                    </title>
                  </path>
                </g>
              ),
            )}
            {renderedEdges.map(({ edge, labelPoint, edgeSelected, edgeHighlighted }) =>
              denseGraph && !edgeHighlighted && !edgeSelected ? null : (
                <text
                  className={`${styles.edgeLabel} ${edgeSelected ? styles.edgeLabelSelected : ""}`}
                  data-edge-label-id={edge.id}
                  key={`${edge.id}:label`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onEdgeSelect?.(edge);
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  x={labelPoint.x}
                  y={labelPoint.y - 6}
                >
                  {edge.label}
                </text>
              ),
            )}
          </g>
          <g key={`nodes:${nodeLayerKey}`}>
            {viewportNodes.map((node, nodeIndex) => {
              const position = positions[node.id];
              if (!position) {
                return null;
              }
              const color = TYPE_COLORS[node.entity_type] ?? TYPE_COLORS.Other;
              const isRoot = node.id === visualRoot?.id;
              const expandedLabel = isRoot || hoveredNodeId === node.id;
              const labelLines = expandedLabel
                ? splitLabelLines(node.label, isRoot ? 20 : 24)
                : [truncateLabel(node.label, denseGraph ? 10 : 18)];
              const longestLine = Math.max(...labelLines.map((line) => line.length));
              const labelWidth = Math.max(54, Math.min(340, longestLine * 12 + 20));
              const labelHeight = labelLines.length * 15 + 6;
              const degree = nodeDegrees.get(node.id) ?? 0;
              const related = !hoveredNodeId || highlightedNodeIds.has(node.id);
              const nodeRadius = isRoot
                ? 25
                : evidenceOverviewLayout
                  ? Math.min(18, 11 + degree * 0.8)
                  : Math.min(22, 14 + degree * 1.4);
              const labelAbove =
                nodeIndex % 3 === 0 ? position.y >= VIEW_HEIGHT / 2 : position.y < VIEW_HEIGHT / 2;
              const labelOffset = degree > 20 ? 39 : 34;
              const firstLineY =
                (labelAbove ? -labelOffset : labelOffset + 2) -
                (labelAbove ? (labelLines.length - 1) * 15 : 0);
              const showLabel =
                !denseGraph ||
                showAllLabels ||
                isRoot ||
                hoveredNodeId === node.id ||
                defaultLabelIds.has(node.id);
              const nodeDerivedStates =
                denseGraph && !showAllLabels && !isRoot && hoveredNodeId !== node.id
                  ? []
                  : (derivedBySubject.get(node.id)?.slice(0, 2) ?? []);
              const derivedStartY = labelAbove ? labelOffset + labelHeight + 4 : -(labelOffset + 8);
              return (
                <g
                  className={`${styles.node} ${degree === 0 ? styles.nodeIsolated : ""} ${
                    hoveredNodeId ? (related ? styles.nodeRelated : styles.nodeDimmed) : ""
                  }`}
                  aria-label={t("reportGraph.graph.nodeLabel", {
                    label: node.label,
                  })}
                  data-root={isRoot || undefined}
                  key={node.id}
                  onPointerDown={(event) => beginNodeDrag(node, event)}
                  onPointerEnter={() => setHoveredNodeId(node.id)}
                  onPointerLeave={() => setHoveredNodeId("")}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (pointerSelectedNodeRef.current === node.id) {
                      pointerSelectedNodeRef.current = "";
                      return;
                    }
                    pointerSelectedNodeRef.current = "";
                    onNodeSelect?.(node);
                  }}
                  role="button"
                  tabIndex={0}
                  transform={`translate(${position.x}, ${position.y})`}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      onNodeSelect?.(node);
                    }
                  }}
                >
                  {isRoot ? <circle className={styles.rootHalo} r={31} /> : null}
                  <circle className={styles.nodeCircle} fill={color} r={nodeRadius} />
                  {showLabel ? (
                    <>
                      {expandedLabel || isRoot ? (
                        <rect
                          className={styles.nodeLabelBackground}
                          height={labelHeight}
                          rx={7}
                          width={labelWidth}
                          x={-labelWidth / 2}
                          y={firstLineY - 14}
                        />
                      ) : null}
                      <text className={styles.nodeLabel} textAnchor="middle" y={firstLineY}>
                        {labelLines.map((line, lineIndex) => (
                          <tspan
                            dy={lineIndex === 0 ? 0 : 15}
                            key={`${node.id}-${lineIndex}`}
                            x={0}
                          >
                            {line}
                          </tspan>
                        ))}
                      </text>
                    </>
                  ) : null}
                  {nodeDerivedStates.map((state, derivedIndex) => {
                    const label = truncateLabel(
                      t("reportGraph.graph.derivedPrefix", {
                        title: state.state_type || state.title,
                      }),
                      18,
                    );
                    const width = Math.max(86, Math.min(220, label.length * 11 + 22));
                    const y = derivedStartY + (labelAbove ? 1 : -1) * derivedIndex * 21;
                    return (
                      <g
                        className={styles.derivedBadge}
                        key={`${node.id}-derived-${state.id}`}
                        transform={`translate(${-width / 2}, ${y})`}
                      >
                        <rect
                          className={styles.derivedBadgeRect}
                          height={18}
                          rx={9}
                          width={width}
                        />
                        <text
                          className={styles.derivedBadgeText}
                          textAnchor="middle"
                          x={width / 2}
                          y={12}
                        >
                          {label}
                        </text>
                        <title>
                          {t("reportGraph.graph.derivedTitle", {
                            title: state.title,
                            explanation: state.explanation,
                            version: state.rule_version,
                          })}
                        </title>
                      </g>
                    );
                  })}
                  <title>
                    {node.label} · {entityTypeLabel(node.entity_type, displayLocale)} ·{" "}
                    {t(`reportGraph.status.${node.status}`, {
                      defaultValue: node.status,
                    })}
                  </title>
                </g>
              );
            })}
          </g>
          {displayNodes.length === 0 ? (
            <text
              className={styles.emptyGraphLabel}
              textAnchor="middle"
              x={VIEW_WIDTH / 2}
              y={VIEW_HEIGHT / 2}
            >
              {t("reportGraph.graph.emptyTemporal")}
            </text>
          ) : null}
        </g>
      </svg>
      <div className={styles.graphHint}>
        {t("reportGraph.graph.hintDrag", {
          visible: viewportNodes.length,
          total: displayNodes.length,
        })}
        {evidenceOverviewLayout
          ? ` · ${t("reportGraph.graph.hintEvidenceOverview")}`
          : denseGraph
            ? ` · ${t("reportGraph.graph.hintDense")}`
            : ""}
        {temporalHint ? ` · ${temporalHint}` : ""}
        {visibleDerivedStates.length
          ? ` · ${t("reportGraph.graph.hintDerived", {
              count: visibleDerivedStates.length,
            })}`
          : ""}
        {isolatedCount
          ? showIsolatedNodes
            ? ` · ${t("reportGraph.graph.hintIsolated", {
                count: isolatedCount,
              })}`
            : ` · ${t("reportGraph.graph.hintIsolatedHidden", {
                count: isolatedCount,
              })}`
          : ""}
      </div>
    </div>
  );
}
