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
