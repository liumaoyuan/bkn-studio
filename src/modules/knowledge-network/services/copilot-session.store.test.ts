/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it } from "vitest";

import {
  COPILOT_SESSIONS_ARCHIVE_KEY,
  COPILOT_SESSIONS_STORAGE_KEY,
  MAX_COPILOT_SESSIONS,
  MAX_COPILOT_VERSIONS,
  addCopilotSessionVersion,
  createCopilotSession,
  deleteCopilotSession,
  deleteCopilotSessionVersion,
  deriveCopilotSessionTitle,
  getCopilotSession,
  listArchivedCopilotSessions,
  listCopilotSessions,
  markCopilotSessionImported,
  restoreCopilotSessionVersion,
  saveCopilotSessionSnapshot,
  upsertCopilotSession,
} from "./copilot-session.store";

import type { CopilotSessionSnapshot } from "./copilot-session.store";
import type { CopilotIr } from "../services/ontology-copilot.service";

const IR: CopilotIr = {
  networkId: "kn_test",
  networkName: "测试网络",
  objectTypes: [],
  relations: [],
};

function snapshot(overrides: Partial<CopilotSessionSnapshot> = {}): CopilotSessionSnapshot {
  return {
    draft: IR,
    draftMode: "llm",
    messages: [{ role: "user", content: "帮我建一个舰队本体" }],
    binding: null,
    bindingDetails: null,
    evidence: null,
    schema: null,
    openQuestions: [],
    baseNetwork: null,
    runId: null,
    savedAt: 1_000,
    ...overrides,
  };
}

describe("copilot session store", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("新建会话后可按更新时间倒序列出", () => {
    const first = createCopilotSession(1_000);
    upsertCopilotSession(first);
    const second = createCopilotSession(2_000);
    upsertCopilotSession(second);

    expect(listCopilotSessions().map((item) => item.id)).toEqual([second.id, first.id]);
  });

  it("会话标题取首条用户消息并截断到 24 个字符", () => {
    const messages = [
      { role: "assistant" as const, content: "你好" },
      {
        role: "user" as const,
        content: "  请  根据这份\n报告生成一个覆盖舰队、军港与作战区域的完整本体  ",
      },
    ];
    expect(deriveCopilotSessionTitle(messages)).toBe(
      "请 根据这份 报告生成一个覆盖舰队、军港与作战区…",
    );
    expect(deriveCopilotSessionTitle([])).toBe("");
    expect(deriveCopilotSessionTitle([], "舰队军港管理网络")).toBe("舰队军港管理网络");
    expect(deriveCopilotSessionTitle(messages, "舰队军港管理网络")).toBe(
      "请 根据这份 报告生成一个覆盖舰队、军港与作战区…",
    );
  });

  it("只有草案没有对话时，会话标题退回草案名称", () => {
    const session = createCopilotSession(1_000);
    upsertCopilotSession(session);

    saveCopilotSessionSnapshot(session.id, snapshot({ messages: [] }));

    expect(getCopilotSession(session.id)?.title).toBe("测试网络");
  });

  it("会话标题忽略「聚焦对象」前缀", () => {
    expect(
      deriveCopilotSessionTitle([
        { role: "user" as const, content: "【聚焦对象：海军】\n它有哪些属性" },
      ]),
    ).toBe("它有哪些属性");
    expect(
      deriveCopilotSessionTitle([
        { role: "user" as const, content: "[Focused object: Fleet]\nwhat properties" },
      ]),
    ).toBe("what properties");
  });

  it("保存快照时同步标题、更新时间和 runId", () => {
    const session = createCopilotSession(1_000);
    upsertCopilotSession(session);

    saveCopilotSessionSnapshot(session.id, snapshot({ runId: "run_20261204_100000" }));

    const saved = getCopilotSession(session.id);
    expect(saved?.title).toBe("帮我建一个舰队本体");
    expect(saved?.snapshot?.runId).toBe("run_20261204_100000");
    expect(saved?.updatedAt).toBe(1_000);
  });

  it("超过上限的会话移入归档", () => {
    for (let index = 0; index < MAX_COPILOT_SESSIONS + 2; index += 1) {
      const session = createCopilotSession(1_000 + index);
      upsertCopilotSession(session);
    }

    expect(listCopilotSessions()).toHaveLength(MAX_COPILOT_SESSIONS);
    expect(listArchivedCopilotSessions()).toHaveLength(2);
  });

  it("导入成功后记录状态与网络 id", () => {
    const session = createCopilotSession(1_000);
    upsertCopilotSession(session);

    markCopilotSessionImported(session.id, { networkId: "kn_1", networkName: "舰队本体" });

    const saved = getCopilotSession(session.id);
    expect(saved?.status).toBe("imported");
    expect(saved?.importedNetworkId).toBe("kn_1");
    expect(saved?.title).toBe("舰队本体");
  });

  it("删除会话后列表不再包含它", () => {
    const session = createCopilotSession(1_000);
    upsertCopilotSession(session);

    deleteCopilotSession(session.id);

    expect(listCopilotSessions()).toHaveLength(0);
  });

  it("本地存储损坏时返回空列表而不抛错", () => {
    window.localStorage.setItem(COPILOT_SESSIONS_STORAGE_KEY, "{not-json");
    expect(listCopilotSessions()).toEqual([]);

    window.localStorage.setItem(COPILOT_SESSIONS_STORAGE_KEY, JSON.stringify([{ id: "" }]));
    expect(listCopilotSessions()).toEqual([]);

    window.localStorage.setItem(COPILOT_SESSIONS_ARCHIVE_KEY, "oops");
    expect(listArchivedCopilotSessions()).toEqual([]);
  });

  it("保存版本后按时间倒序排列，且与当前快照隔离", () => {
    const session = createCopilotSession(1_000);
    upsertCopilotSession(session);
    saveCopilotSessionSnapshot(session.id, snapshot());

    addCopilotSessionVersion(session.id, "第一版", 2_000);
    saveCopilotSessionSnapshot(session.id, snapshot({ savedAt: 3_000 }));
    addCopilotSessionVersion(session.id, "", 4_000);

    const saved = getCopilotSession(session.id);
    expect(saved?.versions).toHaveLength(2);
    expect(saved?.versions?.[0].label).toBe("");
    expect(saved?.versions?.[1].label).toBe("第一版");

    const versioned = saved?.versions?.[1].snapshot;
    versioned!.draft = null;
    expect(getCopilotSession(session.id)?.versions?.[1].snapshot.draft).not.toBeNull();
  });

  it("版本数量超过上限时只保留最新的 20 个", () => {
    const session = createCopilotSession(1_000);
    upsertCopilotSession(session);
    saveCopilotSessionSnapshot(session.id, snapshot());

    for (let index = 0; index < MAX_COPILOT_VERSIONS + 3; index += 1) {
      addCopilotSessionVersion(session.id, `v${index}`, 2_000 + index);
    }

    expect(getCopilotSession(session.id)?.versions).toHaveLength(MAX_COPILOT_VERSIONS);
    expect(getCopilotSession(session.id)?.versions?.[0].label).toBe(`v${MAX_COPILOT_VERSIONS + 2}`);
  });

  it("回滚版本会替换当前快照并删除版本", () => {
    const session = createCopilotSession(1_000);
    upsertCopilotSession(session);
    saveCopilotSessionSnapshot(session.id, snapshot());
    addCopilotSessionVersion(session.id, "旧版", 2_000);

    saveCopilotSessionSnapshot(session.id, snapshot({ savedAt: 5_000, runId: "run_new" }));
    const versionId = getCopilotSession(session.id)?.versions?.[0].id ?? "";

    restoreCopilotSessionVersion(session.id, versionId);

    const restored = getCopilotSession(session.id);
    expect(restored?.snapshot?.savedAt).toBe(1_000);
    expect(restored?.snapshot?.runId).toBeNull();

    deleteCopilotSessionVersion(session.id, versionId);
    expect(getCopilotSession(session.id)?.versions).toHaveLength(0);
  });
});
