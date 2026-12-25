/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";
import type {
  ObjectTypeDataProperty,
  ObjectTypeDetail,
} from "@/modules/knowledge-network/types/knowledge-network";
import { canSyncObjectResource, planObjectEdit } from "./object-resource-sync";

const source = { id: "r", name: "Orders", ownerNetwork: "kn", ownerObject: "orders", revision: 2 };
const fields = ["id", "note"].map((name) => ({ name, displayName: name, type: "string" }));
const properties: ObjectTypeDataProperty[] = fields.map((field, index) => ({
  ...field,
  primaryKey: index === 0,
  displayKey: index === 0,
  incrementalKey: false,
  mappedField: field,
}));
const original: ObjectTypeDetail = {
  id: "orders",
  name: "Orders",
  description: "",
  color: "",
  tags: [],
  conceptGroupIds: [],
  conceptGroupNames: [],
  hasIndex: false,
  updateTime: "",
  updaterName: "",
  dataSource: source,
  revision: 1,
  resourceShared: false,
  dataProperties: properties,
  primaryKeys: ["id"],
  displayKey: "id",
  incrementalKey: "",
  logicProperties: [],
};
const extra = { ...properties[1], name: "status", displayName: "Status", mappedField: undefined };
describe("object resource sync", () => {
  it("limits writes to the original, exclusively owned resource", () => {
    expect(canSyncObjectResource(original, source, "kn")).toBe(true);
    for (const resourceShared of [true, undefined]) {
      expect(canSyncObjectResource({ ...original, resourceShared }, source, "kn")).toBe(false);
    }
    expect(canSyncObjectResource(original, { ...source, ownerObject: undefined }, "kn")).toBe(
      false,
    );
    expect(canSyncObjectResource(original, { ...source, id: "other" }, "kn")).toBe(false);
    expect(canSyncObjectResource(original, source, "other")).toBe(false);
    expect(
      planObjectEdit(original, original, [...properties, extra], fields, false).mapped[2]
        .mappedField,
    ).toBeUndefined();
  });
  it("keeps the original key and removed columns while planning a new column", () => {
    const plan = planObjectEdit(
      original,
      original,
      [{ ...properties[0], name: "order_id" }, extra],
      fields,
      true,
    );
    expect(plan.blocked).toBe(false);
    expect(plan.additions).toEqual(["status"]);
    expect(plan.mapped.map((p) => p.mappedField?.name)).toEqual(["id", "status"]);
    expect(plan.changes.map((c) => c.kind)).toEqual(["rename", "add", "retain"]);
  });
  it("matches an existing column on retry and blocks changes to key membership and types", () => {
    const retry = planObjectEdit(
      original,
      original,
      [...properties, extra],
      [...fields, extra],
      true,
    );
    expect(retry.additions).toEqual([]);
    expect(retry.mapped[2].mappedField?.name).toBe("status");
    for (const change of [{ primaryKey: false }, { type: "integer" }]) {
      expect(
        planObjectEdit(original, original, [{ ...properties[0], ...change }], fields, true).blocked,
      ).toBe(true);
    }
  });

  it("keeps compatible numeric mappings without treating them as unmapped", () => {
    const numericFields = [
      { name: "numeric_measure", displayName: "Numeric measure", type: "float" },
    ];
    const numericProperties: ObjectTypeDataProperty[] = [
      {
        name: "numeric_measure",
        displayName: "Numeric measure",
        type: "integer",
        primaryKey: false,
        displayKey: false,
        incrementalKey: false,
        mappedField: numericFields[0],
      },
    ];
    const numericOriginal: ObjectTypeDetail = {
      ...original,
      dataProperties: numericProperties,
      primaryKeys: [],
      displayKey: "",
    };
    const plan = planObjectEdit(
      numericOriginal,
      numericOriginal,
      numericProperties,
      numericFields,
      false,
    );

    expect(plan.blocked).toBe(false);
    expect(plan.mapped[0].mappedField?.name).toBe("numeric_measure");
  });
});
