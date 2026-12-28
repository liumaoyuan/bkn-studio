/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const serviceMocks = vi.hoisted(() => ({
  listDataImportDatasets: vi.fn(),
  listDataImportRelationMappings: vi.fn(),
  listDataImportReportGraphs: vi.fn(),
  listDataImportSpaces: vi.fn(),
  previewDataReportGraph: vi.fn(),
  runDataReportGraphImport: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/data-import.service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/modules/knowledge-network/services/data-import.service")
    >();
  return {
    ...actual,
    listDataImportDatasets: serviceMocks.listDataImportDatasets,
    listDataImportRelationMappings: serviceMocks.listDataImportRelationMappings,
    listDataImportReportGraphs: serviceMocks.listDataImportReportGraphs,
    listDataImportSpaces: serviceMocks.listDataImportSpaces,
    previewDataReportGraph: serviceMocks.previewDataReportGraph,
    runDataReportGraphImport: serviceMocks.runDataReportGraphImport,
  };
});

vi.mock("react-i18next", () => ({
  initReactI18next: { init: vi.fn(), type: "3rdParty" },
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) => {
      const labels: Record<string, string> = {
        "knowledgeNetwork.dataImportCancel": "取消",
        "knowledgeNetwork.dataImportNext": "下一步",
        "knowledgeNetwork.dataImportReportGraph": "报文图谱库",
        "knowledgeNetwork.dataImportReportGraphMeta":
          "{{name}} · {{count}} 份报文；当前按所选记录类型生成导入样例",
        "knowledgeNetwork.dataImportReportGraphOption": "{{name}}（{{count}} 份报文）",
        "knowledgeNetwork.dataImportReportGraphPlaceholder": "请选择要导入的报文图谱库",
        "knowledgeNetwork.dataImportReportGraphRecordType": "图谱记录类型",
        "knowledgeNetwork.dataImportReportGraphRecordTypeAssertion": "关系事实",
        "knowledgeNetwork.dataImportReportGraphRecordTypeEntity": "实体",
        "knowledgeNetwork.dataImportReportGraphRecordTypeEvent": "事件",
        "knowledgeNetwork.dataImportSourceReportGraph": "报文图谱抽取结果",
        "knowledgeNetwork.dataImportSourceType": "数据来源",
        "knowledgeNetwork.dataImportSpace": "数据空间",
        "knowledgeNetwork.dataImportStart": "开始导入",
        "knowledgeNetwork.dataImportTitle": "导入数据",
      };
      return (labels[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
        const value = values[name];
        return typeof value === "string" || typeof value === "number" ? String(value) : "";
      });
    },
  }),
}));

import { DataImportWizard } from "./DataImportWizard";

const preview = {
  dataset: {
    id: "report_graph:graph-1:event",
    name: "台湾海军射击公告 · 事件",
    dataType: "report_graph_event",
    description: "报文图谱抽取结果",
    recordCount: 36,
    targetTable: "事件",
  },
  mapping: {
    identityMode: "system",
    objects: [
      {
        objectTypeId: "shooting_notice",
        objectTypeName: "射击公告",
        fields: [
          { sourceColumn: "event_id", propertyName: "event_id", type: "string" },
          { sourceColumn: "notice_number", propertyName: "notice_number", type: "string" },
        ],
      },
    ],
  },
  objectTypes: [
    {
      id: "shooting_notice",
      name: "射击公告",
      primaryKey: "event_id",
      properties: [
        { name: "event_id", displayName: "公告记录ID", type: "string" },
        { name: "notice_number", displayName: "公告编号", type: "string" },
      ],
    },
  ],
  sourceFields: [
    { name: "event_id", type: "string", samples: ["event-1"] },
    { name: "notice_number", type: "string", samples: ["RCR-18"] },
  ],
  warnings: [],
  stats: { rows: 36, documents: 36, skipped: 0, issueCount: 0 },
  documents: {
    shooting_notice: [{ event_id: "event-1", notice_number: "RCR-18" }],
  },
  issues: [],
};

describe("DataImportWizard report graph source", () => {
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
    Object.values(serviceMocks).forEach((mock) => mock.mockReset());
    serviceMocks.listDataImportSpaces.mockResolvedValue([
      { id: "space-1", name: "tets", databaseLabel: "MariaDB", isDefault: true },
    ]);
    serviceMocks.listDataImportDatasets.mockResolvedValue([]);
    serviceMocks.listDataImportRelationMappings.mockResolvedValue([]);
    serviceMocks.listDataImportReportGraphs.mockResolvedValue([
      {
        id: "graph-1",
        name: "台湾海军射击公告",
        description: "",
        reportCount: 1,
        currentVersionNumber: 1,
      },
    ]);
    serviceMocks.previewDataReportGraph.mockResolvedValue(preview);
    serviceMocks.runDataReportGraphImport.mockResolvedValue({
      ok: true,
      networkId: "network-1",
      datasetId: "report_graph:graph-1:event",
      startedAt: "2026-12-28T00:00:00.000Z",
      finishedAt: "2026-12-28T00:00:01.000Z",
      elapsedMs: 1000,
      objects: [
        {
          objectTypeId: "shooting_notice",
          objectTypeName: "射击公告",
          written: 36,
          failed: 0,
          bound: true,
        },
      ],
      issues: [],
    });
  });

  it("previews and imports report graph events", async () => {
    render(
      <DataImportWizard
        initialObjectTypeId="shooting_notice"
        networkId="network-1"
        onClose={vi.fn()}
        open
      />,
    );

    const sourceField = (await screen.findByText("数据来源")).closest("label") as HTMLElement;
    fireEvent.mouseDown(within(sourceField).getByRole("combobox"));
    fireEvent.click(
      await screen.findByText("报文图谱抽取结果", {
        selector: ".ant-select-item-option-content",
      }),
    );

    await waitFor(() =>
      expect(serviceMocks.listDataImportReportGraphs).toHaveBeenCalledWith("space-1"),
    );
    const graphField = (await screen.findByText("报文图谱库")).closest("label") as HTMLElement;
    fireEvent.mouseDown(within(graphField).getByRole("combobox"));
    fireEvent.click(
      await screen.findByText("台湾海军射击公告（1 份报文）", {
        selector: ".ant-select-item-option-content",
      }),
    );

    const recordTypeField = screen.getByText("图谱记录类型").closest("label") as HTMLElement;
    fireEvent.mouseDown(within(recordTypeField).getByRole("combobox"));
    fireEvent.click(
      await screen.findByText("事件", {
        selector: ".ant-select-item-option-content",
      }),
    );

    const next = screen.getByRole("button", { name: "下一步" });
    await waitFor(() => expect(next).not.toBeDisabled());
    fireEvent.click(next);

    await waitFor(() =>
      expect(serviceMocks.previewDataReportGraph).toHaveBeenCalledWith({
        spaceId: "space-1",
        networkId: "network-1",
        graphId: "graph-1",
        recordType: "event",
      }),
    );

    const importButton = await screen.findByRole("button", { name: "开始导入" });
    await waitFor(() => expect(importButton).not.toBeDisabled());
    fireEvent.click(importButton);

    await waitFor(() =>
      expect(serviceMocks.runDataReportGraphImport).toHaveBeenCalledWith(
        expect.objectContaining({
          spaceId: "space-1",
          networkId: "network-1",
          graphId: "graph-1",
          recordType: "event",
        }),
      ),
    );
  });
});
