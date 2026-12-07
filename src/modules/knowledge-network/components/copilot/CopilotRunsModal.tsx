/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Modal } from "antd";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import type { CopilotRunSummary } from "@/modules/knowledge-network/services/ontology-copilot.service";
import {
  copilotRunManifestUrl,
  listCopilotRuns,
} from "@/modules/knowledge-network/services/ontology-copilot.service";

import styles from "./CopilotRunsModal.module.css";

export type CopilotRunsModalProps = {
  open: boolean;
  onClose: () => void;
  /** 高亮本次构建对应的 run，方便用户确认刚生成的那条记录。 */
  highlightRunId?: string;
};

/** 抽取记录（M3b 质量页签的 v1）：列出最近运行，可下载 manifest.json。 */
export function CopilotRunsModal({ open, onClose, highlightRunId }: CopilotRunsModalProps) {
  const { t } = useTranslation();
  const [runs, setRuns] = useState<CopilotRunSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRuns(await listCopilotRuns());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setRuns([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [open, load]);

  return (
    <Modal
      footer={null}
      onCancel={onClose}
      open={open}
      title={t("knowledgeNetwork.copilotRunsTitle")}
      width={560}
    >
      <p className={styles.intro}>{t("knowledgeNetwork.copilotRunsIntro")}</p>
      {loading ? <p className={styles.hint}>{t("knowledgeNetwork.copilotRunsLoading")}</p> : null}
      {error ? (
        <p className={styles.error}>{t("knowledgeNetwork.copilotRunsFailed", { error })}</p>
      ) : null}
      {!loading && !error && runs.length === 0 ? (
        <p className={styles.hint}>{t("knowledgeNetwork.copilotRunsEmpty")}</p>
      ) : null}
      <ul className={styles.list}>
        {runs.map((run) => (
          <li
            className={`${styles.item} ${run.runId === highlightRunId ? styles.current : ""}`}
            key={run.runId}
          >
            <div className={styles.head}>
              <span className={styles.time}>{new Date(run.startedAt).toLocaleString()}</span>
              {run.runId === highlightRunId ? (
                <span className={styles.badge}>{t("knowledgeNetwork.copilotRunsCurrent")}</span>
              ) : null}
            </div>
            <div className={styles.meta}>
              {t("knowledgeNetwork.copilotRunsMeta", {
                mode: t(
                  run.mode === "llm"
                    ? "knowledgeNetwork.copilotModeLlm"
                    : "knowledgeNetwork.copilotModeHeuristic",
                ),
                model: run.model.name,
              })}
            </div>
            <div className={styles.counts}>
              <span>
                {run.chunks > 0
                  ? t("knowledgeNetwork.copilotRunsChunks", {
                      chunks: run.chunks,
                      failed: run.failedChunks,
                    })
                  : t("knowledgeNetwork.copilotRunsSinglePass")}
              </span>
              <span>
                {t("knowledgeNetwork.copilotRunsCounts", {
                  objects: run.objects,
                  relations: run.relations,
                })}
              </span>
            </div>
            <div className={styles.actions}>
              <AppButton href={copilotRunManifestUrl(run.runId)} size="small" target="_blank">
                {t("knowledgeNetwork.copilotRunsDownload")}
              </AppButton>
              <code className={styles.runId}>{run.runId}</code>
            </div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
