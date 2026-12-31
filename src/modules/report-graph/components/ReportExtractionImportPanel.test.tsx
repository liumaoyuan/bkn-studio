/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { strToU8, zipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";

if (!window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }),
    writable: true,
  });
}

const mocks = vi.hoisted(() => ({
  setActiveSpace: vi.fn(),
  listGraphCollections: vi.fn(),
  getRules: vi.fn(),
  getRuleTemplate: vi.fn(),
  uploadRule: vi.fn(),
  inspectUpload: vi.fn(),
  createSpreadsheetMappingDraft: vi.fn(),
  previewRuleDraft: vi.fn(),
  submitBatch: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: {
      success: mocks.success,
      warning: mocks.warning,
      error: mocks.error,
    },
  }),
}));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: {
    setActiveSpace: mocks.setActiveSpace,
    listGraphCollections: mocks.listGraphCollections,
    getRules: mocks.getRules,
    getRuleTemplate: mocks.getRuleTemplate,
    uploadRule: mocks.uploadRule,
    createSpreadsheetMappingDraft: mocks.createSpreadsheetMappingDraft,
    previewRuleDraft: mocks.previewRuleDraft,
  },
}));

vi.mock("@/modules/report-graph/services/report-extraction-batch.service", () => ({
  reportExtractionBatchService: {
    submit: mocks.submitBatch,
  },
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    inspectUpload: mocks.inspectUpload,
  },
}));

import { ReportExtractionImportPanel } from "@/modules/report-graph/components/ReportExtractionImportPanel";

describe("ReportExtractionImportPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listGraphCollections.mockResolvedValue([
      {
        id: "graph-1",
        space_id: "space-1",
        name: "海空情报",
        description: "",
        status: "active",
        is_default: true,
        report_count: 2,
        created_by: "analyst",
        created_at: "2026-12-09T00:00:00Z",
        updated_at: "2026-12-09T00:00:00Z",
      },
    ]);
    mocks.submitBatch.mockResolvedValue({
      batch_id: "batch-1",
      status: "accepted",
      max_files: 20,
      concurrency: 2,
      items: [
        {
          index: 1,
          filename: "report.txt",
          status: "accepted",
          report_id: "report-1",
          run_id: "run-1",
          reused: false,
          error: "",
        },
      ],
    });
    mocks.getRules.mockResolvedValue({
      precedence: ["explicit_user", "default", "builtin_fallback"],
      effective: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-default-rules-v5",
        checksum: "default-checksum",
        name: "平台默认抽取方案",
        content: "# 默认规则",
        rule_format: "default",
      },
      default: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-default-rules-v5",
        checksum: "default-checksum",
        name: "平台默认抽取方案",
        content: "# 默认规则",
        rule_format: "default",
      },
      user_profiles: [
        {
          id: "structured-rule-1",
          name: "舰艇结构化规则",
          file_name: "rules.yaml",
          media_type: "application/yaml",
          checksum: "structured-checksum",
          version: "user-rule-structured-rule-1-v1",
          active: false,
          priority: 0,
          created_by: "analyst",
          created_at: "2026-12-10T00:00:00Z",
          updated_at: "2026-12-10T00:00:00Z",
          content: "{}",
          rule_format: "structured-v1",
          schema_version: "1",
          application_mode: "extend",
          no_agent_compatible: true,
        },
      ],
    });
    mocks.getRuleTemplate.mockResolvedValue({
      filename: "rules.example.yaml",
      content: "schema_version: '1'",
    });
    mocks.uploadRule.mockResolvedValue({
      id: "uploaded-rule-1",
      name: "实测舰艇规则",
      file_name: "rules.yaml",
      media_type: "application/yaml",
      checksum: "uploaded-checksum",
      version: "user-rule-uploaded-rule-1-v1",
      active: false,
      priority: 0,
      created_by: "analyst",
      created_at: "2026-12-10T00:00:00Z",
      updated_at: "2026-12-10T00:00:00Z",
      content: "{}",
      rule_format: "structured-v1",
      schema_version: "1",
      application_mode: "extend",
      no_agent_compatible: true,
    });
    mocks.inspectUpload.mockResolvedValue({
      filename: "activity.csv",
      file_type: "csv",
      media_type: "text/csv",
      size: 100,
      recommended_pipeline: "tabular_standard",
      preview_type: "table",
      columns: ["舰号", "单位", "地点", "开始时间", "结束时间", "活动"],
      rows: [{ 舰号: "101", 地点: "左营港" }],
      metadata: {
        header_fingerprint: "header-fingerprint",
        sheet_name: "Sheet1",
      },
      warnings: [],
      sheets: [
        {
          name: "Sheet1",
          index: 0,
          state: "visible",
          is_active: true,
          columns: ["舰号", "单位", "地点", "开始时间", "结束时间", "活动"],
          rows: [{ 舰号: "101", 地点: "左营港" }],
          metadata: {},
          warnings: [],
          header_mode: "auto",
          header_row: 1,
          data_start_row: 2,
          sheet_title: "",
          preamble_text: [],
          header_candidates: [],
          recommended_header_row: 1,
          header_confidence: 1,
          requires_header_confirmation: false,
          parse_plan: { header_mode: "auto", header_row: 1 },
        },
      ],
      header_mode: "auto",
      header_row: 1,
      data_start_row: 2,
      sheet_title: "",
      preamble_text: [],
      header_candidates: [],
      recommended_header_row: 1,
      header_confidence: 1,
      requires_header_confirmation: false,
      parse_plan: { header_mode: "auto", header_row: 1 },
    });
    mocks.createSpreadsheetMappingDraft.mockResolvedValue({
      mode: "no_agent",
      table_type: "spreadsheet_table",
      pattern: "activity_record",
      adapter: "spreadsheet_table",
      application_mode: "extend",
      document: {},
      content: "schema_version: '1'\nkind: adapter_rule\nadapter: spreadsheet_table\n",
      checksum: "mapped-checksum",
      warnings: [],
      requires_confirmation: true,
      recognized_items: 8,
      header_fingerprint: "header-fingerprint",
      mapped_headers: { ship_no: "舰号", location: "地点" },
      source_rule: {
        profile_id: "",
        version: "draft",
        checksum: "",
        name: "通用军事表格映射规则",
      },
    });
    mocks.previewRuleDraft.mockResolvedValue({
      filename: "activity.csv",
      rule: {
        profile_id: "",
        version: "draft",
        checksum: "mapped-checksum",
        adapter: "spreadsheet_table",
        application_mode: "extend",
        rule_mode: "no_agent",
      },
      metadata: {
        recognized_headers: [{ file: "activity.csv", sheet: "Sheet1", headers: ["舰号", "地点"] }],
        mapped_columns: { ship_no: "舰号", location: "地点" },
      },
      warnings: [],
      counts: {
        records: 1,
        mentions: 2,
        entities: 2,
        relations: 1,
        events: 1,
        dedup: 0,
        skipped_rows: 0,
      },
      samples: [],
    });
  });

  it("submits no-Agent report files as a bounded batch", async () => {
    const onOpenReportGraph = vi.fn();
    const { container } = render(
      <ReportExtractionImportPanel
        canUseAgent
        onOpenAgent={vi.fn()}
        onOpenReportGraph={onOpenReportGraph}
        spaceId="space-1"
        spaceName="测试空间"
      />,
    );

    await waitFor(() => {
      expect(mocks.listGraphCollections).toHaveBeenCalled();
    });
    const modeEntry = screen.getByTestId("report-extraction-mode-entry");
    fireEvent.click(within(modeEntry).getByText("无 Agent 基础抽取"));
    expect(await screen.findByText("当前规则详情")).toBeInTheDocument();
    expect(screen.queryByText("无 Agent 规则选择")).not.toBeInTheDocument();
    expect(screen.getByText("平台默认抽取方案")).toBeInTheDocument();
    expect(screen.getByText("rules-report-extractor-v7")).toBeInTheDocument();
    expect(screen.getByText(/图片同时用 OpenCV/)).toBeInTheDocument();
    const fileInputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const input = fileInputs[fileInputs.length - 1];
    expect(input).not.toBeNull();
    expect(input?.accept).toContain(".csv");
    expect(input?.accept).toContain(".zip");
    expect(input?.accept).toContain(".png");
    const file = new File(["报文正文"], "report.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "开始无 Agent 抽取" }));

    await waitFor(() => {
      expect(mocks.submitBatch).toHaveBeenCalledWith([file], "graph-1", "", "", "");
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: /打开报文图谱查看结果/,
      }),
    );
    expect(onOpenReportGraph).toHaveBeenCalledWith("graph-1", "report-1");
  }, 60_000);

  it("submits the selected structured rule for no-Agent extraction", async () => {
    const { container } = render(
      <ReportExtractionImportPanel
        canUseAgent
        onOpenAgent={vi.fn()}
        onOpenReportGraph={vi.fn()}
        spaceId="space-1"
        spaceName="测试空间"
      />,
    );

    await waitFor(() => {
      expect(mocks.getRules).toHaveBeenCalled();
    });
    const modeEntry = screen.getByTestId("report-extraction-mode-entry");
    fireEvent.click(within(modeEntry).getByText("无 Agent 基础抽取"));
    await screen.findByText("当前规则详情");

    const ruleSelect = screen.getByTestId("no-agent-rule-select-document");
    fireEvent.mouseDown(ruleSelect.querySelector("input[role='combobox']") ?? ruleSelect);
    fireEvent.click(await screen.findByText(/舰艇结构化规则/));

    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const reportInput = inputs[inputs.length - 1];
    const reportFile = new File(["报文正文"], "report.txt", {
      type: "text/plain",
    });
    fireEvent.change(reportInput, { target: { files: [reportFile] } });
    fireEvent.click(screen.getByRole("button", { name: "开始无 Agent 抽取" }));

    await waitFor(() => {
      expect(mocks.submitBatch).toHaveBeenCalledWith(
        [reportFile],
        "graph-1",
        "structured-rule-1",
        "",
        "",
      );
    });
  });

  it("uploads a structured rule using the rule file's declared name", async () => {
    render(
      <ReportExtractionImportPanel
        canUseAgent
        onOpenAgent={vi.fn()}
        onOpenReportGraph={vi.fn()}
        spaceId="space-1"
        spaceName="测试空间"
      />,
    );

    await waitFor(() => {
      expect(mocks.getRules).toHaveBeenCalled();
    });
    const modeEntry = screen.getByTestId("report-extraction-mode-entry");
    fireEvent.click(within(modeEntry).getByText("无 Agent 基础抽取"));
    fireEvent.click(screen.getByRole("button", { name: "管理规则" }));
    await screen.findByText("报文抽取规则与默认方案");
    const ruleInput = document.querySelector<HTMLInputElement>(
      'input[type="file"][accept=".json,.yaml,.yml"]',
    );
    const ruleFile = new File(["schema_version: '1'"], "rules.yaml", {
      type: "application/yaml",
    });
    fireEvent.change(ruleInput!, { target: { files: [ruleFile] } });

    await waitFor(() => {
      expect(mocks.uploadRule).toHaveBeenCalledWith(
        ruleFile,
        "rules.yaml",
        expect.objectContaining({ ruleMode: "no_agent" }),
      );
    });
  });

  it("allows a spreadsheet-table rule for CSV files and submits its profile id", async () => {
    mocks.getRules.mockResolvedValue({
      precedence: ["explicit_user", "default", "builtin_fallback"],
      effective: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-default-rules-v5",
        checksum: "default-checksum",
        name: "平台默认抽取方案",
        content: "# 默认规则",
        rule_format: "default",
      },
      default: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-default-rules-v5",
        checksum: "default-checksum",
        name: "平台默认抽取方案",
        content: "# 默认规则",
        rule_format: "default",
      },
      user_profiles: [
        {
          id: "sheet-rule-1",
          name: "舰艇活动通用表规则",
          file_name: "table.yaml",
          media_type: "application/yaml",
          checksum: "sheet-checksum",
          version: "user-rule-sheet-rule-1-v1",
          active: true,
          priority: 0,
          created_by: "analyst",
          created_at: "2026-12-10T00:00:00Z",
          updated_at: "2026-12-10T00:00:00Z",
          content: "{}",
          rule_format: "adapter-v1",
          adapter: "spreadsheet_table",
          applicable_file_types: ["csv", "xlsx", "xlsm", "zip"],
          application_mode: "extend",
          no_agent_compatible: true,
        },
      ],
    });
    const { container } = render(
      <ReportExtractionImportPanel
        canUseAgent
        onOpenAgent={vi.fn()}
        onOpenReportGraph={vi.fn()}
        spaceId="space-1"
        spaceName="测试空间"
      />,
    );
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalled());
    fireEvent.click(
      within(screen.getByTestId("report-extraction-mode-entry")).getByText("无 Agent 基础抽取"),
    );
    await screen.findByText("当前规则详情");
    const ruleSelect = screen.getByTestId("no-agent-rule-select-spreadsheet_table");
    fireEvent.mouseDown(ruleSelect.querySelector("input[role='combobox']") ?? ruleSelect);
    fireEvent.click(await screen.findByText(/舰艇活动通用表规则/));

    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const reportInput = inputs[inputs.length - 1];
    const reportFile = new File(
      ["舰号,地点,开始时间,结束时间,活动\n101,左营港,2026-12-01 08:00,2026-12-01 17:00,靠泊\n"],
      "activity.csv",
      { type: "text/csv" },
    );
    fireEvent.change(reportInput, { target: { files: [reportFile] } });
    const tableTypeSelect = await screen.findByTestId("no-agent-table-type-select");
    fireEvent.mouseDown(tableTypeSelect.querySelector("input[role='combobox']") ?? tableTypeSelect);
    fireEvent.click(await screen.findByText("通用军事表格"));
    fireEvent.click(screen.getByRole("button", { name: "开始无 Agent 抽取" }));
    await waitFor(() => {
      expect(mocks.submitBatch).toHaveBeenCalledWith(
        [reportFile],
        "graph-1",
        "sheet-rule-1",
        "",
        "spreadsheet_table",
      );
    });
  }, 60_000);

  it("requires an explicit table type and supports visual generic-table mapping", async () => {
    mocks.getRules.mockResolvedValue({
      mode: "no_agent",
      precedence: ["explicit_user", "mode_default", "builtin_fallback"],
      effective: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-no-agent-default-rules-v1",
        checksum: "no-agent-default",
        name: "无 Agent 平台默认抽取规则",
        content: "# 默认规则",
        rule_format: "no_agent_default",
        rule_mode: "no_agent",
      },
      default: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-no-agent-default-rules-v1",
        checksum: "no-agent-default",
        name: "无 Agent 平台默认抽取规则",
        content: "# 默认规则",
        rule_format: "no_agent_default",
        rule_mode: "no_agent",
      },
      user_profiles: [],
    });
    mocks.uploadRule.mockResolvedValue({
      id: "mapped-rule-1",
      name: "通用军事表格映射规则",
      file_name: "通用军事表格映射规则.yaml",
      media_type: "application/yaml",
      checksum: "mapped-checksum",
      version: "user-rule-mapped-rule-1-v1",
      active: false,
      priority: 0,
      created_by: "analyst",
      created_at: "2026-12-16T00:00:00Z",
      updated_at: "2026-12-16T00:00:00Z",
      content: "schema_version: '1'",
      rule_format: "adapter-v1",
      adapter: "spreadsheet_table",
      application_mode: "extend",
      rule_mode: "no_agent",
      table_type: "spreadsheet_table",
      header_fingerprint: "header-fingerprint",
      no_agent_compatible: true,
    });

    const { container } = render(
      <ReportExtractionImportPanel
        canUseAgent
        onOpenAgent={vi.fn()}
        onOpenReportGraph={vi.fn()}
        spaceId="space-1"
        spaceName="测试空间"
      />,
    );
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalledWith("no_agent"));
    fireEvent.click(
      within(screen.getByTestId("report-extraction-mode-entry")).getByText("无 Agent 基础抽取"),
    );
    const fileInputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const csv = new File(
      [
        "舰号,单位,地点,开始时间,结束时间,活动\n101,东海舰队,左营港,2026-12-01 08:00,2026-12-01 17:00,靠泊\n",
      ],
      "activity.csv",
      { type: "text/csv" },
    );
    fireEvent.change(fileInputs[fileInputs.length - 1], {
      target: { files: [csv] },
    });

    expect(await screen.findByText("文件信息")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始无 Agent 抽取" })).toBeDisabled();
    const tableSelect = await screen.findByTestId("no-agent-table-type-select");
    fireEvent.mouseDown(tableSelect.querySelector("input[role='combobox']") ?? tableSelect);
    fireEvent.click(await screen.findByText("射击公告"));
    expect(screen.getByRole("button", { name: "开始无 Agent 抽取" })).toBeEnabled();

    fireEvent.mouseDown(tableSelect.querySelector("input[role='combobox']") ?? tableSelect);
    fireEvent.click((await screen.findAllByText("通用军事表格")).at(-1)!);
    expect(screen.getByRole("button", { name: "开始无 Agent 抽取" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /可视化生成映射草稿/ }));
    expect((await screen.findAllByText("通用军事表格可视化映射")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "生成草稿并预览" }));
    await waitFor(() =>
      expect(mocks.createSpreadsheetMappingDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          pattern: "activity_record",
          headers: ["舰号", "单位", "地点", "开始时间", "结束时间", "活动"],
        }),
      ),
    );
    await waitFor(() =>
      expect(mocks.previewRuleDraft).toHaveBeenCalledWith(
        csv,
        expect.stringContaining("spreadsheet_table"),
        "no_agent",
      ),
    );
    expect(await screen.findByText("草稿预览")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "确认保存并选中规则" }));
    await waitFor(() =>
      expect(mocks.uploadRule).toHaveBeenCalledWith(expect.any(File), "通用军事表格映射规则", {
        ruleMode: "no_agent",
        tableType: "spreadsheet_table",
        headerFingerprint: "header-fingerprint",
      }),
    );
  }, 60_000);

  it("submits mixed file types with independent rules and table types", async () => {
    mocks.getRules.mockResolvedValue({
      mode: "no_agent",
      precedence: ["explicit_user", "mode_default", "builtin_fallback"],
      effective: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-no-agent-default-rules-v1",
        checksum: "no-agent-default",
        name: "无 Agent 平台默认抽取规则",
        content: "# 默认规则",
        rule_format: "no_agent_default",
        rule_mode: "no_agent",
      },
      default: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-no-agent-default-rules-v1",
        checksum: "no-agent-default",
        name: "无 Agent 平台默认抽取规则",
        content: "# 默认规则",
        rule_format: "no_agent_default",
        rule_mode: "no_agent",
      },
      user_profiles: [
        {
          id: "doc-rule-1",
          name: "文档结构化规则",
          file_name: "doc.yaml",
          rule_format: "structured-v1",
          application_mode: "extend",
          applicable_file_types: ["txt", "md", "docx", "pdf", "zip"],
          rule_mode: "no_agent",
          no_agent_compatible: true,
        },
        {
          id: "image-rule-1",
          name: "图片标注规则",
          file_name: "image.yaml",
          rule_format: "adapter-v1",
          adapter: "annotated_image",
          application_mode: "extend",
          applicable_file_types: ["jpg", "jpeg", "png", "webp", "bmp", "tif", "tiff", "zip"],
          rule_mode: "no_agent",
          no_agent_compatible: true,
        },
        {
          id: "shooting-rule-1",
          name: "射击公告自定义规则",
          file_name: "shooting.yaml",
          rule_format: "adapter-v1",
          adapter: "shooting_bulletin",
          application_mode: "extend",
          applicable_file_types: ["csv", "xlsx", "xlsm", "zip"],
          rule_mode: "no_agent",
          no_agent_compatible: true,
        },
        {
          id: "sheet-rule-1",
          name: "通用表映射规则",
          file_name: "sheet.yaml",
          rule_format: "adapter-v1",
          adapter: "spreadsheet_table",
          application_mode: "extend",
          applicable_file_types: ["csv", "xlsx", "xlsm", "zip"],
          rule_mode: "no_agent",
          no_agent_compatible: true,
        },
      ],
    });
    mocks.submitBatch.mockResolvedValue({
      batch_id: "mixed-batch-1",
      status: "accepted",
      max_files: 20,
      concurrency: 2,
      items: [
        {
          index: 1,
          filename: "report.txt",
          status: "accepted",
          report_id: "report-1",
          run_id: "run-1",
          reused: false,
          error: "",
        },
      ],
    });

    const { container } = render(
      <ReportExtractionImportPanel
        canUseAgent
        onOpenAgent={vi.fn()}
        onOpenReportGraph={vi.fn()}
        spaceId="space-1"
        spaceName="测试空间"
      />,
    );
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalledWith("no_agent"));
    fireEvent.click(
      within(screen.getByTestId("report-extraction-mode-entry")).getByText("无 Agent 基础抽取"),
    );
    await screen.findByText("当前规则详情");

    const selectRule = async (testId: string, label: RegExp) => {
      const select = screen.getByTestId(testId);
      fireEvent.mouseDown(select.querySelector("input[role='combobox']") ?? select);
      fireEvent.click(await screen.findByText(label));
    };
    await selectRule("no-agent-rule-select-document", /^文档结构化规则/);
    await selectRule("no-agent-rule-select-annotated_image", /^图片标注规则/);
    await selectRule("no-agent-rule-select-shooting_bulletin", /^射击公告自定义规则/);
    await selectRule("no-agent-rule-select-spreadsheet_table", /^通用表映射规则/);

    const reportFile = new File(["doc"], "report.txt", { type: "text/plain" });
    const imageFile = new File(["img"], "annotated.png", { type: "image/png" });
    const shootingFile = new File(["a"], "shooting.csv", { type: "text/csv" });
    const genericFile = new File(["b"], "generic.csv", { type: "text/csv" });
    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    fireEvent.change(inputs[inputs.length - 1], {
      target: { files: [reportFile, imageFile, shootingFile, genericFile] },
    });

    const firstTableType = await screen.findByTestId("no-agent-table-type-select");
    fireEvent.mouseDown(firstTableType.querySelector("input[role='combobox']") ?? firstTableType);
    fireEvent.click(await screen.findByText("射击公告"));

    const secondTableType = screen.getByTestId("no-agent-table-type-select-1");
    fireEvent.mouseDown(secondTableType.querySelector("input[role='combobox']") ?? secondTableType);
    fireEvent.click((await screen.findAllByText("通用军事表格")).at(-1)!);

    fireEvent.click(screen.getByRole("button", { name: "开始无 Agent 抽取" }));
    await waitFor(() =>
      expect(mocks.submitBatch).toHaveBeenCalledWith(
        [reportFile, imageFile, shootingFile, genericFile],
        "graph-1",
        "",
        "",
        "",
        [
          { index: 1, rule_profile_id: "doc-rule-1", table_type: "" },
          { index: 2, rule_profile_id: "image-rule-1", table_type: "" },
          {
            index: 3,
            rule_profile_id: "shooting-rule-1",
            table_type: "shooting_bulletin",
          },
          {
            index: 4,
            rule_profile_id: "sheet-rule-1",
            table_type: "spreadsheet_table",
          },
        ],
      ),
    );
  }, 60_000);

  it("blocks mixed-type ZIP archives with an explicit split warning", async () => {
    const zipBytes = zipSync({
      "activity.csv": strToU8("ship,location\n101,port\n"),
      "photo.png": strToU8("not-a-real-image"),
    });
    const buffer = new Uint8Array(zipBytes);
    const mixedZip = new File([buffer], "mixed.zip", { type: "application/zip" });
    Object.defineProperty(mixedZip, "arrayBuffer", {
      configurable: true,
      value: () =>
        Promise.resolve(
          buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
        ),
    });
    const { container } = render(
      <ReportExtractionImportPanel
        canUseAgent
        onOpenAgent={vi.fn()}
        onOpenReportGraph={vi.fn()}
        spaceId="space-1"
        spaceName="测试空间"
      />,
    );
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalled());
    fireEvent.click(
      within(screen.getByTestId("report-extraction-mode-entry")).getByText("无 Agent 基础抽取"),
    );
    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    fireEvent.change(inputs[inputs.length - 1], { target: { files: [mixedZip] } });
    expect(await screen.findByText("混合类型 ZIP 不受支持")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始无 Agent 抽取" })).toBeDisabled();
  });
});
