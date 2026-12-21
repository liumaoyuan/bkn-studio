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

export type RelationLinkTarget = {
  relationTypeId: string;
  relationName: string;
  /** 目标实例所在对象类（用于列出可选项）。 */
  targetObjectTypeId: string;
  targetObjectTypeName: string;
  /** 当前节点作为源端或目标端。 */
  currentNodeIsSource: boolean;
  /** 当前节点侧字段（写值的一侧）。 */
  localField: string;
  /** 对端字段（用于匹配目标值）。 */
  remoteField: string;
};

function toText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

/**
 * 关系边由连接字段 join 得出：把当前实例的连接字段写成对端实例的对应值。
 * 例如 舰队.port_code = 军港.port_code。
 */
export async function linkInstanceRelation(
  networkId: string,
  relationTypeId: string,
  objectTypeId: string,
): Promise<RelationLinkTarget | null> {
  const detail = await getKnowledgeNetworkRelationTypeDetail(networkId, relationTypeId);
  if (!detail) {
    return null;
  }
  const mappings = detail.propertyMappings ?? [];
  const currentIsSource = detail.sourceObjectTypeId === objectTypeId;
  const mapping = mappings.find((item) =>
    Boolean(item.sourcePropertyName && item.targetPropertyName),
  );
  if (!mapping) {
    return null;
  }
  return {
    relationTypeId,
    relationName: detail.name,
    targetObjectTypeId: currentIsSource ? detail.targetObjectTypeId : detail.sourceObjectTypeId,
    targetObjectTypeName: currentIsSource
      ? detail.targetObjectTypeName
      : detail.sourceObjectTypeName,
    currentNodeIsSource: currentIsSource,
    localField: currentIsSource ? mapping.sourcePropertyName : mapping.targetPropertyName,
    remoteField: currentIsSource ? mapping.targetPropertyName : mapping.sourcePropertyName,
  };
}

/** 可选目标实例：按对端对象类拉实例，用 remoteField 作为值、label 作为展示。 */
export async function loadRelationTargets(
  networkId: string,
  targetObjectTypeId: string,
  remoteField: string,
): Promise<Array<{ id: string; label: string; value: string }>> {
  const { rows } = await listObjectTypeInstancesForMount(networkId, targetObjectTypeId, {
    limit: 100,
  });
  return rows
    .map((entry, index) => {
      const value = toText(entry[remoteField]);
      if (!value) {
        return null;
      }
      const label =
        (typeof entry.name === "string" && entry.name) ||
        (typeof entry.display_name === "string" && entry.display_name) ||
        value;
      const id = toText(entry.id) || String(index);
      return { id, label, value };
    })
    .filter((item): item is { id: string; label: string; value: string } => Boolean(item));
}

/** 关系映射缺失时的兜底：列出网络内所有关系供手工选择。 */
export async function listLinkableRelations(networkId: string) {
  const relations = await listKnowledgeNetworkRelationTypes(networkId);
  return relations.map((item) => ({
    id: item.id,
    name: item.name,
    sourceObjectTypeId: item.sourceObjectTypeId,
    targetObjectTypeId: item.targetObjectTypeId,
  }));
}
