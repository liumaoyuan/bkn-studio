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
    expect(
      screen.getByText("Agent 平台默认规则，或本次明确选择的 Agent 用户规则"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("支持 JSON/YAML 结构化规则和适配器规则；Agent 规则不能在此使用"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("无 Agent 内置代码处理策略，或本次明确选择的无 Agent 用户规则"),
    ).toBeInTheDocument();
  });

  it("opens a detailed step drawer for each execution mode", () => {
    render(<ReportExtractionModeGuide currentMode="agent" selectable onSelect={vi.fn()} />);

    const entries = screen.getByTestId("report-extraction-mode-entry");
    expect(within(entries).getByText("Agent 抽取")).toBeInTheDocument();
    expect(within(entries).getByText("无 Agent 基础抽取")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /查看详细步骤/ })[0]);
    expect(screen.getByText("执行边界")).toBeInTheDocument();
    expect(screen.getByText("每一步具体做什么")).toBeInTheDocument();
    expect(screen.getByText("确认数据空间、图谱库与规则")).toBeInTheDocument();
    expect(screen.getByText(/运行上下文、规则名称、版本和校验值/)).toBeInTheDocument();
    expect(screen.getByText("MCP 工具服务")).toBeInTheDocument();
  });

  it("explains the no-Agent structured rules and each backend step", () => {
    render(<ReportExtractionModeGuide currentMode="no_agent" />);

    fireEvent.click(screen.getAllByRole("button", { name: /查看详细步骤/ })[1]);
    expect(
      screen.getByText(
        "由数据入库后端的报文抽取服务直接执行；不创建 Agent 会话，不调用大模型，不依赖 MCP 或 GPU。",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("校验并加载本次规则包")).toBeInTheDocument();
    expect(screen.getByText(/规则版本、校验值、执行模式和编译结果/)).toBeInTheDocument();
  });
});
