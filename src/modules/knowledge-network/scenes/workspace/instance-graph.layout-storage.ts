/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * 实例图谱的本地布局存储：按「网络 + 实例」保存用户拖拽后的节点绝对位置与缩放/平移视图。
 *
 * 说明：
 * - 只存前端 localStorage（与洞察图谱的其它本地状态一致），不涉及后端；
 * - 只保存用户手工拖拽过的节点，自动布局结果不写入；筛选/时间回放/展开切换时，
 *   未拖拽节点重新参与当前帧布局，手工拖拽节点保持原位；
 * - 重置布局会清空该网络的记录。
 */

export type InstanceGraphNodeOffset = { x: number; y: number };

export type InstanceGraphView = { zoom: number; pan: { x: number; y: number } };

export type InstanceGraphLayoutStore = {
  offsets: Record<string, InstanceGraphNodeOffset>;
  view: InstanceGraphView;
};

// v3 及更早版本曾把每一帧的自动布局误存为用户布局，导致时间回放时坐标反复缩放。
// 升级到 v4 后丢弃这些无法区分来源的旧坐标，避免旧缓存继续造成节点重叠。
const STORAGE_PREFIX = "bkn-studio:instance-graph:layout:v4";
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;

export const DEFAULT_VIEW: InstanceGraphView = { zoom: 1, pan: { x: 0, y: 0 } };

export function layoutStorageKey(networkId: string): string {
  return `${STORAGE_PREFIX}:${networkId}`;
}

function clampZoom(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return 1;
  }
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function normalizeView(value: unknown): InstanceGraphView {
  const raw = (value ?? {}) as Partial<InstanceGraphView>;
  const pan = (raw.pan ?? {}) as Partial<InstanceGraphView["pan"]>;
  return {
    zoom: clampZoom(raw.zoom),
    pan: {
      x: typeof pan.x === "number" && !Number.isNaN(pan.x) ? pan.x : 0,
      y: typeof pan.y === "number" && !Number.isNaN(pan.y) ? pan.y : 0,
    },
  };
}

function normalizeOffsets(value: unknown): Record<string, InstanceGraphNodeOffset> {
  if (!value || typeof value !== "object") {
    return {};
  }
  const result: Record<string, InstanceGraphNodeOffset> = {};
  Object.entries(value as Record<string, unknown>).forEach(([id, offset]) => {
    const point = (offset ?? {}) as Partial<InstanceGraphNodeOffset>;
    if (typeof point.x === "number" && typeof point.y === "number") {
      result[id] = { x: point.x, y: point.y };
    }
  });
  return result;
}

export function loadLayoutStore(networkId: string): InstanceGraphLayoutStore {
  if (typeof window === "undefined" || !networkId) {
    return { offsets: {}, view: DEFAULT_VIEW };
  }
  try {
    const raw = window.localStorage.getItem(layoutStorageKey(networkId));
    if (!raw) {
      return { offsets: {}, view: DEFAULT_VIEW };
    }
    const parsed = JSON.parse(raw) as Partial<InstanceGraphLayoutStore>;
    return { offsets: normalizeOffsets(parsed.offsets), view: normalizeView(parsed.view) };
  } catch {
    return { offsets: {}, view: DEFAULT_VIEW };
  }
}

export function saveLayoutStore(networkId: string, store: InstanceGraphLayoutStore): void {
  if (typeof window === "undefined" || !networkId) {
    return;
  }
  try {
    window.localStorage.setItem(
      layoutStorageKey(networkId),
      JSON.stringify({ offsets: store.offsets, view: normalizeView(store.view) }),
    );
  } catch {
    // 容量或隐私模式失败时静默降级为不持久化。
  }
}

export function clearLayoutStore(networkId: string): void {
  if (typeof window === "undefined" || !networkId) {
    return;
  }
  try {
    window.localStorage.removeItem(layoutStorageKey(networkId));
  } catch {
    // ignore
  }
}
