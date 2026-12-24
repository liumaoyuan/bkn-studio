/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const listKnowledgeNetworkObjectTypes = vi.hoisted(() => vi.fn());
const deleteKnowledgeNetworkObjectType = vi.hoisted(() => vi.fn());
const listKnowledgeNetworkRelationTypes = vi.hoisted(() => vi.fn());
const deleteKnowledgeNetworkRelationType = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  listKnowledgeNetworkObjectTypes,
  deleteKnowledgeNetworkObjectType,
}));
vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  listKnowledgeNetworkRelationTypes,
  deleteKnowledgeNetworkRelationType,
}));

import { reconcileCopilotImportedNetwork } from "./copilot-network-reconcile.service";

describe("reconcileCopilotImportedNetwork", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listKnowledgeNetworkObjectTypes.mockResolvedValue([{ id: "fleet" }, { id: "weather" }]);
    listKnowledgeNetworkRelationTypes.mockResolvedValue([
      { id: "fleet_has_weather" },
      { id: "fleet_belongs_fleet" },
    ]);
  });

  it("removes definitions deleted from the draft after an overwrite import", async () => {
    const result = await reconcileCopilotImportedNetwork(
      "tw_navy_kg",
      ["fleet"],
      ["fleet_belongs_fleet"],
    );

    expect(deleteKnowledgeNetworkRelationType).toHaveBeenCalledWith(
      "tw_navy_kg",
      "fleet_has_weather",
    );
    expect(deleteKnowledgeNetworkObjectType).toHaveBeenCalledWith("tw_navy_kg", "weather");
    expect(result).toEqual({ removedObjects: 1, removedRelations: 1 });
  });
});
