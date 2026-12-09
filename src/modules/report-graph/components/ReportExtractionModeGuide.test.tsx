/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";
import { ReportExtractionModeGuide } from "@/modules/report-graph/components/ReportExtractionModeGuide";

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

describe("ReportExtractionModeGuide", () => {
  it("shows both execution pipelines and their rule boundaries", () => {
    render(<ReportExtractionModeGuide currentMode="agent" />);

    expect(screen.getByText("Agent 抽取")).toBeInTheDocument();
    expect(screen.getByText("无 Agent 基础抽取")).toBeInTheDocument();
    expect(screen.getByText("平台默认规则，或本次明确选择的用户规则")).toBeInTheDocument();
    expect(
      screen.getByText("固定内置规则包与代码规则，规则引擎版本 rules-report-extractor-v3"),
    ).toBeInTheDocument();
    expect(screen.getByText("不支持上传，固定使用平台内置规则")).toBeInTheDocument();
  });

  it("opens a detailed step drawer for each execution mode", () => {
    render(<ReportExtractionModeGuide currentMode="agent" selectable onSelect={vi.fn()} />);

    const entries = screen.getByTestId("report-extraction-mode-entry");
    expect(within(entries).getByText("Agent 抽取")).toBeInTheDocument();
    expect(within(entries).getByText("无 Agent 基础抽取")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /查看详细步骤/ })[0]);
    expect(screen.getByText("用户与系统执行步骤")).toBeInTheDocument();
    expect(screen.getByText("Agent 调用平台默认大模型")).toBeInTheDocument();
    expect(screen.getByText("MCP 工具服务")).toBeInTheDocument();
  });
});
