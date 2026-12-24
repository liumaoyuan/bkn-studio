/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { listKnowledgeNetworkObjectTypes } from "@/modules/knowledge-network/services/object-type.service";
import { deleteKnowledgeNetworkObjectType } from "@/modules/knowledge-network/services/object-type.service";
import {
  deleteKnowledgeNetworkRelationType,
  listKnowledgeNetworkRelationTypes,
} from "@/modules/knowledge-network/services/relation-type.service";

/**
 * The platform's overwrite import upserts entries in the payload but leaves
 * definitions omitted from the payload in place. Remove those stale entries
 * after import so deletions made in the ontology draft reach the live network.
 */
export async function reconcileCopilotImportedNetwork(
  networkId: string,
  keepObjectTypeIds: readonly string[],
  keepRelationTypeIds: readonly string[],
): Promise<{ removedObjects: number; removedRelations: number }> {
  const keepObjects = new Set(keepObjectTypeIds);
  const keepRelations = new Set(keepRelationTypeIds);
  const [existingObjects, existingRelations] = await Promise.all([
    listKnowledgeNetworkObjectTypes(networkId, { allPages: true, skipErrorToast: true }),
    listKnowledgeNetworkRelationTypes(networkId),
  ]);

  const staleRelations = existingRelations.filter((item) => !keepRelations.has(item.id));
  for (const relation of staleRelations) {
    await deleteKnowledgeNetworkRelationType(networkId, relation.id);
  }

  const staleObjects = existingObjects.filter((item) => !keepObjects.has(item.id));
  for (const object of staleObjects) {
    await deleteKnowledgeNetworkObjectType(networkId, object.id);
  }

  return {
    removedObjects: staleObjects.length,
    removedRelations: staleRelations.length,
  };
}
