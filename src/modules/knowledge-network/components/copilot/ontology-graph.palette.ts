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
