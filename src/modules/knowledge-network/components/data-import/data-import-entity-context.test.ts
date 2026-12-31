/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  applyEntityContextMappings,
  batchContextBaseMapping,
  entityContextRelationMapping,
  listContextRelationCandidates,
  type DataImportEntityContext,
} from "./data-import-entity-context";

const objectTypes = [
  {
    id: "military_harbor",
    name: "军港",
    primaryKey: "id",
    properties: [
      { name: "id", displayName: "ID", type: "string" },
      { name: "name", displayName: "名称", type: "string" },
    ],
  },
  {
    id: "weather_data",
    name: "气象数据",
    primaryKey: "id",
    properties: [
      { name: "id", displayName: "ID", type: "string" },
      { name: "date", displayName: "日期", type: "datetime" },
    ],
  },
];

const relation = {
  id: "has_weather_data",
  name: "拥有",
  sourceObjectTypeId: "military_harbor",
  targetObjectTypeId: "weather_data",
  sourceProperty: "id",
  targetProperty: "id",
};

describe("data import entity context", () => {
  it("only offers existing references when relation editing is disabled", () => {
    const types = [objectTypes[0], {
      ...objectTypes[1],
      properties: [
        ...objectTypes[1].properties,
        { name: "port_id", displayName: "军港编号", type: "string" },
      ],
    }];
    const candidates = listContextRelationCandidates(
      [
        relation,
        { ...relation, id: "missing", targetProperty: "unknown" },
        { ...relation, id: "existing", targetProperty: "port_id" },
      ],
      types,
      "weather_data",
      { existingOnly: true },
    );
    expect(candidates.map((item) => item.relationId)).toEqual(["existing"]);
  });

  it("derives a generic relation property when the existing target points at the child primary key", () => {
    const candidates = listContextRelationCandidates([relation], objectTypes, "weather_data");
    expect(candidates).toEqual([
      {
        childObjectTypeId: "weather_data",
        childPropertyName: "military_harbor_ref",
        parentObjectTypeId: "military_harbor",
        parentObjectTypeName: "军港",
        parentPrimaryKey: "id",
        relationId: "has_weather_data",
        relationName: "拥有",
        sourceIsParent: true,
      },
    ]);
  });

  it("writes the selected entity key as a fixed import field", () => {
    const context: DataImportEntityContext = {
      ...listContextRelationCandidates([relation], objectTypes, "weather_data")[0],
      parentInstanceKey: "PORT_SUAO",
      parentInstanceLabel: "苏澳中正军港（PORT_SUAO）",
    };
    const mapping = applyEntityContextMappings(
      {
        identityMode: "system",
        objects: [
          {
            objectTypeId: "weather_data",
            objectTypeName: "气象数据",
            fields: [{ sourceColumn: "日期", propertyName: "date", type: "datetime" }],
          },
        ],
      },
      { weather_data: context },
    );
    expect(mapping.objects[0]?.fields).toContainEqual({
      sourceColumn: "__context_has_weather_data",
      propertyName: "military_harbor_ref",
      type: "string",
      fixedValue: "PORT_SUAO",
    });
  });

  it("maps relation endpoints according to the parent-child direction", () => {
    const context: DataImportEntityContext = {
      ...listContextRelationCandidates([relation], objectTypes, "weather_data")[0],
      parentInstanceKey: "PORT_SUAO",
      parentInstanceLabel: "苏澳中正军港",
    };
    expect(entityContextRelationMapping(context, relation)).toEqual({
      relationTypeId: "has_weather_data",
      sourceProperty: "id",
      targetProperty: "military_harbor_ref",
    });

    const reverseContext = {
      ...context,
      sourceIsParent: false,
    };
    expect(entityContextRelationMapping(reverseContext, relation)).toEqual({
      relationTypeId: "has_weather_data",
      sourceProperty: "military_harbor_ref",
      targetProperty: "id",
    });
  });

  it("keeps the routed object type without forcing system identity for batch imports", () => {
    const mapping = batchContextBaseMapping({
      dataset: {
        id: "weather",
        name: "天气",
        dataType: "tabular",
        description: "",
        recordCount: 50,
        targetTable: "天气",
      },
      mapping: {
        objects: [
          {
            objectTypeId: "weather_data",
            objectTypeName: "气象数据",
            fields: [{ sourceColumn: "日期", propertyName: "date", type: "datetime" }],
          },
          {
            objectTypeId: "sea_state_data",
            objectTypeName: "海况数据",
            fields: [{ sourceColumn: "最大浪高", propertyName: "max_wave_height", type: "number" }],
          },
        ],
      },
      objectTypes,
      warnings: [],
      stats: {
        rows: 50,
        documents: 50,
        skipped: 0,
        issueCount: 0,
        byObjectType: { weather_data: 50, sea_state_data: 0 },
      },
      documents: {},
      issues: [],
    });
    expect(mapping).not.toHaveProperty("identityMode");
    expect(mapping.routingMode).toBe("single");
    expect(mapping.objects.map((item) => item.objectTypeId)).toEqual(["weather_data"]);
  });

  it("keeps every independently matched object in project mode", () => {
    const mapping = batchContextBaseMapping({
      dataset: {
        id: "weather",
        name: "天气",
        dataType: "tabular",
        description: "",
        recordCount: 50,
        targetTable: "天气",
      },
      mapping: {
        routingMode: "project",
        objects: [
          {
            objectTypeId: "military_harbor",
            objectTypeName: "军港",
            fields: [{ sourceColumn: "id", propertyName: "id", type: "string" }],
          },
          {
            objectTypeId: "weather_data",
            objectTypeName: "气象数据",
            fields: [{ sourceColumn: "date", propertyName: "date", type: "datetime" }],
          },
        ],
      },
      objectTypes,
      warnings: [],
      stats: {
        rows: 50,
        documents: 100,
        skipped: 0,
        issueCount: 0,
        byObjectType: { military_harbor: 50, weather_data: 50 },
      },
      documents: {},
      issues: [],
    });

    expect(mapping.routingMode).toBe("project");
    expect(mapping.objects.map((item) => item.objectTypeId)).toEqual([
      "military_harbor",
      "weather_data",
    ]);
  });
});
