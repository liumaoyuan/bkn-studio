/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  batchCreateInstances,
  batchDeleteInstances,
  batchUpdateInstances,
  batchUpsertInstances,
  createInstance,
  deleteInstance,
  getInstanceSchema,
  updateInstance,
} from "./object-instance.service";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("@/framework/request/http", () => ({ http }));
vi.mock("@/app/locales/i18n", () => ({ default: { t: (key: string) => key } }));

const scope = { networkId: "kn/a", objectTypeId: "pump 1" };
const path = "/bkn-backend/v1/knowledge-networks/kn%2Fa/object-types/pump%201/instances";
const primaryKeyValues = { site_code: "A", serial: "9007199254740993" };
const properties = { is_enabled: false, count: 0, note: null };
const expectedCurrentValues = { count: 1 };
const item = { primaryKeyValues, properties, expectedCurrentValues };
const patch = {
  primary_key_values: primaryKeyValues,
  properties,
  expected_current_values: expectedCurrentValues,
};
const created = { primary_key_values: primaryKeyValues, properties, instance_id: "doc-1" };
const updated = {
  primary_key_values: primaryKeyValues,
  previous_values: expectedCurrentValues,
  updated_properties: properties,
};

describe("object instance public API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the selected branch for schema lookup and exposes the logical primary key", async () => {
    http.get.mockResolvedValueOnce({
      data: {
        object_type_id: scope.objectTypeId,
        primary_keys: ["serial"],
        fields: [{ name: "serial", type: "integer", primary_key: true, editable: false }],
        can_create: true,
        can_update: false,
        can_delete: true,
      },
    });
    const signal = new AbortController().signal;
    const schema = await getInstanceSchema({ ...scope, branch: " draft " }, { signal });
    expect(http.get).toHaveBeenCalledWith(path + "/schema", {
      signal,
      params: { branch: "draft" },
    });
    expect(schema.primaryKeys).toEqual(["serial"]);
    expect(schema.fields[0]).toMatchObject({ primaryKey: true, required: true, editable: false });
    expect(schema.canUpdate).toBe(false);
  });

  it("maps single writes without renaming business fields or losing guards", async () => {
    const create = { properties: { ...primaryKeyValues, ...properties } };
    http.post.mockResolvedValueOnce({ data: created });
    const added = await createInstance(scope, create);
    expect(http.post).toHaveBeenCalledWith(path, { branch: "main", ...create }, expect.anything());
    expect(added.instanceId).toBe("doc-1");

    http.patch.mockResolvedValueOnce({ data: updated });
    const changed = await updateInstance({ ...scope, branch: "draft" }, item);
    expect(http.patch).toHaveBeenCalledWith(path, { branch: "draft", ...patch }, expect.anything());
    expect(changed.previousValues).toEqual(expectedCurrentValues);
    expect(changed.updatedProperties).toEqual(properties);

    http.delete.mockResolvedValueOnce({
      data: { primary_key_values: primaryKeyValues, event_warning: "instance_event_not_queued" },
    });
    const removed = await deleteInstance(scope, { primaryKeyValues, expectedCurrentValues });
    expect(removed.eventWarning).toBe("instance_event_not_queued");
    expect(http.delete).toHaveBeenCalledWith(
      path,
      expect.objectContaining({
        data: {
          branch: "main",
          primary_key_values: primaryKeyValues,
          expected_current_values: expectedCurrentValues,
        },
      }),
    );
    const config = http.delete.mock.calls[0][1] as { transformResponse: (text: string) => unknown };
    expect(config.transformResponse('{"serial":9007199254740993}')).toEqual({
      serial: primaryKeyValues.serial,
    });
  });

  it("uses one POST per batch and reports the actual upsert action per item", async () => {
    const create = { properties: { ...primaryKeyValues, ...properties } };
    const success = { index: 0, status: 201, action: "create", result: created };
    const change = { index: 0, status: 200, action: "update", result: updated };
    const deletion = {
      index: 0,
      status: 200,
      action: "delete",
      result: { primary_key_values: primaryKeyValues },
    };
    for (const row of [success, change, deletion]) {
      http.post.mockResolvedValueOnce({ data: { succeeded: 1, failed: 0, results: [row] } });
    }
    await batchCreateInstances(scope, [create]);
    await batchUpdateInstances(scope, [item]);
    await batchDeleteInstances(scope, [{ primaryKeyValues }]);
    http.post.mockResolvedValueOnce({
      data: {
        succeeded: 2,
        failed: 1,
        results: [
          success,
          {
            ...change,
            index: 1,
            result: { ...updated, event_warning: "instance_event_not_queued" },
          },
          { index: 2, status: 409, action: "upsert", error_code: "conflict" },
        ],
      },
    });
    const insert = { primaryKeyValues, properties };
    const batch = await batchUpsertInstances(scope, [insert, item, item]);
    expect(http.post.mock.calls.map(([url]) => String(url))).toEqual(
      ["create", "update", "delete", "upsert"].map((action) => path + "/batch-" + action),
    );
    expect(JSON.parse(String(http.post.mock.calls[3][1]))).toEqual({
      branch: "main",
      items: [{ primary_key_values: primaryKeyValues, properties }, patch, patch],
    });
    expect(batch.results).toMatchObject([
      { index: 0, ok: true, action: "create" },
      {
        index: 1,
        ok: true,
        action: "update",
        result: { eventWarning: "instance_event_not_queued" },
      },
      { index: 2, ok: false, status: 409, errorCode: "conflict" },
    ]);
  });

  it("does not send unsafe numbers, omitted guards, or oversized batches", async () => {
    await expect(createInstance(scope, { properties: { serial: 2 ** 53 } })).rejects.toThrow();
    await expect(
      deleteInstance(scope, {
        primaryKeyValues,
        expectedCurrentValues: { is_enabled: undefined },
      }),
    ).rejects.toThrow();
    await expect(batchUpdateInstances(scope, [])).rejects.toThrow(RangeError);
    await expect(batchUpdateInstances(scope, Array(201).fill(item))).rejects.toThrow(RangeError);
    await expect(
      batchCreateInstances(scope, [{ properties: { note: "\u6cf5".repeat(3 * 1024 * 1024) } }]),
    ).rejects.toThrow(RangeError);
    expect(http.post).not.toHaveBeenCalled();
    expect(http.delete).not.toHaveBeenCalled();
  });

  it("propagates transport errors without retrying a batch", async () => {
    const failure = new Error("timeout");
    http.post.mockRejectedValueOnce(failure);
    await expect(batchUpdateInstances(scope, [item])).rejects.toBe(failure);
    expect(http.post).toHaveBeenCalledOnce();
  });
});
