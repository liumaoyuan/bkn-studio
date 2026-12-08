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

export type InstanceGraphNode = {
  id: string;
  label: string;
  objectTypeId: string;
  objectTypeName: string;
  /** Raw instance row (column -> value), used by the node detail panel. */
  row: Record<string, string | number>;
};

export type InstanceGraphEdge = {
  id: string;
  name: string;
  relationTypeId: string;
  source: string;
  target: string;
};

export type InstanceGraphObjectTypeStat = {
  bound: boolean;
  id: string;
  instanceCount: number;
  loaded: boolean;
  name: string;
};

export type InstanceGraphRelationStat = {
  edges: number;
  id: string;
  loaded: boolean;
  name: string;
  sourceObjectTypeId: string;
  sourceObjectTypeName: string;
  targetObjectTypeId: string;
  targetObjectTypeName: string;
};

export type InstanceGraphStats = {
  boundObjectTypes: number;
  connectableRelations: number;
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
  /** 单类最多拉取的实例数（默认 100，与服务端单页上限一致）。 */
  maxInstancesPerType?: number;
  /** 最多渲染的实例边数，避免大表把图画糊（默认 600）。 */
  maxEdges?: number;
  /** 单条关系最多生成的实例边数（默认 200）。 */
  maxEdgesPerRelation?: number;
  /** 最多加载的对象类数量（默认 6）。 */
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

const DEFAULTS = {
  maxInstancesPerType: 100,
  maxEdges: 600,
  maxEdgesPerRelation: 200,
  maxObjectTypes: 6,
};

function cellToKey(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number" || typeof value === "string") {
    return String(value).trim();
  }
  return "";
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

function instanceLabelOf(
  row: Record<string, string | number>,
  objectTypeId: string,
  index: number,
  id: string,
  displayKey?: string,
): string {
  const display = cellToKey(row._display);
  if (display && /[\u4e00-\u9fa5]/.test(display)) {
    return display;
  }
  const keyed = displayKey ? cellToKey(row[displayKey]) : "";
  if (keyed && /[\u4e00-\u9fa5]/.test(keyed)) {
    return keyed;
  }
  // 显示键/_display 常是编码（F017/BG_212/ORG_…），可读性差；优先取 *name 字段做标签。
  for (const key of Object.keys(row)) {
    if (!/name$/i.test(key)) {
      continue;
    }
    const value = cellToKey(row[key]);
    if (value) {
      return value;
    }
  }
  if (display) {
    return display;
  }
  if (keyed) {
    return keyed;
  }
  return id || `${objectTypeId}#${index}`;
}

export function isBoundObjectType(dataSource?: { id?: string; type?: string } | null): boolean {
  return Boolean(dataSource?.id) && (dataSource?.type ?? "resource") === "resource";
}

/**
 * 只读实例图谱：拉取已绑定数据源的对象类实例，按关系映射规则在客户端 join 出实例边。
 *
 * 设计边界（第 4 条 M1）：
 * - 只读，不改任何数据；
 * - 仅对有实例数据的对象类调用实例接口，未绑定数据源的类跳过；
 * - join 只按 propertyMappings 的属性值相等匹配，不做跨库/表达式推导；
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
        const page = await listObjectTypeInstancesForMount(networkId, objectType.id, {
          limit: maxInstancesPerType,
        });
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
        row,
      };
      nodeById.set(id, node);
      typed.push(node);
    });
    nodesByType.set(objectType.id, typed);
  });

  const relationNames = new Map(relationTypes.map((item) => [item.id, item]));
  const relationStats: InstanceGraphRelationStat[] = [];
  const edges: InstanceGraphEdge[] = [];
  const edgeIds = new Set<string>();

  for (const relation of relationTypes) {
    const sourceNodes = nodesByType.get(relation.sourceObjectTypeId) ?? [];
    const targetNodes = nodesByType.get(relation.targetObjectTypeId) ?? [];
    const sourceRows = rowsByType.get(relation.sourceObjectTypeId) ?? [];
    const targetRows = rowsByType.get(relation.targetObjectTypeId) ?? [];
    const loaded = sourceNodes.length > 0 && targetNodes.length > 0;
    let relationEdges = 0;

    if (loaded && edges.length < maxEdges) {
      const detail = await getKnowledgeNetworkRelationTypeDetail(networkId, relation.id).catch(
        () => null,
      );
      const mappings = detail?.propertyMappings ?? [];
      for (const mapping of mappings) {
        if (relationEdges >= maxEdgesPerRelation || edges.length >= maxEdges) {
          break;
        }
        const sourceProperty = mapping.sourcePropertyName;
        const targetProperty = mapping.targetPropertyName;
        if (!sourceProperty || !targetProperty) {
          continue;
        }
        const targetIndex = new Map<string, string>();
        targetRows.forEach((row, index) => {
          const key = cellToKey(row[targetProperty]);
          if (!key || targetIndex.has(key)) {
            return;
          }
          targetIndex.set(key, instanceIdOf(row, relation.targetObjectTypeId, index));
        });
        for (let index = 0; index < sourceRows.length; index += 1) {
          if (relationEdges >= maxEdgesPerRelation || edges.length >= maxEdges) {
            break;
          }
          const row = sourceRows[index];
          const key = cellToKey(row[sourceProperty]);
          if (!key) {
            continue;
          }
          const targetId = targetIndex.get(key);
          if (!targetId) {
            continue;
          }
          const sourceId = instanceIdOf(row, relation.sourceObjectTypeId, index);
          // 自反关系（源/目标同一对象类、同一行）会生成自环，图上只会变成噪声，直接跳过。
          if (sourceId === targetId) {
            continue;
          }
          const edgeId = `${relation.id}:${sourceId}->${targetId}`;
          if (edgeIds.has(edgeId)) {
            continue;
          }
          edgeIds.add(edgeId);
          relationEdges += 1;
          edges.push({
            id: edgeId,
            name: relation.name,
            relationTypeId: relation.id,
            source: sourceId,
            target: targetId,
          });
        }
      }
    }

    relationStats.push({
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
    });
  }

  const connectableRelations = relationStats.filter((item) => item.edges > 0).length;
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
      edges: edges.length,
      emptyRelations: loadedRelations.length - connectableRelations,
      instances: nodeById.size,
      objectTypes: objectTypes.length,
      relations: relationTypes.length,
      truncated,
      truncatedEdges: edges.length >= maxEdges,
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
    for (const mapping of mappings) {
      if (nodes.length >= maxAdded) {
        break;
      }
      const isSource = relation.sourceObjectTypeId === node.objectTypeId;
      const counterpartTypeId = isSource
        ? relation.targetObjectTypeId
        : relation.sourceObjectTypeId;
      const counterpartTypeName = isSource
        ? relation.targetObjectTypeName
        : relation.sourceObjectTypeName;
      const localField = isSource ? mapping.sourcePropertyName : mapping.targetPropertyName;
      const counterpartField = isSource ? mapping.targetPropertyName : mapping.sourcePropertyName;
      if (!localField || !counterpartField) {
        continue;
      }
      const value = cellToKey(node.row[localField]);
      if (!value) {
        continue;
      }
      const page = await listObjectTypeInstancesForMount(networkId, counterpartTypeId, {
        limit: perRelationLimit,
        equals: { [counterpartField]: value },
      }).catch(() => null);
      if (!page) {
        continue;
      }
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
