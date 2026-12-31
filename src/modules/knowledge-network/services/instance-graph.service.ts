/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  getKnowledgeNetworkObjectTypeDetail,
  listObjectTypeInstancesForMount,
  listKnowledgeNetworkObjectTypes,
} from "@/modules/knowledge-network/services/object-type.service";
import {
  getKnowledgeNetworkRelationTypeDetail,
  listKnowledgeNetworkRelationTypes,
} from "@/modules/knowledge-network/services/relation-type.service";
import { projectKeys, readLinks, tuple, type LinkRow } from "./relation-bridge.service";
import { listInstanceRelations } from "@/modules/knowledge-network/services/instance-relations.service";
import { listDataImportRelationMappings } from "@/modules/knowledge-network/services/data-import.service";
import {
  resolveRelationValidityForPair,
  suggestRelationValidity,
  type RelationValidityConfig,
} from "@/modules/knowledge-network/services/relation-validity";

export type InstanceGraphNode = {
  id: string;
  label: string;
  objectTypeId: string;
  objectTypeName: string;
  /** 对象类配置的节点颜色；为空时由图组件按调色板兜底。 */
  color?: string;
  /** Raw instance row (column -> value), used by the node detail panel. */
  row: Record<string, string | number>;
};

export type InstanceGraphEdge = {
  id: string;
  name: string;
  relationTypeId: string;
  source: string;
  target: string;
  /** 人工维护/文件导入的关系，删除时走持久化接口。 */
  manual?: boolean;
  /** 关系有效期（可空=不限）。 */
  validFrom?: string | null;
  validTo?: string | null;
  /** 人工关系持久化的附加属性。 */
  properties?: Record<string, unknown> | null;
  /** 该记录经过人工修改，重新识别时保留人工值。 */
  manualEdited?: boolean;
  /** 最近一次自动识别原值，可用于一键恢复。 */
  sourceValues?: Record<string, unknown> | null;
};

export type InstanceGraphObjectTypeStat = {
  bound: boolean;
  color?: string;
  id: string;
  instanceCount: number;
  loaded: boolean;
  name: string;
};

export type InstanceGraphRelationStat = {
  edges: number;
  /** 因连接字段为空/占位值（-、无、N/A 等）被忽略的行数。 */
  droppedKeys: number;
  id: string;
  loaded: boolean;
  name: string;
  sourceObjectTypeId: string;
  sourceObjectTypeName: string;
  targetObjectTypeId: string;
  targetObjectTypeName: string;
  /** 本次实际使用的连接列（sourceProperty → targetProperty），用于排查“有节点无边”。 */
  joinColumns?: string[];
  linkReadFailed?: boolean;
};

export type InstanceGraphStats = {
  boundObjectTypes: number;
  connectableRelations: number;
  /** 全部关系因空/占位连接键被忽略的行数合计。 */
  droppedKeys: number;
  edges: number;
  emptyRelations: number;
  instances: number;
  objectTypes: number;
  relations: number;
  truncated: boolean;
  /** 有对象类的实例数超过单类拉取上限（默认 100），图里只展示了一部分。 */
  truncatedInstances: boolean;
  /** 实例边达到整图上限（默认 600），可能还有未展示的边。 */
  truncatedEdges: boolean;
};

export type InstanceGraphData = {
  edges: InstanceGraphEdge[];
  nodes: InstanceGraphNode[];
  objectTypes: InstanceGraphObjectTypeStat[];
  relations: InstanceGraphRelationStat[];
  stats: InstanceGraphStats;
};

export type LoadInstanceGraphOptions = {
  /** 单类最多拉取的实例数（默认 2000，内部按服务端每页 100 条分页）。 */
  maxInstancesPerType?: number;
  /** 最多渲染的实例边数，避免极端大表拖垮页面（默认 5000）。 */
  maxEdges?: number;
  /** 单条关系最多生成的实例边数（默认 2000）。 */
  maxEdgesPerRelation?: number;
  /** 最多加载的对象类数量（默认 8）。 */
  maxObjectTypes?: number;
};

export type FilterInstanceGraphOptions = {
  /** 匹配实例名称、实例 ID、对象类名，以及实例行内任意字段值。 */
  query?: string;
  /** 只显示这些对象类的实例；为空表示全部对象类。 */
  objectTypeIds?: string[];
};

/** 本地筛选（不重新请求后端）：用于「起点搜索 + 对象类筛选」，但始终可以清空回全部。 */
export function filterInstanceNodes(
  nodes: InstanceGraphNode[],
  options: FilterInstanceGraphOptions,
): InstanceGraphNode[] {
  const query = (options.query ?? "").trim().toLowerCase();
  const typeIds = options.objectTypeIds ?? [];
  return nodes.filter((node) => {
    if (typeIds.length > 0 && !typeIds.includes(node.objectTypeId)) {
      return false;
    }
    if (!query) {
      return true;
    }
    const haystack = [
      node.label,
      node.id,
      node.objectTypeName,
      ...Object.values(node.row ?? {}).map((value) =>
        value === null || value === undefined ? "" : String(value),
      ),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

export const INSTANCE_GRAPH_LIMITS = {
  maxInstancesPerType: 2000,
  maxEdges: 5000,
  maxEdgesPerRelation: 2000,
  maxObjectTypes: 12,
};

const INSTANCE_PAGE_SIZE = 100;
const DEFAULTS = INSTANCE_GRAPH_LIMITS;

function cellToKey(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
    return String(value).trim();
  }
  return "";
}

/**
 * join 时被视为“没有值”的占位符：这类值如果参与匹配，会把大量互不相关的实例连成一片
 * （典型是 `"" = ""` 或 `"-" = "-"`），所以统一按空键丢弃。
 */
const PLACEHOLDER_JOIN_KEYS = new Set([
  "-",
  "--",
  "---",
  "—",
  "–",
  "/",
  "\\",
  "n/a",
  "na",
  "null",
  "none",
  "nil",
  "undefined",
  "无",
  "未知",
  "暂无",
  "空",
]);
const OBSERVATION_DATE_FIELD = /^(?:date|日期|观测日期|数据日期|天气日期)$/i;
const ISO_DATE_TEXT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** 规范化连接键：去空白，占位值一律返回空串，调用方据此跳过该行。 */
export function normalizeJoinKey(value: unknown): string {
  const key = cellToKey(value);
  if (!key) {
    return "";
  }
  return PLACEHOLDER_JOIN_KEYS.has(key.toLowerCase()) ? "" : key;
}

function observationDateLabel(row: Record<string, string | number>): string {
  for (const [key, value] of Object.entries(row)) {
    if (!OBSERVATION_DATE_FIELD.test(key)) continue;
    const timestamp = Date.parse(cellToKey(value));
    if (!Number.isFinite(timestamp)) continue;
    const date = new Date(timestamp);
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  }
  return "";
}

/**
 * 关系未配置连接字段且没有同名列时，按两侧属性的值重叠率猜一对连接列。
 * 用于"导入后关系丢失"的兜底：如 舰艇.port_code ↔ 军港.port_code、舰艇.org_ref ↔ 组织单位.ref。
 */
export function guessJoinPairByValues(
  sourceRows: Record<string, string | number>[],
  targetRows: Record<string, string | number>[],
  minOverlap = 0.5,
): readonly [string, string] | null {
  if (sourceRows.length === 0 || targetRows.length === 0) {
    return null;
  }
  const targetValueSet = new Set<string>();
  for (const row of targetRows) {
    for (const [key, cell] of Object.entries(row)) {
      if (key.startsWith("_")) {
        continue;
      }
      const value = normalizeJoinKey(cell);
      if (value) {
        targetValueSet.add(value);
      }
    }
  }
  const sourceKeys = Object.keys(sourceRows[0] ?? {})
    .filter((key) => !key.startsWith("_"))
    .slice(0, 16);
  let best: { key: string; ratio: number } | null = null;
  for (const sourceKey of sourceKeys) {
    const values = new Set<string>();
    for (const row of sourceRows) {
      const value = normalizeJoinKey(row[sourceKey]);
      if (value) {
        values.add(value);
      }
    }
    // 只考虑"业务键"列：不同值数适中、且不是纯数字度量（如 排水量/航速）。
    if (values.size < 2 || values.size >= sourceRows.length) {
      continue;
    }
    const numeric = [...values].filter((value) => /^-?\d+(\.\d+)?$/.test(value)).length;
    if (numeric / values.size > 0.8) {
      continue;
    }
    let matched = 0;
    for (const value of values) {
      if (targetValueSet.has(value)) {
        matched += 1;
      }
    }
    const ratio = matched / values.size;
    if (ratio >= minOverlap && (!best || ratio > best.ratio)) {
      best = { key: sourceKey, ratio };
    }
  }
  // 目标侧用"任意属性值"匹配（多键索引），故目标列名用 * 占位。
  return best ? ([best.key, "*"] as const) : null;
}

function instanceIdOf(
  row: Record<string, string | number>,
  objectTypeId: string,
  index: number,
): string {
  const id = cellToKey(row._instance_id);
  if (id) {
    return id;
  }
  const primary = cellToKey(row.id) || cellToKey(row.ID);
  return primary || `${objectTypeId}-${index}`;
}

export function instanceLabelOf(
  row: Record<string, string | number>,
  objectTypeId: string,
  index: number,
  id: string,
  displayKey?: string,
): string {
  const machineId = (value: string) =>
    /^auto[_-]?[0-9a-f]{8,}$/i.test(value) || /^[0-9a-f]{16,}$/i.test(value);
  const pick = (value: string): string => (value && !machineId(value) ? value : "");
  const display = pick(cellToKey(row._display));
  if (display && /[\u4e00-\u9fa5]/.test(display)) {
    return display;
  }
  const keyed = displayKey ? pick(cellToKey(row[displayKey])) : "";
  if (keyed && /[\u4e00-\u9fa5]/.test(keyed)) {
    return keyed;
  }
  // Business labels often use Chinese suffixes such as 舰级/名称 or 姓名.
  for (const key of Object.keys(row)) {
    if (!/(名称|姓名|舰名)$/i.test(key) || /原文/.test(key)) {
      continue;
    }
    const value = pick(cellToKey(row[key]));
    if (value && /[^\d.\s-]/.test(value)) {
      return value;
    }
  }
  const semanticLabelKey = Object.keys(row).find((key) =>
    /^(ship_?class|vessel_?class|vessel_?name|ship_?name)$/i.test(key),
  );
  if (semanticLabelKey) {
    const value = pick(cellToKey(row[semanticLabelKey]));
    if (value) {
      return value;
    }
  }
  // 优先取 *name 字段做标签。
  for (const key of Object.keys(row)) {
    if (!/name$/i.test(key)) {
      continue;
    }
    const value = cellToKey(row[key]);
    if (value) {
      return value;
    }
  }
  // 再退到业务主键（舰艇ID / 军官ID / 组织ID / code / 编号），跳过度量值（如 9.7公尺）。
  const preferred = Object.keys(row).find((key) =>
    /^(舰艇ID|军官ID|组织ID|ship_?class|vessel_?class|ship_?id|officer_?id|org_?id|code|编号)$/i.test(
      key,
    ),
  );
  if (preferred) {
    const value = pick(cellToKey(row[preferred]));
    if (value) {
      return value;
    }
  }
  // 没有业务名称字段时，使用平台返回的展示值 / displayKey，避免把状态、时间等字段误当成节点标题。
  const observationDate = observationDateLabel(row);
  if (display && !ISO_DATE_TEXT.test(display)) {
    return display;
  }
  if (keyed) {
    return keyed;
  }
  if (observationDate) {
    return observationDate;
  }
  if (display) {
    return display;
  }
  for (const key of Object.keys(row)) {
    if (/^_/.test(key)) {
      continue;
    }
    const value = pick(cellToKey(row[key]));
    if (value && /[^\d.\s-]/.test(value)) {
      return value;
    }
  }
  return id || `${objectTypeId}#${index}`;
}

export function isBoundObjectType(dataSource?: { id?: string; type?: string } | null): boolean {
  return Boolean(dataSource?.id) && (dataSource?.type ?? "resource") === "resource";
}

function hasValidityConfig(config?: RelationValidityConfig): boolean {
  return Boolean(config?.validFromProperty?.trim() || config?.validToProperty?.trim());
}

function validityConfigForPair(
  configured: RelationValidityConfig | undefined,
  sourceRows: readonly Record<string, unknown>[],
  targetRows: readonly Record<string, unknown>[],
): RelationValidityConfig {
  if (hasValidityConfig(configured)) {
    return configured as RelationValidityConfig;
  }
  return suggestRelationValidity(sourceRows, targetRows);
}

/**
 * 批量实例接口单页最多返回 100 条。数据实例图不能只取第一页，否则 274 天
 * 天气会在前 100 天后被静默截断，时间轴也会缺失后续日期。
 */
async function loadInstanceRowsForGraph(
  networkId: string,
  objectTypeId: string,
  maxInstances: number,
): Promise<{ rows: Array<Record<string, string | number>>; total: number }> {
  const rows: Array<Record<string, string | number>> = [];
  const seenIds = new Set<string>();
  let total = 0;
  let offset = 0;

  while (rows.length < maxInstances) {
    const pageLimit = Math.min(INSTANCE_PAGE_SIZE, maxInstances - rows.length);
    const page = await listObjectTypeInstancesForMount(networkId, objectTypeId, {
      limit: pageLimit,
      offset,
    });
    total = Math.max(total, page.total);
    if (page.rows.length === 0) break;

    let added = 0;
    for (const row of page.rows) {
      const rowId = cellToKey(row._instance_id) || cellToKey(row.id);
      if (rowId) {
        if (seenIds.has(rowId)) continue;
        seenIds.add(rowId);
      }
      rows.push(row);
      added += 1;
      if (rows.length >= maxInstances) break;
    }

    // 后端忽略 offset 或返回重复页时及时停止，避免死循环。
    if (added === 0 || page.rows.length < pageLimit) break;
    offset += page.rows.length;
  }

  return { rows, total: Math.max(total, rows.length) };
}

/**
 * 只读实例图谱：拉取已绑定数据源的对象类实例，按关系映射规则在客户端 join 出实例边。
 *
 * 设计边界（第 4 条 M1）：
 * - 只读，不改任何数据；
 * - 仅对有实例数据的对象类调用实例接口，未绑定数据源的类跳过；
 * - 直接关系按完整连接键匹配，间接关系通过中间表查询；
 * - 空边关系保留在统计里，供「可连 / 空边」提示。
 */
export async function loadInstanceGraph(
  networkId: string,
  options: LoadInstanceGraphOptions = {},
): Promise<InstanceGraphData> {
  const maxObjectTypes = options.maxObjectTypes ?? DEFAULTS.maxObjectTypes;
  const maxInstancesPerType = options.maxInstancesPerType ?? DEFAULTS.maxInstancesPerType;
  const maxEdgesPerRelation = options.maxEdgesPerRelation ?? DEFAULTS.maxEdgesPerRelation;
  const maxEdges = options.maxEdges ?? DEFAULTS.maxEdges;

  const [objectTypes, relationTypes] = await Promise.all([
    listKnowledgeNetworkObjectTypes(networkId, { allPages: true, skipErrorToast: true }),
    listKnowledgeNetworkRelationTypes(networkId),
  ]);

  const boundTypes = objectTypes.filter((item) => isBoundObjectType(item.dataSource));
  const selectedTypes = boundTypes.slice(0, maxObjectTypes);
  const truncated = boundTypes.length > selectedTypes.length;

  const rowsByType = new Map<string, Array<Record<string, string | number>>>();
  const totalsByType = new Map<string, number>();
  await Promise.all(
    selectedTypes.map(async (objectType) => {
      try {
        const page = await loadInstanceRowsForGraph(networkId, objectType.id, maxInstancesPerType);
        rowsByType.set(objectType.id, page.rows);
        totalsByType.set(objectType.id, page.total);
      } catch {
        rowsByType.set(objectType.id, []);
        totalsByType.set(objectType.id, 0);
      }
    }),
  );

  const displayKeyByType = new Map<string, string>();
  await Promise.all(
    selectedTypes.map(async (objectType) => {
      const detail = await getKnowledgeNetworkObjectTypeDetail(networkId, objectType.id).catch(
        () => null,
      );
      const displayKey = detail?.displayKey?.trim();
      if (displayKey) {
        displayKeyByType.set(objectType.id, displayKey);
      }
    }),
  );

  const nodeById = new Map<string, InstanceGraphNode>();
  const nodesByType = new Map<string, InstanceGraphNode[]>();
  const objectTypeStats: InstanceGraphObjectTypeStat[] = objectTypes.map((objectType) => {
    const rows = rowsByType.get(objectType.id);
    const loaded = rows !== undefined;
    return {
      bound: isBoundObjectType(objectType.dataSource),
      color: objectType.color || "",
      id: objectType.id,
      instanceCount: rows?.length ?? 0,
      loaded,
      name: objectType.name,
    };
  });

  selectedTypes.forEach((objectType) => {
    const rows = rowsByType.get(objectType.id) ?? [];
    const typed: InstanceGraphNode[] = [];
    rows.forEach((row, index) => {
      const id = instanceIdOf(row, objectType.id, index);
      if (nodeById.has(id)) {
        return;
      }
      const node: InstanceGraphNode = {
        id,
        label: instanceLabelOf(row, objectType.id, index, id, displayKeyByType.get(objectType.id)),
        objectTypeId: objectType.id,
        objectTypeName: objectType.name,
        color: objectType.color || "",
        row,
      };
      nodeById.set(id, node);
      typed.push(node);
    });
    nodesByType.set(objectType.id, typed);
  });

  const relationNames = new Map(relationTypes.map((item) => [item.id, item]));
  const relationMappings = await listDataImportRelationMappings(networkId).catch(() => []);
  const validityByRelation = new Map<string, RelationValidityConfig>(
    relationMappings.map((item) => [
      item.id,
      {
        validFromProperty: item.validFromProperty,
        validToProperty: item.validToProperty,
      },
    ]),
  );
  const relationStats: InstanceGraphRelationStat[] = [];
  const edges: InstanceGraphEdge[] = [];
  const edgeIds = new Set<string>();
  let bridgeTruncated = false;

  for (const relation of relationTypes) {
    const sourceNodes = nodesByType.get(relation.sourceObjectTypeId) ?? [];
    const targetNodes = nodesByType.get(relation.targetObjectTypeId) ?? [];
    const sourceRows = rowsByType.get(relation.sourceObjectTypeId) ?? [];
    const targetRows = rowsByType.get(relation.targetObjectTypeId) ?? [];
    const loaded = sourceNodes.length > 0 && targetNodes.length > 0;
    let relationEdges = 0;
    let relationDroppedKeys = 0;
    let linkReadFailed = false;
    const joinColumnsUsed: string[] = [];

    if (loaded && edges.length < maxEdges) {
      const detail = await getKnowledgeNetworkRelationTypeDetail(networkId, relation.id).catch(
        () => null,
      );
      const configuredValidity = validityByRelation.get(relation.id);
      const validityConfig = validityConfigForPair(configuredValidity, sourceRows, targetRows);
      const mappings = detail?.propertyMappings ?? [];
      let joinPairs = mappings
        .map((mapping) => [mapping.sourcePropertyName, mapping.targetPropertyName] as const)
        .filter((pair): pair is readonly [string, string] => Boolean(pair[0] && pair[1]));
      const bridge = (detail?.mappingMode ?? relation.mappingMode) === "resource";
      if (!detail && bridge) linkReadFailed = true;
      if (joinPairs.length !== mappings.length) joinPairs = [];
      const infer = !bridge && !!detail && mappings.length === 0;
      // 关系未配置连接字段时，退化为按同名属性 + 值重叠推断，避免"有实例、无关系"。
      if (infer && joinPairs.length === 0 && sourceRows.length > 0 && targetRows.length > 0) {
        const sourceKeys = new Set(Object.keys(sourceRows[0] ?? {}));
        const candidates = Object.keys(targetRows[0] ?? {}).filter(
          (key) => sourceKeys.has(key) && key !== "id" && key !== "ref",
        );
        for (const key of candidates) {
          const hasOverlap = sourceRows.some((row) => {
            const value = normalizeJoinKey(row[key]);
            if (!value) return false;
            return targetRows.some((target) => normalizeJoinKey(target[key]) === value);
          });
          if (hasOverlap) {
            joinPairs = [[key, key]];
            break;
          }
        }
        // 同名匹配不到时，按"值重叠率"猜列（如 舰艇.org_ref ↔ 组织单位.ref）。
        if (joinPairs.length === 0) {
          const guessed = guessJoinPairByValues(sourceRows, targetRows);
          if (guessed) {
            joinPairs = [guessed];
          }
        }
      }
      if (infer && joinPairs.length === 0) {
        // 最后兜底：源行任意字段文本里包含目标名称即连边（如「海军左营军港」包含「左营」）。
        const targetEntries = targetRows.map((row, index) => ({
          id: instanceIdOf(row, relation.targetObjectTypeId, index),
          row,
          texts: Object.entries(row)
            .filter(([key]) => !key.startsWith("_"))
            .map(([, value]) => String(value ?? "").trim())
            .filter((value) => value.length >= 3),
        }));
        for (let index = 0; index < sourceRows.length; index += 1) {
          if (relationEdges >= maxEdgesPerRelation || edges.length >= maxEdges) break;
          const row = sourceRows[index];
          const haystack = Object.entries(row)
            .filter(([key]) => !key.startsWith("_"))
            .map(([, value]) => String(value ?? ""))
            .join(" ");
          const sourceId = instanceIdOf(row, relation.sourceObjectTypeId, index);
          for (const target of targetEntries) {
            if (target.id === sourceId) continue;
            if (!target.texts.some((text) => haystack.includes(text))) continue;
            const edgeId = `${relation.id}:${sourceId}->${target.id}`;
            if (edgeIds.has(edgeId)) continue;
            edgeIds.add(edgeId);
            relationEdges += 1;
            edges.push({
              id: edgeId,
              name: relation.name,
              relationTypeId: relation.id,
              source: sourceId,
              target: target.id,
              ...resolveRelationValidityForPair(row, target.row, validityConfig),
            });
            if (relationEdges >= maxEdgesPerRelation || edges.length >= maxEdges) break;
          }
        }
        if (relationEdges > 0) joinColumnsUsed.push("名称包含匹配");
      }
      // A composite mapping is one tuple. Never match an unrelated column
      // just because it happens to contain the same value as a join key.
      const sourceKeys = bridge
        ? (detail?.resourceMappings ?? []).map((m) => m.sourceObjectPropertyName).filter(Boolean)
        : joinPairs.map(([key]) => key);
      const targetKeys = bridge
        ? (detail?.resourceMappings ?? []).map((m) => m.targetObjectPropertyName).filter(Boolean)
        : joinPairs.map(([, key]) => key);
      if (sourceKeys.length && targetKeys.length) {
        const keyOf = (row: LinkRow, fields: string[]) =>
          fields.every((key) => normalizeJoinKey(row[key])) ? tuple(row, fields) : "";
        const targetIndex = new Map<string, InstanceGraphNode[]>();
        for (const target of targetNodes) {
          const fields = infer && targetKeys[0] === "*"
            ? Object.keys(target.row).filter((key) => !key.startsWith("_")).map((key) => [key])
            : [targetKeys];
          const keys = new Set(fields.map((list) => keyOf(target.row, list)).filter(Boolean));
          if (!keys.size) relationDroppedKeys++;
          for (const key of keys) {
            const matches = targetIndex.get(key) ?? [];
            matches.push(target);
            targetIndex.set(key, matches);
          }
        }
        const pairs = new Map<string, Set<string>>();
        if (bridge) {
          joinColumnsUsed.push(sourceKeys.join(", ") + " ↔ " + targetKeys.join(", "));
          const rows = await readLinks(networkId, relation.id, {}, maxEdges + 1).catch(() => null);
          if (!rows) linkReadFailed = true;
          if (rows && rows.length > maxEdges) {
            bridgeTruncated = true;
            rows.pop();
          }
          for (const pair of rows ?? []) {
            const key = keyOf(pair.source, sourceKeys);
            const matches = pairs.get(key) ?? new Set<string>();
            matches.add(keyOf(pair.target, targetKeys));
            pairs.set(key, matches);
          }
        } else {
          joinColumnsUsed.push(...joinPairs.map(([a, b]) => a + " → " + b));
        }
        outer: for (const source of sourceNodes) {
          const key = keyOf(source.row, sourceKeys);
          if (!key) {
            relationDroppedKeys++;
            continue;
          }
          for (const ref of bridge ? (pairs.get(key) ?? []) : [key]) {
            for (const target of targetIndex.get(ref) ?? []) {
              if (relationEdges >= maxEdgesPerRelation || edges.length >= maxEdges) break outer;
              const id = `${relation.id}:${source.id}->${target.id}`;
              if (source.id === target.id || edgeIds.has(id)) continue;
              edgeIds.add(id);
              relationEdges++;
              edges.push({
                id,
                name: relation.name,
                relationTypeId: relation.id,
                source: source.id,
                target: target.id,
                ...resolveRelationValidityForPair(source.row, target.row, validityConfig),
              });
            }
          }
        }
      }
    }

    relationStats.push({
      droppedKeys: relationDroppedKeys,
      edges: relationEdges,
      id: relation.id,
      loaded,
      name: relation.name || relationNames.get(relation.id)?.name || relation.id,
      sourceObjectTypeId: relation.sourceObjectTypeId,
      sourceObjectTypeName:
        relation.sourceObjectTypeName ||
        relationNames.get(relation.id)?.sourceObjectTypeName ||
        relation.sourceObjectTypeId,
      targetObjectTypeId: relation.targetObjectTypeId,
      targetObjectTypeName:
        relation.targetObjectTypeName ||
        relationNames.get(relation.id)?.targetObjectTypeName ||
        relation.targetObjectTypeId,
      joinColumns: joinColumnsUsed,
      ...(linkReadFailed && { linkReadFailed }),
    });
  }

  const nodeIndex = new Map(Array.from(nodeById.values()).map((node) => [node.id, node]));
  const relationNameById = new Map(relationStats.map((item) => [item.id, item.name]));
  const keyIndex = new Map<string, { id: string }>();
  for (const node of nodeById.values()) {
    const keys = [node.label, ...Object.values(node.row ?? {}).map((value) => String(value ?? ""))];
    for (const key of keys) {
      const trimmed = String(key ?? "").trim();
      if (trimmed && !keyIndex.has(trimmed)) keyIndex.set(trimmed, node);
    }
  }
  const resolveManualRef = (ref: string) => {
    const direct = nodeIndex.get(ref);
    if (direct) return direct;
    const key = ref.startsWith("key:") ? ref.slice(4).trim() : "";
    if (!key) return undefined;
    const indexed = keyIndex.get(key);
    if (indexed) return indexed;
    // 名称可能带/不带「海军」前缀，做一次双向包含匹配。
    for (const node of nodeById.values()) {
      if (node.objectTypeId === "unknown") continue;
      for (const value of Object.values(node.row ?? {})) {
        const text = String(value ?? "").trim();
        if (text && (text.endsWith(key) || key.endsWith(text))) {
          return node;
        }
      }
    }
    return undefined;
  };
  const manualRelations = await listInstanceRelations(networkId).catch(() => []);
  for (const item of manualRelations) {
    const source = resolveManualRef(item.sourceInstanceId);
    const target = resolveManualRef(item.targetInstanceId);
    if (!source || !target) continue;
    const edgeId = `manual:${item.id}`;
    if (edgeIds.has(edgeId)) continue;
    edgeIds.add(edgeId);
    edges.push({
      id: edgeId,
      name: relationNameById.get(item.relationTypeId) || item.relationTypeId,
      relationTypeId: item.relationTypeId,
      source: source.id,
      target: target.id,
      manual: true,
      validFrom: item.validFrom ?? null,
      validTo: item.validTo ?? null,
      properties: item.properties ?? null,
      manualEdited: item.manualEdited ?? false,
      sourceValues: item.sourceValues ?? null,
    });
  }

  const connectableRelations = relationStats.filter((item) => item.edges > 0).length;
  const droppedKeys = relationStats.reduce((sum, item) => sum + item.droppedKeys, 0);
  const loadedRelations = relationStats.filter((item) => item.loaded);
  const truncatedInstances = selectedTypes.some((objectType) => {
    const total = totalsByType.get(objectType.id) ?? 0;
    const loadedCount = rowsByType.get(objectType.id)?.length ?? 0;
    return total > loadedCount;
  });

  return {
    edges,
    nodes: Array.from(nodeById.values()),
    objectTypes: objectTypeStats,
    relations: relationStats,
    stats: {
      boundObjectTypes: boundTypes.length,
      connectableRelations,
      droppedKeys,
      edges: edges.length,
      emptyRelations: loadedRelations.length - connectableRelations,
      instances: nodeById.size,
      objectTypes: objectTypes.length,
      relations: relationTypes.length,
      truncated,
      truncatedEdges: bridgeTruncated || edges.length >= maxEdges,
      truncatedInstances,
    },
  };
}

type RelationLikeForExpand = {
  id: string;
  name: string;
  sourceObjectTypeId: string;
  targetObjectTypeId: string;
  sourceObjectTypeName?: string;
  targetObjectTypeName?: string;
};

export type ExpandInstanceNeighborsOptions = {
  /** Max counterparts fetched per relation mapping (default 20, server caps at 100). */
  maxNeighborsPerRelation?: number;
  /** Max new nodes added by a single expansion (default 60). */
  maxAddedNodes?: number;
  /** 展开跳数：1 只拉直接邻居，2 再从新邻居继续拉一跳（默认 1）。 */
  depth?: 1 | 2;
};

export type ExpandInstanceNeighborsResult = {
  nodes: InstanceGraphNode[];
  edges: InstanceGraphEdge[];
  perRelation: Array<{
    added: number;
    matched: number;
    relationId: string;
    relationName: string;
  }>;
  depth: number;
  truncated: boolean;
};

/**
 * 第 4 条 M2：以选中实例为中心，按关系映射的属性值精确查询对端实例，作为“展开邻居”增量。
 * 只读；不写任何数据；单次展开有节点与单关系条数上限，避免大表打爆画布。
 */
async function expandOneHop(
  networkId: string,
  node: InstanceGraphNode,
  relationTypes: RelationLikeForExpand[],
  existingNodeIds: Iterable<string>,
  existingEdgeIds: Iterable<string>,
  options: ExpandInstanceNeighborsOptions = {},
): Promise<ExpandInstanceNeighborsResult> {
  const perRelationLimit = Math.min(50, Math.max(1, options.maxNeighborsPerRelation ?? 20));
  const maxAdded = Math.min(200, Math.max(1, options.maxAddedNodes ?? 60));
  const knownNodes = new Set(existingNodeIds);
  const knownEdges = new Set(existingEdgeIds);
  const nodes: InstanceGraphNode[] = [];
  const edges: InstanceGraphEdge[] = [];
  const perRelation: ExpandInstanceNeighborsResult["perRelation"] = [];
  const relationMappings = await listDataImportRelationMappings(networkId).catch(() => []);
  const validityByRelation = new Map<string, RelationValidityConfig>(
    relationMappings.map((item) => [
      item.id,
      {
        validFromProperty: item.validFromProperty,
        validToProperty: item.validToProperty,
      },
    ]),
  );

  const touched = relationTypes.filter(
    (relation) =>
      relation.sourceObjectTypeId === node.objectTypeId ||
      relation.targetObjectTypeId === node.objectTypeId,
  );

  for (const relation of touched) {
    if (nodes.length >= maxAdded) {
      break;
    }
    const detail = await getKnowledgeNetworkRelationTypeDetail(networkId, relation.id).catch(
      () => null,
    );
    const mappings = detail?.propertyMappings ?? [];
    let added = 0;
    let matched = 0;
    const isSource = relation.sourceObjectTypeId === node.objectTypeId;
    const counterpartTypeId = isSource ? relation.targetObjectTypeId : relation.sourceObjectTypeId;
    const counterpartTypeName = isSource ? relation.targetObjectTypeName : relation.sourceObjectTypeName;
    let filters: LinkRow[] = [];
    if (detail?.type === "indirect" || detail?.backingDataSourceId) {
      const fields = detail.resourceMappings.map((m) =>
        isSource ? m.sourceObjectPropertyName : m.targetObjectPropertyName,
      ).filter(Boolean);
      if (!tuple(node.row, fields)) continue;
      const links = await readLinks(networkId, relation.id, {
        [isSource ? "source" : "target"]: projectKeys(node.row, fields),
      }, perRelationLimit);
      filters = links.map((pair) => isSource ? pair.target : pair.source);
    } else if (mappings.length) {
      const equals: LinkRow = {};
      for (const mapping of mappings) {
        const field = isSource ? mapping.sourcePropertyName : mapping.targetPropertyName;
        const remote = isSource ? mapping.targetPropertyName : mapping.sourcePropertyName;
        const value = normalizeJoinKey(node.row[field]);
        if (field && remote && value) equals[remote] = value;
      }
      if (Object.keys(equals).length === mappings.length) filters.push(equals);
    }
    for (const equals of filters) {
      if (nodes.length >= maxAdded || matched >= perRelationLimit) break;
      if (!Object.keys(equals).length || !Object.values(equals).every(normalizeJoinKey)) continue;
      const page = await listObjectTypeInstancesForMount(networkId, counterpartTypeId, {
        limit: perRelationLimit - matched,
        equals,
      }).catch(() => null);
      if (!page) {
        continue;
      }
      const configuredValidity = validityByRelation.get(relation.id);
      const validityConfig = validityConfigForPair(
        configuredValidity,
        isSource ? [node.row] : page.rows,
        isSource ? page.rows : [node.row],
      );
      for (let index = 0; index < page.rows.length; index += 1) {
        if (nodes.length >= maxAdded) {
          break;
        }
        const row = page.rows[index];
        matched += 1;
        const id = instanceIdOf(row, counterpartTypeId, index);
        const edgeId = isSource
          ? `${relation.id}:${node.id}->${id}`
          : `${relation.id}:${id}->${node.id}`;
        if (knownNodes.has(id) && knownEdges.has(edgeId)) {
          continue;
        }
        if (!knownNodes.has(id)) {
          knownNodes.add(id);
          nodes.push({
            id,
            label: instanceLabelOf(row, counterpartTypeId, index, id),
            objectTypeId: counterpartTypeId,
            objectTypeName: counterpartTypeName || counterpartTypeId,
            row,
          });
        }
        if (!knownEdges.has(edgeId)) {
          knownEdges.add(edgeId);
          edges.push({
            id: edgeId,
            name: relation.name,
            relationTypeId: relation.id,
            source: isSource ? node.id : id,
            target: isSource ? id : node.id,
            ...resolveRelationValidityForPair(
              isSource ? node.row : row,
              isSource ? row : node.row,
              validityConfig,
            ),
          });
        }
        added += 1;
      }
    }
    if (matched > 0) {
      perRelation.push({ added, matched, relationId: relation.id, relationName: relation.name });
    }
  }

  return { edges, nodes, perRelation, depth: 1, truncated: nodes.length >= maxAdded };
}

/**
 * BFS 版展开：depth=1 与单跳行为一致；depth=2 会把第一跳新增的实例再展开一跳。
 * 两跳共享同一个节点预算，默认 120，避免树状爆炸。
 */
export async function expandInstanceNeighbors(
  networkId: string,
  node: InstanceGraphNode,
  relationTypes: RelationLikeForExpand[],
  existingNodeIds: Iterable<string>,
  existingEdgeIds: Iterable<string>,
  options: ExpandInstanceNeighborsOptions = {},
): Promise<ExpandInstanceNeighborsResult> {
  const depth = options.depth === 2 ? 2 : 1;
  const maxAdded = Math.min(200, Math.max(1, options.maxAddedNodes ?? (depth === 2 ? 120 : 60)));
  const knownNodes = new Set(existingNodeIds);
  const knownEdges = new Set(existingEdgeIds);
  const nodes: InstanceGraphNode[] = [];
  const edges: InstanceGraphEdge[] = [];
  const perRelation = new Map<string, { added: number; matched: number; relationName: string }>();
  let frontier: InstanceGraphNode[] = [node];
  let truncated = false;

  for (let hop = 0; hop < depth && frontier.length > 0; hop += 1) {
    const next: InstanceGraphNode[] = [];
    for (const current of frontier) {
      if (nodes.length >= maxAdded) {
        truncated = true;
        break;
      }
      const step = await expandOneHop(networkId, current, relationTypes, knownNodes, knownEdges, {
        ...options,
        maxAddedNodes: maxAdded - nodes.length,
      });
      step.nodes.forEach((item) => {
        knownNodes.add(item.id);
        nodes.push(item);
        next.push(item);
      });
      step.edges.forEach((item) => {
        knownEdges.add(item.id);
        edges.push(item);
      });
      step.perRelation.forEach((item) => {
        const previous = perRelation.get(item.relationId);
        perRelation.set(item.relationId, {
          added: (previous?.added ?? 0) + item.added,
          matched: (previous?.matched ?? 0) + item.matched,
          relationName: item.relationName,
        });
      });
      if (step.truncated) {
        truncated = true;
      }
    }
    frontier = next;
  }

  return {
    depth,
    edges,
    nodes,
    perRelation: Array.from(perRelation, ([relationId, item]) => ({
      added: item.added,
      matched: item.matched,
      relationId,
      relationName: item.relationName,
    })),
    truncated,
  };
}
