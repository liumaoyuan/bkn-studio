/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DownloadOutlined, ExpandOutlined } from "@ant-design/icons";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import type { CopilotIr } from "@/modules/knowledge-network/services/ontology-copilot.service";

import styles from "./OntologyGraph.module.css";

import {
  edgeShapes,
  fitToCanvas,
  layout,
  nodeMetrics,
  pillWidthFor,
  radiusFor,
  resolveRelationEndpoints,
  textWidth,
  type GraphEdge,
  type GraphNode,
} from "./ontology-graph.layout";
import { OG_PALETTE, paletteIndexFor, paletteIndexForColor } from "./ontology-graph.palette";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.4;

/**
 * 省略号截断，避免长中文名把节点撑爆。
 */
function ellipsis(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

type OntologyGraphProps = {
  ir: CopilotIr;
  /** 画布高度（viewBox 高度）。 */
  height?: number;
  /** 画布宽度（viewBox 宽度）。 */
  width?: number;
  /** 传入后显示「全屏」按钮。 */
  onFullscreen?: () => void;
  /** 点击节点时回传对象 id/名称，null 表示取消选中。 */
  onSelectNode?: (node: { id: string; name: string } | null) => void;
  /** 需要高亮的对象 id（模型或手动改动后短暂提示）。 */
  highlightIds?: readonly string[];
  /** 自定义节点下方胶囊文字，未提供时按「N 个属性 · M 条证据」渲染。 */
  nodeMeta?: (node: { id: string; name: string; properties: number; evidence: number }) => string;
  /** 自定义点击节点后的说明文字，未提供时按默认属性/证据文案渲染。 */
  nodeInfo?: (node: { id: string; name: string; properties: number; evidence: number }) => string;
  /** 大图模式：节点更小、字号更紧，适合实例级图谱。 */
  dense?: boolean;
  /** 聚焦模式：该节点固定在画布中心，其余节点绕成一环。 */
  centerId?: string;
  /** 初始节点位置（实例图从本地存储恢复）。 */
  initialOffsets?: Record<string, { x: number; y: number }>;
  /** 初始缩放/平移视图。 */
  initialView?: { zoom: number; pan: { x: number; y: number } };
  /** 节点位置变化回调（用于持久化）。 */
  onOffsetsChange?: (offsets: Record<string, { x: number; y: number }>) => void;
  /** 缩放/平移变化回调（用于持久化）。 */
  onViewChange?: (view: { zoom: number; pan: { x: number; y: number } }) => void;
  /** 变化时重置节点位置与视图（重置布局按钮）。 */
  resetToken?: number;
};

/**
 * 草案关系图：对象类型为圆形节点、关系类型为带方向的边，支持缩放/平移/选中与导出图片。
 */
export function OntologyGraph({
  ir,
  height = 360,
  width = 480,
  onFullscreen,
  onSelectNode,
  highlightIds,
  nodeMeta,
  nodeInfo,
  dense = false,
  centerId,
  initialOffsets,
  initialView,
  onOffsetsChange,
  onViewChange,
  resetToken,
}: OntologyGraphProps) {
  const { t } = useTranslation();
  const rawId = useId();
  const gradientId = `og-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [zoom, setZoom] = useState(initialView?.zoom ?? 1);
  const [pan, setPan] = useState(initialView?.pan ?? { x: 0, y: 0 });
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [group, setGroup] = useState("all");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>(
    initialOffsets ?? {},
  );
  const suppressClickRef = useRef(false);
  const resetSeenRef = useRef(resetToken);
  const nodeDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const metrics = useMemo(() => nodeMetrics(width, dense), [width, dense]);
  const groups = useMemo(() => ir.conceptGroups ?? [], [ir.conceptGroups]);

  useEffect(() => {
    onOffsetsChange?.(offsets);
  }, [offsets, onOffsetsChange]);

  useEffect(() => {
    onViewChange?.({ zoom, pan });
  }, [zoom, pan, onViewChange]);

  useEffect(() => {
    if (resetToken === undefined || resetToken === resetSeenRef.current) {
      return;
    }
    resetSeenRef.current = resetToken;
    setOffsets({});
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [resetToken]);

  const visibleIds = useMemo(() => {
    if (group === "all") {
      return null;
    }
    const target = groups.find((item) => item.id === group);
    return target ? new Set(target.objectTypes) : null;
  }, [group, groups]);

  const nodes = useMemo<GraphNode[]>(
    () =>
      ir.objectTypes
        .map((object, index) => ({ object, index }))
        .filter(({ object }) => !visibleIds || visibleIds.has(object.id))
        .map(({ object, index }) => {
          const explicitIndex = paletteIndexForColor(object.color);
          return {
            id: object.id,
            name: object.name,
            properties: object.properties.length,
            evidence: object.evidence?.length ?? 0,
            groupId: object.sourceTable ?? object.name,
            color: object.color,
            paletteIndex:
              explicitIndex >= 0 ? explicitIndex : dense ? undefined : index % OG_PALETTE.length,
            x: 0,
            y: 0,
          };
        }),
    [dense, ir.objectTypes, visibleIds],
  );

  const edges = useMemo<GraphEdge[]>(
    () => resolveRelationEndpoints(nodes, ir.relations),
    [ir.relations, nodes],
  );

  const radiusById = useMemo(
    () =>
      new Map(
        nodes.map((node) => [
          node.id,
          radiusFor(node.name, metrics, dense ? (nodes.length > 60 ? 26 : 34) : 58),
        ]),
      ),
    [metrics, nodes, dense],
  );
  const maxRadius = useMemo(
    () => Math.max(metrics.radius, ...Array.from(radiusById.values())),
    [metrics.radius, radiusById],
  );

  const positioned = useMemo(() => {
    const copies = nodes.map((node) => ({ ...node }));
    layout(copies, edges, width, height, dense, centerId);
    fitToCanvas(copies, width, height, maxRadius * 2, maxRadius * 2 + metrics.pillHeight);
    return copies;
  }, [nodes, edges, width, height, maxRadius, metrics.pillHeight, dense, centerId]);

  const plotted = useMemo(
    () =>
      positioned.map((node) => {
        const offset = offsets[node.id];
        return offset ? { ...node, x: offset.x, y: offset.y } : node;
      }),
    [offsets, positioned],
  );

  const startNodeDrag = (
    node: { id: string; x: number; y: number },
    event: ReactPointerEvent<SVGGElement>,
  ) => {
    event.stopPropagation();
    nodeDragRef.current = {
      id: node.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: node.x,
      originY: node.y,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveNodeDrag = (event: ReactPointerEvent<SVGGElement>) => {
    const drag = nodeDragRef.current;
    if (!drag) {
      return;
    }
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) {
      return;
    }
    const ratio = width / rect.width;
    const deltaX = (event.clientX - drag.startX) * ratio;
    const deltaY = (event.clientY - drag.startY) * ratio;
    if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) {
      drag.moved = true;
    }
    if (!drag.moved) {
      return;
    }
    setOffsets((current) => ({
      ...current,
      [drag.id]: {
        x: Math.max(40, Math.min(width - 40, drag.originX + deltaX)),
        y: Math.max(40, Math.min(height - 40, drag.originY + deltaY)),
      },
    }));
  };

  const endNodeDrag = (event: ReactPointerEvent<SVGGElement>) => {
    const drag = nodeDragRef.current;
    if (drag && drag.moved) {
      event.stopPropagation();
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    nodeDragRef.current = null;
  };

  const nodeById = useMemo(() => new Map(plotted.map((node) => [node.id, node])), [plotted]);

  const shapes = useMemo(
    () =>
      edgeShapes(
        edges,
        (id) => {
          const node = nodeById.get(id);
          return node ? { x: node.x, y: node.y } : { x: width / 2, y: height / 2 };
        },
        (id) => radiusById.get(id) ?? metrics.radius,
      ),
    [edges, nodeById, radiusById, metrics.radius, width, height],
  );

  const highlightedEdges = useMemo(() => {
    if (!selectedNode) {
      return new Set<string>();
    }
    return new Set(
      edges
        .filter((edge) => edge.source === selectedNode || edge.target === selectedNode)
        .map((edge) => edge.id),
    );
  }, [edges, selectedNode]);

  const handleWheel = useCallback((event: WheelEvent) => {
    event.preventDefault();
    setZoom((current) => {
      const next = current + (event.deltaY > 0 ? -0.08 : 0.08);
      return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    });
  }, []);

  useEffect(() => {
    const element = svgRef.current;
    if (!element) {
      return;
    }
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    const target = event.target as Element;
    if (target.closest("[data-graph-node]") || target.closest("[data-graph-edge]")) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.width === 0 ? 1 : width / rect.width;
    setPan({
      x: drag.panX + (event.clientX - drag.x) * ratio,
      y: drag.panY + (event.clientY - drag.y) * ratio,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const exportPng = () => {
    const element = svgRef.current;
    if (!element) {
      return;
    }
    const clone = element.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const data = new XMLSerializer().serializeToString(clone);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width * 2;
      canvas.height = height * 2;
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const link = document.createElement("a");
      link.download = `${ir.networkName || "ontology-graph"}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`;
  };

  const selectedNodeData = selectedNode ? nodeById.get(selectedNode) : undefined;
  const selectedEdgeData = selectedEdge
    ? edges.find((edge) => edge.id === selectedEdge)
    : undefined;
  const infoText = selectedNodeData
    ? (nodeInfo?.(selectedNodeData) ??
      t("knowledgeNetwork.copilotGraphNodeInfo", {
        name: selectedNodeData.name,
        properties: selectedNodeData.properties,
        evidence: selectedNodeData.evidence,
      }))
    : selectedEdgeData
      ? t("knowledgeNetwork.copilotGraphEdgeInfo", {
          name: selectedEdgeData.name,
          source: nodeById.get(selectedEdgeData.source)?.name ?? selectedEdgeData.source,
          target: nodeById.get(selectedEdgeData.target)?.name ?? selectedEdgeData.target,
        })
      : t("knowledgeNetwork.copilotGraphHint");

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        {groups.length > 0 ? (
          <select
            className={styles.groupSelect}
            onChange={(event) => {
              setGroup(event.target.value);
              setSelectedNode(null);
              setSelectedEdge(null);
            }}
            value={group}
          >
            <option value="all">{t("knowledgeNetwork.copilotGraphGroupAll")}</option>
            {groups.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        ) : (
          <span />
        )}
        <div className={styles.toolbarActions}>
          <AppButton icon={<DownloadOutlined />} onClick={exportPng} size="small" type="text">
            {t("knowledgeNetwork.copilotGraphExport")}
          </AppButton>
          {onFullscreen ? (
            <AppButton icon={<ExpandOutlined />} onClick={onFullscreen} size="small" type="text">
              {t("knowledgeNetwork.copilotGraphFullscreen")}
            </AppButton>
          ) : null}
        </div>
      </div>

      {positioned.length === 0 ? (
        <div className={styles.empty}>{t("knowledgeNetwork.copilotGraphEmpty")}</div>
      ) : (
        <svg
          className={styles.canvas}
          data-testid="ontology-graph"
          height={height}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0.92" y1="0" y2="1">
              <stop offset="0" stopColor="#77a4f8" />
              <stop offset="1" stopColor="#2a5ce6" />
            </linearGradient>
            {OG_PALETTE.map((entry, index) => (
              <linearGradient
                id={`${gradientId}-p${index}`}
                key={entry.dot}
                x1="0"
                x2="0.92"
                y1="0"
                y2="1"
              >
                <stop offset="0" stopColor={entry.from} />
                <stop offset="1" stopColor={entry.to} />
              </linearGradient>
            ))}
            <marker
              id="og-arrow"
              markerHeight="7"
              markerWidth="7"
              orient="auto-start-reverse"
              refX="9"
              refY="5"
              viewBox="0 0 10 10"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
            </marker>
            <marker
              id="og-arrow-active"
              markerHeight="7"
              markerWidth="7"
              orient="auto-start-reverse"
              refX="9"
              refY="5"
              viewBox="0 0 10 10"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#2f6fed" />
            </marker>
          </defs>
          <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
            {edges.map((edge) => {
              const from = nodeById.get(edge.source);
              const to = nodeById.get(edge.target);
              const shape = shapes.get(edge.id);
              if (!from || !to || !shape) {
                return null;
              }
              const active = highlightedEdges.has(edge.id) || selectedEdge === edge.id;
              const label = ellipsis(edge.name, 9);
              const labelWidth = textWidth(label, metrics.edgeFont) + 16;
              const labelHeight = metrics.edgeFont + 10;
              return (
                <g
                  className={`${styles.edge} ${dense ? styles.edgeCompact : ""} ${
                    active ? styles.edgeActive : ""
                  }`}
                  data-graph-edge
                  key={edge.id}
                  onClick={() => {
                    setSelectedEdge(edge.id);
                    setSelectedNode(null);
                  }}
                >
                  <path className={styles.edgeHit} d={shape.d} fill="none" />
                  <path
                    d={shape.d}
                    fill="none"
                    markerEnd={active ? "url(#og-arrow-active)" : "url(#og-arrow)"}
                  />
                  <g className={styles.edgeLabelGroup}>
                    <rect
                      className={styles.edgeLabelBg}
                      height={labelHeight}
                      rx={labelHeight / 2}
                      width={labelWidth}
                      x={shape.labelX - labelWidth / 2}
                      y={shape.labelY - labelHeight / 2}
                    />
                    <text
                      className={styles.edgeLabel}
                      style={{ fontSize: metrics.edgeFont }}
                      dominantBaseline="central"
                      textAnchor="middle"
                      x={shape.labelX}
                      y={shape.labelY}
                    >
                      {label}
                    </text>
                  </g>
                </g>
              );
            })}
            {plotted.map((node) => {
              const active = selectedNode === node.id;
              const highlighted = highlightIds?.includes(node.id) ?? false;
              const radius = radiusById.get(node.id) ?? metrics.radius;
              const paletteIndex = node.paletteIndex ?? paletteIndexFor(node.groupId ?? node.name);
              const pillText =
                nodeMeta?.(node) ??
                (node.evidence > 0
                  ? `${t("knowledgeNetwork.copilotGraphNodeMeta", { count: node.properties })} · ${t(
                      "knowledgeNetwork.copilotGraphNodeEvidence",
                      { count: node.evidence },
                    )}`
                  : t("knowledgeNetwork.copilotGraphNodeMeta", { count: node.properties }));
              const pillWidth = pillWidthFor(pillText, metrics.metaFont);
              const classes = [styles.node];
              if (highlighted) {
                classes.push(styles.nodeHighlight);
              }
              if (active) {
                classes.push(styles.nodeActive);
              }
              return (
                <g
                  className={classes.join(" ")}
                  data-graph-node
                  key={node.id}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      return;
                    }
                    setSelectedNode(node.id);
                    setSelectedEdge(null);
                    onSelectNode?.({ id: node.id, name: node.name });
                  }}
                  onPointerDown={(event) => startNodeDrag(node, event)}
                  onPointerMove={moveNodeDrag}
                  onPointerUp={endNodeDrag}
                >
                  <circle
                    className={styles.nodeCircle}
                    cx={node.x}
                    cy={node.y}
                    fill={
                      node.color && paletteIndexForColor(node.color) < 0
                        ? node.color
                        : `url(#${gradientId}-p${paletteIndex})`
                    }
                    r={radius}
                  />
                  <circle
                    className={styles.nodeDot}
                    cx={node.x + radius * 0.68}
                    cy={node.y - radius * 0.68}
                    r={4.5}
                  />
                  <text
                    className={styles.nodeName}
                    dominantBaseline="central"
                    style={{ fontSize: metrics.nameFont }}
                    textAnchor="middle"
                    x={node.x}
                    y={node.y}
                  >
                    {ellipsis(
                      node.name,
                      Math.max(4, Math.floor((radius * 1.62) / metrics.nameFont)),
                    )}
                    <title>{node.name}</title>
                  </text>
                  <g transform={`translate(${node.x} ${node.y + radius + metrics.pillGap})`}>
                    <rect
                      className={styles.nodePill}
                      height={metrics.pillHeight}
                      rx={metrics.pillHeight / 2}
                      width={pillWidth}
                      x={-pillWidth / 2}
                      y={0}
                    />
                    <text
                      className={styles.nodePillText}
                      dominantBaseline="central"
                      style={{ fontSize: metrics.metaFont }}
                      textAnchor="middle"
                      x={0}
                      y={metrics.pillHeight / 2}
                    >
                      {pillText}
                    </text>
                  </g>
                  <title>{node.name}</title>
                </g>
              );
            })}
          </g>
        </svg>
      )}

      <div className={styles.info}>{infoText}</div>
    </div>
  );
}
