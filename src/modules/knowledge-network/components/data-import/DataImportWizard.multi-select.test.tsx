/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const serviceMocks = vi.hoisted(() => ({
  fetchSheetLinks: vi.fn(),
  listDataImportDatasets: vi.fn(),
  listDataImportRelationMappings: vi.fn(),
  listDataImportSheets: vi.fn(),
  listDataImportSpaces: vi.fn(),
  previewDataImport: vi.fn(),
  runDataImport: vi.fn(),
  saveDataImportRelationMapping: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/data-import.service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/modules/knowledge-network/services/data-import.service")
    >();
  return {
    ...actual,
    fetchSheetLinks: serviceMocks.fetchSheetLinks,
    listDataImportDatasets: serviceMocks.listDataImportDatasets,
    listDataImportRelationMappings: serviceMocks.listDataImportRelationMappings,
    listDataImportSheets: serviceMocks.listDataImportSheets,
    listDataImportSpaces: serviceMocks.listDataImportSpaces,
    previewDataImport: serviceMocks.previewDataImport,
    runDataImport: serviceMocks.runDataImport,
    saveDataImportRelationMapping: serviceMocks.saveDataImportRelationMapping,
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) => {
      const labels: Record<string, string> = {
        "knowledgeNetwork.dataImportBatchDatasets": "批量导入全部数据集（{{count}} 个）",
        "knowledgeNetwork.dataImportCancel": "取消",
        "knowledgeNetwork.dataImportDataset": "数据集",
        "knowledgeNetwork.dataImportDatasetPlaceholder": "请选择要导入的数据集",
        "knowledgeNetwork.dataImportMultiSelect": "导入多个（自选）",
        "knowledgeNetwork.dataImportNext": "下一步",
        "knowledgeNetwork.dataImportPreflight": "智能导入（预检）",
        "knowledgeNetwork.dataImportPreflightHint": "预检说明",
        "knowledgeNetwork.dataImportPreflightImportSelected": "导入所选（{{count}} 个）",
        "knowledgeNetwork.dataImportPreflightMergeSelected": "合并导入所选（{{count}} 个）",
        "knowledgeNetwork.dataImportPreflightRunning": "正在预检",
        "knowledgeNetwork.dataImportPreflightSelectAll": "全选可导入数据集",
        "knowledgeNetwork.dataImportPreflightSelected": "已选 {{selected}} / {{total}} 个数据集",
        "knowledgeNetwork.dataImportPreflightTitle": "智能导入预检",
        "knowledgeNetwork.dataImportSheetLink":
          "Sheet 连接：{{column}} → {{other}}（{{rate}}%）",
        "knowledgeNetwork.dataImportSheetRelationApply": "一键写入关系映射（{{count}} 条）",
        "knowledgeNetwork.dataImportSheetRelationHint":
          "已根据 Sheet 连接探测匹配 {{count}} 条关系连接。",
        "knowledgeNetwork.dataImportSheetRelationSkipped": "未匹配关系",
        "knowledgeNetwork.dataImportSourceDataset": "数据入库数据集",
        "knowledgeNetwork.dataImportSourceFile": "上传文件",
        "knowledgeNetwork.dataImportSourceType": "数据来源",
        "knowledgeNetwork.dataImportSourceConnection": "数据连接",
        "knowledgeNetwork.dataImportSpace": "数据空间",
        "knowledgeNetwork.dataImportSpacePlaceholder": "请选择数据空间",
        "knowledgeNetwork.dataImportTitle": "导入数据",
        "knowledgeNetwork.dataImportPreviewObjectType": "对象类",
        "knowledgeNetwork.dataImportPreviewTitle": "预览",
        "knowledgeNetwork.dataImportPreflightNoObjects": "无可写入对象类",
        "knowledgeNetwork.dataImportPreflightRows": "{{rows}} 行",
      };
      return (labels[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
        const value = values[name];
        return typeof value === "string" || typeof value === "number" ? String(value) : "";
      });
    },
  }),
}));

import { DataImportWizard } from "./DataImportWizard";

function previewFor(datasetId: string) {
  const officer = datasetId === "officers";
  const objectTypeId = officer ? "officer" : "organization";
  const sourceId = officer ? "军官ID" : "组织ID";
  const sourceJoin = officer ? "当前单位" : "组织名称";
  const propertyId = officer ? "officer_id" : "org_id";
  const joinProperty = officer ? "current_unit" : "org_name";
  return {
    dataset: {
      id: datasetId,
      name: officer ? "军官履历" : "组织架构",
      dataType: "tabular",
      description: "",
      recordCount: 1,
      targetTable: officer ? "军官履历" : "组织架构",
    },
    mapping: {
      identityMode: "system",
      objects: [
        {
          objectTypeId,
          objectTypeName: officer ? "军官" : "组织单位",
          fields: [
            { sourceColumn: sourceId, propertyName: propertyId, type: "string" },
            { sourceColumn: sourceJoin, propertyName: joinProperty, type: "string" },
          ],
        },
      ],
    },
    objectTypes: [
      {
        id: objectTypeId,
        name: officer ? "军官" : "组织单位",
        primaryKey: propertyId,
        properties: [
          { name: propertyId, displayName: sourceId, type: "string" },
          { name: joinProperty, displayName: sourceJoin, type: "string" },
        ],
      },
    ],
    sourceFields: [
      { name: sourceId, type: "string", samples: ["A"] },
      { name: sourceJoin, type: "string", samples: ["ORG-1"] },
    ],
    warnings: [],
    stats: { rows: 1, documents: 1, skipped: 0, issueCount: 0 },
    documents: {
      [objectTypeId]: [{ [propertyId]: "A", [joinProperty]: "ORG-1" }],
    },
    issues: [],
    sheets: [],
    watermarkCandidates: [],
    lastImport: null,
  };
}

describe("DataImportWizard multi-dataset selection", () => {
  beforeAll(() => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        addEventListener: vi.fn(),
        addListener: vi.fn(),
        dispatchEvent: vi.fn(),
        matches: false,
        media: query,
        onchange: null,
        removeEventListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    });
  });

  afterAll(() => {
    serviceMocks.fetchSheetLinks.mockReset();
    serviceMocks.listDataImportDatasets.mockReset();
    serviceMocks.listDataImportRelationMappings.mockReset();
    serviceMocks.listDataImportSheets.mockReset();
    serviceMocks.listDataImportSpaces.mockReset();
    serviceMocks.previewDataImport.mockReset();
    serviceMocks.runDataImport.mockReset();
    serviceMocks.saveDataImportRelationMapping.mockReset();
  });

  it("lets the user choose datasets and applies detected sheet relation mappings", async () => {
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      {
        id: "officers",
        name: "军官履历",
        dataType: "tabular",
        description: "",
        recordCount: 1,
        targetTable: "军官履历",
        defaultTableId: "officers",
        tables: [
          {
            id: "officers",
            datasetId: "officers",
            displayName: "军官履历",
            slug: "officers",
            isDefault: true,
            tableType: "table",
            schemaSignature: "",
            fieldSchema: [],
            recordCount: 1,
            currentVersionNumber: 1,
            tableRevision: 1,
          },
        ],
      },
      {
        id: "orgs",
        name: "组织架构",
        dataType: "tabular",
        description: "",
        recordCount: 1,
        targetTable: "组织架构",
        defaultTableId: "orgs",
        tables: [
          {
            id: "orgs",
            datasetId: "orgs",
            displayName: "组织架构",
            slug: "orgs",
            isDefault: true,
            tableType: "table",
            schemaSignature: "",
            fieldSchema: [],
            recordCount: 1,
            currentVersionNumber: 1,
            tableRevision: 1,
          },
        ],
      },
    ]);
    serviceMocks.listDataImportSheets.mockResolvedValue([]);
    serviceMocks.previewDataImport.mockImplementation(({ datasetId }: { datasetId: string }) => {
      const preview = previewFor(datasetId);
      if (datasetId !== "officers") {
        return Promise.resolve(preview);
      }
      return Promise.resolve({
        ...preview,
        stats: { ...preview.stats, rows: 15 },
      });
    });
    serviceMocks.fetchSheetLinks.mockResolvedValue([
      {
        leftDatasetId: "officers",
        leftLabel: "军官履历",
        rightDatasetId: "orgs",
        rightLabel: "组织架构",
        leftColumn: "当前单位",
        rightColumn: "组织名称",
        column: "当前单位 → 组织名称",
        matchRate: 0.95,
      },
    ]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([
      {
        id: "serves",
        name: "任职于",
        sourceObjectTypeId: "officer",
        targetObjectTypeId: "organization",
        sourceProperty: "current_unit",
        targetProperty: "org_name",
        validFromProperty: "start_date",
        validToProperty: "end_date",
      },
    ]);
    serviceMocks.runDataImport.mockImplementation(({ datasetId }: { datasetId: string }) =>
      Promise.resolve({
        ok: true,
        networkId: "navy_org_ship",
        datasetId,
        startedAt: "2026-12-14T00:00:00.000Z",
        finishedAt: "2026-12-14T00:00:01.000Z",
        elapsedMs: 1000,
        objects: [],
        issues: [],
      }),
    );
    serviceMocks.saveDataImportRelationMapping.mockImplementation(
      (input: {
        relationTypeId: string;
        sourceProperty: string;
        targetProperty: string;
        validFromProperty?: string;
        validToProperty?: string;
      }) =>
        Promise.resolve({
          createdProperties: [],
          item: {
            id: input.relationTypeId,
            name: "任职于",
            sourceObjectTypeId: "officer",
            targetObjectTypeId: "organization",
            sourceProperty: input.sourceProperty,
            targetProperty: input.targetProperty,
            validFromProperty: input.validFromProperty,
            validToProperty: input.validToProperty,
          },
        }),
    );

    render(<DataImportWizard networkId="navy_org_ship" onClose={vi.fn()} open />);

    const multiButton = await screen.findByRole(
      "button",
      { name: "导入多个（自选）" },
      { timeout: 5000 },
    );
    expect(
      screen.queryByRole("button", { name: /批量导入全部数据集/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(multiButton);

    await screen.findByText("军官履历", {}, { timeout: 5000 });
    await screen.findByText("组织架构", {}, { timeout: 5000 });
    await waitFor(() => expect(document.body.textContent).toContain("15 行"));
    expect(serviceMocks.previewDataImport).toHaveBeenCalledWith(
      expect.objectContaining({ allowFallback: false }),
    );
    expect(screen.getByText("已选 0 / 2 个数据集")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "导入所选（0 个）" })).toBeDisabled();

    const officerRow = screen.getByText("军官履历").closest("div")!;
    const orgRow = screen.getByText("组织架构").closest("div")!;
    fireEvent.click(officerRow.querySelector('input[type="checkbox"]')!);
    fireEvent.click(orgRow.querySelector('input[type="checkbox"]')!);

    await waitFor(() => expect(screen.getByText("已选 2 / 2 个数据集")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "合并导入所选（2 个）" })).toBeInTheDocument();
    expect(
      await screen.findByText("任职于: current_unit → org_name", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "一键写入关系映射（1 条）" }));
    await waitFor(() =>
      expect(serviceMocks.saveDataImportRelationMapping).toHaveBeenCalledWith({
        autoCreate: true,
        networkId: "navy_org_ship",
        relationTypeId: "serves",
        sourceProperty: "current_unit",
        targetProperty: "org_name",
        validFromProperty: "start_date",
        validToProperty: "end_date",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "导入所选（2 个）" }));
    await waitFor(() => expect(serviceMocks.runDataImport).toHaveBeenCalledTimes(2));
    const importedIds = (
      serviceMocks.runDataImport.mock.calls as Array<[{ datasetId: string }]>
    ).map(([input]) => input.datasetId);
    expect(importedIds).toEqual(["officers", "orgs"]);
  }, 30_000);
});
