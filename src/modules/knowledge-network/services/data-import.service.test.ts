/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { suggestRelationJoins, type DataImportRelationMapping } from "./data-import.service";

const relation = (
  overrides: Partial<DataImportRelationMapping> = {},
): DataImportRelationMapping => ({
  id: "rel_1",
  name: "驻泊于",
  sourceObjectTypeId: "ship",
  targetObjectTypeId: "port",
  sourceProperty: "id",
  targetProperty: "id",
  ...overrides,
});

describe("suggestRelationJoins", () => {
  it("suggests a shared column when both sides overlap", () => {
    const suggestions = suggestRelationJoins({
      relations: [relation()],
      documents: {
        ship: [
          { id: "s1", ship_name: "A", port_code: "P1" },
          { id: "s2", ship_name: "B", port_code: "P2" },
        ],
        port: [
          { id: "p1", port_name: "P1", port_code: "P1" },
          { id: "p2", port_name: "P2", port_code: "P2" },
        ],
      },
      objectTypes: [
        { id: "ship", primaryKey: "ship_code" },
        { id: "port", primaryKey: "port_code" },
      ],
    });

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      relationId: "rel_1",
      sourceProperty: "port_code",
      targetProperty: "port_code",
      score: 1,
    });
  });

  it("skips relations without overlapping values", () => {
    const suggestions = suggestRelationJoins({
      relations: [relation()],
      documents: {
        ship: [{ id: "s1", port_code: "X1" }],
        port: [{ id: "p1", port_code: "Y1" }],
      },
      objectTypes: [{ id: "ship" }, { id: "port", primaryKey: "port_code" }],
    });

    expect(suggestions).toHaveLength(0);
  });

  it("prefers a hierarchy column over generic id on self relations", () => {
    const suggestions = suggestRelationJoins({
      relations: [
        relation({
          id: "rel_self",
          name: "下辖",
          sourceObjectTypeId: "org",
          targetObjectTypeId: "org",
        }),
      ],
      documents: {
        org: [
          { id: "o1", org_id: "O1", parent_ref: "O0" },
          { id: "o2", org_id: "O2", parent_ref: "O1" },
          { id: "o0", org_id: "O0", parent_ref: "" },
        ],
      },
      objectTypes: [{ id: "org", primaryKey: "org_id" }],
    });

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].sourceProperty).toBe("parent_ref");
    expect(suggestions[0].targetProperty).toBe("parent_ref");
  });

  it("keeps existing mapping when it already matches the best column", () => {
    const suggestions = suggestRelationJoins({
      relations: [relation({ sourceProperty: "port_code", targetProperty: "port_code" })],
      documents: {
        ship: [{ id: "s1", port_code: "P1" }],
        port: [{ id: "p1", port_code: "P1" }],
      },
      objectTypes: [{ id: "ship" }, { id: "port", primaryKey: "port_code" }],
    });

    expect(suggestions).toHaveLength(0);
  });
});
