/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  CloudUploadOutlined,
  DeleteOutlined,
  DownloadOutlined,
  HistoryOutlined,
  LeftOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  PlusOutlined,
  RedoOutlined,
  RightOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import { message, Modal, Popover, Tag } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { AppButton } from "@/framework/ui/common/AppButton";

import { OntologyCopilotDrawer } from "../components/copilot/OntologyCopilotDrawer";
import type { OntologyCopilotDrawerHandle } from "../components/copilot/OntologyCopilotDrawer";
import { OntologyGraphEditor } from "../components/copilot/OntologyGraphEditor";
import {
  addCopilotSessionVersion,
  createCopilotSession,
  deleteCopilotSession,
  deleteCopilotSessionVersion,
  listCopilotSessions,
  markCopilotSessionImported,
  restoreCopilotSessionVersion,
  saveCopilotSessionSnapshot,
  upsertCopilotSession,
} from "../services/copilot-session.store";
import type {
  CopilotSession,
  CopilotSessionSnapshot,
  CopilotSessionVersion,
} from "../services/copilot-session.store";
import { findCopilotGraphSvg } from "../lib/copilot-graph-export";

import styles from "./CopilotWorkbenchPage.module.css";

type SessionGroup = { key: string; label: string; items: CopilotSession[] };

function sessionCounts(session: CopilotSession): { objects: number; relations: number } {
  const draft = session.snapshot?.draft;
  return {
    objects: draft?.objectTypes.length ?? 0,
    relations: draft?.relations.length ?? 0,
  };
}

function startOfToday(): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now.getTime();
}

/**
 * 智能构建工作台：仿 DeepSeek 网页版的三段式布局。
 * 左侧会话历史（可收起），中间对话主区，右侧本体图谱预览（可收起）。
 * M1 复用抽屉的对话/草案能力（inline 形态），会话快照存 localStorage。
 */
export function CopilotWorkbenchPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const bootRef = useRef(false);
  const highlightTimerRef = useRef<number | null>(null);
  const drawerRef = useRef<OntologyCopilotDrawerHandle | null>(null);
  const previewBodyRef = useRef<HTMLDivElement | null>(null);
  const [sessions, setSessions] = useState<CopilotSession[]>([]);
  const [activeId, setActiveId] = useState("");
  const [liveSnapshot, setLiveSnapshot] = useState<CopilotSessionSnapshot | null>(null);
  const [restoredSnapshot, setRestoredSnapshot] = useState<CopilotSessionSnapshot | null>(null);
  const [revision, setRevision] = useState(0);
  const [focusedObject, setFocusedObject] = useState<{ id: string; name: string } | null>(null);
  const [highlightIds, setHighlightIds] = useState<string[]>([]);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [buildFailed, setBuildFailed] = useState(false);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });
  const hadDraftRef = useRef(false);
  const [versionsOpen, setVersionsOpen] = useState(false);

  useEffect(() => {
    if (bootRef.current) {
      return;
    }
    bootRef.current = true;
    const existing = listCopilotSessions();
    if (existing.length > 0) {
      setSessions(existing);
      setActiveId(existing[0]?.id ?? "");
      setLiveSnapshot(existing[0]?.snapshot ?? null);
      return;
    }
    const created = createCopilotSession();
    upsertCopilotSession(created);
    setSessions([created]);
    setActiveId(created.id);
  }, []);

  const activeSession = useMemo(
    () => sessions.find((session) => session.id === activeId) ?? null,
    [sessions, activeId],
  );
  const versions: CopilotSessionVersion[] = activeSession?.versions ?? [];
  const draft = liveSnapshot?.draft ?? null;

  // 未生成草案时只保留聊天；首次生成草案自动弹出预览，草案清空后自动收起。
  useEffect(() => {
    if (!draft) {
      hadDraftRef.current = false;
      setPreviewOpen(false);
      return;
    }
    if (!hadDraftRef.current) {
      hadDraftRef.current = true;
      setPreviewOpen(true);
      drawerRef.current?.collapseDraft();
    }
  }, [draft]);

  // 预览开合时同步收起草案卡片，把主区留给对话（图谱在预览里看）。
  useEffect(() => {
    drawerRef.current?.collapseDraft();
  }, [previewOpen]);

  const resetTransient = useCallback(() => {
    setRestoredSnapshot(null);
    setRevision(0);
    setFocusedObject(null);
    setHighlightIds([]);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
  }, []);

  const groups = useMemo<SessionGroup[]>(() => {
    const boundary = startOfToday();
    const today: CopilotSession[] = [];
    const earlier: CopilotSession[] = [];
    sessions.forEach((session) => {
      if (session.updatedAt >= boundary) {
        today.push(session);
      } else {
        earlier.push(session);
      }
    });
    return [
      { key: "today", label: t("knowledgeNetwork.copilotWorkbenchToday"), items: today },
      { key: "earlier", label: t("knowledgeNetwork.copilotWorkbenchEarlier"), items: earlier },
    ].filter((group) => group.items.length > 0);
  }, [sessions, t]);

  const selectSession = useCallback(
    (session: CopilotSession) => {
      setActiveId(session.id);
      setLiveSnapshot(session.snapshot);
      resetTransient();
    },
    [resetTransient],
  );

  const handleCreate = useCallback(() => {
    const created = createCopilotSession();
    const next = upsertCopilotSession(created);
    setSessions(next);
    setActiveId(created.id);
    setLiveSnapshot(null);
    resetTransient();
  }, [resetTransient]);

  const handleDelete = useCallback(
    (session: CopilotSession) => {
      Modal.confirm({
        cancelText: t("knowledgeNetwork.copilotWorkbenchCancel"),
        content: t("knowledgeNetwork.copilotWorkbenchDeleteConfirm"),
        okText: t("knowledgeNetwork.copilotWorkbenchDelete"),
        onOk: () => {
          const next = deleteCopilotSession(session.id);
          setSessions(next);
          if (session.id === activeId) {
            const fallback = next[0] ?? null;
            setActiveId(fallback?.id ?? "");
            setLiveSnapshot(fallback?.snapshot ?? null);
            resetTransient();
            if (!fallback) {
              handleCreate();
            }
          }
        },
        title: t("knowledgeNetwork.copilotWorkbenchDelete"),
      });
    },
    [activeId, handleCreate, resetTransient, t],
  );

  /** 抽屉每次改动（草案/消息/绑定）都会回写快照；这里同步列表与右栏预览。 */
  const handleSnapshotChange = useCallback(
    (snapshot: CopilotSessionSnapshot) => {
      setLiveSnapshot(snapshot);
      if (!activeId) {
        return;
      }
      setSessions(saveCopilotSessionSnapshot(activeId, snapshot));
    },
    [activeId],
  );

  const handleImportedNetwork = useCallback(
    (payload: { networkId: string; networkName: string }) => {
      if (!activeId) {
        return;
      }
      setSessions(markCopilotSessionImported(activeId, payload));
      void message.success(
        t("knowledgeNetwork.copilotWorkbenchImportedToast", { name: payload.networkName }),
      );
    },
    [activeId, t],
  );

  /** 保存当前会话快照为一个可回滚的版本。 */
  const handleSaveVersion = useCallback(() => {
    if (!activeId || !liveSnapshot) {
      return;
    }
    setSessions(addCopilotSessionVersion(activeId));
    void message.success(t("knowledgeNetwork.copilotVersionSaved"));
  }, [activeId, liveSnapshot, t]);

  /** 回滚后 bump revision，让抽屉以恢复的快照重新挂载。 */
  const handleRestoreVersion = useCallback(
    (version: CopilotSessionVersion) => {
      if (!activeId) {
        return;
      }
      const next = restoreCopilotSessionVersion(activeId, version.id);
      setSessions(next);
      const restored = next.find((session) => session.id === activeId)?.snapshot ?? null;
      setRestoredSnapshot(restored);
      setLiveSnapshot(restored);
      setRevision((current) => current + 1);
      setVersionsOpen(false);
      void message.success(t("knowledgeNetwork.copilotVersionRestored"));
    },
    [activeId, t],
  );

  const handleDeleteVersion = useCallback(
    (version: CopilotSessionVersion) => {
      if (!activeId) {
        return;
      }
      setSessions(deleteCopilotSessionVersion(activeId, version.id));
    },
    [activeId],
  );

  /** 预览点击节点 → 作为下一轮对话的聚焦上下文。 */
  const handleSelectNode = useCallback((node: { id: string; name: string } | null) => {
    setFocusedObject(node);
  }, []);

  /** 模型/手动改动后短暂高亮变化节点。 */
  const handleChangeApplied = useCallback((ids: string[]) => {
    setHighlightIds(ids);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightIds([]);
      highlightTimerRef.current = null;
    }, 4000);
  }, []);

  const handleClearFocusedObject = useCallback(() => {
    setFocusedObject(null);
  }, []);

  /** 预览区导出 PNG：把 SVG 的计算样式内联后再栅格化，避免样式表丢失。 */
  const handleExportPng = useCallback(() => {
    const element = findCopilotGraphSvg(previewBodyRef.current);
    if (!element) {
      return;
    }
    const clone = element.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const originals = [element, ...Array.from(element.querySelectorAll("*"))];
    const clones = [clone, ...Array.from(clone.querySelectorAll("*"))];
    const properties = [
      "fill",
      "stroke",
      "stroke-width",
      "font-family",
      "font-size",
      "font-weight",
      "opacity",
    ];
    originals.forEach((original, index) => {
      const computed = window.getComputedStyle(original);
      const target = clones[index];
      properties.forEach((property) => {
        const value = computed.getPropertyValue(property);
        if (value) {
          target.setAttribute(property, value);
        }
      });
    });
    const serialized = new XMLSerializer().serializeToString(clone);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 880;
      canvas.height = 1040;
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const link = document.createElement("a");
      link.download = `${draft?.networkName || "ontology-graph"}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
  }, [draft?.networkName]);

  const counts = {
    objects: draft?.objectTypes.length ?? 0,
    relations: draft?.relations.length ?? 0,
  };

  return (
    <div className={`${styles.page} ${previewOpen && draft ? styles.previewOn : ""}`.trim()}>
      {historyOpen ? (
        <aside className={styles.history}>
          <div className={styles.historyHead}>
            <AppButton
              className={styles.newChat}
              icon={<PlusOutlined />}
              onClick={handleCreate}
              type="primary"
            >
              {t("knowledgeNetwork.copilotWorkbenchNew")}
            </AppButton>
            <AppButton
              aria-label={t("knowledgeNetwork.copilotWorkbenchCollapseHistory")}
              icon={<MenuFoldOutlined />}
              onClick={() => setHistoryOpen(false)}
              title={t("knowledgeNetwork.copilotWorkbenchCollapseHistory")}
              type="text"
            />
          </div>
          <div className={styles.sessionScroll}>
            {groups.map((group) => (
              <div className={styles.group} key={group.key}>
                <div className={styles.groupLabel}>{group.label}</div>
                <ul className={styles.sessionList}>
                  {group.items.map((session) => {
                    const itemCounts = sessionCounts(session);
                    const isActive = session.id === activeId;
                    return (
                      <li
                        className={isActive ? styles.sessionActive : styles.session}
                        key={session.id}
                      >
                        <button
                          className={styles.sessionMain}
                          onClick={() => selectSession(session)}
                          type="button"
                        >
                          <span className={styles.sessionTitle}>
                            {session.title || t("knowledgeNetwork.copilotWorkbenchUntitled")}
                          </span>
                          <span className={styles.sessionMeta}>
                            {t("knowledgeNetwork.copilotWorkbenchCounts", {
                              objects: itemCounts.objects,
                              relations: itemCounts.relations,
                            })}
                          </span>
                          {session.status === "imported" ? (
                            <Tag className={styles.sessionTag} color="green">
                              {t("knowledgeNetwork.copilotWorkbenchImported")}
                            </Tag>
                          ) : null}
                        </button>
                        <AppButton
                          aria-label={t("knowledgeNetwork.copilotWorkbenchDelete")}
                          className={styles.sessionDelete}
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => handleDelete(session)}
                          size="small"
                          type="text"
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </aside>
      ) : (
        <aside className={styles.historyRail}>
          <AppButton
            aria-label={t("knowledgeNetwork.copilotWorkbenchExpandHistory")}
            icon={<MenuUnfoldOutlined />}
            onClick={() => setHistoryOpen(true)}
            title={t("knowledgeNetwork.copilotWorkbenchExpandHistory")}
            type="text"
          />
          <AppButton
            aria-label={t("knowledgeNetwork.copilotWorkbenchNew")}
            icon={<PlusOutlined />}
            onClick={handleCreate}
            title={t("knowledgeNetwork.copilotWorkbenchNew")}
            type="text"
          />
        </aside>
      )}

      <section className={styles.chat}>
        {activeSession ? (
          <OntologyCopilotDrawer
            autoCollapseDraft
            focusedObject={focusedObject}
            initialSnapshot={restoredSnapshot ?? activeSession.snapshot}
            key={`${activeSession.id}:${revision}`}
            onChangeApplied={handleChangeApplied}
            onClearFocusedObject={handleClearFocusedObject}
            onClose={handleCreate}
            onHistoryChange={setHistoryState}
            onImportedNetwork={handleImportedNetwork}
            onOpenNetwork={(networkId) =>
              void navigate(`/knowledge-network/workspace/${networkId}/overview`)
            }
            onSnapshotChange={handleSnapshotChange}
            onBuildStateChange={setBuildFailed}
            open
            ref={drawerRef}
            variant="inline"
          />
        ) : null}
      </section>

      {draft && !previewOpen ? (
        <button
          aria-label={t("knowledgeNetwork.copilotWorkbenchExpandPreview")}
          className={styles.previewFab}
          onClick={() => setPreviewOpen(true)}
          title={t("knowledgeNetwork.copilotWorkbenchExpandPreview")}
          type="button"
        >
          <LeftOutlined />
          <span>{t("knowledgeNetwork.copilotWorkbenchCanvas")}</span>
        </button>
      ) : null}

      {previewOpen && draft ? (
        <aside className={styles.preview}>
          <div className={styles.previewHead}>
            <span className={styles.previewTitle}>
              {t("knowledgeNetwork.copilotWorkbenchCanvas")}
            </span>
            {draft ? (
              <span className={styles.previewCounts}>
                {t("knowledgeNetwork.copilotWorkbenchCounts", counts)}
              </span>
            ) : null}
            <AppButton
              aria-label={t("knowledgeNetwork.copilotUndo")}
              disabled={!historyState.canUndo}
              icon={<UndoOutlined />}
              onClick={() => drawerRef.current?.undoDraft()}
              size="small"
              title={t("knowledgeNetwork.copilotUndo")}
              type="text"
            />
            <AppButton
              aria-label={t("knowledgeNetwork.copilotRedo")}
              disabled={!historyState.canRedo}
              icon={<RedoOutlined />}
              onClick={() => drawerRef.current?.redoDraft()}
              size="small"
              title={t("knowledgeNetwork.copilotRedo")}
              type="text"
            />
            {activeSession?.importedNetworkId ? (
              <AppButton
                onClick={() =>
                  void navigate(
                    `/knowledge-network/workspace/${activeSession.importedNetworkId}/overview`,
                  )
                }
                size="small"
                type="link"
              >
                {t("knowledgeNetwork.copilotWorkbenchOpenNetwork")}
              </AppButton>
            ) : null}
            <AppButton
              disabled={buildFailed}
              icon={<CloudUploadOutlined />}
              onClick={() => drawerRef.current?.importDraft()}
              size="small"
              title={buildFailed ? t("knowledgeNetwork.copilotBuildFailed") : undefined}
              type="primary"
            >
              {t("knowledgeNetwork.copilotImport")}
            </AppButton>
            <Popover
              content={
                <div className={styles.versions}>
                  <AppButton
                    disabled={!draft}
                    onClick={handleSaveVersion}
                    size="small"
                    type="primary"
                  >
                    {t("knowledgeNetwork.copilotVersionSave")}
                  </AppButton>
                  {versions.length === 0 ? (
                    <span className={styles.versionsEmpty}>
                      {t("knowledgeNetwork.copilotVersionEmpty")}
                    </span>
                  ) : (
                    <ul className={styles.versionList}>
                      {versions.map((version) => (
                        <li className={styles.versionItem} key={version.id}>
                          <span className={styles.versionMeta}>
                            {new Date(version.at).toLocaleString()}
                          </span>
                          <AppButton
                            onClick={() => handleRestoreVersion(version)}
                            size="small"
                            type="link"
                          >
                            {t("knowledgeNetwork.copilotVersionRestore")}
                          </AppButton>
                          <AppButton
                            danger
                            onClick={() => handleDeleteVersion(version)}
                            size="small"
                            type="link"
                          >
                            {t("knowledgeNetwork.copilotVersionDelete")}
                          </AppButton>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              }
              onOpenChange={setVersionsOpen}
              open={versionsOpen}
              placement="bottomRight"
              title={t("knowledgeNetwork.copilotVersionTitle")}
              trigger="click"
            >
              <AppButton icon={<HistoryOutlined />} size="small" type="text">
                {t("knowledgeNetwork.copilotVersionTitle")}
              </AppButton>
            </Popover>
            {draft ? (
              <AppButton
                aria-label={t("knowledgeNetwork.copilotGraphExport")}
                icon={<DownloadOutlined />}
                onClick={handleExportPng}
                size="small"
                title={t("knowledgeNetwork.copilotGraphExport")}
                type="text"
              />
            ) : null}
            <AppButton
              aria-label={t("knowledgeNetwork.copilotWorkbenchCollapsePreview")}
              icon={<RightOutlined />}
              onClick={() => setPreviewOpen(false)}
              title={t("knowledgeNetwork.copilotWorkbenchCollapsePreview")}
              type="text"
            />
          </div>
          <div className={styles.previewBody} ref={previewBodyRef}>
            <OntologyGraphEditor
              compact
              height={520}
              highlightIds={highlightIds}
              ir={draft}
              key={activeSession?.id}
              layout={activeSession?.snapshot?.layout ?? {}}
              onChange={(next) => drawerRef.current?.applyIr(next)}
              onEditProperties={(object) => drawerRef.current?.editObject(object.id)}
              onLayoutChange={(positions) => drawerRef.current?.applyLayout(positions)}
              onSelectNode={(object) =>
                handleSelectNode(object ? { id: object.id, name: object.name } : null)
              }
              width={400}
            />
          </div>
        </aside>
      ) : null}
    </div>
  );
}
