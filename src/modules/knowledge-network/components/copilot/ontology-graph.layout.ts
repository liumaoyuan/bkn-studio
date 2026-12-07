/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { CopilotIrRelation } from "@/modules/knowledge-network/services/ontology-copilot.service";

/** 画布上的节点（对象类型）。 */
export type GraphNode = {
  id: string;
  name: string;
  properties: number;
  evidence: number;
  x: number;
  y: number;
};

/** 画布上的边（关系类型）。 */
export type GraphEdge = {
  id: string;
  name: string;
  source: string;
  target: string;
  mapping?: CopilotIrRelation["mapping"];
};

/** 画布上节点的位置（SVG 坐标）。 */
export type GraphPosition = { x: number; y: number };

/** 节点尺寸参数：圆形半径、字号与下方属性胶囊高度。 */
export type GraphMetrics = ReturnType<typeof nodeMetrics>;

/** 估算文本宽度：中文按 1em，数字/字母/标点按 0.58em。 */
export function textWidth(text: string, font: number): number {
  let width = 0;
  for (const char of text) {
    width += /[\u3400-\u9fff\uff00-\uffef]/.test(char) ? font : font * 0.58;
  }
  return width;
}

/** 按画布尺寸取节点尺寸与字号，抽屉里紧凑、全屏时放大。 */
export function nodeMetrics(width: number) {
  if (width < 700) {
    return {
      radius: 34,
      nameFont: 12,
      metaFont: 10,
      edgeFont: 10,
      pillHeight: 20,
      pillGap: 8,
      nodeWidth: 68,
      nodeHeight: 28,
    };
  }
  if (width < 1000) {
    return {
      radius: 38,
      nameFont: 13,
      metaFont: 11,
      edgeFont: 11,
      pillHeight: 22,
      pillGap: 9,
      nodeWidth: 76,
      nodeHeight: 31,
    };
  }
  return {
    radius: 42,
    nameFont: 14,
    metaFont: 11,
    edgeFont: 12,
    pillHeight: 22,
    pillGap: 10,
    nodeWidth: 84,
    nodeHeight: 32,
  };
}

/** 对象名越长，圆形半径适当放大，保证名字压在圆内。 */
export function radiusFor(name: string, metrics: GraphMetrics): number {
  const needed = textWidth(name, metrics.nameFont) / 2 + 10;
  return Math.min(58, Math.max(metrics.radius, needed));
}

/** 属性胶囊宽度（含左右内边距）。 */
export function pillWidthFor(text: string, font: number): number {
  return textWidth(text, font) + 22;
}

/**
 * 确定性环形布局：对象 ≤ 14 个时单环，> 14 时内外双环；环半径按「相邻圆不相交」
 * 的弦长约束计算，保证大小不一的圆形节点与下方属性胶囊不互相重叠。
 * 注意：画布放不下时由调用方 fitToCanvas 等比缩小，这里只保证几何不相交。
 */
export function layout(
  nodes: GraphNode[],
  _edges: GraphEdge[],
  width: number,
  height: number,
): void {
  const count = nodes.length;
  if (count === 0) {
    return;
  }
  const metrics = nodeMetrics(width);
  const centerX = width / 2;
  const centerY = height / 2;
  const radii = nodes.map((node) => radiusFor(node.name, metrics));
  const maxRadius = Math.max(...radii);
  const gap = 28;
  const pillHeight = metrics.pillHeight;

  if (count === 1) {
    nodes[0].x = centerX;
    nodes[0].y = centerY;
    return;
  }
  if (count === 2) {
    const dx = Math.min(width * 0.42, maxRadius * 2 + 130);
    nodes[0].x = centerX - dx / 2;
    nodes[0].y = centerY;
    nodes[1].x = centerX + dx / 2;
    nodes[1].y = centerY;
    return;
  }

  /** 单环半径：弦长（相邻两圆相切 + 间距）与周长（弧长足够）取较大值。 */
  const ringRadiusFor = (countOnRing: number, ringMaxRadius: number): number => {
    const chord = (2 * ringMaxRadius + gap) / (2 * Math.sin(Math.PI / Math.max(2, countOnRing)));
    const circumference = (countOnRing * (2 * ringMaxRadius + gap)) / (2 * Math.PI);
    return Math.max(chord, circumference, ringMaxRadius + 44);
  };

  const placeRing = (
    offset: number,
    ringCount: number,
    ringRadiusX: number,
    ringRadiusY: number,
    angleOffset: number,
  ) => {
    for (let slot = 0; slot < ringCount; slot += 1) {
      const angle = (slot / ringCount) * Math.PI * 2 - Math.PI / 2 + angleOffset;
      const index = offset + slot;
      nodes[index].x = centerX + Math.cos(angle) * ringRadiusX;
      nodes[index].y = centerY + Math.sin(angle) * ringRadiusY;
    }
  };

  const verticalRoom = Math.max(120, height / 2 - maxRadius - pillHeight - 16);
  if (count <= 14) {
    const radius = ringRadiusFor(count, maxRadius);
    placeRing(0, count, radius, Math.min(radius, Math.max(verticalRoom, radius * 0.72)), 0);
    return;
  }

  // 双环：外环放约 62%，内环半径缩小到与外环保持「两圆半径之和 + 间距」的径向距离。
  const outerCount = Math.ceil(count * 0.62);
  const innerCount = count - outerCount;
  const outerRadius = Math.max(ringRadiusFor(outerCount, maxRadius), maxRadius + 44);
  const innerRadius = Math.max(
    60,
    Math.min(ringRadiusFor(innerCount, maxRadius), outerRadius - (maxRadius * 2 + gap + 16)),
  );
  placeRing(0, outerCount, outerRadius, outerRadius * 0.92, 0);
  placeRing(
    outerCount,
    innerCount,
    innerRadius,
    innerRadius * 0.92,
    Math.PI / Math.max(3, innerCount),
  );
}

/**
 * 关系端点解析：优先按对象 id 匹配，退化为按中文名（去空格、忽略大小写）匹配。
 * 后端/模型偶尔给出名字而不是 id，直接丢弃会让整张图“有对象没连线”。
 */
export function resolveRelationEndpoints(
  nodes: GraphNode[],
  relations: readonly {
    id: string;
    name: string;
    source: string;
    target: string;
    mapping?: CopilotIrRelation["mapping"];
  }[],
): GraphEdge[] {
  const byKey = new Map<string, string>();
  for (const node of nodes) {
    byKey.set(node.id.trim().toLowerCase(), node.id);
  }
  for (const node of nodes) {
    const nameKey = node.name.trim().toLowerCase();
    if (nameKey && !byKey.has(nameKey)) {
      byKey.set(nameKey, node.id);
    }
  }
  const resolve = (endpoint: string) => byKey.get(endpoint.trim().toLowerCase());
  const edges: GraphEdge[] = [];
  for (const relation of relations) {
    const source = resolve(relation.source);
    const target = resolve(relation.target);
    if (!source || !target) {
      continue;
    }
    edges.push({
      id: relation.id,
      name: relation.name,
      source,
      target,
      mapping: relation.mapping,
    });
  }
  return edges;
}

/**
 * 把布局结果按画布尺寸等比放大填充，避免全屏时图形挤在中间。
 */
export function fitToCanvas(
  nodes: GraphNode[],
  width: number,
  height: number,
  nodeWidth: number,
  nodeHeight: number,
): void {
  if (nodes.length === 0) {
    return;
  }
  const minX = Math.min(...nodes.map((node) => node.x));
  const maxX = Math.max(...nodes.map((node) => node.x));
  const minY = Math.min(...nodes.map((node) => node.y));
  const maxY = Math.max(...nodes.map((node) => node.y));
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const padX = 28 + nodeWidth / 2;
  const padY = 26 + nodeHeight / 2;
  const availableX = Math.max(80, width - padX * 2);
  const availableY = Math.max(60, height - padY * 2);
  const scale = Math.min(1.7, Math.min(availableX / spanX, availableY / spanY));
  if (!Number.isFinite(scale) || scale <= 0) {
    return;
  }
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  nodes.forEach((node) => {
    node.x = width / 2 + (node.x - centerX) * scale;
    node.y = height / 2 + (node.y - centerY) * scale;
  });
}

/** 边在画布上的形状：同一对节点之间的多条关系用弧线错开，避免完全重叠。 */
export type GraphEdgeShape = {
  d: string;
  labelX: number;
  labelY: number;
};

export function edgeShapes(
  edges: GraphEdge[],
  positionOf: (id: string) => GraphPosition,
  radiusOf: (id: string) => number,
  bowUnit = 62,
): Map<string, GraphEdgeShape> {
  const groups = new Map<string, string[]>();
  for (const edge of edges) {
    const key = [edge.source, edge.target].sort().join("::");
    const ids = groups.get(key) ?? [];
    ids.push(edge.id);
    groups.set(key, ids);
  }
  const shapes = new Map<string, GraphEdgeShape>();
  for (const edge of edges) {
    const from = positionOf(edge.source);
    const to = positionOf(edge.target);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const r1 = radiusOf(edge.source) + 4;
    const r2 = radiusOf(edge.target) + 6;
    const x1 = from.x + ux * r1;
    const y1 = from.y + uy * r1;
    const x2 = to.x - ux * r2;
    const y2 = to.y - uy * r2;
    const ids = groups.get([edge.source, edge.target].sort().join("::")) ?? [];
    const index = ids.indexOf(edge.id);
    const bow = ids.length > 1 ? (index - (ids.length - 1) / 2) * bowUnit : 0;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const cx = mx - uy * bow * 2;
    const cy = my + ux * bow * 2;
    const labelBaseX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
    const labelBaseY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
    // 标签沿法线方向偏 12px，避免正压在曲线上。
    const side = bow === 0 ? 1 : Math.sign(bow);
    shapes.set(edge.id, {
      d: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
      labelX: labelBaseX - uy * 12 * side,
      labelY: labelBaseY + ux * 12 * side,
    });
  }
  return shapes;
}
