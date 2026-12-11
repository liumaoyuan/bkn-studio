/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  },
}));

vi.mock("@/modules/report-graph/services/report-extraction-batch.service", () => ({
  reportExtractionBatchService: {
    submit: mocks.submitBatch,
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
        version: "report-graph-default-rules-v4",
        checksum: "default-checksum",
        name: "平台默认抽取方案",
        content: "# 默认规则",
        rule_format: "default",
      },
      default: {
        source: "default",
        rule_profile_id: "",
        version: "report-graph-default-rules-v4",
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
    expect(screen.getByText("平台默认抽取方案")).toBeInTheDocument();
    expect(screen.getByText("rules-report-extractor-v3")).toBeInTheDocument();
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
      expect(mocks.submitBatch).toHaveBeenCalledWith([file], "graph-1", "", "");
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: /打开报文图谱查看结果/,
      }),
    );
    expect(onOpenReportGraph).toHaveBeenCalledWith("graph-1", "report-1");
  });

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

    const comboboxes = screen.getAllByRole("combobox");
    fireEvent.mouseDown(comboboxes[comboboxes.length - 1]);
    fireEvent.click(await screen.findByText("舰艇结构化规则 · extend"));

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
      );
    });
  });

  it("uploads a structured rule using the rule file's declared name", async () => {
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
    const ruleInput = container.querySelector<HTMLInputElement>(
      'input[type="file"][accept=".json,.yaml,.yml"]',
    );
    const ruleFile = new File(["schema_version: '1'"], "rules.yaml", {
      type: "application/yaml",
    });
    fireEvent.change(ruleInput!, { target: { files: [ruleFile] } });

    await waitFor(() => {
      expect(mocks.uploadRule).toHaveBeenCalledWith(ruleFile);
    });
  });
});
