/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { InstanceGraphEdge, InstanceGraphNode } from "./instance-graph.service";

const DAY_MS = 24 * 3600 * 1000;
const TIMESTAMP_VALUE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const CREATION_EVENT_TOKENS = new Set([
  "created",
  "create",
  "started",
  "start",
  "begin",
  "beginning",
  "ordered",
  "order",
  "occurred",
  "occur",
  "happened",
  "happen",
  "event",
  "submitted",
  "submit",
  "applied",
  "apply",
  "opened",
  "open",
  "initiated",
  "initiate",
  "effective",
  "launched",
  "launch",
]);
const TIME_NOUNS = new Set(["at", "time", "date", "timestamp"]);
const CREATION_TIME_ZH = /创建|下单|开始|起始|发生|申请|提交|发起|生效|启航|出发|开单|报单/;
const SNAPSHOT_DATE_ZH = /^(?:日期|观测日期|数据日期|天气日期)$/;
const SNAPSHOT_DATE_EN = /^(?:date|day|data_date|observation_date|observed_date)$/;

function normalizeFieldKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
}

function isCreationTimeField(key: string): boolean {
  if (CREATION_TIME_ZH.test(key)) return true;
  if (SNAPSHOT_DATE_ZH.test(key)) return true;
  const normalized = normalizeFieldKey(key);
  if (SNAPSHOT_DATE_EN.test(normalized)) return true;
  const parts = normalized.split("_").filter(Boolean);
  if (parts.length === 0) return false;
  const first = parts[0] ?? "";
  if (
    CREATION_EVENT_TOKENS.has(first) &&
    (parts.length === 1 || (parts.length === 2 && TIME_NOUNS.has(parts[1] ?? "")))
  ) {
    return true;
  }
  if (TIME_NOUNS.has(parts[parts.length - 1] ?? "")) {
    return parts.slice(0, -1).some((part) => CREATION_EVENT_TOKENS.has(part));
  }
  return false;
}

export type TimelineFilter =
  | { enabled: false }
  | { enabled: true; mode: "point"; at: number }
  | { enabled: true; mode: "range"; from: number; to: number };

export type TimelineNodeVisibility = ReadonlyMap<string, number | null>;

function validTime(value?: string | null): number | null {
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

type NodeTimeInfo = {
  /** 业务创建/发生时间；基础资料没有该时间。 */
  creationTime: number | null;
  /** 行里是否带有任何时间字段（快照/入库时间也算）。 */
  hasAnyTimestamp: boolean;
};

function nodeRowTimeInfo(row?: Record<string, unknown>): NodeTimeInfo {
  if (!row) return { creationTime: null, hasAnyTimestamp: false };
  let creationTime: number | null = null;
  let hasAnyTimestamp = false;
  for (const [key, value] of Object.entries(row)) {
    if (typeof value !== "string") continue;
    const text = value.trim();
    if (!TIMESTAMP_VALUE.test(text)) continue;
    const parsed = Date.parse(text);
    if (!Number.isFinite(parsed)) continue;
    hasAnyTimestamp = true;
    if (isCreationTimeField(key)) {
      creationTime = creationTime === null ? parsed : Math.min(creationTime, parsed);
    }
  }
  return { creationTime, hasAnyTimestamp };
}

/**
 * 计算每个实例在时间轴上“最早何时出现”：
 * - 有 created_at 等创建时间的交易类实例（订单/订单行/运单/异常）按时间出现；
 * - 只有记录时间/快照时间的是基础数据（客户/商品/仓库/库存），始终显示（null）；
 * - 完全没有时间字段的实例（事件投影类）回退到最早一条带有效期关系的起点；
 * - 完全没有时间信息的实例始终显示（null）。
 */
export function buildNodeVisibility(
  nodes: readonly Pick<InstanceGraphNode, "id" | "row">[],
  edges: readonly InstanceGraphEdge[],
): Map<string, number | null> {
  const visibility = new Map<string, number | null>();
  const staticBase = new Set<string>();
  for (const node of nodes) {
    const { creationTime, hasAnyTimestamp } = nodeRowTimeInfo(node.row);
    visibility.set(node.id, creationTime);
    // 基础资料/快照数据始终在画布上，不因第一条业务关系晚出现而被隐藏。
    if (creationTime === null && hasAnyTimestamp) staticBase.add(node.id);
  }
  const relax = (nodeId: string, time: number) => {
    if (!visibility.has(nodeId) || staticBase.has(nodeId)) return;
    const current = visibility.get(nodeId);
    visibility.set(
      nodeId,
      typeof current === "number" && Number.isFinite(current) ? Math.min(current, time) : time,
    );
  };
  for (const edge of edges) {
    const start = validTime(edge.validFrom);
    if (start === null) continue;
    relax(edge.source, start);
    relax(edge.target, start);
  }
  return visibility;
}

export function nodeVisibleAt(
  visibility: TimelineNodeVisibility,
  nodeId: string,
  at: number,
): boolean {
  const from = visibility.get(nodeId);
  return typeof from !== "number" || !Number.isFinite(from) || from <= at;
}

/** 关系首次出现的时刻：有有效期用 validFrom；无有效期时取两端节点都出现的时刻。 */
export function edgeFirstVisibleTime(
  edge: Pick<InstanceGraphEdge, "source" | "target" | "validFrom">,
  visibility: TimelineNodeVisibility,
): number | null {
  const start = validTime(edge.validFrom);
  if (start !== null) return start;
  const times = [visibility.get(edge.source), visibility.get(edge.target)].filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value),
  );
  return times.length > 0 ? Math.max(...times) : null;
}

export function timelineBounds(
  edges: readonly InstanceGraphEdge[],
  now = Date.now(),
  extraTimes: readonly number[] = [],
): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let hasOpenEndedRange = false;
  for (const edge of edges) {
    const start = validTime(edge.validFrom);
    const end = validTime(edge.validTo);
    if (start !== null) min = Math.min(min, start);
    if (end !== null) max = Math.max(max, end);
    if (start !== null && end === null) hasOpenEndedRange = true;
  }
  for (const time of extraTimes) {
    if (!Number.isFinite(time)) continue;
    min = Math.min(min, time);
    max = Math.max(max, time);
  }
  if (!Number.isFinite(min)) min = now - 5 * 365 * DAY_MS;
  if (hasOpenEndedRange) max = Math.max(max, now);
  if (!Number.isFinite(max)) max = now;
  if (max <= min) max = min + DAY_MS;
  return { min, max };
}

export function filterEdgesByTimeline(
  edges: readonly InstanceGraphEdge[],
  filter: TimelineFilter,
): InstanceGraphEdge[] {
  if (!filter.enabled) return [...edges];
  const from = filter.mode === "point" ? filter.at : Math.min(filter.from, filter.to);
  const to = filter.mode === "point" ? filter.at : Math.max(filter.from, filter.to);
  return edges.filter((edge) => {
    const start = validTime(edge.validFrom) ?? Number.NEGATIVE_INFINITY;
    const end = validTime(edge.validTo) ?? Number.POSITIVE_INFINITY;
    // Validity is half-open [validFrom, validTo): a relation that ends at the
    // exact moment a new observation starts must not overlap the new state.
    return start <= to && end > from;
  });
}

/**
 * 在时间过滤的基础上，再要求关系两端的实例在当前时刻已经出现。
 * 这样无有效期的主数据关系（如库存→仓库）会等到库存快照出现后才展示。
 */
export function filterEdgesByTimelineAndVisibility(
  edges: readonly InstanceGraphEdge[],
  visibility: TimelineNodeVisibility,
  filter: TimelineFilter,
): InstanceGraphEdge[] {
  if (!filter.enabled) return [...edges];
  const at = filter.mode === "point" ? filter.at : Math.max(filter.from, filter.to);
  return filterEdgesByTimeline(edges, filter).filter(
    (edge) =>
      nodeVisibleAt(visibility, edge.source, at) && nodeVisibleAt(visibility, edge.target, at),
  );
}

export function timelineSnapshots(
  edges: readonly InstanceGraphEdge[],
  bounds: { min: number; max: number },
  extraTimes: readonly number[] = [],
): number[] {
  const values = new Set<number>([bounds.min, bounds.max]);
  for (const edge of edges) {
    const start = validTime(edge.validFrom);
    const end = validTime(edge.validTo);
    if (start !== null) values.add(start);
    if (end !== null) values.add(end);
  }
  for (const time of extraTimes) {
    if (Number.isFinite(time)) values.add(time);
  }
  return [...values].sort((left, right) => left - right);
}

export function timelinePlaybackSnapshots(
  edges: readonly InstanceGraphEdge[],
  bounds: { min: number; max: number },
  extraTimes: readonly number[] = [],
): number[] {
  const values = new Set<number>([bounds.min]);
  for (const edge of edges) {
    const start = validTime(edge.validFrom);
    if (start !== null) values.add(start);
  }
  if (values.size === 0) values.add(bounds.max);
  for (const time of extraTimes) {
    if (Number.isFinite(time)) values.add(time);
  }
  return [...values].sort((left, right) => left - right);
}

export function nextTimelineSnapshot(
  value: number,
  snapshots: readonly number[],
  max: number,
): number {
  const next = snapshots.find((snapshot) => snapshot > value);
  return next === undefined ? Math.min(value, max) : Math.min(max, next);
}

export function advanceTimeline(value: number, min: number, max: number): number {
  if (value >= max) return max;
  const frameCount = 30;
  const stepDays = Math.max(1, Math.ceil((max - min) / DAY_MS / frameCount));
  return Math.min(max, value + stepDays * DAY_MS);
}
