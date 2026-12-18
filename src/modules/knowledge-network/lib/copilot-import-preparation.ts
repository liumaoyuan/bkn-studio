/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { normalizeCopilotObjectColors } from "@/modules/knowledge-network/lib/copilot-object-colors";
import type {
  CopilotIr,
  CopilotIrRelation,
} from "@/modules/knowledge-network/services/ontology-copilot.service";

export type CopilotImportSelection = {
  objectIds: string[];
  relationIds: string[];
};

function textKey(value: string | undefined) {
  return (value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function objectNamesById(ir: CopilotIr) {
  return new Map(ir.objectTypes.map((object) => [object.id, textKey(object.name)]));
}

function relationSignature(relation: CopilotIrRelation, objectNames: Map<string, string>) {
  return [
    textKey(relation.name),
    objectNames.get(relation.source) ?? "",
    objectNames.get(relation.target) ?? "",
  ].join("|");
}

/**
 * 自动修复可能规范对象 ID 或合并同名对象。这里按业务名称和关系签名重建选择集，
 * 避免修复后的新 ID 与旧选择集错位，最终只导入少数对象。
 */
export function remapCopilotSelectionAfterRepair(
  before: CopilotIr,
  after: CopilotIr,
  selection: CopilotImportSelection,
): CopilotImportSelection {
  const selectedObjectIds = new Set(selection.objectIds);
  const selectedNames = new Set(
    before.objectTypes
      .filter((object) => selectedObjectIds.has(object.id))
      .map((object) => textKey(object.name))
      .filter(Boolean),
  );
  const allObjectsSelected =
    before.objectTypes.length > 0 &&
    before.objectTypes.every((object) => selectedObjectIds.has(object.id));
  const objectIds = after.objectTypes
    .filter(
      (object) =>
        allObjectsSelected ||
        selectedObjectIds.has(object.id) ||
        selectedNames.has(textKey(object.name)),
    )
    .map((object) => object.id);
  const keptObjectIds = new Set(objectIds);

  const selectedRelationIds = new Set(selection.relationIds);
  const beforeNames = objectNamesById(before);
  const selectedSignatures = new Set(
    before.relations
      .filter((relation) => selectedRelationIds.has(relation.id))
      .map((relation) => relationSignature(relation, beforeNames)),
  );
  const allRelationsSelected =
    before.relations.length > 0 &&
    before.relations.every((relation) => selectedRelationIds.has(relation.id));
  const afterNames = objectNamesById(after);
  const relationIds = after.relations
    .filter(
      (relation) =>
        keptObjectIds.has(relation.source) &&
        keptObjectIds.has(relation.target) &&
        (allRelationsSelected ||
          selectedRelationIds.has(relation.id) ||
          selectedSignatures.has(relationSignature(relation, afterNames))),
    )
    .map((relation) => relation.id);

  return { objectIds, relationIds };
}

function generatedSuffix() {
  return `${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 4)}`;
}

/** 通用 `kn_generated` 会撞到平台已有网络，首次保存草案时就固定一个唯一 ID。 */
export function ensureUniqueGeneratedNetworkId(ir: CopilotIr, suffix = generatedSuffix()) {
  if (ir.networkId.trim() !== "kn_generated") {
    return ir;
  }
  return { ...ir, networkId: `kn_generated_${suffix}` };
}

export function prepareCopilotDraft(ir: CopilotIr, suffix?: string) {
  return normalizeCopilotObjectColors(ensureUniqueGeneratedNetworkId(ir, suffix));
}
