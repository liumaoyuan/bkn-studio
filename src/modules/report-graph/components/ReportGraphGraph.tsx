/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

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

type ReportGraphGraphProps = {
  emptyText: string;
  edges: GraphEdge[];
  nodes: GraphNode[];
  onEdgeSelect?: (edge: GraphEdge) => void;
  onNodeSelect?: (node: GraphNode) => void;
  rootEntityId: string;
};

type Position = {
  x: number;
  y: number;
};

export function ReportGraphGraph({
  edges,
  emptyText,
  nodes,
  onEdgeSelect,
  onNodeSelect,
  rootEntityId,
}: ReportGraphGraphProps) {
  if (nodes.length === 0) {
    return <EmptyStatePanel title={emptyText} />;
  }

  const positions = new Map<string, Position>();
  const root =
    nodes.find((node) => node.id === rootEntityId) ??
    nodes.find((node) => node.kind === "entity") ??
    nodes[0];
  positions.set(root.id, { x: 350, y: 210 });
  const others = nodes.filter((node) => node.id !== root.id);
  const radiusX = others.length > 12 ? 290 : 240;
  const radiusY = others.length > 12 ? 175 : 140;
  others.forEach((node, index) => {
    const angle = -Math.PI / 2 + (index / Math.max(1, others.length)) * Math.PI * 2;
    positions.set(node.id, {
      x: 350 + Math.cos(angle) * radiusX,
      y: 210 + Math.sin(angle) * radiusY,
    });
  });

  return (
    <svg
      aria-label="Report graph neighborhood"
      className={styles.graph}
      role="img"
      viewBox="0 0 700 420"
    >
      <g className={styles.edges}>
        {edges.map((edge) => {
          const source = positions.get(edge.source);
          const target = edge.target ? positions.get(edge.target) : null;
          if (!source || !target) {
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
              <text className={styles.edgeLabel} x={midpoint.x} y={midpoint.y - 6}>
                {edge.label}
              </text>
            </g>
          );
        })}
      </g>
      <g>
        {nodes.map((node) => {
          const position = positions.get(node.id);
          if (!position) {
            return null;
          }
          const color = TYPE_COLORS[node.entity_type] ?? TYPE_COLORS.Other;
          return (
            <g
              className={styles.node}
              key={node.id}
              onClick={() => onNodeSelect?.(node)}
              role="button"
              tabIndex={0}
              transform={`translate(${position.x}, ${position.y})`}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  onNodeSelect?.(node);
                }
              }}
            >
              <circle fill={color} r={node.id === root.id ? 24 : 17} />
              <text className={styles.nodeLabel} textAnchor="middle" y={36}>
                {node.label.length > 16 ? `${node.label.slice(0, 16)}…` : node.label}
              </text>
              <title>
                {node.label} · {node.entity_type} · {node.status}
              </title>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
