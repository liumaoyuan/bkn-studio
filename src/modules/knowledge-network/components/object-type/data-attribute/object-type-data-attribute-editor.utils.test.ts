/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type {
  ObjectTypeDataProperty,
  ObjectTypeResourceField,
} from "@/modules/knowledge-network/types/knowledge-network";

import {
  applyResourceFieldDescriptions,
  applyDisplayKeySelection,
  applyPrimaryKeySelection,
  applyMappingFilter,
  areConnectionsEqual,
  areDataPropertiesEqual,
  areDataSourcesEqual,
  areObjectResourceTypesCompatible,
  areStringArraysEqualAsSets,
  buildConnectionId,
  buildDescriptionFillCandidates,
  buildMappingAlignedLayout,
  countMappedProperties,
  filterPropertyRows,
  filterViewFieldRows,
  importObjectResourceFields,
  isMappedPropertyConnectionVisible,
  matchObjectResourceFields,
  requiresDataSourceRebindAfterPropertyChange,
  requiresFieldRemappingAfterPropertyUpdate,
} from "./object-type-data-attribute-editor.utils";

function createProperty(
  overrides: Partial<ObjectTypeDataProperty> & Pick<ObjectTypeDataProperty, "name">,
): ObjectTypeDataProperty {
  return {
    displayKey: false,
    displayName: overrides.displayName ?? overrides.name,
    incrementalKey: false,
    primaryKey: false,
    type: "string",
    ...overrides,
  };
}

function createField(
  overrides: Partial<ObjectTypeResourceField> & Pick<ObjectTypeResourceField, "name">,
): ObjectTypeResourceField {
  return {
    displayName: overrides.displayName ?? overrides.name,
    type: "string",
    ...overrides,
  };
}

describe("object resource binding", () => {
  it("treats numeric object and resource types as compatible", () => {
    expect(areObjectResourceTypesCompatible("integer", "float")).toBe(true);
    expect(areObjectResourceTypesCompatible("integer", "decimal")).toBe(true);
    expect(areObjectResourceTypesCompatible("number", "double")).toBe(true);
    expect(areObjectResourceTypesCompatible("integer", "string")).toBe(false);
  });

  it("preserves an existing numeric mapping across integer and float types", () => {
    const fields = [createField({ name: "measured_value", type: "float" })];
    const mapped = matchObjectResourceFields(
      [
        createProperty({
          mappedField: {
            displayName: "measured_value",
            name: "measured_value",
            type: "float",
          },
          name: "measured_value",
          type: "integer",
        }),
      ],
      fields,
    );

    expect(mapped[0].mappedField?.name).toBe("measured_value");
    expect(mapped[0].mappedField?.type).toBe("float");
  });

  it("auto-matches same-name numeric fields across compatible types", () => {
    const fields = [
      createField({ name: "numeric_measure", type: "float" }),
      createField({ name: "label", type: "string" }),
    ];
    const mapped = matchObjectResourceFields(
      [
        createProperty({ name: "numeric_measure", type: "integer" }),
        createProperty({ name: "label", type: "integer" }),
      ],
      fields,
    );

    expect(mapped[0].mappedField?.name).toBe("numeric_measure");
    expect(mapped[1].mappedField).toBeUndefined();
  });

  it("preserves manual mappings and matches remaining fields by ID and type", () => {
    const fields = [
      createField({ name: "order_id" }),
      createField({ name: "name", displayName: "Customer" }),
      createField({ name: "amount", type: "integer" }),
    ];
    const mapped = matchObjectResourceFields(
      [
        createProperty({ name: "order_id" }),
        createProperty({ name: "id", primaryKey: true, mappedField: fields[0] }),
        createProperty({ name: "name" }),
        createProperty({ name: "amount" }),
      ],
      fields,
    );
    expect(mapped.map((item) => item.mappedField?.name)).toEqual([
      undefined,
      "order_id",
      "name",
      undefined,
    ]);
    expect(mapped[1].primaryKey).toBe(true);
  });

  it("imports new properties once and keeps the original field identifier", () => {
    const fields = [createField({ name: "customer.name", comment: "Full name" })];
    const imported = importObjectResourceFields(fields, []);
    expect(imported[0]).toMatchObject({
      name: "customer_name",
      comment: "Full name",
      mappedField: { name: "customer.name" },
    });
    expect(importObjectResourceFields(fields, imported)).toEqual(imported);
  });
});

describe("requiresFieldRemappingAfterPropertyUpdate", () => {
  const previous = createProperty({
    displayName: "宽度",
    mappedField: { displayName: "宽度值", name: "width_value", type: "number" },
    name: "width",
    type: "number",
  });

  it("keeps the mapping when a mapped display name changes", () => {
    expect(
      requiresFieldRemappingAfterPropertyUpdate(previous, {
        ...previous,
        displayName: "高度",
      }),
    ).toBe(false);
  });

  it("requires remapping when a mapped property type changes", () => {
    expect(
      requiresFieldRemappingAfterPropertyUpdate(previous, {
        ...previous,
        type: "string",
      }),
    ).toBe(true);
  });

  it("keeps a numeric mapping when the property becomes another numeric type", () => {
    expect(
      requiresFieldRemappingAfterPropertyUpdate(previous, {
        ...previous,
        type: "float",
      }),
    ).toBe(false);
  });

  it("keeps the mapping when only description changes", () => {
    expect(
      requiresFieldRemappingAfterPropertyUpdate(previous, {
        ...previous,
        comment: "更新说明",
      }),
    ).toBe(false);
  });
});

describe("requiresDataSourceRebindAfterPropertyChange", () => {
  const previous = createProperty({
    displayName: "宽度",
    mappedField: { displayName: "宽度值", name: "width_value", type: "number" },
    name: "width",
    type: "number",
  });

  it("detects mapping-relevant property changes", () => {
    expect(
      requiresDataSourceRebindAfterPropertyChange(previous, {
        ...previous,
        type: "string",
      }),
    ).toBe(true);
    expect(
      requiresDataSourceRebindAfterPropertyChange(previous, {
        ...previous,
        name: "height",
      }),
    ).toBe(true);
  });

  it("does not require rebinding for description-only changes", () => {
    expect(
      requiresDataSourceRebindAfterPropertyChange(previous, {
        ...previous,
        comment: "仅修改说明",
      }),
    ).toBe(false);
  });
});

describe("buildMappingAlignedLayout", () => {
  it("aligns mapped pairs before unmapped rows on both sides", () => {
    const viewFields = [
      createField({ name: "z_field" }),
      createField({ name: "a_field" }),
      createField({ name: "m_field" }),
    ];
    const properties = [
      createProperty({
        mappedField: { displayName: "A", name: "a_field", type: "string" },
        name: "prop_a",
      }),
      createProperty({ name: "prop_unmapped" }),
      createProperty({
        mappedField: { displayName: "M", name: "m_field", type: "string" },
        name: "prop_m",
      }),
    ];

    const layout = buildMappingAlignedLayout(viewFields, properties);

    expect(layout.viewFieldRows.map((row) => row.item.name)).toEqual([
      "a_field",
      "m_field",
      "z_field",
    ]);
    expect(layout.propertyRows.map((row) => row.item.name)).toEqual([
      "prop_a",
      "prop_m",
      "prop_unmapped",
    ]);
    expect(layout.viewFieldRows.map((row) => row.section)).toEqual([
      "mapped",
      "mapped",
      "unmapped",
    ]);
  });

  it("keeps properties whose mapped field is missing from viewFields in propertyRows", () => {
    const properties = [
      createProperty({
        mappedField: { displayName: "Legacy", name: "legacy_field", type: "string" },
        name: "legacy_prop",
      }),
      createProperty({ name: "prop_unmapped" }),
    ];

    const layout = buildMappingAlignedLayout([], properties);

    expect(layout.propertyRows.map((row) => row.item.name)).toEqual([
      "legacy_prop",
      "prop_unmapped",
    ]);
    expect(layout.propertyRows.map((row) => row.section)).toEqual(["unmapped", "unmapped"]);
  });

  it("keeps orphaned mapped properties when viewFields load asynchronously", () => {
    const properties = [
      createProperty({
        mappedField: { displayName: "Order ID", name: "order_id", type: "string" },
        name: "order_id",
      }),
    ];

    const layoutBeforeLoad = buildMappingAlignedLayout([], properties);
    expect(layoutBeforeLoad.propertyRows.map((row) => row.item.name)).toEqual(["order_id"]);

    const layoutAfterLoad = buildMappingAlignedLayout(
      [createField({ displayName: "Order ID", name: "order_id" })],
      properties,
    );
    expect(layoutAfterLoad.propertyRows.map((row) => row.item.name)).toEqual(["order_id"]);
    expect(layoutAfterLoad.propertyRows[0]?.section).toBe("mapped");
  });
});

describe("applyMappingFilter", () => {
  it("returns only mapped or unmapped rows", () => {
    const rows = buildMappingAlignedLayout(
      [createField({ name: "a" }), createField({ name: "b" })],
      [
        createProperty({
          mappedField: { displayName: "A", name: "a", type: "string" },
          name: "prop_a",
        }),
        createProperty({ name: "prop_b" }),
      ],
    ).propertyRows;

    expect(applyMappingFilter(rows, "mapped").map((row) => row.item.name)).toEqual(["prop_a"]);
    expect(applyMappingFilter(rows, "unmapped").map((row) => row.item.name)).toEqual(["prop_b"]);
  });
});

describe("filterViewFieldRows", () => {
  it("keeps mapped partner visible when property keyword matches", () => {
    const properties = [
      createProperty({
        displayName: "Order ID",
        mappedField: { displayName: "ID", name: "order_id", type: "string" },
        name: "order_id",
      }),
    ];
    const layout = buildMappingAlignedLayout(
      [createField({ displayName: "ID", name: "order_id" })],
      properties,
    );
    const mappedProperty = properties[0];
    if (!mappedProperty) {
      throw new Error("expected mapped property");
    }
    const mappedPropertyByFieldName = new Map([["order_id", mappedProperty]]);

    const filtered = filterViewFieldRows(
      layout.viewFieldRows,
      "",
      mappedPropertyByFieldName,
      "order",
    );

    expect(filtered.map((row) => row.item.name)).toEqual(["order_id"]);
  });
});

describe("buildConnectionId", () => {
  it("builds a stable connection id", () => {
    expect(buildConnectionId("field_a", "prop_b")).toBe("field_a::prop_b");
  });
});

describe("countMappedProperties", () => {
  it("counts properties with mappedField", () => {
    expect(
      countMappedProperties([
        createProperty({
          mappedField: { displayName: "A", name: "a", type: "string" },
          name: "a",
        }),
        createProperty({ name: "b" }),
      ]),
    ).toBe(1);
  });
});

describe("resource field description filling", () => {
  it("classifies mapped descriptions without including unmapped properties", () => {
    const properties = [
      createProperty({
        mappedField: { displayName: "Fill", name: "fill", type: "string" },
        name: "fill",
      }),
      createProperty({
        comment: "Manual description",
        mappedField: { displayName: "Updatable", name: "updatable", type: "string" },
        name: "updatable",
      }),
      createProperty({
        comment: "Same description",
        mappedField: { displayName: "Same", name: "same", type: "string" },
        name: "same",
      }),
      createProperty({
        mappedField: { displayName: "Missing", name: "missing", type: "string" },
        name: "missing",
      }),
      createProperty({
        mappedField: { displayName: "Long", name: "long", type: "string" },
        name: "long",
      }),
      createProperty({ name: "unmapped" }),
    ];
    const fields = [
      createField({ comment: "Source description", name: "fill" }),
      createField({ comment: "Source description", name: "updatable" }),
      createField({ comment: "Same description", name: "same" }),
      createField({ name: "missing" }),
      createField({ comment: "x".repeat(1001), name: "long" }),
    ];

    expect(
      buildDescriptionFillCandidates(properties, fields).map((candidate) => [
        candidate.propertyName,
        candidate.status,
      ]),
    ).toEqual([
      ["fill", "fillable"],
      ["updatable", "updatable"],
      ["same", "same"],
      ["missing", "missing"],
      ["long", "tooLong"],
    ]);
  });

  it("fills only selected mapped properties and preserves the original array when unchanged", () => {
    const properties = [
      createProperty({
        mappedField: { displayName: "A", name: "source_a", type: "string" },
        name: "property_a",
      }),
      createProperty({
        comment: "Keep me",
        mappedField: { displayName: "B", name: "source_b", type: "string" },
        name: "property_b",
      }),
    ];
    const fields = [
      createField({ comment: "Description A", name: "source_a" }),
      createField({ comment: "Description B", name: "source_b" }),
    ];

    const result = applyResourceFieldDescriptions(properties, fields, ["property_a"]);

    expect(result.changed).toBe(true);
    expect(result.nextProperties.map((property) => property.comment)).toEqual([
      "Description A",
      "Keep me",
    ]);
    expect(applyResourceFieldDescriptions(result.nextProperties, fields, ["property_a"])).toEqual({
      changed: false,
      nextProperties: result.nextProperties,
    });
  });
});

describe("isMappedPropertyConnectionVisible", () => {
  it("renders a mapped connection only when both endpoints are visible", () => {
    const property = createProperty({
      mappedField: { displayName: "Sender name", name: "sender_name", type: "string" },
      name: "sender_name",
    });

    expect(
      isMappedPropertyConnectionVisible(
        property,
        new Set(["sender_name"]),
        new Set(["sender_name"]),
      ),
    ).toBe(true);

    expect(
      isMappedPropertyConnectionVisible(
        property,
        new Set(["sender_name"]),
        new Set(["sender_phone"]),
      ),
    ).toBe(false);
    expect(
      isMappedPropertyConnectionVisible(
        property,
        new Set(["sender_phone"]),
        new Set(["sender_name"]),
      ),
    ).toBe(false);
  });
});

describe("filterPropertyRows", () => {
  it("keeps mapped partner visible when field keyword matches", () => {
    const properties = [
      createProperty({
        displayName: "Customer Name",
        mappedField: { displayName: "Name", name: "customer_name", type: "string" },
        name: "customer_name",
      }),
    ];
    const layout = buildMappingAlignedLayout(
      [createField({ displayName: "Name", name: "customer_name" })],
      properties,
    );
    const mappedFieldByPropertyName = new Map([
      ["customer_name", createField({ displayName: "Name", name: "customer_name" })],
    ]);

    const filtered = filterPropertyRows(
      layout.propertyRows,
      "",
      mappedFieldByPropertyName,
      "customer",
    );

    expect(filtered.map((row) => row.item.name)).toEqual(["customer_name"]);
  });
});

describe("areConnectionsEqual", () => {
  it("returns true for identical connection lists", () => {
    const connections = [
      {
        propertyName: "id",
        viewFieldName: "id",
        x1: 1,
        x2: 2,
        y1: 3,
        y2: 4,
      },
    ];

    expect(areConnectionsEqual(connections, [...connections])).toBe(true);
  });

  it("returns false when coordinates differ", () => {
    const left = [
      {
        propertyName: "id",
        viewFieldName: "id",
        x1: 1,
        x2: 2,
        y1: 3,
        y2: 4,
      },
    ];
    const right = [
      {
        propertyName: "id",
        viewFieldName: "id",
        x1: 1,
        x2: 2,
        y1: 3,
        y2: 5,
      },
    ];

    expect(areConnectionsEqual(left, right)).toBe(false);
  });
});

describe("areStringArraysEqualAsSets", () => {
  it("ignores order", () => {
    expect(areStringArraysEqualAsSets(["a", "b"], ["b", "a"])).toBe(true);
  });

  it("detects missing members", () => {
    expect(areStringArraysEqualAsSets(["a", "b"], ["a"])).toBe(false);
  });
});

describe("areDataPropertiesEqual", () => {
  it("returns true when semantic fields match regardless of object identity", () => {
    const left = [
      createProperty({
        displayKey: true,
        mappedField: { displayName: "ID", name: "id", type: "integer" },
        name: "id",
        primaryKey: true,
        type: "integer",
      }),
    ];
    const right = left.map((item) => ({
      ...item,
      incrementalKey: false,
      mappedField: item.mappedField ? { ...item.mappedField } : undefined,
    }));

    expect(areDataPropertiesEqual(left, right)).toBe(true);
  });

  it("returns false when mapped field changes", () => {
    const left = [
      createProperty({
        mappedField: { displayName: "ID", name: "id", type: "integer" },
        name: "id",
        type: "integer",
      }),
    ];
    const right = [
      createProperty({
        mappedField: { displayName: "Code", name: "code", type: "string" },
        name: "id",
        type: "integer",
      }),
    ];

    expect(areDataPropertiesEqual(left, right)).toBe(false);
  });

  it("returns false when the mask rule changes", () => {
    const left = [
      createProperty({
        maskRule: { kind: "partial", keepStart: 3, keepEnd: 2, replacement: "*" },
        name: "mobile",
      }),
    ];
    const right = [
      createProperty({
        maskRule: { kind: "partial", keepStart: 3, keepEnd: 4, replacement: "*" },
        name: "mobile",
      }),
    ];

    expect(areDataPropertiesEqual(left, right)).toBe(false);
  });
});

describe("areDataSourcesEqual", () => {
  it("treats undefined pairs as equal", () => {
    expect(areDataSourcesEqual(undefined, undefined)).toBe(true);
  });

  it("compares data source ids and names", () => {
    expect(
      areDataSourcesEqual(
        { dataSourceId: "ds-1", id: "view-1", name: "Orders" },
        { dataSourceId: "ds-1", id: "view-1", name: "Orders" },
      ),
    ).toBe(true);
    expect(
      areDataSourcesEqual({ id: "view-1", name: "Orders" }, { id: "view-2", name: "Orders" }),
    ).toBe(false);
  });
});

describe("applyPrimaryKeySelection", () => {
  it("skips updates when selection is unchanged", () => {
    const properties = [
      createProperty({ name: "id", primaryKey: true, type: "integer" }),
      createProperty({ name: "title", primaryKey: false }),
    ];

    const result = applyPrimaryKeySelection(properties, ["id"]);

    expect(result.changed).toBe(false);
    expect(result.nextProperties).toBe(properties);
  });

  it("marks changed when selection differs", () => {
    const properties = [
      createProperty({ name: "id", primaryKey: true, type: "integer" }),
      createProperty({ name: "code", primaryKey: false, type: "string" }),
    ];

    const result = applyPrimaryKeySelection(properties, ["code"]);

    expect(result.changed).toBe(true);
    expect(result.nextProperties.map((item) => item.primaryKey)).toEqual([false, true]);
  });
});

describe("applyDisplayKeySelection", () => {
  it("skips updates when clearing an already empty display key", () => {
    const properties = [
      createProperty({ name: "id", displayKey: false }),
      createProperty({ name: "title", displayKey: false }),
    ];

    const result = applyDisplayKeySelection(properties, "");

    expect(result.changed).toBe(false);
    expect(result.nextProperties).toBe(properties);
  });

  it("updates only when the display key actually changes", () => {
    const properties = [
      createProperty({ name: "id", displayKey: false }),
      createProperty({ name: "title", displayKey: true }),
    ];

    const result = applyDisplayKeySelection(properties, "id");

    expect(result.changed).toBe(true);
    expect(result.nextProperties.map((item) => item.displayKey)).toEqual([true, false]);
  });
});
