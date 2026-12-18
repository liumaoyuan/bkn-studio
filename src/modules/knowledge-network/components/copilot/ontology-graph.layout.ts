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
  /** 分组键：实例图里是对象类名，用于按类配色与图例。 */
  groupId?: string;
  /** 显式对象颜色及其在公共色板中的下标。 */
  color?: string;
  paletteIndex?: number;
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

/** 按画布尺寸取节点尺寸与字号，抽屉里紧凑、全屏时放大；dense 用于实例图谱这类大图。 */
export function nodeMetrics(width: number, dense = false) {
  if (dense) {
    return {
      radius: 22,
      nameFont: 11,
      metaFont: 9,
      edgeFont: 9,
      pillHeight: 17,
      pillGap: 7,
      nodeWidth: 48,
      nodeHeight: 22,
    };
  }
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
export function radiusFor(name: string, metrics: GraphMetrics, maxRadius = 58): number {
  const needed = textWidth(name, metrics.nameFont) / 2 + 10;
  return Math.min(maxRadius, Math.max(metrics.radius, needed));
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
  dense = false,
  centerId?: string,
): void {
  const count = nodes.length;
  if (count === 0) {
    return;
  }
  const metrics = nodeMetrics(width, dense);
  const centerX = width / 2;
  const centerY = height / 2;
  const radiiCap = dense ? 34 : 58;
  const radii = nodes.map((node) => radiusFor(node.name, metrics, radiiCap));
  const maxRadius = Math.max(...radii);
  const gap = 28;
  const pillHeight = metrics.pillHeight;

  if (count === 1) {
    nodes[0].x = centerX;
    nodes[0].y = centerY;
    return;
  }
  if (count === 2) {
    // 两个对象时拉开到画布 40% 宽（上限 560），避免缩在中间。
    const dx = Math.max(maxRadius * 2 + 90, Math.min(width * 0.4, 560));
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

  const centerIndex = centerId ? nodes.findIndex((node) => node.id === centerId) : -1;

  // 横向铺满：画布通常远宽于高，圆形/环状排布会把节点挤在中间。
  // 在保持纵向不变的前提下把 x 方向拉开（上限 2.2 倍），让两侧留白被利用起来。
  const availX = Math.max(120, width / 2 - maxRadius - 16);
  const availY = Math.max(120, height / 2 - maxRadius - pillHeight - 16);
  const stretch = Math.min(2.2, Math.max(1, availX / availY));
  const stretchToCanvas = () => {
    if (stretch <= 1.001) {
      return;
    }
    nodes.forEach((node) => {
      const dx = node.x - centerX;
      const scaled = Math.min(availX, Math.abs(dx) * stretch) * Math.sign(dx);
      node.x = centerX + scaled;
    });
  };

  if (centerIndex >= 0) {
    // 聚焦模式：中心节点居中，其余节点绕成一环（等距、按画布半径收拢）。
    nodes[centerIndex].x = centerX;
    nodes[centerIndex].y = centerY;
    const ringCount = count - 1;
    if (ringCount > 0) {
      const ringRadius = Math.min(
        Math.max(ringRadiusFor(ringCount, maxRadius), 120),
        Math.min(width, height) / 2 - maxRadius - 12,
      );
      let slot = 0;
      nodes.forEach((node, index) => {
        if (index === centerIndex) {
          return;
        }
        const angle = (slot / ringCount) * Math.PI * 2 - Math.PI / 2;
        node.x = centerX + Math.cos(angle) * ringRadius;
        node.y = centerY + Math.sin(angle) * ringRadius * 0.86;
        slot += 1;
      });
      stretchToCanvas();
    }
    return;
  }

  const verticalRoom = Math.max(120, height / 2 - maxRadius - pillHeight - 16);
  if (dense && count > 30) {
    // 大图改用向日葵排布：面积均匀、任意数量下相邻节点间距近似恒定，避免多环内圈互压。
    const golden = Math.PI * (3 - Math.sqrt(5));
    const diskRadius = Math.max(80, Math.min(width, height) / 2 - maxRadius - 12);
    nodes.forEach((node, index) => {
      const distance = Math.sqrt((index + 0.5) / count) * diskRadius;
      const angle = index * golden;
      node.x = centerX + Math.cos(angle) * distance;
      node.y = centerY + Math.sin(angle) * distance;
    });
    stretchToCanvas();
    return;
  }
  if (count <= 14) {
    const radius = ringRadiusFor(count, maxRadius);
    placeRing(0, count, radius, Math.min(radius, Math.max(verticalRoom, radius * 0.72)), 0);
    stretchToCanvas();
    return;
  }

  // 多环：对象多时按环分层（每环最多 16 个），保证相邻圆仍不相交。
  const MAX_PER_RING = 16;
  const ringCount = Math.max(2, Math.ceil(count / MAX_PER_RING));
  const ringSizes: number[] = [];
  {
    const base = Math.floor(count / ringCount);
    const extra = count % ringCount;
    for (let ring = 0; ring < ringCount; ring += 1) {
      ringSizes.push(base + (ring < extra ? 1 : 0));
    }
  }
  let radius = 0;
  let placed = 0;
  ringSizes.forEach((ringCount2, ringIndex) => {
    const ringRadius =
      ringIndex === 0
        ? Math.max(ringRadiusFor(ringCount2, maxRadius), maxRadius + 44)
        : radius + maxRadius * 2 + gap + 16;
    radius = ringRadius;
    placeRing(
      placed,
      ringCount2,
      ringRadius,
      ringRadius * 0.92,
      ringIndex === 0 ? 0 : Math.PI / Math.max(3, ringCount2),
    );
    placed += ringCount2;
  });
  stretchToCanvas();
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
  const maxScale = nodes.length <= 6 ? 2.4 : 1.3;
  const scale = Math.min(maxScale, Math.min(availableX / spanX, availableY / spanY));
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
  const selfIds = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.source === edge.target) {
      const ids = selfIds.get(edge.source) ?? [];
      ids.push(edge.id);
      selfIds.set(edge.source, ids);
      continue;
    }
    const key = [edge.source, edge.target].sort().join("::");
    const ids = groups.get(key) ?? [];
    ids.push(edge.id);
    groups.set(key, ids);
  }
  const shapes = new Map<string, GraphEdgeShape>();

  // 自环：在同一节点上方画一小段外部弧，多个自环按角度错开。
  for (const [nodeId, ids] of selfIds) {
    const node = positionOf(nodeId);
    const radius = radiusOf(nodeId);
    ids.forEach((edgeId, index) => {
      const center = -Math.PI / 2 + (index - (ids.length - 1) / 2) * 0.72;
      const span = 0.5;
      const start = center - span;
      const end = center + span;
      const r = radius + 4;
      const loop = radius + 78;
      const sx = node.x + Math.cos(start) * r;
      const sy = node.y + Math.sin(start) * r;
      const ex = node.x + Math.cos(end) * r;
      const ey = node.y + Math.sin(end) * r;
      const c1x = node.x + Math.cos(start - 0.25) * loop;
      const c1y = node.y + Math.sin(start - 0.25) * loop;
      const c2x = node.x + Math.cos(end + 0.25) * loop;
      const c2y = node.y + Math.sin(end + 0.25) * loop;
      shapes.set(edgeId, {
        d: `M ${sx} ${sy} C ${c1x} ${c1y} ${c2x} ${c2y} ${ex} ${ey}`,
        labelX: node.x + Math.cos(center) * (radius + 52),
        labelY: node.y + Math.sin(center) * (radius + 52),
      });
    });
  }

  for (const edge of edges) {
    if (edge.source === edge.target) {
      continue;
    }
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
    // 平行关系按节点间距收敛错开，避免两条节点的图被弧线撑满画布。
    const gap = Math.max(24, length - r1 - r2);
    const step = Math.min(bowUnit, Math.max(14, gap * 0.16));
    const rawBow = ids.length > 1 ? (index - (ids.length - 1) / 2) * step : 0;
    const bow = Math.max(-72, Math.min(72, rawBow));
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const cx = mx - uy * bow * 1.6;
    const cy = my + ux * bow * 1.6;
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
