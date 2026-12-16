/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const saveMapping = vi.hoisted(() => vi.fn());

vi.mock("./data-import.service", () => ({
  saveDataImportRelationMapping: saveMapping,
}));

describe("maritime timeline template relation mappings", () => {
  beforeEach(() => {
    saveMapping.mockReset();
    saveMapping.mockResolvedValue({ createdProperties: [], item: {} });
  });

  it("persists all join mappings and timeline validity properties", async () => {
    const { persistMaritimeTimelineRelationMappings } =
      await import("./copilot-maritime-template.service");

    await persistMaritimeTimelineRelationMappings("navy_port_timeline");

    expect(saveMapping).toHaveBeenCalledTimes(5);
    expect(saveMapping).toHaveBeenCalledWith({
      autoCreate: true,
      networkId: "navy_port_timeline",
      relationTypeId: "navy_port_event_involves_ship",
      sourceProperty: "ship_id",
      targetProperty: "instance_id",
      validFromProperty: "valid_from",
      validToProperty: "valid_to",
    });
  });
});
