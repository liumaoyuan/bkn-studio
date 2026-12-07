/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { listObjectTypeInstancesForMount } from "@/modules/knowledge-network/services/object-type.service";
import {
  getKnowledgeNetworkRelationTypeDetail,
  listKnowledgeNetworkRelationTypes,
} from "@/modules/knowledge-network/services/relation-type.service";
import { listKnowledgeNetworkObjectTypes } from "@/modules/knowledge-network/services/object-type.service";

export type InstanceGraphNode = {
  id: string;
  label: string;
  objectTypeId: string;
  objectTypeName: string;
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
  sourceObjectTypeName: string;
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
): string {
  const label = cellToKey(row._display);
  if (label) {
    return label;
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
  await Promise.all(
    selectedTypes.map(async (objectType) => {
      try {
        const page = await listObjectTypeInstancesForMount(networkId, objectType.id, {
          limit: maxInstancesPerType,
        });
        rowsByType.set(objectType.id, page.rows);
      } catch {
        rowsByType.set(objectType.id, []);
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
        label: instanceLabelOf(row, objectType.id, index, id),
        objectTypeId: objectType.id,
        objectTypeName: objectType.name,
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
      sourceObjectTypeName:
        relation.sourceObjectTypeName ||
        relationNames.get(relation.id)?.sourceObjectTypeName ||
        relation.sourceObjectTypeId,
      targetObjectTypeName:
        relation.targetObjectTypeName ||
        relationNames.get(relation.id)?.targetObjectTypeName ||
        relation.targetObjectTypeId,
    });
  }

  const connectableRelations = relationStats.filter((item) => item.edges > 0).length;
  const loadedRelations = relationStats.filter((item) => item.loaded);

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
    },
  };
}
