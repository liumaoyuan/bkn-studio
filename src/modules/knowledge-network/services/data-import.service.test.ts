/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  resolveSheetLinkRelationMappings,
  runDataConnectionImport,
  runDataFileImport,
  runDataImport,
  runDataReportGraphImport,
  suggestRelationJoins,
  type DataImportRelationMapping,
} from "./data-import.service";

describe("import write mode", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends an explicit replacement scope for files, datasets, report graphs and database tables", async () => {
    const requests: RequestInit[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      requests.push(init);
      return Response.json({ ok: true, report: { ok: true } });
    });
    const input = {
      networkId: "kn",
      mapping: { objects: [] },
      options: { writeMode: "replace" as const },
    };
    await runDataFileImport({ ...input, file: new File(["id\n001"], "orders.csv") });
    await runDataImport({ ...input, spaceId: "space", datasetId: "orders" });
    await runDataReportGraphImport({
      ...input, spaceId: "space", graphId: "graph", recordType: "event",
    });
    await runDataConnectionImport({
      ...input, catalogId: "mysql", resourceId: "orders", tableName: "orders",
    });
    const form = requests[0].body as FormData;
    expect(form.get("writeMode")).toBe("replace");
    expect(form.get("replaceScope")).toBe("all");
    for (const request of requests.slice(1)) {
      expect(JSON.parse(String(request.body))).toMatchObject({ writeMode: "replace", replaceScope: "all" });
    }
  });
});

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

describe("resolveSheetLinkRelationMappings", () => {
  it("translates sheet columns into mapped relation endpoint properties", () => {
    expect(
      resolveSheetLinkRelationMappings({
        links: [
          {
            leftDatasetId: "officers",
            leftLabel: "军官",
            rightDatasetId: "orgs",
            rightLabel: "组织",
            column: "单位代码",
            matchRate: 0.92,
          },
        ],
        datasets: [
          {
            datasetId: "officers",
            objects: [
              {
                objectTypeId: "officer",
                fields: [{ sourceColumn: "单位代码", propertyName: "org_ref" }],
              },
            ],
          },
          {
            datasetId: "orgs",
            objects: [
              {
                objectTypeId: "organization",
                fields: [{ sourceColumn: "单位代码", propertyName: "org_id" }],
              },
            ],
          },
        ],
        relations: [
          relation({
            id: "serves",
            name: "任职于",
            sourceObjectTypeId: "officer",
            targetObjectTypeId: "organization",
          }),
        ],
      }).candidates,
    ).toEqual([
      {
        relationId: "serves",
        relationName: "任职于",
        sourceObjectTypeId: "officer",
        targetObjectTypeId: "organization",
        sourceDatasetId: "officers",
        targetDatasetId: "orgs",
        sourceProperty: "org_ref",
        targetProperty: "org_id",
        column: "单位代码",
        matchRate: 0.92,
      },
    ]);
  });

  it("accepts composite dataset/table ids when filtering selected sheets", () => {
    const result = resolveSheetLinkRelationMappings({
      selectedDatasetIds: ["officers::sheet-1", "orgs::sheet-1"],
      links: [
        {
          leftDatasetId: "officers",
          leftLabel: "军官",
          rightDatasetId: "orgs",
          rightLabel: "组织",
          column: "单位代码",
          matchRate: 0.92,
        },
      ],
      datasets: [
        {
          datasetId: "officers",
          objects: [
            {
              objectTypeId: "officer",
              fields: [{ sourceColumn: "单位代码", propertyName: "org_ref" }],
            },
          ],
        },
        {
          datasetId: "orgs",
          objects: [
            {
              objectTypeId: "organization",
              fields: [{ sourceColumn: "单位代码", propertyName: "org_id" }],
            },
          ],
        },
      ],
      relations: [
        relation({
          id: "serves",
          name: "任职于",
          sourceObjectTypeId: "officer",
          targetObjectTypeId: "organization",
        }),
      ],
    });

    expect(result.candidates).toHaveLength(1);
  });

  it("uses relation direction even when the detected link is reversed", () => {
    const result = resolveSheetLinkRelationMappings({
      links: [
        {
          leftDatasetId: "orgs",
          leftLabel: "组织",
          rightDatasetId: "officers",
          rightLabel: "军官",
          column: "单位代码",
          matchRate: 0.8,
        },
      ],
      datasets: [
        {
          datasetId: "orgs",
          objects: [{ objectTypeId: "organization", fields: [] }],
        },
        {
          datasetId: "officers",
          objects: [{ objectTypeId: "officer", fields: [] }],
        },
      ],
      relations: [
        relation({
          id: "serves",
          name: "任职于",
          sourceObjectTypeId: "officer",
          targetObjectTypeId: "organization",
        }),
      ],
    });

    expect(result.candidates[0]).toMatchObject({
      sourceDatasetId: "officers",
      targetDatasetId: "orgs",
      sourceProperty: "单位代码",
      targetProperty: "单位代码",
    });
  });

  it("maps different left and right columns independently for semantic sheet links", () => {
    const result = resolveSheetLinkRelationMappings({
      links: [
        {
          leftDatasetId: "officers",
          leftLabel: "军官",
          rightDatasetId: "orgs",
          rightLabel: "组织",
          leftColumn: "当前单位",
          rightColumn: "组织名称",
          column: "当前单位 → 组织名称",
          matchRate: 0.9,
        },
      ],
      datasets: [
        {
          datasetId: "officers",
          objects: [
            {
              objectTypeId: "officer",
              fields: [{ sourceColumn: "当前单位", propertyName: "current_unit" }],
            },
          ],
        },
        {
          datasetId: "orgs",
          objects: [
            {
              objectTypeId: "organization",
              fields: [{ sourceColumn: "组织名称", propertyName: "org_name" }],
            },
          ],
        },
      ],
      relations: [
        relation({
          id: "serves",
          name: "任职于",
          sourceObjectTypeId: "officer",
          targetObjectTypeId: "organization",
        }),
      ],
    });

    expect(result.candidates[0]).toMatchObject({
      sourceProperty: "current_unit",
      targetProperty: "org_name",
      column: "当前单位 → 组织名称",
    });
  });

  it("ignores links whose dataset object types do not match the relation endpoints", () => {
    const result = resolveSheetLinkRelationMappings({
      links: [
        {
          leftDatasetId: "ships",
          leftLabel: "舰艇",
          rightDatasetId: "ports",
          rightLabel: "军港",
          column: "base_id",
          matchRate: 1,
        },
      ],
      datasets: [
        {
          datasetId: "ships",
          objects: [{ objectTypeId: "ship", fields: [] }],
        },
        {
          datasetId: "ports",
          objects: [{ objectTypeId: "port", fields: [] }],
        },
      ],
      relations: [
        relation({
          id: "serves",
          name: "任职于",
          sourceObjectTypeId: "officer",
          targetObjectTypeId: "organization",
        }),
      ],
    });

    expect(result).toEqual({ candidates: [], skipped: 1 });
  });

  it("keeps only the strongest detected column for each relation", () => {
    const result = resolveSheetLinkRelationMappings({
      links: [
        {
          leftDatasetId: "officers-a",
          leftLabel: "军官 A",
          rightDatasetId: "orgs",
          rightLabel: "组织",
          column: "旧代码",
          matchRate: 0.55,
        },
        {
          leftDatasetId: "officers-b",
          leftLabel: "军官 B",
          rightDatasetId: "orgs",
          rightLabel: "组织",
          column: "单位代码",
          matchRate: 0.95,
        },
      ],
      datasets: [
        {
          datasetId: "officers-a",
          objects: [{ objectTypeId: "officer", fields: [] }],
        },
        {
          datasetId: "officers-b",
          objects: [{ objectTypeId: "officer", fields: [] }],
        },
        {
          datasetId: "orgs",
          objects: [{ objectTypeId: "organization", fields: [] }],
        },
      ],
      relations: [
        relation({
          id: "serves",
          name: "任职于",
          sourceObjectTypeId: "officer",
          targetObjectTypeId: "organization",
        }),
      ],
    });

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      relationId: "serves",
      column: "单位代码",
      matchRate: 0.95,
    });
  });

  it("limits relation suggestions to the datasets currently selected for import", () => {
    const result = resolveSheetLinkRelationMappings({
      selectedDatasetIds: ["officers", "orgs"],
      links: [
        {
          leftDatasetId: "officers",
          leftLabel: "军官",
          rightDatasetId: "orgs",
          rightLabel: "组织",
          column: "单位代码",
          matchRate: 0.9,
        },
        {
          leftDatasetId: "ships",
          leftLabel: "舰艇",
          rightDatasetId: "ports",
          rightLabel: "军港",
          column: "base_id",
          matchRate: 1,
        },
      ],
      datasets: [
        { datasetId: "officers", objects: [{ objectTypeId: "officer", fields: [] }] },
        {
          datasetId: "orgs",
          objects: [{ objectTypeId: "organization", fields: [] }],
        },
        { datasetId: "ships", objects: [{ objectTypeId: "ship", fields: [] }] },
        { datasetId: "ports", objects: [{ objectTypeId: "port", fields: [] }] },
      ],
      relations: [
        relation({
          id: "serves",
          name: "任职于",
          sourceObjectTypeId: "officer",
          targetObjectTypeId: "organization",
        }),
        relation({
          id: "berths",
          name: "驻泊于",
          sourceObjectTypeId: "ship",
          targetObjectTypeId: "port",
        }),
      ],
    });

    expect(result.candidates.map((candidate) => candidate.relationId)).toEqual(["serves"]);
    expect(result.skipped).toBe(0);
  });
});
