/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useEffect, useRef, useState } from "react";

import { EmptyStatePanel } from "@/framework/ui/common/EmptyStatePanel";
import type { GraphEdge, GraphNode } from "@/modules/report-graph/types/report-graph";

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

const VIEW_WIDTH = 700;
const VIEW_HEIGHT = 460;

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
    }
  | {
      kind: "canvas";
      clientX: number;
      clientY: number;
      originX: number;
      originY: number;
    };

type ReportGraphGraphProps = {
  emptyText: string;
  edges: GraphEdge[];
  nodes: GraphNode[];
  onEdgeSelect?: (edge: GraphEdge) => void;
  onNodeSelect?: (node: GraphNode) => void;
  rootEntityId: string;
};

function layoutNodes(nodes: GraphNode[], rootEntityId: string): Record<string, Position> {
  const root =
    nodes.find((node) => node.id === rootEntityId) ??
    nodes.find((node) => node.kind === "entity") ??
    nodes[0];
  if (!root) {
    return {};
  }
  const result: Record<string, Position> = {
    [root.id]: { x: VIEW_WIDTH / 2, y: VIEW_HEIGHT / 2 },
  };
  const others = nodes.filter((node) => node.id !== root.id);
  const radiusX = others.length > 14 ? 285 : others.length > 7 ? 245 : 205;
  const radiusY = others.length > 14 ? 185 : others.length > 7 ? 155 : 125;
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

export function ReportGraphGraph({
  edges,
  emptyText,
  nodes,
  onEdgeSelect,
  onNodeSelect,
  rootEntityId,
}: ReportGraphGraphProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const movedRef = useRef(false);
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [view, setView] = useState<ViewTransform>({ x: 0, y: 0, zoom: 1 });

  useEffect(() => {
    setPositions(layoutNodes(nodes, rootEntityId));
    setView({ x: 0, y: 0, zoom: 1 });
  }, [nodes, rootEntityId]);

  if (nodes.length === 0) {
    return <EmptyStatePanel title={emptyText} />;
  }

  const root =
    nodes.find((node) => node.id === rootEntityId) ??
    nodes.find((node) => node.kind === "entity") ??
    nodes[0];
  const denseGraph = nodes.length > 20 || edges.length > 18;
  const viewportPadding = 80 / view.zoom;
  const viewportLeft = -view.x / view.zoom - viewportPadding;
  const viewportTop = -view.y / view.zoom - viewportPadding;
  const viewportRight = (VIEW_WIDTH - view.x) / view.zoom + viewportPadding;
  const viewportBottom = (VIEW_HEIGHT - view.y) / view.zoom + viewportPadding;
  const viewportNodes = nodes.filter((node) => {
    if (node.id === root.id) {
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
    };
    movedRef.current = false;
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
    };
    movedRef.current = false;
    svgRef.current?.setPointerCapture?.(event.pointerId);
  };

  const movePointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    movedRef.current = true;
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
    if (svgRef.current?.hasPointerCapture?.(event.pointerId)) {
      svgRef.current.releasePointerCapture?.(event.pointerId);
    }
    dragRef.current = null;
  };

  return (
    <div className={styles.graphShell}>
      <div className={styles.graphToolbar} aria-label="图谱缩放工具">
        <button aria-label="放大图谱" type="button" onClick={() => zoomBy(1.2)}>
          +
        </button>
        <span>{Math.round(view.zoom * 100)}%</span>
        <button aria-label="缩小图谱" type="button" onClick={() => zoomBy(1 / 1.2)}>
          −
        </button>
        <button
          className={styles.resetButton}
          type="button"
          onClick={() => {
            setPositions(layoutNodes(nodes, rootEntityId));
            setView({ x: 0, y: 0, zoom: 1 });
          }}
        >
          重置布局
        </button>
      </div>
      <svg
        ref={svgRef}
        aria-label="Report graph neighborhood"
        className={styles.graph}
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
          <g className={styles.edges}>
            {edges.map((edge) => {
              const source = positions[edge.source];
              const target = edge.target ? positions[edge.target] : null;
              if (
                !source ||
                !target ||
                !viewportNodeIds.has(edge.source) ||
                !edge.target ||
                !viewportNodeIds.has(edge.target)
              ) {
                return null;
              }
              const midpoint = {
                x: (source.x + target.x) / 2,
                y: (source.y + target.y) / 2,
              };
              return (
                <g key={edge.id}>
                  <line
                    className={styles.edgeLine}
                    data-kind={edge.kind}
                    onClick={() => onEdgeSelect?.(edge)}
                    role="button"
                    tabIndex={0}
                    x1={source.x}
                    x2={target.x}
                    y1={source.y}
                    y2={target.y}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        onEdgeSelect?.(edge);
                      }
                    }}
                  >
                    <title>
                      {edge.label} · {edge.confidence.toFixed(2)} · {edge.modality} ·{" "}
                      {edge.occurred_at
                        ? new Date(edge.occurred_at).toLocaleString()
                        : edge.valid_from
                          ? `${new Date(edge.valid_from).toLocaleDateString()} – ${
                              edge.valid_to ? new Date(edge.valid_to).toLocaleDateString() : "…"
                            }`
                          : "no time"}
                    </title>
                  </line>
                  {denseGraph ? null : (
                    <text className={styles.edgeLabel} x={midpoint.x} y={midpoint.y - 6}>
                      {edge.label}
                    </text>
                  )}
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
              const color = TYPE_COLORS[node.entity_type] ?? TYPE_COLORS.Other;
              const isRoot = node.id === root.id;
              return (
                <g
                  className={styles.node}
                  data-root={isRoot || undefined}
                  key={node.id}
                  onPointerDown={(event) => beginNodeDrag(node, event)}
                  onClick={() => {
                    if (!movedRef.current) {
                      onNodeSelect?.(node);
                    }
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
                  <circle className={styles.nodeCircle} fill={color} r={isRoot ? 24 : 17} />
                  <text className={styles.nodeLabel} textAnchor="middle" y={36}>
                    {node.label.length > 14 ? `${node.label.slice(0, 14)}…` : node.label}
                  </text>
                  <title>
                    {node.label} · {node.entity_type} · {node.status}
                  </title>
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <div className={styles.graphHint}>
        拖动节点或空白区域 · 滚轮缩放 · 视口内显示 {viewportNodes.length}/{nodes.length} 个节点
      </div>
    </div>
  );
}
