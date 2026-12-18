/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

type FlowEdge = { source: string; target: string };

export type LinkedFlowOptions = {
  rootTypeId?: string;
  typeById?: ReadonlyMap<string, string>;
};

/**
 * 返回以某个实例为起点的完整关联链路：
 * - 包含直接上游（例如 运单/履约异常 → 订单）；
 * - 沿关系方向向下展开多跳（例如 订单 → 订单行 → 商品 → 库存 → 仓库）；
 * - 不沿反向边扩散，避免通过共享商品/仓库串到其他订单。
 */
export function collectLinkedFlowNodeIds(
  edges: readonly FlowEdge[],
  rootId: string,
  options: LinkedFlowOptions = {},
): Set<string> {
  const ids = new Set<string>();
  if (!rootId) return ids;
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    const targets = outgoing.get(edge.source);
    if (targets) targets.push(edge.target);
    else outgoing.set(edge.source, [edge.target]);
    const sources = incoming.get(edge.target);
    if (sources) sources.push(edge.source);
    else incoming.set(edge.target, [edge.source]);
  }
  ids.add(rootId);
  const upstream = incoming.get(rootId) ?? [];
  const upstreamIds = new Set(upstream);
  upstream.forEach((id) => ids.add(id));
  const canExpandUpstream = Boolean(options.rootTypeId && options.typeById);
  let frontier = canExpandUpstream ? [rootId, ...upstream] : [rootId];
  for (let depth = 0; depth < 6 && frontier.length > 0; depth += 1) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const target of outgoing.get(id) ?? []) {
        if (ids.has(target)) continue;
        // 从直接上游继续向下时，不再拉入与根实例同类型的兄弟实例（例如同一客户的其他订单）。
        if (
          canExpandUpstream &&
          id !== rootId &&
          upstreamIds.has(id) &&
          options.rootTypeId &&
          options.typeById?.get(target) === options.rootTypeId
        ) {
          continue;
        }
        ids.add(target);
        next.push(target);
      }
    }
    frontier = next;
  }
  if (canExpandUpstream && options.rootTypeId && options.typeById) {
    const baseIds = [...ids];
    const baseTypes = new Set(
      baseIds
        .map((id) => options.typeById?.get(id))
        .filter((type): type is string => Boolean(type)),
    );
    for (const id of baseIds) {
      for (const source of incoming.get(id) ?? []) {
        if (ids.has(source)) continue;
        const sourceType = options.typeById.get(source);
        if (!sourceType || sourceType === options.rootTypeId || baseTypes.has(sourceType)) {
          continue;
        }
        ids.add(source);
      }
    }
  }
  return ids;
}
