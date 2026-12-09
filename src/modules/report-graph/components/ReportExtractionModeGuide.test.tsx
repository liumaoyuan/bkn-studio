/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import "@/app/locales/i18n";
import { ReportExtractionModeGuide } from "@/modules/report-graph/components/ReportExtractionModeGuide";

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
});
