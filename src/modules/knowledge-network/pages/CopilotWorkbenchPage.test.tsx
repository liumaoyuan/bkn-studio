/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "antd";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/app/locales/i18n";
import type { CopilotIr } from "@/modules/knowledge-network/services/ontology-copilot.service";

import {
  createCopilotSession,
  getCopilotSession,
  listCopilotSessions,
  saveCopilotSessionSnapshot,
  upsertCopilotSession,
} from "../services/copilot-session.store";
import { CopilotWorkbenchPage } from "./CopilotWorkbenchPage";

// 页面级别的用例只验证会话与版本编排，抽屉与图谱用轻量替身，避免拖入整条服务依赖链。
vi.mock("../components/copilot/OntologyCopilotDrawer", () => ({
  OntologyCopilotDrawer: () => <div data-testid="copilot-drawer" />,
}));
vi.mock("../components/copilot/OntologyGraph", () => ({
  OntologyGraph: () => <svg data-testid="copilot-graph" />,
}));

const ir: CopilotIr = {
  networkId: "kn_demo",
  networkName: "设备运维网络",
  objectTypes: [
    { id: "device", name: "设备", properties: [] },
    { id: "fault", name: "故障", properties: [] },
  ],
  relations: [{ id: "device_has_fault", name: "设备发生故障", source: "device", target: "fault" }],
};

function seedSession(): string {
  const session = createCopilotSession();
  upsertCopilotSession(session);
  saveCopilotSessionSnapshot(session.id, {
    binding: null,
    bindingDetails: { objects: [], relations: [] },
    draft: ir,
    draftMode: "heuristic",
    evidence: null,
    messages: [],
    openQuestions: [],
    runId: null,
    savedAt: Date.now(),
    schema: null,
    baseNetwork: null,
  });
  return session.id;
}

function renderPage() {
  return render(
    <MemoryRouter>
      <App>
        <CopilotWorkbenchPage />
      </App>
    </MemoryRouter>,
  );
}

describe("CopilotWorkbenchPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("把当前草案保存为版本并支持回滚", async () => {
    const sessionId = seedSession();
    renderPage();

    const versionButton = await screen.findByRole("button", {
      name: /版本|Versions/,
    });
    fireEvent.click(versionButton);

    fireEvent.click(await screen.findByText(i18n.t("knowledgeNetwork.copilotVersionSave")));

    await waitFor(() => expect(getCopilotSession(sessionId)?.versions).toHaveLength(1));

    const restore = await screen.findByRole("button", {
      name: /回滚|Restore/,
    });
    fireEvent.click(restore);

    // 回滚后版本仍然保留（历史不丢），当前快照替换为版本里的内容。
    await waitFor(() => expect(getCopilotSession(sessionId)?.versions).toHaveLength(1));
    expect(getCopilotSession(sessionId)?.snapshot?.draft?.networkName).toBe("设备运维网络");
  });

  it("删除版本后列表回到空态", async () => {
    const sessionId = seedSession();
    renderPage();

    fireEvent.click(
      await screen.findByRole("button", {
        name: /版本|Versions/,
      }),
    );
    fireEvent.click(await screen.findByText(i18n.t("knowledgeNetwork.copilotVersionSave")));
    await waitFor(() => expect(getCopilotSession(sessionId)?.versions).toHaveLength(1));

    const deleteButtons = await screen.findAllByRole("button", {
      name: /删除|Delete/,
    });
    // 历史项上的删除是图标按钮，版本项才是带文字的「删除」，这里只点后者。
    const versionDelete = deleteButtons.find(
      (button) => button.textContent?.trim() === i18n.t("knowledgeNetwork.copilotVersionDelete"),
    );
    expect(versionDelete).toBeDefined();
    fireEvent.click(versionDelete!);

    await waitFor(() => expect(getCopilotSession(sessionId)?.versions).toHaveLength(0));
    await waitFor(() =>
      expect(screen.getByText(i18n.t("knowledgeNetwork.copilotVersionEmpty"))).toBeInTheDocument(),
    );
  });

  it("新建会话后历史里保留两条记录", async () => {
    seedSession();
    renderPage();

    expect(await screen.findByTestId("copilot-drawer")).toBeInTheDocument();
    fireEvent.click(
      await screen.findByRole("button", {
        name: /新建对话|New chat/,
      }),
    );

    await waitFor(() => expect(listCopilotSessions()).toHaveLength(2));
  });
});
