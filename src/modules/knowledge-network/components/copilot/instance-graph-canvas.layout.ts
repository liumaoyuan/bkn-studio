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
