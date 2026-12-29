/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  buildDataImportMapping,
  suggestImportPropertyName,
  trustedDataImportMapping,
} from "@/modules/knowledge-network/components/data-import/data-import-mapping";
import type { DataImportPreview } from "@/modules/knowledge-network/services/data-import.service";

function preview(): DataImportPreview {
  return {
    dataset: {
      id: "dataset-1",
      name: "设备数据",
      dataType: "tabular",
      description: "",
      recordCount: 1,
      targetTable: "records",
    },
    mapping: { objects: [] },
    objectTypes: [
      {
        id: "device",
        name: "设备",
        primaryKey: "device_code",
        properties: [
          { name: "device_code", displayName: "设备编号", type: "string" },
          { name: "device_name", displayName: "设备名称", type: "string" },
          { name: "rated_power", displayName: "额定功率", type: "float" },
        ],
      },
      {
        id: "ignored",
        name: "忽略对象",
        properties: [{ name: "name", displayName: "名称", type: "string" }],
      },
    ],
    sourceFields: [
      {
        name: "设备编号",
        type: "string",
        distinctCount: 1,
        nullRate: 0,
        samples: ["EQ-001"],
      },
      {
        name: "设备名称",
        type: "string",
        distinctCount: 1,
        nullRate: 0,
        samples: ["一号压缩机"],
      },
      {
        name: "功率(kW)",
        type: "string",
        distinctCount: 1,
        nullRate: 0,
        samples: ["125"],
      },
    ],
    warnings: [],
    stats: { rows: 1, documents: 0, skipped: 0, issueCount: 0 },
    documents: {},
    issues: [],
  };
}

describe("buildDataImportMapping", () => {
  it("matches display names independently of units and punctuation", () => {
    expect(
      suggestImportPropertyName(
        {
          properties: [
            { name: "tide_range", displayName: "潮差", type: "float" },
            { name: "max_wave_height", displayName: "最大浪高", type: "float" },
          ],
        },
        "潮差 (m)",
        new Set(),
      ),
    ).toBe("tide_range");
  });

  it("maps arbitrary source columns to selected ontology properties", () => {
    const mapping = buildDataImportMapping(
      preview(),
      { device: false, ignored: true },
      {
        device: {
          设备编号: "device_code",
          设备名称: "device_name",
          "功率(kW)": "rated_power",
        },
      },
    );

    expect(mapping).not.toHaveProperty("identityMode");
    expect(mapping.routingMode).toBe("single");
    expect(mapping.objects).toEqual([
      {
        objectTypeId: "device",
        objectTypeName: "设备",
        primaryKeyColumn: "设备编号",
        fields: [
          {
            sourceColumn: "设备编号",
            propertyName: "device_code",
            type: "string",
          },
          {
            sourceColumn: "设备名称",
            propertyName: "device_name",
            type: "string",
          },
          {
            sourceColumn: "功率(kW)",
            propertyName: "rated_power",
            type: "number",
          },
        ],
      },
    ]);
  });

  it("omits unmapped source columns", () => {
    const mapping = buildDataImportMapping(
      preview(),
      { device: false, ignored: true },
      {
        device: {
          设备编号: "device_code",
        },
      },
    );

    expect(mapping.objects[0].fields).toEqual([
      {
        sourceColumn: "设备编号",
        propertyName: "device_code",
        type: "string",
      },
    ]);
    expect(mapping.objects[0].primaryKeyColumn).toBe("设备编号");
  });

  it("leaves an unmapped business key empty instead of substituting a different column", () => {
    const mapping = buildDataImportMapping(
      preview(),
      { device: false, ignored: true },
      {
        device: {
          设备名称: "device_name",
        },
      },
    );

    expect(mapping).not.toHaveProperty("identityMode");
    expect(mapping.objects[0].primaryKeyColumn).toBeUndefined();
  });

  it("requires all composite keys for automatic imports and ignores stale suggested keys", () => {
    const source = preview();
    source.objectTypes[0].primaryKeys = ["device_code", "device_name"];
    source.mapping.objects = [{
      objectTypeId: "device",
      objectTypeName: "设备",
      primaryKeyColumn: "设备名称",
      fields: [{ sourceColumn: "设备编号", propertyName: "device_code", type: "string" }],
    }];
    expect(trustedDataImportMapping(source).objects).toEqual([]);
    expect(buildDataImportMapping(source, {}, {}).objects[0].primaryKeyColumn).toBe("设备编号");
    source.mapping.objects[0].fields.push({
      sourceColumn: "设备名称", propertyName: "device_name", type: "string",
    });
    expect(trustedDataImportMapping(source).objects).toHaveLength(1);
  });

  it("preserves an explicit wide-row projection strategy", () => {
    const mapping = buildDataImportMapping(
      preview(),
      { device: false, ignored: true },
      {
        device: {
          设备编号: "device_code",
          设备名称: "device_name",
        },
      },
      "project",
    );

    expect(mapping.routingMode).toBe("project");
  });

  it("keeps the backend suggested objects when no manual mapping is provided", () => {
    const source = preview();
    source.mapping = {
      objects: [
        {
          objectTypeId: "device",
          objectTypeName: "设备",
          fields: [
            {
              sourceColumn: "设备编号",
              propertyName: "device_code",
              type: "string",
            },
          ],
        },
      ],
    };
    source.objectTypes.push({
      id: "shared_status",
      name: "共享状态对象",
      primaryKey: "status",
      properties: [{ name: "status", displayName: "状态", type: "string" }],
    });
    source.sourceFields?.push({
      name: "status",
      type: "string",
      distinctCount: 1,
      nullRate: 0,
      samples: ["active"],
    });

    const mapping = buildDataImportMapping(source, {}, {});

    expect(mapping.objects.map((item) => item.objectTypeId)).toEqual(["device"]);
    expect(mapping.objects[0]?.fields).toEqual([
      {
        sourceColumn: "设备编号",
        propertyName: "device_code",
        type: "string",
      },
    ]);
  });

  it("does not invent mappings when the backend returned no suggestion", () => {
    const source = preview();
    source.mapping = { objects: [] };
    source.sourceFields = [
      {
        name: "device_code",
        type: "string",
        distinctCount: 1,
        nullRate: 0,
        samples: ["EQ-001"],
      },
    ];

    const mapping = buildDataImportMapping(source, {}, {});

    expect(mapping.objects.flatMap((item) => item.fields)).toEqual([]);
  });

  it("keeps only suggested object mappings backed by a required primary key", () => {
    const source = preview();
    source.mapping = {
      objects: [
        {
          objectTypeId: "device",
          objectTypeName: "设备",
          primaryKeyColumn: "设备编号",
          fields: [{ sourceColumn: "设备名称", propertyName: "device_name", type: "string" }],
        },
        {
          objectTypeId: "ignored",
          objectTypeName: "忽略对象",
          fields: [{ sourceColumn: "名称", propertyName: "name", type: "string" }],
        },
      ],
    };

    expect(trustedDataImportMapping(source).objects.map((item) => item.objectTypeId)).toEqual([]);

    source.mapping.objects[0].fields.push({
      sourceColumn: "设备编号",
      propertyName: "device_code",
      type: "string",
    });
    expect(trustedDataImportMapping(source).objects.map((item) => item.objectTypeId)).toEqual([
      "device",
    ]);
  });
});
