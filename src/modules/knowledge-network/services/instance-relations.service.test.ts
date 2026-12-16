/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  restoreInstanceRelation,
  updateInstanceRelation,
  type InstanceRelationRecord,
} from "./instance-relations.service";

vi.mock("@/framework/auth/token-store", () => ({
  getStoredAccessToken: () => "test-token",
}));

const updated: InstanceRelationRecord = {
  id: "rel-1",
  networkId: "navy",
  relationTypeId: "rel_officer_commands_org",
  sourceTypeId: "officer",
  sourceInstanceId: "officer-2",
  targetTypeId: "organization",
  targetInstanceId: "organization-2",
  properties: { note: "人工修正" },
  validFrom: "2021-02-03T00:00:00.000Z",
  validTo: "2025-06-07T00:00:00.000Z",
  manualEdited: true,
};

describe("instance relations manual correction service", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true, item: updated }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("sends every editable relation field", async () => {
    const result = await updateInstanceRelation("navy", "rel-1", {
      relationTypeId: "rel_officer_commands_org",
      sourceTypeId: "officer",
      sourceInstanceId: "officer-2",
      targetTypeId: "organization",
      targetInstanceId: "organization-2",
      properties: { note: "人工修正" },
      validFrom: "2021-02-03",
      validTo: "2025-06-07",
    });

    expect(result).toEqual(updated);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/copilot/data/instance-relations/rel-1?networkId=navy");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({
      relationTypeId: "rel_officer_commands_org",
      sourceTypeId: "officer",
      sourceInstanceId: "officer-2",
      targetTypeId: "organization",
      targetInstanceId: "organization-2",
      properties: { note: "人工修正" },
      validFrom: "2021-02-03",
      validTo: "2025-06-07",
    });
  });

  it("restores the latest recognized relation values", async () => {
    await restoreInstanceRelation("navy", "rel-1");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/copilot/data/instance-relations/rel-1/restore?networkId=navy");
    expect(init.method).toBe("POST");
    expect(init.body).toBe("{}");
    expect(init.headers).toMatchObject({ "Content-Type": "application/json" });
  });
});
