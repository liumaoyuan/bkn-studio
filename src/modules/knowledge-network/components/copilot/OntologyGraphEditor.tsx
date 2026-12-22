/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  DeleteOutlined,
  EditOutlined,
  LinkOutlined,
  ReloadOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from "@ant-design/icons";
import { Input, Select } from "antd";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import type {
  CopilotIr,
  CopilotIrObjectType,
  CopilotIrRelation,
} from "@/modules/knowledge-network/services/ontology-copilot.service";

import styles from "./OntologyGraphEditor.module.css";
import {
  edgeShapes as buildEdgeShapes,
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

/** 画布上节点的位置（SVG 坐标）。 */
export type GraphPosition = { x: number; y: number };

type GraphLayout = Record<string, GraphPosition>;

type Cardinality = NonNullable<CopilotIrRelation["cardinality"]>;

type RelationEditorState = {
  mode: "create" | "edit";
  id: string;
  sourceId: string;
  targetId: string;
  name: string;
  cardinality: Cardinality;
  description: string;
};

type ContextMenuState = { left: number; top: number; objectId: string };

type OntologyGraphEditorProps = {
  ir: CopilotIr;
  /** 会话里保存的节点位置，缺失时按力导向布局补齐。 */
  layout?: GraphLayout | null;
  width?: number;
  height?: number;
  /** 草案变更（改名、增删对象/关系）。 */
  onChange: (ir: CopilotIr) => void;
  /** 节点拖动结束后回调节点位置。 */
  onLayoutChange?: (positions: GraphLayout) => void;
  /** 打开属性编辑器（复用抽屉里的属性面板）。 */
  onEditProperties?: (object: CopilotIrObjectType) => void;
  /** 单选节点（用于「正在讨论」聚焦上下文）；点空白处传 null。 */
  onSelectNode?: (object: CopilotIrObjectType | null) => void;
  /** 模型改动后短暂高亮的节点 id。 */
  highlightIds?: string[];
  /** 紧凑模式：隐藏右侧说明栏，关系编辑改用弹窗（用于工作台预览这种窄容器）。 */
  compact?: boolean;
};

const CANVAS_WIDTH = 1000;
const CANVAS_HEIGHT = 620;
const MIN_MOVE = 3;
const CONTEXT_MENU_WIDTH = 156;
const CONTEXT_MENU_HEIGHT = 168;
const CONTEXT_MENU_GAP = 4;
const CARDINALITY_OPTIONS: Array<{ value: Cardinality; label: string }> = [
  { value: "1:1", label: "1:1" },
  { value: "1:N", label: "1:N" },
  { value: "N:1", label: "N:1" },
  { value: "N:N", label: "N:N" },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 规范化关系默认名称，避免空串。 */
function relationName(source: string, target: string, fallback: string): string {
  const name = `${source}关联${target}`.trim();
  return name.length > 0 ? name : fallback;
}

/**
 * 可编辑的草案图谱：拖拽节点、双击改名、右键菜单、拖动圆点连线、点击边编辑关系。
 */
export function OntologyGraphEditor({
  ir,
  layout: savedLayout,
  width: widthProp = CANVAS_WIDTH,
  height: heightProp = CANVAS_HEIGHT,
  onChange,
  onLayoutChange,
  onEditProperties,
  onSelectNode,
  highlightIds,
  compact = false,
}: OntologyGraphEditorProps) {
  const { t } = useTranslation();
  const rawId = useId();
  const gradientId = `oge-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  /** 画布实际尺寸：跟随容器变化，保证内容铺满而不是被 viewBox 信箱化。 */
  const [size, setSize] = useState({ width: widthProp, height: heightProp });
  const width = size.width;
  const height = size.height;
  const dense = ir.objectTypes.length > 14 || width < 560;
  const metrics = useMemo(() => nodeMetrics(width, dense), [dense, width]);
  const [positions, setPositions] = useState<GraphLayout>({});
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameBox, setRenameBox] = useState<{ left: number; top: number } | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [connect, setConnect] = useState<{ sourceId: string; x: number; y: number } | null>(null);
  const [linkMode, setLinkMode] = useState<string | null>(null);
  const [relationEditor, setRelationEditor] = useState<RelationEditorState | null>(null);
  /** 视口缩放与平移：滚轮围绕指针缩放，双击空白处复位。 */
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<GraphPosition>({ x: 0, y: 0 });

  const svgRef = useRef<SVGSVGElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(1);
  const panRef = useRef<GraphPosition>({ x: 0, y: 0 });
  const dragRef = useRef<{
    id: string;
    start: GraphPosition;
    origin: GraphPosition;
    moved: boolean;
  } | null>(null);
  const positionsRef = useRef<GraphLayout>({});

  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);

  // 跟随容器尺寸：预览列收窄/拉宽时重新布局，避免 SVG 信箱化留白。
  useEffect(() => {
    const element = wrapRef.current;
    if (!element || typeof ResizeObserver === "undefined") {
      return;
    }
    const update = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 80) {
        return;
      }
      const next = { width: Math.round(rect.width), height: Math.round(rect.height) };
      setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /** 以画布中心缩放，供浮层按钮使用；滚轮仍围绕指针缩放。 */
  const zoomBy = useCallback(
    (factor: number) => {
      const current = zoomRef.current;
      const next = Math.min(2.2, Math.max(0.4, current * factor));
      if (Math.abs(next - current) < 1e-4) {
        return;
      }
      const origin = panRef.current;
      const centerX = size.width / 2;
      const centerY = size.height / 2;
      const nextPan = {
        x: centerX - ((centerX - origin.x) / current) * next,
        y: centerY - ((centerY - origin.y) / current) * next,
      };
      zoomRef.current = next;
      panRef.current = nextPan;
      setZoom(next);
      setPan(nextPan);
    },
    [size.height, size.width],
  );

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) {
      return;
    }
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = wrap.getBoundingClientRect();
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;
      const current = zoomRef.current;
      const next = Math.min(2.6, Math.max(0.45, current * Math.exp(-event.deltaY * 0.0015)));
      if (Math.abs(next - current) < 1e-4) {
        return;
      }
      const origin = panRef.current;
      const nextPan = {
        x: pointerX - ((pointerX - origin.x) / current) * next,
        y: pointerY - ((pointerY - origin.y) / current) * next,
      };
      zoomRef.current = next;
      panRef.current = nextPan;
      setZoom(next);
      setPan(nextPan);
    };
    wrap.addEventListener("wheel", handleWheel, { passive: false });
    return () => wrap.removeEventListener("wheel", handleWheel);
    // 空图谱时画布不渲染（wrapRef 为空），节点出现后必须重新挂载监听。
  }, [ir.objectTypes.length]);

  const graphNodes = useMemo<GraphNode[]>(
    () =>
      ir.objectTypes.map((object, index) => {
        const explicitIndex = paletteIndexForColor(object.color);
        return {
          id: object.id,
          name: object.name,
          properties: object.properties.length,
          evidence: object.evidence?.length ?? 0,
          color: object.color,
          paletteIndex: explicitIndex >= 0 ? explicitIndex : index % OG_PALETTE.length,
          x: 0,
          y: 0,
        };
      }),
    [ir.objectTypes],
  );

  const graphEdges = useMemo<GraphEdge[]>(
    () => resolveRelationEndpoints(graphNodes, ir.relations),
    [graphNodes, ir.relations],
  );

  const radiusById = useMemo(
    () =>
      new Map(
        graphNodes.map((node) => [
          node.id,
          radiusFor(node.name, metrics, dense ? (graphNodes.length > 60 ? 26 : 34) : 58),
        ]),
      ),
    [dense, graphNodes, metrics],
  );
  const maxRadius = useMemo(
    () => Math.max(metrics.radius, ...Array.from(radiusById.values())),
    [metrics.radius, radiusById],
  );

  const defaultLayout = useMemo<GraphLayout>(() => {
    const nodes = graphNodes.map((node) => ({ ...node }));
    layout(nodes, graphEdges, width, height);
    fitToCanvas(nodes, width, height, maxRadius * 2, maxRadius * 2 + metrics.pillHeight);
    const next: GraphLayout = {};
    for (const node of nodes) {
      next[node.id] = { x: node.x, y: node.y };
    }
    return next;
  }, [graphEdges, graphNodes, height, maxRadius, metrics.pillHeight, width]);

  useEffect(() => {
    setPositions((current) => {
      const next: GraphLayout = {};
      let changed = false;
      for (const object of ir.objectTypes) {
        const fallback = defaultLayout[object.id] ?? { x: width / 2, y: height / 2 };
        const base = current[object.id] ?? savedLayout?.[object.id] ?? fallback;
        next[object.id] = base;
        if (base !== current[object.id]) {
          changed = true;
        }
      }
      if (!changed && Object.keys(current).length === Object.keys(next).length) {
        return current;
      }
      return next;
    });
  }, [defaultLayout, height, ir.objectTypes, savedLayout, width]);

  const objectById = useMemo(
    () => new Map(ir.objectTypes.map((object) => [object.id, object])),
    [ir.objectTypes],
  );

  const relationById = useMemo(
    () => new Map(ir.relations.map((relation) => [relation.id, relation])),
    [ir.relations],
  );

  const positionOf = useCallback(
    (id: string): GraphPosition =>
      positions[id] ?? defaultLayout[id] ?? { x: width / 2, y: height / 2 },
    [defaultLayout, height, positions, width],
  );

  const resetView = useCallback(() => {
    const bounds = ir.objectTypes.map((object) => {
      const position = positionOf(object.id);
      const radius = radiusById.get(object.id) ?? metrics.radius;
      return {
        minX: position.x - radius - 6,
        maxX: position.x + radius + 6,
        minY: position.y - radius,
        maxY: position.y + radius + metrics.pillGap + metrics.pillHeight,
      };
    });
    const minX = bounds.length ? Math.min(...bounds.map((item) => item.minX)) : 0;
    const maxX = bounds.length ? Math.max(...bounds.map((item) => item.maxX)) : width;
    const minY = bounds.length ? Math.min(...bounds.map((item) => item.minY)) : 0;
    const maxY = bounds.length ? Math.max(...bounds.map((item) => item.maxY)) : height;
    const nextZoom = bounds.length
      ? clamp(
          Math.min(
            (width - 16) / Math.max(1, maxX - minX),
            (height - 16) / Math.max(1, maxY - minY),
          ),
          0.45,
          1,
        )
      : 1;
    const nextPan = {
      x: width / 2 - ((minX + maxX) / 2) * nextZoom,
      y: height / 2 - ((minY + maxY) / 2) * nextZoom,
    };
    zoomRef.current = nextZoom;
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  }, [height, ir.objectTypes, metrics, positionOf, radiusById, width]);

  /** 同一对对象之间的多条关系错开成弧线，避免边与文字完全重叠。 */
  const edgeShapes = useMemo(
    () => buildEdgeShapes(graphEdges, positionOf, (id) => radiusById.get(id) ?? metrics.radius),
    [graphEdges, metrics.radius, positionOf, radiusById],
  );

  /** 客户端坐标 → 图谱坐标（已消除平移和缩放）；jsdom 里没有 CTM 时退回按元素宽高换算。 */
  const toCanvasPoint = useCallback(
    (clientX: number, clientY: number): GraphPosition => {
      const svg = svgRef.current;
      if (!svg) {
        return { x: clientX, y: clientY };
      }
      let rootPoint: GraphPosition;
      const matrix = svg.getScreenCTM?.();
      if (matrix) {
        const point = svg.createSVGPoint();
        point.x = clientX;
        point.y = clientY;
        const transformed = point.matrixTransform(matrix.inverse());
        rootPoint = { x: transformed.x, y: transformed.y };
      } else {
        const rect = svg.getBoundingClientRect();
        const ratio = rect.width === 0 ? 1 : width / rect.width;
        rootPoint = { x: (clientX - rect.left) * ratio, y: (clientY - rect.top) * ratio };
      }
      const currentZoom = zoomRef.current || 1;
      return {
        x: (rootPoint.x - panRef.current.x) / currentZoom,
        y: (rootPoint.y - panRef.current.y) / currentZoom,
      };
    },
    [width],
  );

  const commit = useCallback(
    (next: CopilotIr) => {
      onChange(next);
    },
    [onChange],
  );

  const renameObject = useCallback(
    (objectId: string, name: string) => {
      const trimmed = name.trim();
      if (trimmed.length === 0) {
        return;
      }
      commit({
        ...ir,
        objectTypes: ir.objectTypes.map((object) =>
          object.id === objectId ? { ...object, name: trimmed } : object,
        ),
      });
    },
    [commit, ir],
  );

  const deleteObject = useCallback(
    (objectId: string) => {
      commit({
        ...ir,
        objectTypes: ir.objectTypes.filter((object) => object.id !== objectId),
        relations: ir.relations.filter(
          (relation) => relation.source !== objectId && relation.target !== objectId,
        ),
      });
      setSelectedNodeId(null);
      setMenu(null);
    },
    [commit, ir],
  );

  const saveRelation = useCallback(
    (editor: RelationEditorState) => {
      const name = editor.name.trim();
      if (name.length === 0 || editor.sourceId === editor.targetId) {
        return;
      }
      if (editor.mode === "create") {
        const relation: CopilotIrRelation = {
          id: `rel_${editor.sourceId}_${editor.targetId}_${Date.now().toString(36)}`,
          name,
          source: editor.sourceId,
          target: editor.targetId,
          cardinality: editor.cardinality,
          description: editor.description.trim() || undefined,
        };
        commit({ ...ir, relations: [...ir.relations, relation] });
      } else {
        commit({
          ...ir,
          relations: ir.relations.map((relation) =>
            relation.id === editor.id
              ? {
                  ...relation,
                  name,
                  cardinality: editor.cardinality,
                  description: editor.description.trim() || undefined,
                }
              : relation,
          ),
        });
      }
      setRelationEditor(null);
      setSelectedEdgeId(null);
    },
    [commit, ir],
  );

  const deleteRelation = useCallback(
    (relationId: string) => {
      commit({
        ...ir,
        relations: ir.relations.filter((relation) => relation.id !== relationId),
      });
      setRelationEditor(null);
      setSelectedEdgeId(null);
    },
    [commit, ir],
  );

  const openRelationEditor = useCallback((relation: CopilotIrRelation) => {
    setRelationEditor({
      mode: "edit",
      id: relation.id,
      sourceId: relation.source,
      targetId: relation.target,
      name: relation.name,
      cardinality: relation.cardinality ?? "1:N",
      description: relation.description ?? "",
    });
  }, []);

  const beginRename = useCallback(
    (object: CopilotIrObjectType) => {
      setRenamingId(object.id);
      setRenameValue(object.name);
      setMenu(null);
      const position = positionOf(object.id);
      const svg = svgRef.current;
      const wrap = wrapRef.current;
      if (svg && wrap) {
        const rootPoint = {
          x: panRef.current.x + position.x * zoomRef.current,
          y: panRef.current.y + position.y * zoomRef.current,
        };
        const matrix = svg.getScreenCTM?.();
        if (matrix) {
          const point = svg.createSVGPoint();
          point.x = rootPoint.x;
          point.y = rootPoint.y;
          const screen = point.matrixTransform(matrix);
          const rect = wrap.getBoundingClientRect();
          setRenameBox({ left: screen.x - rect.left, top: screen.y - rect.top });
        } else {
          setRenameBox({ left: rootPoint.x, top: rootPoint.y });
        }
      }
    },
    [positionOf],
  );

  const startLink = useCallback((sourceId: string) => {
    setLinkMode(sourceId);
    setMenu(null);
    setSelectedNodeId(sourceId);
  }, []);

  const openCreateRelation = useCallback(
    (sourceId: string, targetId: string) => {
      const source = objectById.get(sourceId);
      const target = objectById.get(targetId);
      if (!source || !target) {
        return;
      }
      setRelationEditor({
        mode: "create",
        id: "",
        sourceId,
        targetId,
        name: relationName(
          source.name,
          target.name,
          t("knowledgeNetwork.copilotGraphRelationDefault"),
        ),
        cardinality: "1:N",
        description: "",
      });
      setLinkMode(null);
    },
    [objectById, t],
  );

  const panDragRef = useRef<{
    startX: number;
    startY: number;
    origin: { x: number; y: number };
    moved: boolean;
  } | null>(null);

  const handleBackgroundPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) {
      return;
    }
    setMenu(null);
    if (selectedNodeId) {
      onSelectNode?.(null);
    }
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setRenamingId(null);
    setLinkMode(null);
    panDragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      origin: { ...panRef.current },
      moved: false,
    };
  };

  const handleNodePointerDown = (event: ReactPointerEvent<SVGGElement>, objectId: string) => {
    event.stopPropagation();
    if (event.button !== 0) {
      return;
    }
    setMenu(null);
    if (linkMode) {
      if (linkMode !== objectId) {
        openCreateRelation(linkMode, objectId);
      }
      return;
    }
    setSelectedNodeId(objectId);
    setSelectedEdgeId(null);
    onSelectNode?.(objectById.get(objectId) ?? null);
    const start = toCanvasPoint(event.clientX, event.clientY);
    dragRef.current = {
      id: objectId,
      start,
      origin: positionOf(objectId),
      moved: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (dragRef.current) {
      const drag = dragRef.current;
      const point = toCanvasPoint(event.clientX, event.clientY);
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) > MIN_MOVE) {
        drag.moved = true;
        svgRef.current?.setPointerCapture?.(event.pointerId);
      }
      if (drag.moved) {
        const radius = radiusById.get(drag.id) ?? metrics.radius;
        const halfWidth = radius + 6;
        const halfHeight = radius + metrics.pillHeight + 8;
        const currentZoom = zoomRef.current || 1;
        const minX = halfWidth - panRef.current.x / currentZoom;
        const maxX = (width - panRef.current.x) / currentZoom - halfWidth;
        const minY = halfHeight - panRef.current.y / currentZoom;
        const maxY = (height - panRef.current.y) / currentZoom - halfHeight;
        setPositions((current) => ({
          ...current,
          [drag.id]: {
            x: clamp(drag.origin.x + dx, minX, maxX),
            y: clamp(drag.origin.y + dy, minY, maxY),
          },
        }));
      }
      return;
    }
    if (panDragRef.current) {
      const pan = panDragRef.current;
      const dx = event.clientX - pan.startX;
      const dy = event.clientY - pan.startY;
      if (!pan.moved && Math.hypot(dx, dy) > MIN_MOVE) {
        pan.moved = true;
        svgRef.current?.setPointerCapture?.(event.pointerId);
      }
      if (pan.moved) {
        const next = { x: pan.origin.x + dx, y: pan.origin.y + dy };
        panRef.current = next;
        setPan(next);
      }
      return;
    }
    if (connect) {
      const point = toCanvasPoint(event.clientX, event.clientY);
      setConnect({ sourceId: connect.sourceId, x: point.x, y: point.y });
    }
  };

  const handlePointerUp = () => {
    const pan = panDragRef.current;
    panDragRef.current = null;
    const drag = dragRef.current;
    dragRef.current = null;
    if (pan?.moved) {
      return;
    }
    if (!drag || !drag.moved) {
      return;
    }
    onLayoutChange?.(positionsRef.current);
  };

  const handleHandlePointerDown = (
    event: ReactPointerEvent<SVGCircleElement>,
    objectId: string,
  ) => {
    event.stopPropagation();
    if (event.button !== 0) {
      return;
    }
    const point = toCanvasPoint(event.clientX, event.clientY);
    setConnect({ sourceId: objectId, x: point.x, y: point.y });
    svgRef.current?.setPointerCapture?.(event.pointerId);
  };

  const handleHandlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!connect) {
      return;
    }
    const point = toCanvasPoint(event.clientX, event.clientY);
    let targetId: string | null = null;
    for (const object of ir.objectTypes) {
      if (object.id === connect.sourceId) {
        continue;
      }
      const position = positionOf(object.id);
      const radius = radiusById.get(object.id) ?? metrics.radius;
      if (Math.hypot(position.x - point.x, position.y - point.y) <= radius + 4) {
        targetId = object.id;
        break;
      }
    }
    const sourceId = connect.sourceId;
    setConnect(null);
    if (targetId) {
      openCreateRelation(sourceId, targetId);
    }
  };

  const handleNodeContextMenu = (event: ReactMouseEvent<SVGGElement>, objectId: string) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = wrapRef.current?.getBoundingClientRect();
    setSelectedNodeId(objectId);
    setSelectedEdgeId(null);
    setMenu({
      left: rect ? event.clientX - rect.left : event.clientX,
      top: rect ? event.clientY - rect.top : event.clientY,
      objectId,
    });
  };

  const selectedNode = selectedNodeId ? objectById.get(selectedNodeId) : undefined;
  const selectedRelation = selectedEdgeId ? relationById.get(selectedEdgeId) : undefined;

  const handleRenameCommit = () => {
    if (renamingId) {
      renameObject(renamingId, renameValue);
    }
    setRenamingId(null);
    setRenameBox(null);
  };

  return (
    <div className={styles.wrap} data-graph-editor="">
      {compact ? (
        <>
          <div className={styles.compactHint}>{t("knowledgeNetwork.copilotGraphCompactHint")}</div>
          <div className={styles.zoomControls}>
            <button
              aria-label={t("knowledgeNetwork.copilotGraphZoomOut")}
              className={styles.zoomButton}
              onClick={() => zoomBy(0.8)}
              type="button"
            >
              <ZoomOutOutlined />
            </button>
            <span className={styles.zoomValue}>{Math.round(zoom * 100)}%</span>
            <button
              aria-label={t("knowledgeNetwork.copilotGraphZoomIn")}
              className={styles.zoomButton}
              onClick={() => zoomBy(1.25)}
              type="button"
            >
              <ZoomInOutlined />
            </button>
            <button
              aria-label={t("knowledgeNetwork.copilotGraphZoomReset")}
              className={styles.zoomButton}
              onClick={resetView}
              type="button"
            >
              <ReloadOutlined />
            </button>
          </div>
        </>
      ) : null}
      <div className={styles.canvasWrap} ref={wrapRef}>
        <svg
          className={styles.canvas}
          data-testid="ontology-graph-editor"
          height="100%"
          onPointerDown={handleBackgroundPointerDown}
          onDoubleClick={(event) => {
            if (event.target === event.currentTarget) {
              resetView();
            }
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => {
            handleHandlePointerUp(event);
            handlePointerUp();
          }}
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
              id="oge-arrow"
              markerHeight="7"
              markerWidth="7"
              orient="auto-start-reverse"
              refX="9"
              refY="5"
              viewBox="0 0 10 10"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#9aa4b5" />
            </marker>
            <marker
              id="oge-arrow-active"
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
            {graphEdges.map((edge) => {
              const shape = edgeShapes.get(edge.id);
              const active = selectedEdgeId === edge.id;
              if (!shape) {
                return null;
              }
              return (
                <g
                  className={active ? `${styles.edge} ${styles.edgeActive}` : styles.edge}
                  data-graph-edge
                  key={edge.id}
                  onClick={() => {
                    setSelectedEdgeId(edge.id);
                    setSelectedNodeId(null);
                    const relation = relationById.get(edge.id);
                    if (relation) {
                      openRelationEditor(relation);
                    }
                  }}
                >
                  <path
                    d={shape.d}
                    fill="none"
                    markerEnd={active ? "url(#oge-arrow-active)" : "url(#oge-arrow)"}
                  />
                  <rect
                    className={styles.edgeLabelBg}
                    height={metrics.edgeFont + 10}
                    rx={(metrics.edgeFont + 10) / 2}
                    width={textWidth(edge.name, metrics.edgeFont) + 16}
                    x={shape.labelX - (textWidth(edge.name, metrics.edgeFont) + 16) / 2}
                    y={shape.labelY - (metrics.edgeFont + 10) / 2}
                  />
                  <text
                    className={styles.edgeLabel}
                    style={{ fontSize: metrics.edgeFont }}
                    dominantBaseline="central"
                    textAnchor="middle"
                    x={shape.labelX}
                    y={shape.labelY}
                  >
                    {edge.name}
                  </text>
                </g>
              );
            })}

            {graphNodes.map((node) => {
              const position = positionOf(node.id);
              const radius = radiusById.get(node.id) ?? metrics.radius;
              const active = selectedNodeId === node.id || linkMode === node.id;
              const highlighted = highlightIds?.includes(node.id) ?? false;
              const pillText =
                node.evidence > 0
                  ? `${t("knowledgeNetwork.copilotGraphNodeMeta", { count: node.properties })} · ${t(
                      "knowledgeNetwork.copilotGraphNodeEvidence",
                      { count: node.evidence },
                    )}`
                  : t("knowledgeNetwork.copilotGraphNodeMeta", { count: node.properties });
              const pillWidth = pillWidthFor(pillText, metrics.metaFont);
              return (
                <g
                  className={[
                    styles.node,
                    active ? styles.nodeActive : "",
                    highlighted ? styles.nodeHighlight : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  data-graph-node
                  key={node.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedNodeId(node.id);
                    setSelectedEdgeId(null);
                  }}
                  onContextMenu={(event) => {
                    handleNodeContextMenu(event, node.id);
                  }}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    event.preventDefault();
                    window.getSelection()?.removeAllRanges();
                    const object = objectById.get(node.id);
                    if (object) {
                      beginRename(object);
                    }
                  }}
                  onPointerDown={(event) => {
                    handleNodePointerDown(event, node.id);
                  }}
                >
                  <circle
                    className={styles.nodeCircle}
                    cx={position.x}
                    cy={position.y}
                    fill={
                      node.color && paletteIndexForColor(node.color) < 0
                        ? node.color
                        : `url(#${gradientId}-p${
                            node.paletteIndex ?? paletteIndexFor(node.groupId ?? node.name)
                          })`
                    }
                    r={radius}
                  />
                  <circle
                    className={styles.nodeDot}
                    cx={position.x + radius * 0.68}
                    cy={position.y - radius * 0.68}
                    r={4.5}
                  />
                  <text
                    className={styles.nodeName}
                    dominantBaseline="central"
                    style={{ fontSize: metrics.nameFont }}
                    textAnchor="middle"
                    x={position.x}
                    y={position.y}
                  >
                    {node.name.length > 9 ? `${node.name.slice(0, 8)}...` : node.name}
                  </text>
                  <g
                    transform={`translate(${position.x} ${position.y + radius + metrics.pillGap})`}
                  >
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
                  <circle
                    className={styles.handle}
                    cx={position.x + radius}
                    cy={position.y}
                    data-graph-handle
                    onPointerDown={(event) => {
                      handleHandlePointerDown(event, node.id);
                    }}
                    r={5.5}
                  />
                  <title>{node.name}</title>
                </g>
              );
            })}

            {connect ? (
              <line
                className={styles.ghostLine}
                x1={positionOf(connect.sourceId).x}
                x2={connect.x}
                y1={positionOf(connect.sourceId).y}
                y2={connect.y}
              />
            ) : null}
          </g>
        </svg>

        {renamingId && renameBox ? (
          <Input
            autoFocus
            className={styles.renameInput}
            onBlur={handleRenameCommit}
            onChange={(event) => {
              setRenameValue(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                handleRenameCommit();
              }
              if (event.key === "Escape") {
                setRenamingId(null);
                setRenameBox(null);
              }
            }}
            size="small"
            style={{ left: renameBox.left, top: renameBox.top }}
            value={renameValue}
          />
        ) : null}

        {menu ? (
          <div
            className={styles.menu}
            style={{
              left: clamp(
                menu.left,
                CONTEXT_MENU_GAP,
                Math.max(CONTEXT_MENU_GAP, width - CONTEXT_MENU_WIDTH - CONTEXT_MENU_GAP),
              ),
              top: clamp(
                menu.top,
                CONTEXT_MENU_GAP,
                Math.max(CONTEXT_MENU_GAP, height - CONTEXT_MENU_HEIGHT - CONTEXT_MENU_GAP),
              ),
            }}
          >
            <button
              className={styles.menuItem}
              onClick={() => {
                const object = objectById.get(menu.objectId);
                if (object) {
                  beginRename(object);
                }
              }}
              type="button"
            >
              <EditOutlined /> {t("knowledgeNetwork.copilotGraphRename")}
            </button>
            {onEditProperties ? (
              <button
                className={styles.menuItem}
                onClick={() => {
                  const object = objectById.get(menu.objectId);
                  setMenu(null);
                  if (object) {
                    onEditProperties(object);
                  }
                }}
                type="button"
              >
                <EditOutlined /> {t("knowledgeNetwork.copilotGraphEditProperties")}
              </button>
            ) : null}
            <button
              className={styles.menuItem}
              onClick={() => {
                startLink(menu.objectId);
              }}
              type="button"
            >
              <LinkOutlined /> {t("knowledgeNetwork.copilotGraphLink")}
            </button>
            <button
              className={styles.menuItemDanger}
              onClick={() => {
                deleteObject(menu.objectId);
              }}
              type="button"
            >
              <DeleteOutlined /> {t("knowledgeNetwork.copilotGraphDelete")}
            </button>
          </div>
        ) : null}

        {linkMode ? (
          <div className={styles.linkHint}>
            {t("knowledgeNetwork.copilotGraphLinkHint", {
              name: objectById.get(linkMode)?.name ?? "",
            })}
          </div>
        ) : null}
      </div>

      {compact && !relationEditor ? null : (
        <aside className={compact ? `${styles.side} ${styles.sideOverlay}` : styles.side}>
          {relationEditor ? (
            <div className={styles.form}>
              <div className={styles.formTitle}>
                {relationEditor.mode === "create"
                  ? t("knowledgeNetwork.copilotGraphRelationCreate")
                  : t("knowledgeNetwork.copilotGraphRelationEdit")}
              </div>
              <div className={styles.field}>
                <span>{t("knowledgeNetwork.copilotGraphRelationName")}</span>
                <Input
                  onChange={(event) => {
                    setRelationEditor({ ...relationEditor, name: event.target.value });
                  }}
                  size="small"
                  value={relationEditor.name}
                />
              </div>
              <div className={styles.field}>
                <span>{t("knowledgeNetwork.copilotGraphRelationCardinality")}</span>
                <Select
                  onChange={(value: Cardinality) => {
                    setRelationEditor({ ...relationEditor, cardinality: value });
                  }}
                  options={CARDINALITY_OPTIONS}
                  size="small"
                  value={relationEditor.cardinality}
                />
              </div>
              <div className={styles.field}>
                <span>{t("knowledgeNetwork.copilotGraphRelationDescription")}</span>
                <Input
                  onChange={(event) => {
                    setRelationEditor({ ...relationEditor, description: event.target.value });
                  }}
                  size="small"
                  value={relationEditor.description}
                />
              </div>
              <div className={styles.formActions}>
                <AppButton onClick={() => setRelationEditor(null)} size="small">
                  {t("knowledgeNetwork.copilotCancel")}
                </AppButton>
                <AppButton
                  disabled={
                    relationEditor.name.trim().length === 0 ||
                    relationEditor.sourceId === relationEditor.targetId
                  }
                  onClick={() => saveRelation(relationEditor)}
                  size="small"
                  type="primary"
                >
                  {relationEditor.mode === "create"
                    ? t("knowledgeNetwork.copilotGraphRelationCreate")
                    : t("knowledgeNetwork.copilotSave")}
                </AppButton>
                {relationEditor.mode === "edit" ? (
                  <AppButton
                    danger
                    onClick={() => deleteRelation(relationEditor.id)}
                    size="small"
                    type="text"
                  >
                    {t("knowledgeNetwork.copilotGraphDelete")}
                  </AppButton>
                ) : null}
              </div>
            </div>
          ) : selectedNode ? (
            <div className={styles.detail}>
              <div className={styles.detailName}>{selectedNode.name}</div>
              <div className={styles.detailMeta}>
                {t("knowledgeNetwork.copilotGraphNodeMeta", {
                  count: selectedNode.properties.length,
                })}
              </div>
              <ul className={styles.propertyList}>
                {selectedNode.properties.map((property) => (
                  <li key={property.name}>
                    <span>{property.name}</span>
                    <em>{property.type}</em>
                  </li>
                ))}
              </ul>
              <div className={styles.formActions}>
                {onEditProperties ? (
                  <AppButton onClick={() => onEditProperties(selectedNode)} size="small">
                    {t("knowledgeNetwork.copilotGraphEditProperties")}
                  </AppButton>
                ) : null}
                <AppButton onClick={() => startLink(selectedNode.id)} size="small" type="text">
                  {t("knowledgeNetwork.copilotGraphLink")}
                </AppButton>
                <AppButton
                  danger
                  onClick={() => deleteObject(selectedNode.id)}
                  size="small"
                  type="text"
                >
                  {t("knowledgeNetwork.copilotGraphDelete")}
                </AppButton>
              </div>
            </div>
          ) : selectedRelation ? (
            <div className={styles.detail}>
              <div className={styles.detailName}>{selectedRelation.name}</div>
              <div className={styles.detailMeta}>
                {objectById.get(selectedRelation.source)?.name ?? selectedRelation.source}
                {" -> "}
                {objectById.get(selectedRelation.target)?.name ?? selectedRelation.target}
              </div>
              <AppButton
                onClick={() => openRelationEditor(selectedRelation)}
                size="small"
                type="primary"
              >
                {t("knowledgeNetwork.copilotGraphRelationEdit")}
              </AppButton>
            </div>
          ) : (
            <div className={styles.hint}>{t("knowledgeNetwork.copilotGraphEditHint")}</div>
          )}
        </aside>
      )}
    </div>
  );
}
