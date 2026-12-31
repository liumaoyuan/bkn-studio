/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const serviceMocks = vi.hoisted(() => ({
  fetchSheetLinks: vi.fn(),
  listDataImportDatasets: vi.fn(),
  listDataImportRelationMappings: vi.fn(),
  listDataImportSheets: vi.fn(),
  listDataImportSpaces: vi.fn(),
  previewDataFile: vi.fn(),
  previewDataImport: vi.fn(),
  runDataFileImport: vi.fn(),
  runDataImport: vi.fn(),
  runMergedDataImport: vi.fn(),
  saveDataImportRelationMapping: vi.fn(),
  listObjectTypeInstancesForMount: vi.fn(),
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
    previewDataFile: serviceMocks.previewDataFile,
    previewDataImport: serviceMocks.previewDataImport,
    runDataFileImport: serviceMocks.runDataFileImport,
    runDataImport: serviceMocks.runDataImport,
    runMergedDataImport: serviceMocks.runMergedDataImport,
    saveDataImportRelationMapping: serviceMocks.saveDataImportRelationMapping,
  };
});

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  listObjectTypeInstancesForMount: serviceMocks.listObjectTypeInstancesForMount,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) => {
      const labels: Record<string, string> = {
        "knowledgeNetwork.dataImportBatchAll": "批量导入 {{count}} 个工作表",
        "knowledgeNetwork.dataImportBatchDone": "已处理 {{count}} 张工作表",
        "knowledgeNetwork.dataImportBatchItem": "写入 {{written}} 行，失败 {{failed}} 行",
        "knowledgeNetwork.dataImportBatchDatasets": "批量导入全部数据集（{{count}} 个）",
        "knowledgeNetwork.dataImportBatchProgress":
          "正在导入第 {{current}}/{{total}} 张表：{{name}}",
        "knowledgeNetwork.dataImportBackToSource": "返回重新选择",
        "knowledgeNetwork.dataImportCancel": "取消",
        "knowledgeNetwork.dataImportDataset": "数据集",
        "knowledgeNetwork.dataImportDatasetPlaceholder": "请选择要导入的数据集",
        "knowledgeNetwork.dataImportMultiSelect": "导入多个（自选）",
        "knowledgeNetwork.dataImportNext": "下一步",
        "knowledgeNetwork.dataImportPreflight": "智能导入（预检）",
        "knowledgeNetwork.dataImportPreflightDuplicate":
          "发现多份可写入「{{names}}」的数据集，已按同一入库批次优先勾选一组，请核对。",
        "knowledgeNetwork.dataImportPreflightDuplicateHint":
          "请确认当前选中的是希望导入的数据版本。",
        "knowledgeNetwork.dataImportPreflightHint": "预检说明",
        "knowledgeNetwork.dataImportPreflightImportSelected": "导入所选（{{count}} 个）",
        "knowledgeNetwork.dataImportPreflightMergeSelected": "合并导入所选（{{count}} 个）",
        "knowledgeNetwork.dataImportPreflightUseWide": "单独导入宽表",
        "knowledgeNetwork.dataImportPreflightRunning": "正在预检",
        "knowledgeNetwork.dataImportPreflightSelectAll": "全选可导入数据集",
        "knowledgeNetwork.dataImportPreflightSelected": "已选 {{selected}} / {{total}} 个数据集",
        "knowledgeNetwork.dataImportPreflightShowIncompatible": "显示不兼容数据集（{{count}} 个）",
        "knowledgeNetwork.dataImportPreflightHideIncompatible": "隐藏不兼容数据集",
        "knowledgeNetwork.dataImportPreflightTitle": "智能导入预检",
        "knowledgeNetwork.dataImportSheet": "工作表",
        "knowledgeNetwork.dataImportSheetMultiHint": "已选 {{selected}} / {{total}} 张工作表",
        "knowledgeNetwork.dataImportSheetMultiPlaceholder": "选择工作表（可多选，共 {{count}} 张）",
        "knowledgeNetwork.dataImportSheetLink": "Sheet 连接：{{column}} → {{other}}（{{rate}}%）",
        "knowledgeNetwork.dataImportSheetRelationApply": "一键写入关系映射（{{count}} 条）",
        "knowledgeNetwork.dataImportSheetRelationHint":
          "已根据 Sheet 连接探测匹配 {{count}} 条关系连接。",
        "knowledgeNetwork.dataImportSheetRelationSkipped": "未匹配关系",
        "knowledgeNetwork.dataImportSourceDataset": "数据入库数据集",
        "knowledgeNetwork.dataImportSourceFile": "上传文件",
        "knowledgeNetwork.dataImportAutoCreateProperty": "自动补齐缺失的连接属性",
        "knowledgeNetwork.dataImportSaveMapping": "保存映射",
        "knowledgeNetwork.dataImportTargetObjectTypes": "导入到对象类",
        "knowledgeNetwork.dataImportRelationMapping": "关系映射（连接字段）",
        "knowledgeNetwork.dataImportRelationValidity": "有效期字段",
        "knowledgeNetwork.dataImportSourceType": "数据来源",
        "knowledgeNetwork.dataImportSourceConnection": "数据连接",
        "knowledgeNetwork.dataImportSpace": "数据空间",
        "knowledgeNetwork.dataImportSpacePlaceholder": "请选择数据空间",
        "knowledgeNetwork.dataImportTitle": "导入数据",
        "knowledgeNetwork.dataImportDone": "完成",
        "knowledgeNetwork.dataImportReportOk": "导入完成，用时 {{seconds}} 秒",
        "knowledgeNetwork.dataImportReportFail": "导入完成，但存在失败数据",
        "knowledgeNetwork.dataImportPreviewObjectType": "对象类",
        "knowledgeNetwork.dataImportPreviewTitle": "预览",
        "knowledgeNetwork.dataImportPreflightNoObjects": "无可写入对象类",
        "knowledgeNetwork.dataImportPreflightRows": "{{rows}} 行",
        "knowledgeNetwork.dataImportRelatedEntity": "关联已有实体（可选）",
        "knowledgeNetwork.dataImportRelatedEntityHint":
          "整张工作表的数据都属于同一个已有实体时，可在这里选择；不选择则不建立关系。",
        "knowledgeNetwork.dataImportRelatedEntityRelationPlaceholder": "选择上级对象与关系（可选）",
        "knowledgeNetwork.dataImportRelatedEntityInstancePlaceholder": "选择要关联的具体实体",
        "knowledgeNetwork.dataImportRelatedEntityInstanceEmpty": "暂无可选实体",
        "knowledgeNetwork.dataImportRelatedEntityIncomplete":
          "请选择具体实体，或清除上面的关联关系。",
        "knowledgeNetwork.dataImportRelatedEntitySelected":
          "将关联到 {{entity}}，写入 {{property}}",
        "knowledgeNetwork.dataImportRelatedEntityLoadError": "读取可关联实体失败：{{error}}",
        "knowledgeNetwork.dataImportRelatedEntityRelationMissing": "关联关系 {{relation}} 不存在",
        "knowledgeNetwork.dataImportRoutingStrategy": "多对象路由策略",
        "knowledgeNetwork.dataImportRoutingSingle": "一行写入一个对象类",
        "knowledgeNetwork.dataImportRoutingProject": "宽表投影到多个对象类",
        "knowledgeNetwork.dataImportRoutingSingleHint": "单对象路由说明",
        "knowledgeNetwork.dataImportRoutingProjectHint": "宽表投影说明",
        "knowledgeNetwork.dataImportProjectMissingObjects":
          "宽表投影模式下，对象类「{{objects}}」没有满足最低字段证据的数据行。",
        "knowledgeNetwork.dataImportBatchContextTitle": "批量配置工作表关联（可选）",
        "knowledgeNetwork.dataImportBatchContextHint":
          "为每张工作表分别选择归属对象；不选择则不建立关系。确认后一次性导入所有工作表。",
        "knowledgeNetwork.dataImportBatchContextImport": "导入 {{count}} 张工作表",
        "knowledgeNetwork.dataImportBatchContextEmpty": "没有可导入的工作表",
        "knowledgeNetwork.dataImportStart": "开始导入",
        "knowledgeNetwork.dataImportWideUnderrouted":
          "该数据集匹配多个对象类，但当前数据行只会写入一个对象类，容易产生大量孤立实例；请返回检查目标对象和字段映射后再导入。",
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

function datasetFor(id: string, name: string, tableId = id, tableName = name, recordCount = 1) {
  return {
    id,
    name,
    dataType: "tabular",
    description: "",
    recordCount,
    targetTable: tableName,
    defaultTableId: tableId,
    tables: [
      {
        id: tableId,
        datasetId: id,
        displayName: tableName,
        slug: tableId,
        isDefault: true,
        tableType: "table",
        schemaSignature: "",
        fieldSchema: [],
        recordCount,
        currentVersionNumber: 1,
        tableRevision: 1,
      },
    ],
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

  beforeEach(() => {
    serviceMocks.fetchSheetLinks.mockReset();
    serviceMocks.listDataImportDatasets.mockReset();
    serviceMocks.listDataImportRelationMappings.mockReset();
    serviceMocks.listDataImportSheets.mockReset();
    serviceMocks.listDataImportSpaces.mockReset();
    serviceMocks.previewDataFile.mockReset();
    serviceMocks.runDataFileImport.mockReset();
    serviceMocks.previewDataImport.mockReset();
    serviceMocks.runDataImport.mockReset();
    serviceMocks.runMergedDataImport.mockReset();
    serviceMocks.saveDataImportRelationMapping.mockReset();
    serviceMocks.listObjectTypeInstancesForMount.mockReset();
  });

  afterAll(() => {
    serviceMocks.fetchSheetLinks.mockReset();
    serviceMocks.listDataImportDatasets.mockReset();
    serviceMocks.listDataImportRelationMappings.mockReset();
    serviceMocks.listDataImportSheets.mockReset();
    serviceMocks.listDataImportSpaces.mockReset();
    serviceMocks.previewDataFile.mockReset();
    serviceMocks.runDataFileImport.mockReset();
    serviceMocks.previewDataImport.mockReset();
    serviceMocks.runDataImport.mockReset();
    serviceMocks.runMergedDataImport.mockReset();
    serviceMocks.saveDataImportRelationMapping.mockReset();
    serviceMocks.listObjectTypeInstancesForMount.mockReset();
  });

  it("imports overview files without showing or saving relation mappings", async () => {
    const officers = previewFor("officers");
    const units = previewFor("units");
    const relation = {
      id: "unit",
      name: "所属组织",
      sourceObjectTypeId: "officer",
      targetObjectTypeId: "organization",
      sourceProperty: "current_unit",
      targetProperty: "org_name",
    };
    serviceMocks.listDataImportSpaces.mockResolvedValue([]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([relation]);
    serviceMocks.previewDataFile.mockResolvedValue({
      ...officers,
      fileName: "units.csv",
      sheetName: "units",
      rows: 1,
      stats: { ...officers.stats, documents: 2, byObjectType: { officer: 1, organization: 1 } },
      objectTypes: [...officers.objectTypes, ...units.objectTypes],
      sourceFields: [...officers.sourceFields, ...units.sourceFields],
      mapping: {
        ...officers.mapping,
        objects: [...officers.mapping.objects, ...units.mapping.objects],
      },
      documents: {
        officer: [{ officer_id: "A", current_unit: "ORG-1", file_key: "X" }],
        organization: [{ org_id: "ORG-1", org_name: "Unit", file_key: "X" }],
      },
    });
    serviceMocks.runDataFileImport.mockResolvedValue({
      ok: true, elapsedMs: 1, objects: [], issues: [],
    });
    serviceMocks.saveDataImportRelationMapping.mockResolvedValue({
      item: relation,
      createdProperties: [],
    });
    render(
      <DataImportWizard allowFileRelationMapping={false} networkId="kn" onClose={vi.fn()} open />,
    );
    const source = screen.getByText("数据来源").closest("label") as HTMLElement;
    fireEvent.mouseDown(within(source).getByRole("combobox"));
    fireEvent.click(await screen.findByText("上传文件", { selector: ".ant-select-item-option-content" }));
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(["file_key\nX"], "units.csv", { type: "text/csv" })] },
    });
    const next = screen.getByRole("button", { name: "下一步" });
    await waitFor(() => expect(next).toBeEnabled());
    fireEvent.click(next);
    await screen.findByText("导入到对象类", {}, { timeout: 8000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "开始导入" })).toBeEnabled(), {
      timeout: 8000,
    });
    expect(serviceMocks.listDataImportRelationMappings).toHaveBeenCalledWith("kn");
    expect(screen.queryByText("关系映射（连接字段）")).not.toBeInTheDocument();
    expect(screen.queryByText("自动补齐缺失的连接属性")).not.toBeInTheDocument();
    expect(screen.queryByText("有效期字段")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "保存映射" })).not.toBeInTheDocument();
    expect(document.querySelector("[data-relation-rows]")).toHaveAttribute("data-relation-rows", "0");
    fireEvent.click(screen.getByRole("button", { name: "开始导入" }));
    await waitFor(() => expect(serviceMocks.runDataFileImport).toHaveBeenCalledOnce());
    expect(serviceMocks.saveDataImportRelationMapping).not.toHaveBeenCalled();
  }, 30_000);

  it("imports the selected object type even when preview suggested an unmatched second type", async () => {
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    const dataset = datasetFor("weather", "天气数据集", "weather-table", "天气工作表", 50);
    serviceMocks.listDataImportDatasets.mockResolvedValue([dataset]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([
      {
        id: "has_weather_data",
        name: "拥有",
        sourceObjectTypeId: "military_harbor",
        targetObjectTypeId: "weather_data",
        sourceProperty: "id",
        targetProperty: "id",
      },
    ]);
    serviceMocks.listObjectTypeInstancesForMount.mockResolvedValue({
      rows: [{ id: "PORT_SUAO", name: "苏澳中正军港" }],
      total: 1,
    });
    serviceMocks.saveDataImportRelationMapping.mockResolvedValue({
      createdProperties: [
        {
          objectTypeId: "weather_data",
          objectTypeName: "气象数据",
          propertyName: "military_harbor_ref",
          side: "target",
        },
      ],
      item: {
        id: "has_weather_data",
        name: "拥有",
        sourceObjectTypeId: "military_harbor",
        targetObjectTypeId: "weather_data",
        sourceProperty: "id",
        targetProperty: "military_harbor_ref",
      },
    });
    serviceMocks.previewDataImport.mockResolvedValue({
      ...previewFor("officers"),
      dataset: {
        ...previewFor("officers").dataset,
        id: "weather",
        name: "天气数据集",
        recordCount: 50,
        targetTable: "天气工作表",
      },
      mapping: {
        identityMode: "system",
        objects: [
          {
            objectTypeId: "weather_data",
            objectTypeName: "气象数据",
            fields: [
              { sourceColumn: "日期", propertyName: "date", type: "datetime" },
              {
                sourceColumn: "平均气温",
                propertyName: "avg_temperature",
                type: "number",
              },
            ],
          },
          {
            objectTypeId: "sea_state_data",
            objectTypeName: "海况数据",
            fields: [
              { sourceColumn: "日期", propertyName: "date", type: "datetime" },
              { sourceColumn: "最大浪高", propertyName: "max_wave_height", type: "number" },
            ],
          },
        ],
      },
      objectTypes: [
        {
          id: "weather_data",
          name: "气象数据",
          primaryKey: "date",
          properties: [
            { name: "date", displayName: "日期", type: "datetime" },
            { name: "avg_temperature", displayName: "平均气温", type: "number" },
          ],
        },
        {
          id: "sea_state_data",
          name: "海况数据",
          primaryKey: "date",
          properties: [
            { name: "date", displayName: "日期", type: "datetime" },
            { name: "max_wave_height", displayName: "最大浪高", type: "number" },
          ],
        },
        {
          id: "military_harbor",
          name: "军港",
          primaryKey: "id",
          properties: [
            { name: "id", displayName: "ID", type: "string" },
            { name: "name", displayName: "名称", type: "string" },
          ],
        },
      ],
      sourceFields: [
        { name: "日期", type: "datetime", samples: ["2025-08-31"] },
        { name: "平均气温", type: "number", samples: ["27.9"] },
        { name: "最大浪高", type: "number", samples: ["0.6"] },
      ],
      stats: {
        rows: 50,
        documents: 50,
        skipped: 0,
        issueCount: 0,
        byObjectType: { weather_data: 50, sea_state_data: 0 },
      },
      documents: {
        weather_data: [{ date: "2025-08-31", avg_temperature: 27.9 }],
        sea_state_data: [],
      },
    });
    serviceMocks.runDataImport.mockResolvedValue({
      ok: true,
      networkId: "weather-network",
      datasetId: "weather",
      startedAt: "2026-12-24T00:00:00.000Z",
      finishedAt: "2026-12-24T00:00:01.000Z",
      elapsedMs: 1000,
      objects: [
        {
          objectTypeId: "weather_data",
          objectTypeName: "气象数据",
          written: 50,
          failed: 0,
          bound: true,
        },
      ],
      issues: [],
    });

    render(
      <DataImportWizard
        initialObjectTypeId="weather_data"
        networkId="weather-network"
        onClose={vi.fn()}
        open
      />,
    );

    const datasetField = (await screen.findByText("数据集", {}, { timeout: 5000 })).closest(
      "label",
    ) as HTMLElement;
    fireEvent.mouseDown(within(datasetField).getByRole("combobox"));
    fireEvent.click(
      await screen.findByText("天气数据集（50 条）", {
        selector: ".ant-select-item-option-content",
      }),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "下一步" })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));

    const relatedEntityLabel = await screen.findByText("关联已有实体（可选）", {}, { timeout: 8000 });
    const relatedEntityField = relatedEntityLabel.closest("div") as HTMLElement;
    fireEvent.mouseDown(within(relatedEntityField).getAllByRole("combobox")[0]);
    fireEvent.click(
      await screen.findByText("拥有 · 军港", {
        selector: ".ant-select-item-option-content",
      }),
    );
    await waitFor(() =>
      expect(serviceMocks.listObjectTypeInstancesForMount).toHaveBeenCalledWith(
        "weather-network",
        "military_harbor",
        { limit: 100 },
      ),
    );
    expect(screen.getByRole("button", { name: "开始导入" })).toBeDisabled();
    fireEvent.mouseDown(within(relatedEntityField).getAllByRole("combobox")[1]);
    fireEvent.click(
      await screen.findByText("苏澳中正军港（PORT_SUAO）", {
        selector: ".ant-select-item-option-content",
      }),
    );
    expect(
      await screen.findByText(
        "将关联到 苏澳中正军港（PORT_SUAO），写入 气象数据.military_harbor_ref",
      ),
    ).toBeInTheDocument();

    const startImportButton = await screen.findByRole("button", { name: "开始导入" });
    await waitFor(() => expect(startImportButton).toBeEnabled());
    fireEvent.click(startImportButton);

    await waitFor(() => expect(serviceMocks.runDataImport).toHaveBeenCalled());
    expect(serviceMocks.saveDataImportRelationMapping).toHaveBeenCalledWith({
      networkId: "weather-network",
      relationTypeId: "has_weather_data",
      sourceProperty: "id",
      targetProperty: "military_harbor_ref",
      autoCreate: true,
      validFromProperty: "",
      validToProperty: "",
    });
    const importCall = serviceMocks.runDataImport.mock.calls.at(-1)?.[0] as
      | {
          mapping?: {
            objects?: Array<{
              fields?: Array<{
                fixedValue?: string;
                propertyName: string;
              }>;
              objectTypeId: string;
            }>;
          };
        }
      | undefined;
    expect(importCall).toMatchObject({ options: { writeMode: "upsert" } });
    expect(importCall?.mapping?.objects?.map((item) => item.objectTypeId)).toEqual([
      "weather_data",
    ]);
    expect(
      importCall?.mapping?.objects?.[0]?.fields?.find(
        (field) => field.propertyName === "military_harbor_ref",
      ),
    ).toMatchObject({
      fixedValue: "PORT_SUAO",
      propertyName: "military_harbor_ref",
    });
  }, 30_000);

  it("sends the explicit project routing mode for a wide observation sheet", async () => {
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      datasetFor("wide", "综合观测", "wide-table", "左营港综合观测", 50),
    ]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);
    const widePreview = {
      ...previewFor("officers"),
      dataset: {
        ...previewFor("officers").dataset,
        id: "wide",
        name: "综合观测",
        recordCount: 50,
        targetTable: "左营港综合观测",
      },
      mapping: {
        identityMode: "system",
        routingMode: "project",
        objects: [
          {
            objectTypeId: "weather_data",
            objectTypeName: "气象数据",
            fields: [
              { sourceColumn: "日期", propertyName: "date", type: "datetime" },
              { sourceColumn: "平均气温", propertyName: "avg_temperature", type: "number" },
              { sourceColumn: "平均风速", propertyName: "avg_wind_speed", type: "number" },
            ],
          },
          {
            objectTypeId: "sea_state_data",
            objectTypeName: "海况数据",
            fields: [
              { sourceColumn: "日期", propertyName: "date", type: "datetime" },
              { sourceColumn: "最大浪高", propertyName: "max_wave_height", type: "number" },
              { sourceColumn: "最大浪周期", propertyName: "max_wave_period", type: "number" },
            ],
          },
        ],
      },
      objectTypes: [
        {
          id: "weather_data",
          name: "气象数据",
          primaryKey: "date",
          properties: [
            { name: "date", displayName: "日期", type: "datetime" },
            { name: "avg_temperature", displayName: "平均气温", type: "number" },
            { name: "avg_wind_speed", displayName: "平均风速", type: "number" },
          ],
        },
        {
          id: "sea_state_data",
          name: "海况数据",
          primaryKey: "date",
          properties: [
            { name: "date", displayName: "日期", type: "datetime" },
            { name: "max_wave_height", displayName: "最大浪高", type: "number" },
            { name: "max_wave_period", displayName: "最大浪周期", type: "number" },
          ],
        },
      ],
      sourceFields: [
        { name: "日期", type: "datetime", samples: ["2025-08-31"] },
        { name: "平均气温", type: "number", samples: ["27.9"] },
        { name: "平均风速", type: "number", samples: ["7.1"] },
        { name: "最大浪高", type: "number", samples: ["0.6"] },
        { name: "最大浪周期", type: "number", samples: ["7.5"] },
      ],
      stats: {
        rows: 50,
        documents: 100,
        skipped: 0,
        issueCount: 0,
        byObjectType: { weather_data: 50, sea_state_data: 50 },
      },
      documents: {
        weather_data: [{ date: "2025-08-31", avg_temperature: 27.9, avg_wind_speed: 7.1 }],
        sea_state_data: [{ date: "2025-08-31", max_wave_height: 0.6, max_wave_period: 7.5 }],
      },
    };
    serviceMocks.previewDataImport.mockResolvedValue(widePreview);
    serviceMocks.runDataImport.mockResolvedValue({
      ok: true,
      networkId: "wide-network",
      datasetId: "wide",
      startedAt: "2026-12-24T00:00:00.000Z",
      finishedAt: "2026-12-24T00:00:01.000Z",
      elapsedMs: 1000,
      objects: [
        {
          objectTypeId: "weather_data",
          objectTypeName: "气象数据",
          written: 50,
          failed: 0,
          bound: true,
        },
        {
          objectTypeId: "sea_state_data",
          objectTypeName: "海况数据",
          written: 50,
          failed: 0,
          bound: true,
        },
      ],
      issues: [],
    });

    render(<DataImportWizard networkId="wide-network" onClose={vi.fn()} open />);

    const datasetField = (await screen.findByText("数据集", {}, { timeout: 5000 })).closest(
      "label",
    ) as HTMLElement;
    fireEvent.mouseDown(within(datasetField).getByRole("combobox"));
    fireEvent.click(
      await screen.findByText("综合观测（50 条）", {
        selector: ".ant-select-item-option-content",
      }),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "下一步" })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));

    expect(
      await screen.findByRole(
        "radio",
        { name: "宽表投影到多个对象类" },
        { timeout: 5000 },
      ),
    ).toHaveAttribute("checked");
    expect(screen.queryByText("实例身份策略")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /系统自动编号/ })).not.toBeInTheDocument();
    await waitFor(
      () => expect(serviceMocks.previewDataImport.mock.calls.at(-1)?.[0].mapping?.routingMode).toBe("project"),
      { timeout: 8000 },
    );
    const startImport = () => screen.getByRole("button", { name: "开始导入" });
    await waitFor(() => expect(startImport()).toBeEnabled(), { timeout: 5000 });
    fireEvent.click(startImport());

    await waitFor(() => expect(serviceMocks.runDataImport).toHaveBeenCalled());
    const importCall = serviceMocks.runDataImport.mock.calls.at(-1)?.[0] as {
      mapping?: { routingMode?: string; objects?: Array<{ objectTypeId: string }> };
    };
    expect(importCall.mapping).not.toHaveProperty("identityMode");
    expect(importCall.mapping?.routingMode).toBe("project");
    expect(importCall.mapping?.objects?.map((item) => item.objectTypeId)).toEqual([
      "weather_data",
      "sea_state_data",
    ]);
  }, 30_000);

  it("configures a different related entity for each worksheet in a batch import", async () => {
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    const baseDataset = datasetFor(
      "weather-batch",
      "台湾海军数据",
      "suao-table",
      "苏澳中正军港",
      50,
    );
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      {
        ...baseDataset,
        tables: [
          baseDataset.tables[0],
          {
            ...baseDataset.tables[0],
            id: "zuoying-table",
            displayName: "左营军港",
            isDefault: false,
            slug: "zuoying-table",
          },
        ],
      },
    ]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([
      {
        id: "has_weather_data",
        name: "拥有",
        sourceObjectTypeId: "military_harbor",
        targetObjectTypeId: "weather_data",
        sourceProperty: "id",
        targetProperty: "id",
      },
    ]);
    serviceMocks.listObjectTypeInstancesForMount.mockResolvedValue({
      rows: [
        { id: "H_SUAO", name: "海军苏澳军港" },
        { id: "H_ZUOYING", name: "海军左营军港" },
      ],
      total: 2,
    });
    serviceMocks.saveDataImportRelationMapping.mockResolvedValue({
      createdProperties: [
        {
          objectTypeId: "weather_data",
          objectTypeName: "气象数据",
          propertyName: "military_harbor_ref",
          side: "target",
        },
      ],
      item: {
        id: "has_weather_data",
        name: "拥有",
        sourceObjectTypeId: "military_harbor",
        targetObjectTypeId: "weather_data",
        sourceProperty: "id",
        targetProperty: "military_harbor_ref",
      },
    });
    const weatherPreview = {
      ...previewFor("officers"),
      dataset: {
        ...previewFor("officers").dataset,
        id: "weather-batch",
        name: "台湾海军数据",
        recordCount: 50,
        targetTable: "苏澳中正军港",
      },
      mapping: {
        identityMode: "system",
        objects: [
          {
            objectTypeId: "weather_data",
            objectTypeName: "气象数据",
            fields: [
              { sourceColumn: "日期", propertyName: "date", type: "datetime" },
              { sourceColumn: "平均气温", propertyName: "avg_temperature", type: "number" },
            ],
          },
          {
            objectTypeId: "sea_state_data",
            objectTypeName: "海况数据",
            fields: [{ sourceColumn: "最大浪高", propertyName: "max_wave_height", type: "number" }],
          },
        ],
      },
      objectTypes: [
        {
          id: "weather_data",
          name: "气象数据",
          primaryKey: "id",
          properties: [
            { name: "date", displayName: "日期", type: "datetime" },
            { name: "avg_temperature", displayName: "平均气温", type: "number" },
          ],
        },
        {
          id: "sea_state_data",
          name: "海况数据",
          primaryKey: "id",
          properties: [{ name: "max_wave_height", displayName: "最大浪高", type: "number" }],
        },
        {
          id: "military_harbor",
          name: "军港",
          primaryKey: "id",
          properties: [
            { name: "id", displayName: "ID", type: "string" },
            { name: "name", displayName: "名称", type: "string" },
          ],
        },
      ],
      sourceFields: [
        { name: "日期", type: "datetime", samples: ["2025-08-31"] },
        { name: "平均气温", type: "number", samples: ["27.9"] },
        { name: "最大浪高", type: "number", samples: ["0.6"] },
      ],
      stats: {
        rows: 50,
        documents: 50,
        skipped: 0,
        issueCount: 0,
        byObjectType: { weather_data: 50, sea_state_data: 0 },
      },
      documents: {
        weather_data: [{ date: "2025-08-31", avg_temperature: 27.9 }],
        sea_state_data: [],
      },
    };
    serviceMocks.previewDataImport.mockResolvedValue(weatherPreview);
    serviceMocks.runDataImport.mockResolvedValue({
      ok: true,
      networkId: "weather-network",
      datasetId: "weather-batch",
      startedAt: "2026-12-24T00:00:00.000Z",
      finishedAt: "2026-12-24T00:00:01.000Z",
      elapsedMs: 1000,
      objects: [
        {
          objectTypeId: "weather_data",
          objectTypeName: "气象数据",
          written: 50,
          failed: 0,
          bound: true,
        },
      ],
      issues: [],
    });

    render(<DataImportWizard networkId="weather-network" onClose={vi.fn()} open />);

    const datasetField = (await screen.findByText("数据集", {}, { timeout: 5000 })).closest(
      "label",
    ) as HTMLElement;
    fireEvent.mouseDown(within(datasetField).getByRole("combobox"));
    fireEvent.click(
      await screen.findByText("台湾海军数据（50 条）", {
        selector: ".ant-select-item-option-content",
      }),
    );
    await waitFor(() => expect(screen.getByText("已选 1 / 2 张工作表")).toBeInTheDocument());

    const sheetField = screen.getByText("工作表").closest("label") as HTMLElement;
    fireEvent.mouseDown(within(sheetField).getByRole("combobox"));
    const sheetDropdown = await waitFor(() => {
      const result = document.querySelector(
        ".ant-select-dropdown:not(.ant-select-dropdown-hidden)",
      );
      expect(result).not.toBeNull();
      return result as HTMLElement;
    });
    fireEvent.click(within(sheetDropdown).getByText("左营军港（50 条）"));
    await waitFor(() => expect(screen.getByText("已选 2 / 2 张工作表")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "批量导入 2 个工作表" }));
    const batchTitle = await screen.findByText("批量配置工作表关联（可选）");
    const batchModal = batchTitle.closest(".ant-modal") as HTMLElement;

    fireEvent.mouseDown(within(batchModal).getAllByRole("combobox")[0]);
    const relationDropdown = await waitFor(() => {
      const result = document.querySelector(
        ".ant-select-dropdown:not(.ant-select-dropdown-hidden)",
      );
      expect(result).not.toBeNull();
      return result as HTMLElement;
    });
    fireEvent.click(within(relationDropdown).getByText("拥有 · 军港"));
    await waitFor(() =>
      expect(serviceMocks.listObjectTypeInstancesForMount).toHaveBeenCalledWith(
        "weather-network",
        "military_harbor",
        { limit: 100 },
      ),
    );
    fireEvent.mouseDown(within(batchModal).getAllByRole("combobox")[1]);
    const suaoDropdown = await waitFor(() => {
      const result = document.querySelector(
        ".ant-select-dropdown:not(.ant-select-dropdown-hidden)",
      );
      expect(result).not.toBeNull();
      return result as HTMLElement;
    });
    fireEvent.click(within(suaoDropdown).getByText("海军苏澳军港（H_SUAO）"));

    fireEvent.mouseDown(within(batchModal).getAllByRole("combobox")[2]);
    const relationDropdown2 = await waitFor(() => {
      const result = document.querySelector(
        ".ant-select-dropdown:not(.ant-select-dropdown-hidden)",
      );
      expect(result).not.toBeNull();
      return result as HTMLElement;
    });
    fireEvent.click(within(relationDropdown2).getByText("拥有 · 军港"));
    fireEvent.mouseDown(within(batchModal).getAllByRole("combobox")[3]);
    const zuoyingDropdown = await waitFor(() => {
      const result = document.querySelector(
        ".ant-select-dropdown:not(.ant-select-dropdown-hidden)",
      );
      expect(result).not.toBeNull();
      return result as HTMLElement;
    });
    fireEvent.click(within(zuoyingDropdown).getByText("海军左营军港（H_ZUOYING）"));

    const batchImportButton = within(batchModal).getByRole("button", {
      name: "导入 2 张工作表",
    });
    await waitFor(() => expect(batchImportButton).not.toBeDisabled());
    fireEvent.click(batchImportButton);
    await waitFor(() => expect(serviceMocks.runDataImport).toHaveBeenCalledTimes(2));

    const calls = serviceMocks.runDataImport.mock.calls as Array<
      [
        {
          mapping?: {
            objects?: Array<{
              fields?: Array<{ fixedValue?: string; propertyName: string }>;
            }>;
          };
        },
      ]
    >;
    expect(
      calls.map(
        ([input]) =>
          input.mapping?.objects?.[0]?.fields?.find(
            (field) => field.propertyName === "military_harbor_ref",
          )?.fixedValue,
      ),
    ).toEqual(["H_SUAO", "H_ZUOYING"]);
    expect(serviceMocks.saveDataImportRelationMapping).toHaveBeenCalledTimes(1);
  }, 30_000);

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
      {
        leftDatasetId: "officers",
        leftLabel: "军官履历",
        rightDatasetId: "orgs",
        rightLabel: "组织架构",
        leftColumn: "创建人",
        rightColumn: "创建人",
        column: "创建人 → 创建人",
        matchRate: 0.8,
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
        objects: [
          {
            objectTypeId: datasetId,
            objectTypeName: datasetId,
            written: 1,
            failed: 0,
            bound: true,
          },
        ],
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

    const onImported = vi.fn();
    render(
      <DataImportWizard networkId="navy_org_ship" onClose={vi.fn()} onImported={onImported} open />,
    );

    const multiButton = await screen.findByRole(
      "button",
      { name: "导入多个（自选）" },
      { timeout: 5000 },
    );
    expect(screen.queryByRole("button", { name: /批量导入全部数据集/ })).not.toBeInTheDocument();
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
    expect(screen.getAllByText(/Sheet 连接：/)).toHaveLength(2);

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
    expect(
      await screen.findByRole("button", { name: /完\s*成/ }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(onImported).toHaveBeenCalled();
    const importedReport = onImported.mock.calls[0]?.[0] as {
      objects: Array<{ bound: boolean }>;
    };
    expect(importedReport.objects.every((item) => item.bound)).toBe(true);
  }, 30_000);

  it("prefers the newest dataset and warns when duplicate object mappings exist", async () => {
    const dataset = (id: string, name: string, lastIngestedAt: string) => ({
      id,
      name,
      dataType: "tabular",
      description: "",
      recordCount: 4,
      targetTable: name,
      lastIngestedAt,
      defaultTableId: id,
      tables: [
        {
          id,
          datasetId: id,
          displayName: name,
          slug: id,
          isDefault: true,
          tableType: "table",
          schemaSignature: "",
          fieldSchema: [],
          recordCount: 4,
          currentVersionNumber: 1,
          tableRevision: 1,
        },
      ],
    });
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      dataset("orders-old", "订单旧数据", "2026-12-21T09:00:00Z"),
      dataset("orders-new", "订单新数据", "2026-12-22T09:00:00Z"),
    ]);
    serviceMocks.listDataImportSheets.mockResolvedValue([]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);
    serviceMocks.fetchSheetLinks.mockResolvedValue([]);
    serviceMocks.previewDataImport.mockImplementation(({ datasetId }: { datasetId: string }) => {
      const preview = previewFor("officers");
      return Promise.resolve({
        ...preview,
        dataset: {
          ...preview.dataset,
          id: datasetId,
          name: datasetId === "orders-new" ? "订单新数据" : "订单旧数据",
        },
        mapping: {
          ...preview.mapping,
          objects: preview.mapping.objects.map((item) => ({
            ...item,
            objectTypeId: "order",
            objectTypeName: "订单",
          })),
        },
        objectTypes: preview.objectTypes.map((item) => ({
          ...item,
          id: "order",
          name: "订单",
        })),
      });
    });

    render(<DataImportWizard networkId="orders" onClose={vi.fn()} open />);

    fireEvent.click(
      await screen.findByRole("button", { name: "智能导入（预检）" }, { timeout: 5000 }),
    );
    await screen.findByText("订单旧数据");
    await screen.findByText("订单新数据");
    await waitFor(() => expect(screen.getByText("已选 1 / 2 个数据集")).toBeInTheDocument());

    const oldRow = screen.getByText("订单旧数据").closest("div")!;
    const newRow = screen.getByText("订单新数据").closest("div")!;
    expect(within(oldRow).getByRole("checkbox")).not.toBeChecked();
    expect(within(newRow).getByRole("checkbox")).toBeChecked();
    expect(
      screen.getByText("发现多份可写入「订单」的数据集，已按同一入库批次优先勾选一组，请核对。"),
    ).toBeInTheDocument();
  }, 30_000);

  it("does not mark unrelated datasets as importable when their primary keys do not match", async () => {
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      datasetFor("navy", "海军", "navy-table", "海军", 50),
      datasetFor("orders", "订单", "orders-table", "订单", 5),
    ]);
    serviceMocks.previewDataImport.mockImplementation(({ datasetId }: { datasetId: string }) => {
      if (datasetId === "navy") {
        return Promise.resolve({
          ...previewFor("officers"),
          dataset: {
            ...previewFor("officers").dataset,
            id: "navy",
            name: "海军",
          },
          mapping: {
            identityMode: "system",
            objects: [
              {
                objectTypeId: "exception",
                objectTypeName: "履约异常",
                fields: [
                  {
                    sourceColumn: "类型代码",
                    propertyName: "exception_type",
                    type: "string",
                  },
                ],
              },
              {
                objectTypeId: "warehouse",
                objectTypeName: "仓库",
                fields: [
                  {
                    sourceColumn: "状态说明",
                    propertyName: "status",
                    type: "string",
                  },
                ],
              },
            ],
          },
          objectTypes: [
            {
              id: "exception",
              name: "履约异常",
              primaryKey: "exception_id",
              properties: [
                { name: "exception_id", displayName: "异常ID", type: "string" },
                { name: "exception_type", displayName: "类型", type: "string" },
              ],
            },
            {
              id: "warehouse",
              name: "仓库",
              primaryKey: "warehouse_id",
              properties: [
                { name: "warehouse_id", displayName: "仓库ID", type: "string" },
                { name: "status", displayName: "状态", type: "string" },
              ],
            },
          ],
        });
      }
      return Promise.resolve({
        ...previewFor("officers"),
        dataset: {
          ...previewFor("officers").dataset,
          id: "orders",
          name: "订单",
        },
        mapping: {
          identityMode: "system",
          objects: [
            {
              objectTypeId: "order",
              objectTypeName: "订单",
              fields: [
                { sourceColumn: "order_id", propertyName: "order_id", type: "string" },
                { sourceColumn: "status", propertyName: "status", type: "string" },
              ],
            },
          ],
        },
        objectTypes: [
          {
            id: "order",
            name: "订单",
            primaryKey: "order_id",
            properties: [
              { name: "order_id", displayName: "订单号", type: "string" },
              { name: "status", displayName: "状态", type: "string" },
            ],
          },
        ],
      });
    });
    serviceMocks.fetchSheetLinks.mockResolvedValue([
      {
        leftDatasetId: "navy",
        leftLabel: "海军",
        rightDatasetId: "orders",
        rightLabel: "订单",
        leftColumn: "当前单位",
        rightColumn: "订单号",
        column: "当前单位 → 订单号",
        matchRate: 0.95,
      },
    ]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);

    render(<DataImportWizard networkId="orders" onClose={vi.fn()} open />);

    fireEvent.click(
      await screen.findByRole("button", { name: "智能导入（预检）" }, { timeout: 5000 }),
    );
    await screen.findByText("订单");
    expect(screen.queryByText("海军")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "显示不兼容数据集（1 个）" }));
    await screen.findByText("海军");
    const navyRow = screen.getByText("海军").closest('[class*="preflightRow"]') as HTMLElement;

    expect(within(navyRow).getByText(/无可写入对象类/)).toBeInTheDocument();
    expect(within(navyRow).getByRole("checkbox")).toBeDisabled();
    expect(screen.getByText("已选 1 / 1 个数据集")).toBeInTheDocument();
    expect(screen.queryByText(/→ 海军/)).not.toBeInTheDocument();
  }, 30_000);

  it("lets the user select multiple worksheets from one dataset and imports only those worksheets", async () => {
    const baseTable = datasetFor("orders", "订单业务", "orders-table", "订单", 30).tables[0];
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      {
        ...datasetFor("orders", "订单业务", "orders-table", "订单", 35),
        tables: [
          baseTable,
          {
            ...baseTable,
            id: "customers-table",
            slug: "customers-table",
            displayName: "客户",
            isDefault: false,
            recordCount: 5,
          },
          {
            ...baseTable,
            id: "unused-table",
            slug: "unused-table",
            displayName: "不导入",
            isDefault: false,
            recordCount: 12,
          },
        ],
      },
    ]);
    serviceMocks.listDataImportSheets.mockResolvedValue([]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);
    serviceMocks.fetchSheetLinks.mockResolvedValue([]);
    serviceMocks.previewDataImport.mockImplementation(({ tableId }: { tableId?: string }) => {
      if (tableId === "customers-table") {
        return Promise.resolve({
          ...previewFor("officers"),
          mapping: {
            identityMode: "system",
            objects: [
              {
                objectTypeId: "customer",
                objectTypeName: "客户",
                fields: [{ sourceColumn: "客户ID", propertyName: "customer_id", type: "string" }],
              },
            ],
          },
          objectTypes: [
            {
              id: "customer",
              name: "客户",
              primaryKey: "customer_id",
              properties: [{ name: "customer_id", displayName: "客户ID", type: "string" }],
            },
          ],
        });
      }
      return Promise.resolve(previewFor("officers"));
    });
    serviceMocks.runDataImport.mockImplementation(({ tableId }: { tableId?: string }) =>
      Promise.resolve({
        ok: true,
        networkId: "orders",
        datasetId: "orders",
        startedAt: "2026-12-24T00:00:00.000Z",
        finishedAt: "2026-12-24T00:00:01.000Z",
        elapsedMs: 1000,
        objects: [
          {
            objectTypeId: String(tableId),
            objectTypeName: tableId === "customers-table" ? "客户" : "订单",
            written: tableId === "customers-table" ? 5 : 30,
            failed: 0,
            bound: true,
          },
        ],
        issues: [],
      }),
    );

    render(<DataImportWizard networkId="orders" onClose={vi.fn()} open />);

    const datasetField = (await screen.findByText("数据集", {}, { timeout: 5000 })).closest(
      "label",
    ) as HTMLElement;
    fireEvent.mouseDown(within(datasetField).getByRole("combobox"));
    fireEvent.click(
      await screen.findByText("订单业务（35 条）", {
        selector: ".ant-select-item-option-content",
      }),
    );

    await waitFor(() => expect(screen.getByText("已选 1 / 3 张工作表")).toBeInTheDocument());
    const sheetField = screen.getByText("工作表").closest("label") as HTMLElement;
    fireEvent.mouseDown(within(sheetField).getByRole("combobox"));
    const dropdown = await waitFor(() => {
      const result = document.querySelector(
        ".ant-select-dropdown:not(.ant-select-dropdown-hidden)",
      );
      expect(result).not.toBeNull();
      return result as HTMLElement;
    });
    fireEvent.click(within(dropdown).getByText("客户（5 条）"));

    await waitFor(() => expect(screen.getByText("已选 2 / 3 张工作表")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "下一步" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "批量导入 2 个工作表" }));
    const batchImportButton = await screen.findByRole("button", {
      name: "导入 2 张工作表",
    });
    await waitFor(() => expect(batchImportButton).not.toBeDisabled());
    fireEvent.click(batchImportButton);

    await waitFor(() => expect(serviceMocks.runDataImport).toHaveBeenCalledTimes(2), {
      timeout: 5000,
    });
    expect(
      (serviceMocks.previewDataImport.mock.calls as Array<[{ tableId?: string }]>).map(
        ([input]) => input.tableId,
      ),
    ).toEqual(["orders-table", "customers-table"]);
    expect(
      (serviceMocks.runDataImport.mock.calls as Array<[{ tableId?: string }]>).map(
        ([input]) => input.tableId,
      ),
    ).toEqual(["orders-table", "customers-table"]);
    expect(
      await screen.findByRole("button", { name: /完\s*成/ }, { timeout: 5000 }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回重新选择" }));
    expect(await screen.findByText("数据来源")).toBeInTheDocument();
  }, 30_000);

  it("returns to source selection after a failed batch import instead of opening an empty mapping step", async () => {
    const baseTable = datasetFor("orders", "订单业务", "orders-table", "订单", 30).tables[0];
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      {
        ...datasetFor("orders", "订单业务", "orders-table", "订单", 35),
        tables: [
          baseTable,
          {
            ...baseTable,
            id: "customers-table",
            slug: "customers-table",
            displayName: "客户",
            isDefault: false,
            recordCount: 5,
          },
        ],
      },
    ]);
    serviceMocks.listDataImportSheets.mockResolvedValue([]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);
    serviceMocks.fetchSheetLinks.mockResolvedValue([]);
    serviceMocks.previewDataImport.mockImplementation(({ tableId }: { tableId?: string }) =>
      Promise.resolve(
        tableId === "customers-table"
          ? {
              ...previewFor("officers"),
              mapping: { identityMode: "system", objects: [] },
              objectTypes: [],
            }
          : previewFor("officers"),
      ),
    );
    serviceMocks.runDataImport.mockResolvedValue({
      ok: true,
      networkId: "orders",
      datasetId: "orders",
      startedAt: "2026-12-24T00:00:00.000Z",
      finishedAt: "2026-12-24T00:00:01.000Z",
      elapsedMs: 1000,
      objects: [
        {
          objectTypeId: "officer",
          objectTypeName: "订单",
          written: 30,
          failed: 0,
          bound: true,
        },
      ],
      issues: [],
    });

    render(<DataImportWizard networkId="orders" onClose={vi.fn()} open />);

    const datasetField = (await screen.findByText("数据集", {}, { timeout: 5000 })).closest(
      "label",
    ) as HTMLElement;
    fireEvent.mouseDown(within(datasetField).getByRole("combobox"));
    fireEvent.click(
      await screen.findByText("订单业务（35 条）", {
        selector: ".ant-select-item-option-content",
      }),
    );
    await waitFor(() => expect(screen.getByText("已选 1 / 2 张工作表")).toBeInTheDocument());

    const sheetField = screen.getByText("工作表").closest("label") as HTMLElement;
    fireEvent.mouseDown(within(sheetField).getByRole("combobox"));
    const dropdown = await waitFor(() => {
      const result = document.querySelector(
        ".ant-select-dropdown:not(.ant-select-dropdown-hidden)",
      );
      expect(result).not.toBeNull();
      return result as HTMLElement;
    });
    fireEvent.click(within(dropdown).getByText("客户（5 条）"));
    await waitFor(() => expect(screen.getByText("已选 2 / 2 张工作表")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "批量导入 2 个工作表" }));
    const batchImportButton = await screen.findByRole("button", {
      name: "导入 2 张工作表",
    });
    await waitFor(() => expect(batchImportButton).not.toBeDisabled());
    fireEvent.click(batchImportButton);

    expect(
      await screen.findByText("导入完成，但存在失败数据", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回重新选择" }));

    expect(await screen.findByText("数据来源")).toBeInTheDocument();
    expect(screen.getByText("数据集")).toBeInTheDocument();
  }, 30_000);

  it("opens the selected dataset and worksheet when using the recommended wide table", async () => {
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      datasetFor("wide", "宽表数据集", "wide-table", "宽表工作表", 8),
      datasetFor("customers", "客户", "customers-table", "客户", 2),
    ]);
    serviceMocks.previewDataImport.mockImplementation(({ datasetId }: { datasetId: string }) => {
      if (datasetId === "wide") {
        return Promise.resolve({
          ...previewFor("officers"),
          dataset: { ...previewFor("officers").dataset, id: "wide", name: "宽表数据集" },
          mapping: {
            identityMode: "system",
            objects: [
              {
                objectTypeId: "order",
                objectTypeName: "订单",
                fields: [
                  { sourceColumn: "order_id", propertyName: "order_id", type: "string" },
                  { sourceColumn: "customer_id", propertyName: "customer_id", type: "string" },
                ],
              },
              {
                objectTypeId: "customer",
                objectTypeName: "客户",
                fields: [
                  { sourceColumn: "customer_id", propertyName: "customer_id", type: "string" },
                ],
              },
            ],
          },
          objectTypes: [
            {
              id: "order",
              name: "订单",
              primaryKey: "order_id",
              properties: [
                { name: "order_id", displayName: "订单号", type: "string" },
                { name: "customer_id", displayName: "客户ID", type: "string" },
              ],
            },
            {
              id: "customer",
              name: "客户",
              primaryKey: "customer_id",
              properties: [{ name: "customer_id", displayName: "客户ID", type: "string" }],
            },
          ],
        });
      }
      return Promise.resolve({
        ...previewFor("orgs"),
        dataset: { ...previewFor("orgs").dataset, id: "customers", name: "客户" },
        mapping: {
          identityMode: "system",
          objects: [
            {
              objectTypeId: "customer",
              objectTypeName: "客户",
              fields: [
                { sourceColumn: "customer_id", propertyName: "customer_id", type: "string" },
              ],
            },
          ],
        },
        objectTypes: [
          {
            id: "customer",
            name: "客户",
            primaryKey: "customer_id",
            properties: [{ name: "customer_id", displayName: "客户ID", type: "string" }],
          },
        ],
      });
    });
    serviceMocks.fetchSheetLinks.mockResolvedValue([]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);

    render(<DataImportWizard networkId="orders" onClose={vi.fn()} open />);

    fireEvent.click(
      await screen.findByRole("button", { name: "智能导入（预检）" }, { timeout: 5000 }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "单独导入宽表" }, { timeout: 5000 }));
    await waitFor(() => expect(screen.getByRole("button", { name: "下一步" })).not.toBeDisabled());
    serviceMocks.previewDataImport.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));

    await waitFor(() =>
      expect(serviceMocks.previewDataImport).toHaveBeenCalledWith(
        expect.objectContaining({
          datasetId: "wide",
          tableId: "wide-table",
        }),
      ),
    );
  }, 30_000);

  it("shows the merged import result instead of leaving an empty step", async () => {
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      datasetFor("officers", "军官履历"),
      datasetFor("orgs", "组织架构"),
    ]);
    serviceMocks.previewDataImport.mockImplementation(({ datasetId }: { datasetId: string }) =>
      Promise.resolve(previewFor(datasetId)),
    );
    serviceMocks.fetchSheetLinks.mockResolvedValue([
      {
        leftDatasetId: "officers",
        leftLabel: "军官履历",
        rightDatasetId: "orgs",
        rightLabel: "组织架构",
        leftColumn: "id",
        rightColumn: "id",
        column: "id",
        matchRate: 1,
      },
    ]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);
    serviceMocks.runMergedDataImport.mockResolvedValue({
      joinKey: "id",
      sourceCount: 2,
      recordCount: 2,
      links: [],
      report: {
        ok: true,
        networkId: "orders",
        datasetId: "merged",
        startedAt: "2026-12-22T09:00:00.000Z",
        finishedAt: "2026-12-22T09:00:01.000Z",
        elapsedMs: 1000,
        objects: [
          {
            objectTypeId: "officer",
            objectTypeName: "军官",
            written: 1,
            failed: 0,
            bound: true,
          },
          {
            objectTypeId: "organization",
            objectTypeName: "组织单位",
            written: 1,
            failed: 0,
            bound: true,
          },
        ],
        issues: [],
      },
    });

    render(<DataImportWizard networkId="orders" onClose={vi.fn()} open />);

    fireEvent.click(
      await screen.findByRole("button", { name: "智能导入（预检）" }, { timeout: 5000 }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "合并导入所选（2 个）" }, { timeout: 5000 }),
    );

    expect(
      await screen.findByRole("button", { name: /完\s*成/ }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText("导入完成，用时 1.0 秒")).toBeInTheDocument();
  }, 30_000);

  it("hides merged import when selected datasets share no join column", async () => {
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "default", name: "默认空间", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([
      datasetFor("officers", "军官履历"),
      datasetFor("orgs", "组织架构"),
    ]);
    serviceMocks.previewDataImport.mockImplementation(({ datasetId }: { datasetId: string }) =>
      Promise.resolve(previewFor(datasetId)),
    );
    serviceMocks.fetchSheetLinks.mockResolvedValue([]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);

    render(<DataImportWizard networkId="orders" onClose={vi.fn()} open />);

    fireEvent.click(
      await screen.findByRole("button", { name: "智能导入（预检）" }, { timeout: 5000 }),
    );
    await waitFor(() => expect(screen.getByText("已选 2 / 2 个数据集")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /合并导入所选/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "导入所选（2 个）" })).toBeInTheDocument();
  }, 30_000);
});
