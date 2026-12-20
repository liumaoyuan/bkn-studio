/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * 实例图 / 本体图的节点配色。
 * 同一对象类使用同一色相，便于在图例与图之间对应；非实例图（少量对象类）仍用默认蓝。
 */

export type OgPaletteEntry = { from: string; to: string; dot: string };

export const OG_PALETTE: OgPaletteEntry[] = [
  { from: "#7fb0ff", to: "#2f6bea", dot: "#3b82f6" },
  { from: "#5ee0c0", to: "#0f9f8a", dot: "#10b981" },
  { from: "#ffd27a", to: "#e08a00", dot: "#f59e0b" },
  { from: "#fba6d0", to: "#d6409a", dot: "#ec4899" },
  { from: "#c4a7ff", to: "#7c3aed", dot: "#8b5cf6" },
  { from: "#7ce4f7", to: "#0e8ea8", dot: "#06b6d4" },
  { from: "#ffb085", to: "#e2551b", dot: "#f97316" },
  { from: "#b3c0d4", to: "#5a6b85", dot: "#64748b" },
  { from: "#ff9b9b", to: "#dc2626", dot: "#ef4444" },
  { from: "#b7e77d", to: "#4d7c0f", dot: "#84cc16" },
  { from: "#a5b4fc", to: "#4338ca", dot: "#6366f1" },
  { from: "#e5b98c", to: "#92400e", dot: "#b45309" },
];

/** 稳定哈希：同一对象类名总是得到同一个色板下标。 */
export function paletteIndexFor(key: string): number {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  }
  return hash % OG_PALETTE.length;
}

export function paletteFor(key: string): OgPaletteEntry {
  return OG_PALETTE[paletteIndexFor(key)];
}

export function paletteIndexForColor(color?: string) {
  const target = color?.trim().toLowerCase();
  if (!target) {
    return -1;
  }
  return OG_PALETTE.findIndex((entry) => entry.dot.toLowerCase() === target);
}

const INSTANCE_TYPE_PALETTE_INDEX: Record<string, number> = {
  舰艇: 0,
  ship: 0,
  navy_port_ship: 0,
  活动快照: 1,
  "activity snapshot": 1,
  事件: 3,
  event: 3,
  港区区域: 2,
  "harbor area": 2,
  navy_port_harbor_area: 2,
  舰型: 3,
  "ship model": 3,
  军港: 4,
  naval_port: 4,
  "naval port": 4,
  navy_port_naval_port: 4,
  军官: 5,
  officer: 5,
  组织单位: 6,
  organization: 6,
};

/**
 * Stable, semantically distinct colors for the instance graph. The legend and
 * canvas both consume this function so a type cannot render in two colors.
 */
export function instancePaletteFor(key: string): OgPaletteEntry {
  const index = INSTANCE_TYPE_PALETTE_INDEX[key.trim().toLowerCase()];
  return OG_PALETTE[index ?? paletteIndexFor(key)];
}
