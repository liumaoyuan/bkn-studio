/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { linkInstanceRelation, loadRelationTargets } from "./instance-edit.service";

const mocks = vi.hoisted(() => ({
  relationDetail: vi.fn(),
  relationList: vi.fn(),
  instances: vi.fn(),
}));
vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  getKnowledgeNetworkRelationTypeDetail: mocks.relationDetail,
  listKnowledgeNetworkRelationTypes: mocks.relationList,
}));
vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  listObjectTypeInstancesForMount: mocks.instances,
}));

describe("instance relation helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves the writable local field from either side of a relation", async () => {
    mocks.relationDetail.mockResolvedValue({
      name: "Located at",
      sourceObjectTypeId: "device",
      sourceObjectTypeName: "Device",
      targetObjectTypeId: "site",
      targetObjectTypeName: "Site",
      propertyMappings: [
        {
          sourcePropertyName: "site_code",
          targetPropertyName: "code",
        },
      ],
    });

    await expect(linkInstanceRelation("kn", "device_at_site", "device")).resolves.toMatchObject({
      currentNodeIsSource: true,
      localField: "site_code",
      remoteField: "code",
      targetObjectTypeId: "site",
    });
    await expect(linkInstanceRelation("kn", "device_at_site", "site")).resolves.toMatchObject({
      currentNodeIsSource: false,
      localField: "code",
      remoteField: "site_code",
      targetObjectTypeId: "device",
    });
  });

  it("returns only target instances with a usable join value", async () => {
    mocks.instances.mockResolvedValue({
      total: 3,
      rows: [
        { id: "1", name: "Site A", site_code: "S-1" },
        { id: "2", display_name: "Site B", site_code: "S-2" },
        { id: "3", name: "Unlinked", site_code: "" },
      ],
    });

    await expect(loadRelationTargets("kn", "site", "site_code")).resolves.toEqual([
      { id: "1", label: "Site A", value: "S-1" },
      { id: "2", label: "Site B", value: "S-2" },
    ]);
  });
});
