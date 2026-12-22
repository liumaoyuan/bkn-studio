/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

type Position = { x: number; y: number };

type FitOptions = {
  maxScale?: number;
  paddingX?: number;
  paddingY?: number;
};

export type NodeLabelLayoutInput = {
  id: string;
  position: Position;
  radius: number;
  width: number;
  height: number;
  preferAbove: boolean;
};

export type NodeLabelPlacement = {
  above: boolean;
  x: number;
  y: number;
};

export type EdgeLabelSelectionInput = {
  highlighted?: boolean;
  id: string;
  label: string;
  selected?: boolean;
  source: string;
  target: string;
  visible: boolean;
};

type Rect = { left: number; top: number; right: number; bottom: number };

export type OrganicLayoutNode = {
  id: string;
};

export type OrganicLayoutEdge = {
  source: string;
  target: string;
};

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function unitNoise(value: string): number {
  return stableHash(value) / 0xffffffff - 0.5;
}

/**
 * Large graphs start from a sunflower distribution, then let real edges pull
 * related instances together while short-range repulsion prevents heavy
 * overlap. This keeps the layout free-form like small graphs instead of
 * arranging instances into a rigid grid.
 */
export function organicLargeGraphLayout<N extends OrganicLayoutNode, E extends OrganicLayoutEdge>(
  nodes: readonly N[],
  edges: readonly E[],
  width: number,
  height: number,
): Record<string, Position> {
  if (nodes.length === 0) {
    return {};
  }
  const ordered = [...nodes].sort((left, right) => stableHash(left.id) - stableHash(right.id));
  const centerX = width / 2;
  const centerY = height / 2;
  const radiusX = Math.max(80, width / 2 - Math.min(78, width * 0.065));
  const radiusY = Math.max(60, height / 2 - Math.min(56, height * 0.1));
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const positions: Record<string, Position> = {};
  ordered.forEach((node, index) => {
    const distance = Math.sqrt((index + 0.5) / ordered.length);
    const angle = index * goldenAngle;
    const jitterX = unitNoise(`${node.id}:x`) * 12;
    const jitterY = unitNoise(`${node.id}:y`) * 10;
    positions[node.id] = {
      x: clamp(centerX + Math.cos(angle) * radiusX * distance + jitterX, 54, width - 54),
      y: clamp(centerY + Math.sin(angle) * radiusY * distance + jitterY, 46, height - 46),
    };
  });

  const nodeIds = new Set(nodes.map((node) => node.id));
  const graphEdges = edges.filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target));
  const minimumSpacing = nodes.length > 150 ? 38 : nodes.length > 90 ? 42 : 48;
  const iterations = nodes.length > 150 ? 36 : nodes.length > 90 ? 44 : 54;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const forces = Object.fromEntries(nodes.map((node) => [node.id, { x: 0, y: 0 }])) as Record<
      string,
      Position
    >;
    for (let leftIndex = 0; leftIndex < nodes.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < nodes.length; rightIndex += 1) {
        const left = nodes[leftIndex];
        const right = nodes[rightIndex];
        const leftPosition = positions[left.id];
        const rightPosition = positions[right.id];
        const deltaX = rightPosition.x - leftPosition.x;
        const deltaY = rightPosition.y - leftPosition.y;
        const distance = Math.max(1, Math.hypot(deltaX, deltaY));
        if (distance >= minimumSpacing) continue;
        const push = (minimumSpacing - distance) * 0.56;
        const unitX = deltaX / distance;
        const unitY = deltaY / distance;
        forces[left.id].x -= unitX * push;
        forces[left.id].y -= unitY * push;
        forces[right.id].x += unitX * push;
        forces[right.id].y += unitY * push;
      }
    }
    for (const edge of graphEdges) {
      const source = positions[edge.source];
      const target = positions[edge.target];
      const deltaX = target.x - source.x;
      const deltaY = target.y - source.y;
      const distance = Math.max(1, Math.hypot(deltaX, deltaY));
      const targetDistance = nodes.length > 100 ? 190 : 165;
      const pull = clamp((distance - targetDistance) * 0.012, -3.2, 3.2);
      const unitX = deltaX / distance;
      const unitY = deltaY / distance;
      forces[edge.source].x += unitX * pull;
      forces[edge.source].y += unitY * pull;
      forces[edge.target].x -= unitX * pull;
      forces[edge.target].y -= unitY * pull;
    }
    for (const node of nodes) {
      const position = positions[node.id];
      const force = forces[node.id];
      const centerPullX = (centerX - position.x) * 0.0025;
      const centerPullY = (centerY - position.y) * 0.0035;
      positions[node.id] = {
        x: clamp(position.x + (force.x + centerPullX) * 0.52, 54, width - 54),
        y: clamp(position.y + (force.y + centerPullY) * 0.52, 46, height - 46),
      };
    }
  }
  return positions;
}

/**
 * Parallel instances can produce multiple edges with the same relation name
 * between the same pair of nodes. Rendering every label on top of each other
 * only adds noise, so keep one owner per undirected node pair and label.
 */
export function selectVisibleEdgeLabelIds(inputs: readonly EdgeLabelSelectionInput[]): Set<string> {
  const owners = new Map<string, { id: string; priority: number }>();
  for (const input of inputs) {
    if (!input.visible) continue;
    const normalizedLabel = input.label.trim().toLowerCase() || input.id;
    const endpoints = [input.source, input.target].sort().join("\u0000");
    const key = `${normalizedLabel}\u0000${endpoints}`;
    const priority = (input.selected ? 2 : 0) + (input.highlighted ? 1 : 0);
    const current = owners.get(key);
    if (!current || priority > current.priority) {
      owners.set(key, { id: input.id, priority });
    }
  }
  return new Set(Array.from(owners.values(), (item) => item.id));
}

function overlapArea(left: Rect, right: Rect): number {
  const width = Math.min(left.right, right.right) - Math.max(left.left, right.left);
  const height = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top);
  return width > 0 && height > 0 ? width * height : 0;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return (min + max) / 2;
  return Math.min(max, Math.max(min, value));
}

function labelRect(
  input: NodeLabelLayoutInput,
  width: number,
  height: number,
  x: number,
  y: number,
  paddingX: number,
  paddingY: number,
): Rect {
  const left = clamp(x, paddingX, width - paddingX - input.width);
  const top = clamp(y, paddingY, height - paddingY - input.height);
  return {
    left,
    top,
    right: left + input.width,
    bottom: top + input.height,
  };
}

export function placeNodeLabels(
  inputs: readonly NodeLabelLayoutInput[],
  width: number,
  height: number,
): Record<string, NodeLabelPlacement> {
  const paddingX = 12;
  const paddingY = 10;
  const gap = 8;
  const occupied: Rect[] = inputs.map((input) => ({
    left: input.position.x - input.radius,
    top: input.position.y - input.radius,
    right: input.position.x + input.radius,
    bottom: input.position.y + input.radius,
  }));
  const placements: Record<string, NodeLabelPlacement> = {};

  for (const input of inputs) {
    const { x, y } = input.position;
    const candidates = [
      {
        above: input.preferAbove,
        rect: labelRect(
          input,
          width,
          height,
          x - input.width / 2,
          y - input.radius - gap - input.height,
          paddingX,
          paddingY,
        ),
      },
      {
        above: !input.preferAbove,
        rect: labelRect(
          input,
          width,
          height,
          x - input.width / 2,
          y + input.radius + gap,
          paddingX,
          paddingY,
        ),
      },
      {
        above: false,
        rect: labelRect(
          input,
          width,
          height,
          x + input.radius + gap,
          y - input.height / 2,
          paddingX,
          paddingY,
        ),
      },
      {
        above: false,
        rect: labelRect(
          input,
          width,
          height,
          x - input.radius - gap - input.width,
          y - input.height / 2,
          paddingX,
          paddingY,
        ),
      },
      {
        above: true,
        rect: labelRect(
          input,
          width,
          height,
          x + input.radius * 0.6 + gap,
          y - input.radius * 0.6 - gap - input.height,
          paddingX,
          paddingY,
        ),
      },
      {
        above: false,
        rect: labelRect(
          input,
          width,
          height,
          x + input.radius * 0.6 + gap,
          y + input.radius * 0.6 + gap,
          paddingX,
          paddingY,
        ),
      },
    ];
    const scored = candidates.map((candidate, index) => ({
      ...candidate,
      index,
      overlap: occupied.reduce((sum, box) => sum + overlapArea(candidate.rect, box), 0),
    }));
    scored.sort((left, right) => left.overlap - right.overlap || left.index - right.index);
    const chosen = scored[0];
    occupied.push(chosen.rect);
    placements[input.id] = {
      above: chosen.above,
      x: chosen.rect.left + input.width / 2 - x,
      y: chosen.rect.top + 12 - y,
    };
  }

  return placements;
}

/**
 * Expands a centered force layout into the available canvas without changing
 * the graph's topology or the user's manual zoom.
 */
export function fitPositionsToCanvas(
  positions: Record<string, Position>,
  width: number,
  height: number,
  options: FitOptions = {},
): Record<string, Position> {
  const entries = Object.entries(positions);
  if (entries.length === 0) {
    return {};
  }

  const xs = entries.map(([, position]) => position.x);
  const ys = entries.map(([, position]) => position.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const boxWidth = maxX - minX;
  const boxHeight = maxY - minY;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const paddingX = options.paddingX ?? 80;
  const paddingY = options.paddingY ?? 70;
  const maxScale = options.maxScale ?? 1.8;
  const scaleX =
    boxWidth > 1 ? Math.max(0.2, Math.min(maxScale, (width - paddingX * 2) / boxWidth)) : 1;
  const scaleY =
    boxHeight > 1 ? Math.max(0.2, Math.min(maxScale, (height - paddingY * 2) / boxHeight)) : 1;

  return Object.fromEntries(
    entries.map(([id, position]) => [
      id,
      {
        x: width / 2 + (position.x - centerX) * scaleX,
        y: height / 2 + (position.y - centerY) * scaleY,
      },
    ]),
  );
}
