/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import i18n from "@/app/locales/i18n";

import { CopilotProgressPanel } from "./CopilotProgressPanel";

import type { CopilotAnalyzeStep } from "../../services/ontology-copilot.service";

function done(overrides: Partial<CopilotAnalyzeStep> & { id: string }): CopilotAnalyzeStep {
  return { status: "done", label: "fallback", ...overrides };
}

function expand(): void {
  fireEvent.click(screen.getByLabelText(/展开|Expand/));
}

beforeAll(async () => {
  for (let index = 0; index < 50 && !i18n.isInitialized; index += 1) {
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 20);
    });
  }
  await i18n.changeLanguage("zh-CN");
});

describe("CopilotProgressPanel", () => {
  it("translates step labels by key instead of showing the server fallback", async () => {
    render(
      <CopilotProgressPanel
        steps={[done({ id: "parse", label: "服务端中文兜底", labelKey: "copilotStepParse" })]}
        running={false}
      />,
    );

    expand();
    expect(await screen.findByText("解析上传文件")).toBeInTheDocument();
    expect(screen.queryByText("服务端中文兜底")).not.toBeInTheDocument();
  });

  it("interpolates label params from the server", async () => {
    render(
      <CopilotProgressPanel
        steps={[
          done({
            id: "connect",
            label: "连接成功：8.0.27",
            labelKey: "copilotIntroStepConnectOk",
            labelParams: { version: "8.0.27", tables: 12 },
          }),
        ]}
        running={false}
      />,
    );

    expand();
    expect(await screen.findByText("连接成功：8.0.27")).toBeInTheDocument();
  });

  it("keeps the fallback label when the key is unknown", async () => {
    render(
      <CopilotProgressPanel
        steps={[done({ id: "custom", label: "自定义步骤", labelKey: "copilotStepNotExisting" })]}
        running={false}
      />,
    );

    expand();
    expect(await screen.findByText("自定义步骤")).toBeInTheDocument();
  });

  it("renders English labels when the locale is English", async () => {
    await i18n.changeLanguage("en-US");
    try {
      render(
        <CopilotProgressPanel
          steps={[done({ id: "parse", label: "服务端中文兜底", labelKey: "copilotStepParse" })]}
          running={false}
        />,
      );

      expand();
      expect(await screen.findByText("Parse uploaded files")).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("zh-CN");
    }
  });

  it("translates the running step headline", async () => {
    render(
      <CopilotProgressPanel
        steps={[
          { id: "parse", status: "running", label: "服务端中文兜底", labelKey: "copilotStepParse" },
        ]}
        running
      />,
    );

    expect((await screen.findAllByText(/解析上传文件/)).length).toBeGreaterThan(0);
  });
});
