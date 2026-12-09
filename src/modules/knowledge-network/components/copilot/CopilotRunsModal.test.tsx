/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/app/locales/i18n";

import { CopilotRunsModal } from "./CopilotRunsModal";

import type { CopilotRunSummary } from "../../services/ontology-copilot.service";

const { listCopilotRuns, copilotRunManifestUrl } = vi.hoisted(() => ({
  listCopilotRuns: vi.fn<() => Promise<CopilotRunSummary[]>>(),
  copilotRunManifestUrl: vi.fn<(runId: string) => string>(),
}));

vi.mock("@/modules/knowledge-network/services/ontology-copilot.service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/modules/knowledge-network/services/ontology-copilot.service")
    >();
  return { ...actual, copilotRunManifestUrl, listCopilotRuns };
});

function summary(overrides: Partial<CopilotRunSummary> & { runId: string }): CopilotRunSummary {
  return {
    startedAt: "2026-12-04T10:00:20.000Z",
    finishedAt: "2026-12-04T10:00:50.000Z",
    mode: "llm",
    model: { provider: "platform", name: "deepseek" },
    chunks: 7,
    failedChunks: 0,
    objects: 10,
    relations: 10,
    ...overrides,
  };
}

beforeAll(async () => {
  for (let index = 0; index < 50 && !i18n.isInitialized; index += 1) {
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 20);
    });
  }
  await i18n.changeLanguage("zh-CN");
});

beforeEach(() => {
  listCopilotRuns.mockReset();
  copilotRunManifestUrl.mockReset();
  copilotRunManifestUrl.mockImplementation((runId) => `/api/copilot/runs/${runId}/manifest`);
});

describe("CopilotRunsModal", () => {
  it("lists runs and highlights the run that produced the current draft", async () => {
    listCopilotRuns.mockResolvedValue([
      summary({ runId: "run_20261204_180020" }),
      summary({
        runId: "run_20261204_170010",
        mode: "heuristic",
        chunks: 0,
        failedChunks: 0,
        objects: 4,
        relations: 2,
      }),
    ]);

    render(<CopilotRunsModal highlightRunId="run_20261204_180020" onClose={() => {}} open />);

    expect(await screen.findByText("run_20261204_180020")).toBeInTheDocument();
    expect(screen.getByText("run_20261204_170010")).toBeInTheDocument();
    expect(screen.getByText("本次")).toBeInTheDocument();
    expect(screen.getByText(/7 块 \/ 失败 0/)).toBeInTheDocument();
    expect(screen.getByText("整段抽取")).toBeInTheDocument();
    expect(screen.getByText(/10 对象 · 10 关系/)).toBeInTheDocument();
    const [firstManifest] = screen.getAllByText("下载 manifest");
    expect(firstManifest.closest("a")).toHaveAttribute(
      "href",
      "/api/copilot/runs/run_20261204_180020/manifest",
    );
  });

  it("shows the backend error instead of an empty list", async () => {
    listCopilotRuns.mockRejectedValue(new Error("读取抽取记录失败（HTTP 503）"));

    render(<CopilotRunsModal onClose={() => {}} open />);

    await waitFor(() => {
      expect(screen.getByText(/读取失败：读取抽取记录失败/)).toBeInTheDocument();
    });
    expect(screen.queryByText("还没有抽取记录")).not.toBeInTheDocument();
  });
});
