/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";

import { EmptyStatePanel } from "@/framework/ui/common/EmptyStatePanel";
import { instancePaletteFor } from "@/modules/knowledge-network/components/copilot/ontology-graph.palette";
import { collectLinkedFlowNodeIds } from "@/modules/knowledge-network/services/instance-graph.flow";
import {
  type InstanceGraphEdge,
  type InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";

import {
  buildInstanceCanvasGraph,
  type InstanceCanvasEdge,
  type InstanceCanvasNode,
} from "./instance-graph-canvas.model";
import {
  fitPositionsToCanvas,
  organicLargeGraphLayout,
  placeNodeLabels,
  selectVisibleEdgeLabelIds,
} from "./instance-graph-canvas.layout";
import styles from "./InstanceGraphCanvas.module.css";

type Position = { x: number; y: number };
type ViewTransform = { x: number; y: number; zoom: number };

type DragState =
  | {
      kind: "node";
      nodeId: string;
      offsetX: number;
      offsetY: number;
      position?: Position;
      startClientX: number;
      startClientY: number;
      dragging: boolean;
    }
  | {
      kind: "canvas";
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
      dragging: boolean;
    };

type InstanceGraphCanvasProps = {
  defaultShowIsolatedNodes?: boolean;
  emphasizedNodeIds?: readonly string[];
  edges: readonly InstanceGraphEdge[];
  emptyText: string;
  focusNodeId?: string;
  focusVersion?: number;
  height?: number;
  initialOffsets?: Record<string, Position>;
  initialView?: { zoom: number; pan: Position };
  isolatedContext?: "graph" | "frame";
  layoutEdges?: readonly InstanceGraphEdge[];
  layoutNodes?: readonly InstanceGraphNode[];
  nodes: readonly InstanceGraphNode[];
  onEdgeSelect?: (edge: InstanceGraphEdge | null) => void;
  onNodeSelect?: (node: InstanceGraphNode | null) => void;
  onManualOffsetsChange?: (offsets: Record<string, Position>) => void;
  onViewChange?: (view: { zoom: number; pan: Position }) => void;
  resetToken?: number;
  rootEntityId?: string;
  selectedEdgeId?: string;
  selectedNodeId?: string;
  validityAt?: number;
  width?: number;
};

function graphDegrees(nodes: InstanceCanvasNode[], edges: InstanceCanvasEdge[]) {
  const degrees = new Map(nodes.map((node) => [node.id, 0]));
  for (const edge of edges) {
    if (degrees.has(edge.source)) {
      degrees.set(edge.source, (degrees.get(edge.source) ?? 0) + 1);
    }
    if (degrees.has(edge.target)) {
      degrees.set(edge.target, (degrees.get(edge.target) ?? 0) + 1);
    }
  }
  return degrees;
}

function selectLayoutRoot(
  nodes: InstanceCanvasNode[],
  edges: InstanceCanvasEdge[],
  rootEntityId: string,
) {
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
  nodes: InstanceCanvasNode[],
  edges: InstanceCanvasEdge[],
  rootEntityId: string,
  width: number,
  height: number,
): Record<string, Position> {
  const root = selectLayoutRoot(nodes, edges, rootEntityId);
  if (!root) {
    return {};
  }
  const result: Record<string, Position> = {
    [root.id]: { x: width / 2, y: height / 2 },
  };
  const others = nodes.filter((node) => node.id !== root.id);
  const compactScale = Math.min(1, width / 900, height / 540);
  const radiusX = (others.length > 14 ? 355 : others.length > 7 ? 305 : 225) * compactScale;
  const radiusY = (others.length > 14 ? 220 : others.length > 7 ? 185 : 140) * compactScale;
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
      x: width / 2 + Math.cos(itemAngle) * radiusX * ring.scale,
      y: height / 2 + Math.sin(itemAngle) * radiusY * ring.scale,
    };
  });
  return result;
}

function organicLayout(
  nodes: InstanceCanvasNode[],
  edges: InstanceCanvasEdge[],
  rootEntityId: string,
  width: number,
  height: number,
): Record<string, Position> {
  if (nodes.length > 28 && !rootEntityId) {
    return organicLargeGraphLayout(nodes, edges, width, height);
  }
  const result = layoutNodes(nodes, edges, rootEntityId, width, height);
  const root = selectLayoutRoot(nodes, edges, rootEntityId);
  if (!root) {
    return result;
  }
  const nodeIds = new Set(nodes.map((node) => node.id));
  const graphEdges = edges.filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target));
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
      const deltaX = result[edge.target].x - result[edge.source].x;
      const deltaY = result[edge.target].y - result[edge.source].y;
      const distance = Math.max(1, Math.hypot(deltaX, deltaY));
      const pull = (distance - 145) * 0.016;
      const unitX = deltaX / distance;
      const unitY = deltaY / distance;
      forces[edge.source].x += unitX * pull;
      forces[edge.source].y += unitY * pull;
      forces[edge.target].x -= unitX * pull;
      forces[edge.target].y -= unitY * pull;
    }
    for (const node of nodes) {
      if (node.id === root.id) {
        result[node.id] = { x: width / 2, y: height / 2 };
        continue;
      }
      const force = forces[node.id];
      const centerPullX = (width / 2 - result[node.id].x) * 0.003;
      const centerPullY = (height / 2 - result[node.id].y) * 0.003;
      result[node.id] = {
        x: Math.max(74, Math.min(width - 74, result[node.id].x + (force.x + centerPullX) * 0.55)),
        y: Math.max(62, Math.min(height - 68, result[node.id].y + (force.y + centerPullY) * 0.55)),
      };
    }
  }
  return result;
}

function colorForNode(node: InstanceCanvasNode) {
  return node.color || instancePaletteFor(node.entity_type).dot;
}

function edgeValidity(edge: InstanceCanvasEdge, now = Date.now()) {
  if (!edge.valid_from && !edge.valid_to) {
    return undefined;
  }
  const from = edge.valid_from ? new Date(edge.valid_from).getTime() : Number.NEGATIVE_INFINITY;
  const to = edge.valid_to ? new Date(edge.valid_to).getTime() : Number.POSITIVE_INFINITY;
  if (Number.isFinite(to) && to < now) {
    return "expired";
  }
  if (Number.isFinite(from) && from > now) {
    return "upcoming";
  }
  return edge.valid_to ? "active" : "open";
}

export function InstanceGraphCanvas({
  defaultShowIsolatedNodes = false,
  emphasizedNodeIds,
  edges,
  emptyText,
  focusNodeId = "",
  focusVersion,
  height = 540,
  initialOffsets = {},
  initialView,
  isolatedContext = "graph",
  layoutEdges,
  layoutNodes,
  nodes,
  onEdgeSelect,
  onNodeSelect,
  onManualOffsetsChange,
  onViewChange,
  resetToken,
  rootEntityId = "",
  selectedEdgeId = "",
  selectedNodeId = "",
  validityAt,
  width = 900,
}: InstanceGraphCanvasProps) {
  const { t } = useTranslation();
  const graphData = useMemo(() => buildInstanceCanvasGraph(nodes, edges), [edges, nodes]);
  const emphasizedNodeIdSet = useMemo(() => new Set(emphasizedNodeIds ?? []), [emphasizedNodeIds]);
  const resolvedLayoutEdges = layoutEdges ?? edges;
  const resolvedLayoutNodes = layoutNodes ?? nodes;
  const layoutGraphData = useMemo(
    () => buildInstanceCanvasGraph(resolvedLayoutNodes, resolvedLayoutEdges),
    [resolvedLayoutEdges, resolvedLayoutNodes],
  );
  const layoutPaddingY = layoutGraphData.nodes.length > 28 ? 44 : 96;
  const layoutSignature = useMemo(
    () =>
      [
        rootEntityId,
        layoutPaddingY,
        layoutGraphData.nodes.map((node) => node.id).join("\u0001"),
        layoutGraphData.edges.map((edge) => `${edge.source}\u0002${edge.target}`).join("\u0001"),
      ].join("\u0003"),
    [layoutGraphData, layoutPaddingY, rootEntityId],
  );
  const rawLayoutRef = useRef<{
    signature: string;
    width: number;
    height: number;
    positions: Record<string, Position>;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pointerSelectedNodeRef = useRef("");
  const initialOffsetsRef = useRef(initialOffsets);
  const manualOffsetsRef = useRef<Record<string, Position>>(initialOffsets);
  const initialViewRef = useRef(initialView);
  const resetSeenRef = useRef(resetToken);
  const focusKeyRef = useRef("");
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [view, setView] = useState<ViewTransform>({
    x: initialView?.pan.x ?? 0,
    y: initialView?.pan.y ?? 0,
    zoom: initialView?.zoom ?? 1,
  });
  const [hoveredNodeId, setHoveredNodeId] = useState("");
  const [showAllLabels, setShowAllLabels] = useState(false);
  const [showIsolatedNodes, setShowIsolatedNodes] = useState(defaultShowIsolatedNodes);

  useEffect(() => {
    initialOffsetsRef.current = initialOffsets;
    manualOffsetsRef.current = initialOffsets;
  }, [initialOffsets]);

  useEffect(() => {
    initialViewRef.current = initialView;
  }, [initialView]);

  useEffect(() => {
    const stored = rawLayoutRef.current;
    const sameTopology = stored?.signature === layoutSignature;
    let rawPositions: Record<string, Position>;
    if (sameTopology && stored) {
      // 侧栏开合/窗口缩放只做等比映射，不重新跑力导向，避免整张图突然重排。
      const scaleX = width / Math.max(1, stored.width);
      const scaleY = height / Math.max(1, stored.height);
      rawPositions =
        scaleX === 1 && scaleY === 1
          ? stored.positions
          : Object.fromEntries(
              Object.entries(stored.positions).map(([id, position]) => [
                id,
                { x: position.x * scaleX, y: position.y * scaleY },
              ]),
            );
    } else {
      rawPositions = organicLayout(
        layoutGraphData.nodes,
        layoutGraphData.edges,
        rootEntityId,
        width,
        height,
      );
      rawLayoutRef.current = {
        signature: layoutSignature,
        width,
        height,
        positions: rawPositions,
      };
    }
    const currentNodeIds = new Set(layoutGraphData.nodes.map((node) => node.id));
    const currentManualOffsets = Object.fromEntries(
      Object.entries(initialOffsetsRef.current).filter(([nodeId]) => currentNodeIds.has(nodeId)),
    );
    const fittedRawPositions = fitPositionsToCanvas(rawPositions, width, height, {
      paddingY: layoutPaddingY,
    });
    const next = { ...fittedRawPositions, ...currentManualOffsets };
    setPositions(next);
    if (!sameTopology) {
      setView({
        x: initialViewRef.current?.pan.x ?? 0,
        y: initialViewRef.current?.pan.y ?? 0,
        zoom: initialViewRef.current?.zoom ?? 1,
      });
      setHoveredNodeId("");
      pointerSelectedNodeRef.current = "";
    }
    setShowIsolatedNodes(defaultShowIsolatedNodes);
  }, [
    defaultShowIsolatedNodes,
    height,
    layoutGraphData.edges,
    layoutGraphData.nodes,
    layoutPaddingY,
    layoutSignature,
    rootEntityId,
    width,
  ]);

  useEffect(() => {
    onViewChange?.({ pan: { x: view.x, y: view.y }, zoom: view.zoom });
  }, [onViewChange, view]);

  useEffect(() => {
    if (resetToken === undefined || resetSeenRef.current === resetToken) {
      return;
    }
    resetSeenRef.current = resetToken;
    const rawPositions = organicLayout(
      layoutGraphData.nodes,
      layoutGraphData.edges,
      rootEntityId,
      width,
      height,
    );
    rawLayoutRef.current = {
      signature: layoutSignature,
      width,
      height,
      positions: rawPositions,
    };
    manualOffsetsRef.current = {};
    setPositions(fitPositionsToCanvas(rawPositions, width, height, { paddingY: layoutPaddingY }));
    setView({ x: 0, y: 0, zoom: 1 });
    onManualOffsetsChange?.({});
  }, [
    height,
    layoutGraphData.edges,
    layoutGraphData.nodes,
    layoutPaddingY,
    layoutSignature,
    onManualOffsetsChange,
    resetToken,
    rootEntityId,
    width,
  ]);

  const focusKey =
    focusNodeId && focusVersion !== undefined
      ? `${focusVersion}:${focusNodeId}:${width}:${height}:${graphData.nodes.length}`
      : "";
  useEffect(() => {
    if (!focusKey || focusKeyRef.current === focusKey) {
      return;
    }
    const position = positions[focusNodeId];
    if (!position) {
      return;
    }
    focusKeyRef.current = focusKey;
    setView((current) => ({
      x: width / 2 - position.x * current.zoom,
      y: height / 2 - position.y * current.zoom,
      zoom: current.zoom,
    }));
  }, [focusKey, focusNodeId, height, positions, width]);

  if (graphData.nodes.length === 0) {
    return <EmptyStatePanel title={emptyText} />;
  }

  const layoutRoot =
    selectLayoutRoot(graphData.nodes, graphData.edges, rootEntityId) ?? graphData.nodes[0];
  const visualRoot = rootEntityId
    ? graphData.nodes.find((node) => node.id === rootEntityId)
    : undefined;
  const denseGraph = graphData.nodes.length > 20 || graphData.edges.length > 18;
  const nodeDegrees = graphDegrees(graphData.nodes, graphData.edges);
  const displayNodes = showIsolatedNodes
    ? graphData.nodes
    : graphData.nodes.filter(
        (node) =>
          node.id === rootEntityId ||
          node.id === selectedNodeId ||
          (nodeDegrees.get(node.id) ?? 0) > 0,
      );
  const labelIsolatedSet =
    graphData.edges.length === 0 && displayNodes.length <= 28
      ? displayNodes
      : displayNodes.filter((node) => (nodeDegrees.get(node.id) ?? 0) > 0);
  const defaultLabelIds = new Set(
    [...labelIsolatedSet]
      .sort(
        (left, right) =>
          (nodeDegrees.get(right.id) ?? 0) - (nodeDegrees.get(left.id) ?? 0) ||
          right.confidence - left.confidence,
      )
      .slice(
        0,
        graphData.edges.length === 0 && displayNodes.length <= 28 ? displayNodes.length : 16,
      )
      .map((node) => node.id),
  );
  const isolatedCount = graphData.nodes.filter(
    (node) => (nodeDegrees.get(node.id) ?? 0) === 0,
  ).length;
  const highlightedNodeId = hoveredNodeId || selectedNodeId;
  const selectedCanvasEdge = selectedEdgeId
    ? graphData.edges.find((edge) => edge.id === selectedEdgeId)
    : undefined;
  const highlightedNodeIds = highlightedNodeId
    ? collectLinkedFlowNodeIds(graphData.edges, highlightedNodeId)
    : new Set<string>();
  if (selectedCanvasEdge) {
    highlightedNodeIds.add(selectedCanvasEdge.source);
    highlightedNodeIds.add(selectedCanvasEdge.target);
  }
  // Keep selection as an additive highlight. Only a hover preview dims unrelated
  // nodes/edges so the full instance graph remains directly readable.
  const hasNodeFocus = Boolean(hoveredNodeId);
  const visibleEdgeLabelIds = selectVisibleEdgeLabelIds(
    graphData.edges.map((edge) => {
      const selected = selectedEdgeId === edge.id;
      const highlighted =
        Boolean(highlightedNodeId) &&
        highlightedNodeIds.has(edge.source) &&
        highlightedNodeIds.has(edge.target);
      return {
        highlighted,
        id: edge.id,
        label: edge.label,
        selected,
        source: edge.source,
        target: edge.target,
        visible: !denseGraph || showAllLabels || selected || highlighted,
      };
    }),
  );
  const viewportPadding = 80 / view.zoom;
  const viewportLeft = -view.x / view.zoom - viewportPadding;
  const viewportTop = -view.y / view.zoom - viewportPadding;
  const viewportRight = (width - view.x) / view.zoom + viewportPadding;
  const viewportBottom = (height - view.y) / view.zoom + viewportPadding;
  const viewportNodes = displayNodes.filter((node) => {
    if (node.id === layoutRoot.id || node.id === selectedNodeId) {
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
  const pendingNodeLabels = viewportNodes.flatMap((node, nodeIndex) => {
    const position = positions[node.id];
    if (!position) return [];
    const isRoot = node.id === visualRoot?.id;
    const isSelected = node.id === selectedNodeId;
    const isHovered = hoveredNodeId === node.id;
    const isSelectedEdgeEndpoint =
      selectedCanvasEdge?.source === node.id || selectedCanvasEdge?.target === node.id;
    const expandedLabel = isRoot || isHovered || isSelected || isSelectedEdgeEndpoint;
    const labelLines = expandedLabel
      ? splitLabelLines(node.label, isRoot ? 20 : 24)
      : [truncateLabel(node.label, denseGraph ? 10 : 18)];
    const longestLine = Math.max(...labelLines.map((line) => line.length));
    const labelWidth = Math.max(54, Math.min(340, longestLine * 12 + 20));
    const labelHeight = labelLines.length * 15 + 6;
    const degree = nodeDegrees.get(node.id) ?? 0;
    const nodeRadius = isRoot ? 25 : Math.min(22, 14 + degree * 1.4);
    const showLabel =
      !denseGraph ||
      showAllLabels ||
      isRoot ||
      isHovered ||
      isSelected ||
      defaultLabelIds.has(node.id);
    if (!showLabel) return [];
    return [
      {
        expandedLabel,
        id: node.id,
        input: {
          height: labelHeight,
          id: node.id,
          position,
          preferAbove: nodeIndex % 3 === 0 ? position.y >= height / 2 : position.y < height / 2,
          radius: nodeRadius,
          width: labelWidth,
        },
        labelHeight,
        labelLines,
        labelWidth,
      },
    ];
  });
  const nodeLabelPlacements = placeNodeLabels(
    pendingNodeLabels.map((label) => label.input),
    width,
    height,
  );
  const nodeLabelMetrics = new Map(
    pendingNodeLabels.map((label) => [
      label.id,
      {
        ...label,
        placement: nodeLabelPlacements[label.id],
      },
    ]),
  );
  const viewportNodeIds = new Set(viewportNodes.map((node) => node.id));
  const currentNodeIds = new Set(graphData.nodes.map((node) => node.id));

  const clientToGraph = (clientX: number, clientY: number): Position => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) {
      return { x: 0, y: 0 };
    }
    const x = ((clientX - rect.left) / rect.width) * width;
    const y = ((clientY - rect.top) / rect.height) * height;
    return {
      x: (x - view.x) / view.zoom,
      y: (y - view.y) / view.zoom,
    };
  };

  const zoomBy = (factor: number) => {
    setView((current) => {
      const nextZoom = Math.max(0.5, Math.min(2.5, current.zoom * factor));
      const centerX = width / 2;
      const centerY = height / 2;
      const graphX = (centerX - current.x) / current.zoom;
      const graphY = (centerY - current.y) / current.zoom;
      return {
        zoom: nextZoom,
        x: centerX - graphX * nextZoom,
        y: centerY - graphY * nextZoom,
      };
    });
  };

  const beginNodeDrag = (node: InstanceCanvasNode, event: ReactPointerEvent<SVGGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const position = positions[node.id];
    if (!position) {
      return;
    }
    const point = clientToGraph(event.clientX, event.clientY);
    dragRef.current = {
      dragging: false,
      kind: "node",
      nodeId: node.id,
      offsetX: point.x - position.x,
      offsetY: point.y - position.y,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const beginCanvasDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    dragRef.current = {
      dragging: false,
      kind: "canvas",
      originX: view.x,
      originY: view.y,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const movePointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    if (
      Math.abs(event.clientX - drag.startClientX) > 2 ||
      Math.abs(event.clientY - drag.startClientY) > 2
    ) {
      drag.dragging = true;
    }
    if (!drag.dragging) {
      return;
    }
    if (drag.kind === "canvas") {
      setView((current) => ({
        ...current,
        x: drag.originX + event.clientX - drag.startClientX,
        y: drag.originY + event.clientY - drag.startClientY,
      }));
      return;
    }
    const point = clientToGraph(event.clientX, event.clientY);
    const position = {
      x: point.x - drag.offsetX,
      y: point.y - drag.offsetY,
    };
    drag.position = position;
    setPositions((current) => ({ ...current, [drag.nodeId]: position }));
  };

  const endPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (svgRef.current?.hasPointerCapture?.(event.pointerId)) {
      svgRef.current.releasePointerCapture?.(event.pointerId);
    }
    dragRef.current = null;
    if (!drag) {
      return;
    }
    if (drag.kind === "node") {
      pointerSelectedNodeRef.current = drag.nodeId;
      if (!drag.dragging) {
        onNodeSelect?.(graphData.instanceNodeById.get(drag.nodeId) ?? null);
        return;
      }
      const position = drag.position ?? positions[drag.nodeId];
      if (!position) {
        return;
      }
      const nextManualOffsets = {
        ...manualOffsetsRef.current,
        [drag.nodeId]: position,
      };
      manualOffsetsRef.current = nextManualOffsets;
      onManualOffsetsChange?.(nextManualOffsets);
      return;
    }
    if (!drag.dragging) {
      onNodeSelect?.(null);
      onEdgeSelect?.(null);
    }
  };

  return (
    <div className={styles.graphShell}>
      <div
        className={styles.graphToolbar}
        aria-label={t("knowledgeNetwork.instanceGraphCanvasTools")}
      >
        <button
          aria-label={t("knowledgeNetwork.instanceGraphZoomIn")}
          type="button"
          onClick={() => zoomBy(1.2)}
        >
          +
        </button>
        <button
          aria-label={t("knowledgeNetwork.instanceGraphZoomOut")}
          type="button"
          onClick={() => zoomBy(1 / 1.2)}
        >
          −
        </button>
        {denseGraph ? (
          <button
            aria-pressed={showAllLabels}
            className={styles.labelToggle}
            type="button"
            onClick={() => setShowAllLabels((current) => !current)}
          >
            {showAllLabels
              ? t("knowledgeNetwork.instanceGraphCompactNames")
              : t("knowledgeNetwork.instanceGraphShowAllNames")}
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
              ? t(
                  isolatedContext === "frame"
                    ? "knowledgeNetwork.instanceGraphHideFrameIsolated"
                    : "knowledgeNetwork.instanceGraphHideIsolated",
                )
              : t(
                  isolatedContext === "frame"
                    ? "knowledgeNetwork.instanceGraphShowFrameIsolated"
                    : "knowledgeNetwork.instanceGraphShowIsolated",
                  { count: isolatedCount },
                )}
          </button>
        ) : null}
        <button
          className={styles.resetButton}
          type="button"
          onClick={() => {
            setPositions(
              fitPositionsToCanvas(
                organicLayout(
                  layoutGraphData.nodes,
                  layoutGraphData.edges,
                  rootEntityId,
                  width,
                  height,
                ),
                width,
                height,
                { paddingY: 96 },
              ),
            );
            manualOffsetsRef.current = {};
            onManualOffsetsChange?.({});
            setView({ x: 0, y: 0, zoom: 1 });
          }}
        >
          {t("knowledgeNetwork.instanceGraphResetLayout")}
        </button>
      </div>
      <svg
        ref={svgRef}
        aria-label={t("knowledgeNetwork.instanceGraphCanvasLabel")}
        className={`${styles.graph} ${denseGraph ? styles.denseGraph : ""}`}
        data-focus-node={focusNodeId || undefined}
        onPointerCancel={endPointer}
        onPointerDown={beginCanvasDrag}
        onPointerMove={movePointer}
        onPointerUp={endPointer}
        onWheel={(event) => {
          event.preventDefault();
          zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1);
        }}
        role="img"
        viewBox={`0 0 ${width} ${height}`}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <g>
            {graphData.edges.map((edge) => {
              const source = positions[edge.source];
              const target = positions[edge.target];
              if (
                !currentNodeIds.has(edge.source) ||
                !currentNodeIds.has(edge.target) ||
                !source ||
                !target ||
                !viewportNodeIds.has(edge.source) ||
                !viewportNodeIds.has(edge.target)
              ) {
                return null;
              }
              const midpoint = {
                x: (source.x + target.x) / 2,
                y: (source.y + target.y) / 2,
              };
              const deltaX = target.x - source.x;
              const deltaY = target.y - source.y;
              const distance = Math.max(1, Math.hypot(deltaX, deltaY));
              const curveDirection =
                [...edge.id].reduce((total, character) => total + character.charCodeAt(0), 0) %
                  2 ===
                0
                  ? 1
                  : -1;
              const curveOffset = Math.min(32, 12 + distance * 0.035) * curveDirection;
              const control = {
                x: midpoint.x + (-deltaY / distance) * curveOffset,
                y: midpoint.y + (deltaX / distance) * curveOffset,
              };
              const labelPoint = {
                x: source.x * 0.25 + control.x * 0.5 + target.x * 0.25,
                y: source.y * 0.25 + control.y * 0.5 + target.y * 0.25,
              };
              const edgeHighlighted =
                Boolean(highlightedNodeId) &&
                highlightedNodeIds.has(edge.source) &&
                highlightedNodeIds.has(edge.target);
              const edgeSelected = selectedEdgeId === edge.id;
              return (
                <g
                  key={edge.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    onEdgeSelect?.(graphData.instanceEdgeById.get(edge.id) ?? null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      onEdgeSelect?.(graphData.instanceEdgeById.get(edge.id) ?? null);
                    }
                  }}
                >
                  <path
                    className={`${styles.edgeLine} ${
                      edgeSelected
                        ? styles.edgeSelected
                        : hasNodeFocus
                          ? edgeHighlighted
                            ? styles.edgeFocused
                            : styles.edgeDimmed
                          : ""
                    }`}
                    data-kind={edge.kind}
                    data-validity={edgeValidity(edge, validityAt)}
                    d={`M ${source.x} ${source.y} Q ${control.x} ${control.y} ${target.x} ${target.y}`}
                    role="button"
                    tabIndex={0}
                  >
                    <title>
                      {edge.label} · {edge.modality}
                      {edge.valid_from ? ` · ${edge.valid_from}` : ""}
                      {edge.valid_to ? `–${edge.valid_to}` : ""}
                    </title>
                  </path>
                  {visibleEdgeLabelIds.has(edge.id) ? (
                    <text className={styles.edgeLabel} x={labelPoint.x} y={labelPoint.y - 6}>
                      {edge.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>
          <g>
            {viewportNodes.map((node) => {
              const position = positions[node.id];
              if (!position) {
                return null;
              }
              const isRoot = node.id === visualRoot?.id;
              const isSelected = node.id === selectedNodeId;
              const isHovered = hoveredNodeId === node.id;
              const isSelectedEdgeEndpoint =
                selectedCanvasEdge?.source === node.id || selectedCanvasEdge?.target === node.id;
              const expandedLabel = isRoot || isHovered || isSelected || isSelectedEdgeEndpoint;
              const degree = nodeDegrees.get(node.id) ?? 0;
              const related =
                !hasNodeFocus || highlightedNodeIds.has(node.id) || node.id === selectedNodeId;
              const nodeRadius = isRoot ? 25 : Math.min(22, 14 + degree * 1.4);
              const labelMetrics = nodeLabelMetrics.get(node.id);
              return (
                <g
                  aria-label={`${t("knowledgeNetwork.instanceGraphNodeLabelPrefix")}${node.label}`}
                  className={`${styles.node} ${degree === 0 ? styles.nodeIsolated : ""} ${
                    emphasizedNodeIdSet.has(node.id) ? styles.nodeChanged : ""
                  } ${
                    hasNodeFocus ? (related ? styles.nodeRelated : styles.nodeDimmed) : ""
                  } ${isSelected ? styles.nodeSelected : ""}`}
                  data-root={isRoot || undefined}
                  data-selected={isSelected || undefined}
                  key={node.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (pointerSelectedNodeRef.current === node.id) {
                      pointerSelectedNodeRef.current = "";
                      return;
                    }
                    pointerSelectedNodeRef.current = "";
                    onNodeSelect?.(graphData.instanceNodeById.get(node.id) ?? null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      onNodeSelect?.(graphData.instanceNodeById.get(node.id) ?? null);
                    }
                  }}
                  onPointerDown={(event) => beginNodeDrag(node, event)}
                  onPointerEnter={() => setHoveredNodeId(node.id)}
                  onPointerLeave={() => setHoveredNodeId("")}
                  role="button"
                  tabIndex={0}
                  transform={`translate(${position.x}, ${position.y})`}
                >
                  {isRoot ? <circle className={styles.rootHalo} r={31} /> : null}
                  <circle className={styles.nodeCircle} fill={colorForNode(node)} r={nodeRadius} />
                  {labelMetrics ? (
                    <>
                      {expandedLabel || isRoot ? (
                        <rect
                          className={styles.nodeLabelBackground}
                          height={labelMetrics.labelHeight}
                          rx={7}
                          width={labelMetrics.labelWidth}
                          x={labelMetrics.placement.x - labelMetrics.labelWidth / 2}
                          y={labelMetrics.placement.y - 14}
                        />
                      ) : null}
                      <text
                        className={styles.nodeLabel}
                        textAnchor="middle"
                        x={labelMetrics.placement.x}
                        y={labelMetrics.placement.y}
                      >
                        {labelMetrics.labelLines.map((line, lineIndex) => (
                          <tspan
                            dy={lineIndex === 0 ? 0 : 15}
                            key={`${node.id}-${lineIndex}`}
                            x={labelMetrics.placement.x}
                          >
                            {line}
                          </tspan>
                        ))}
                      </text>
                    </>
                  ) : null}
                  <title>
                    {node.label} · {node.entity_type}
                  </title>
                </g>
              );
            })}
          </g>
        </g>
        {displayNodes.length === 0 ? (
          <text className={styles.emptyGraphLabel} textAnchor="middle" x={width / 2} y={height / 2}>
            {t("knowledgeNetwork.instanceGraphCanvasNoVisible")}
          </text>
        ) : null}
      </svg>
      <div className={styles.graphHint}>
        {t("knowledgeNetwork.instanceGraphCanvasHint", {
          visible: viewportNodes.length,
          total: graphData.nodes.length,
        })}
        {isolatedCount
          ? showIsolatedNodes
            ? ` · ${t(
                isolatedContext === "frame"
                  ? "knowledgeNetwork.instanceGraphCanvasFrameIsolated"
                  : "knowledgeNetwork.instanceGraphCanvasIsolated",
                { count: isolatedCount },
              )}`
            : ` · ${t(
                isolatedContext === "frame"
                  ? "knowledgeNetwork.instanceGraphHiddenFrameIsolated"
                  : "knowledgeNetwork.instanceGraphHiddenIsolated",
                { count: isolatedCount },
              )}`
          : ""}
      </div>
    </div>
  );
}
