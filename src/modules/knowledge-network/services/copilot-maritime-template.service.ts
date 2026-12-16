/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { saveDataImportRelationMapping } from "./data-import.service";

const RELATION_MAPPINGS = [
  {
    relationTypeId: "navy_port_area_part_of",
    sourceProperty: "facility_id",
    targetProperty: "facility_id",
  },
  {
    relationTypeId: "navy_port_event_involves_ship",
    sourceProperty: "ship_id",
    targetProperty: "instance_id",
    validFromProperty: "valid_from",
    validToProperty: "valid_to",
  },
  {
    relationTypeId: "navy_port_event_occurred_at",
    sourceProperty: "location_id",
    targetProperty: "location_id",
    validFromProperty: "valid_from",
    validToProperty: "valid_to",
  },
  {
    relationTypeId: "navy_port_event_from_area",
    sourceProperty: "from_location_id",
    targetProperty: "location_id",
    validFromProperty: "valid_from",
    validToProperty: "valid_to",
  },
  {
    relationTypeId: "navy_port_ship_current_at",
    sourceProperty: "current_location_id",
    targetProperty: "location_id",
  },
] as const;

/**
 * Persists the relation-validity metadata that is not carried by the generic
 * knowledge-network import payload. This makes smart-construction imports
 * immediately playable in the instance graph.
 */
export async function persistMaritimeTimelineRelationMappings(networkId: string): Promise<void> {
  for (const mapping of RELATION_MAPPINGS) {
    await saveDataImportRelationMapping({
      autoCreate: true,
      networkId,
      ...mapping,
    });
  }
}
