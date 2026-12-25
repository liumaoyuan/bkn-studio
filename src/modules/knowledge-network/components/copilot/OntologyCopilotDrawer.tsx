/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  ApartmentOutlined,
  CloudUploadOutlined,
  CloseOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  HistoryOutlined,
  InboxOutlined,
  TableOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  PlusOutlined,
  RedoOutlined,
  RobotOutlined,
  SafetyOutlined,
  SettingOutlined,
  ThunderboltOutlined,
  UndoOutlined,
  CheckCircleOutlined,
  SwapOutlined,
  UnorderedListOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { Checkbox, Drawer, Input, Modal, Select, Tag, Upload } from "antd";
import type { UploadProps } from "antd";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import type {
  AnalyzeCopilotResult,
  CopilotAnalyzeStep,
  CopilotBindingDetails,
  CopilotIntrospectSampling,
  CopilotIntrospectTarget,
  CopilotSshConfig,
  CopilotSslMode,
  CopilotIndexPlan,
  CopilotSchemaStats,
  CopilotBindingStats,
  CopilotEvidenceStats,
  CopilotClarification,
  CopilotClarificationOption,
  CopilotChatMessage,
  CopilotIr,
  CopilotIrObjectType,
  CopilotIrProperty,
  CopilotIrRelation,
  CopilotSynonymGroup,
  CopilotSynonymMerge,
  CopilotMergeMaterialSummary,
  CopilotExtractionAudit,
  CopilotSchemaBaseline,
  CopilotChunkTrace,
} from "@/modules/knowledge-network/services/ontology-copilot.service";
import { CopilotProgressPanel, type CopilotProgressSummary } from "./CopilotProgressPanel";
import { CopilotRunsModal } from "./CopilotRunsModal";
import {
  analyzeCopilot,
  analyzeCopilotStream,
  applyCopilotIndexPlan,
  compileCopilotIndexPlan,
  compileCopilotKnPayload,
  createCopilotAlignmentViews,
  createCopilotSessionId,
  downloadCopilotBindingKit,
  downloadCopilotPackage,
  findCopilotSynonyms,
  mergeCopilotMaterial,
  mergeCopilotSynonyms,
  introspectCopilotDatabaseStream,
  attachCopilotDataSource,
  compileCopilotAttachPlan,
  listCopilotDatabaseTables,
  listCopilotEmbeddingModels,
  getCopilotModelSettings,
  streamCopilotChat,
  testCopilotModelSettings,
  testCopilotDatabaseConnection,
  checkCopilotIr,
} from "@/modules/knowledge-network/services/ontology-copilot.service";
import type { CopilotIntrospectTable } from "@/modules/knowledge-network/services/ontology-copilot.service";
import type { CopilotIngestionDataset } from "@/modules/knowledge-network/services/copilot-ingestion.service";
import {
  buildCopilotIngestionSample,
  listCopilotIngestionDatasets,
} from "@/modules/knowledge-network/services/copilot-ingestion.service";
import {
  buildReportGraphCopilotSamples,
  EmptyReportGraphSampleError,
  listReportGraphSources,
  REPORT_GRAPH_RECORD_TYPES,
  REPORT_GRAPH_RECORD_TYPE_LABEL_KEYS,
  type ReportGraphRecordType,
} from "@/modules/knowledge-network/services/report-graph-source.service";
import type { ReportGraphCollection } from "@/modules/report-graph/types/report-graph";
import { importKnowledgeNetwork } from "@/modules/knowledge-network/services/network.service";
import { reconcileCopilotImportedNetwork } from "@/modules/knowledge-network/services/copilot-network-reconcile.service";
import type { CopilotSessionSnapshot } from "@/modules/knowledge-network/services/copilot-session.store";
import {
  listCopilotBaseNetworks,
  loadCopilotBaseDraft,
  type CopilotBaseNetwork,
} from "@/modules/knowledge-network/services/copilot-base.service";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  buildMaritimeTimelineTemplate,
  isMaritimeTimelineTemplate,
} from "@/modules/knowledge-network/lib/copilot-maritime-template";
import {
  COPILOT_DATABASE_OPTIONS,
  getCopilotDatabaseMeta,
} from "@/modules/knowledge-network/lib/copilot-databases";
import {
  prepareCopilotDraft,
  remapCopilotSelectionAfterRepair,
} from "@/modules/knowledge-network/lib/copilot-import-preparation";
import { normalizeCopilotObjectColors } from "@/modules/knowledge-network/lib/copilot-object-colors";
import { persistMaritimeTimelineRelationMappings } from "@/modules/knowledge-network/services/copilot-maritime-template.service";
import type { MaritimeTimelineNormalizationResult } from "@/modules/knowledge-network/services/maritime-timeline-dataset";
import {
  importNormalizedMaritimeTimelineDataset,
  loadPlatformMaritimeTimelineDataset,
  type MaritimeTimelineImportResult,
} from "@/modules/knowledge-network/services/maritime-timeline-platform.service";
import {
  buildSavedConnection,
  readSavedConnections,
  writeSavedConnections,
  type SavedCopilotConnection,
} from "../../lib/copilot-connections";

import styles from "./OntologyCopilotDrawer.module.css";
import { CopilotModelSettingsModal } from "./CopilotModelSettingsModal";
import { OntologyGraph } from "./OntologyGraph";
import { OntologyGraphEditor, type GraphPosition } from "./OntologyGraphEditor";
import { VirtualList } from "./VirtualList";

/** 与后端 bkn id 规则保持一致：小写字母开头，只含小写字母/数字/下划线。 */
const IDENTIFIER = /^[a-z][a-z0-9_]*$/;

function defaultIngestionTableIds(dataset: CopilotIngestionDataset): string[] {
  const tables = dataset.tables ?? [];
  if (tables.length > 1) {
    return tables.map((table) => table.id);
  }
  const onlyTableId = dataset.defaultTableId || tables[0]?.id || "";
  return onlyTableId ? [onlyTableId] : [];
}

const DEFAULT_REPORT_GRAPH_RECORD_TYPES: ReportGraphRecordType[] = [...REPORT_GRAPH_RECORD_TYPES];

function orderReportGraphSourceIds(sources: ReportGraphCollection[], selectedIds: string[]) {
  const selected = new Set(selectedIds);
  return sources.filter((item) => selected.has(item.id)).map((item) => item.id);
}

function normalizeIngestionTableIds(
  datasets: CopilotIngestionDataset[],
  current: Record<string, string[]>,
): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  datasets.forEach((dataset) => {
    const validIds = new Set((dataset.tables ?? []).map((table) => table.id));
    const existing = (current[dataset.id] ?? []).filter(
      (tableId) => validIds.size === 0 || validIds.has(tableId),
    );
    next[dataset.id] = existing.length > 0 ? existing : defaultIngestionTableIds(dataset);
  });
  return next;
}

function orderIngestionDatasetIds(
  datasets: CopilotIngestionDataset[],
  selectedIds: string[],
): string[] {
  const order = new Map(datasets.map((dataset, index) => [dataset.id, index]));
  return [...selectedIds].sort(
    (left, right) =>
      (order.get(left) ?? Number.POSITIVE_INFINITY) -
      (order.get(right) ?? Number.POSITIVE_INFINITY),
  );
}

/** 把名称转成 ASCII slug；中文等非 ASCII 名称返回 undefined（沿用原 id）。 */
function slugifyAscii(raw: string): string | undefined {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return IDENTIFIER.test(slug) ? slug : undefined;
}

function uniqueId(candidate: string, used: Set<string>): string {
  if (!used.has(candidate)) {
    return candidate;
  }
  let index = 2;
  while (used.has(`${candidate}_${index}`)) {
    index += 1;
  }
  return `${candidate}_${index}`;
}

type ObjectScope = "all" | "with_props" | "without_props";

type ChatEntry = CopilotChatMessage & {
  applied?: string[];
  clarifications?: CopilotClarification[];
};

type ChatClarificationAnswer = {
  question: string;
  option: CopilotClarificationOption;
};

type ChatClarificationSubmission = {
  answers: ChatClarificationAnswer[];
  note?: string;
};

function clearChatClarifications(messages: ChatEntry[]): ChatEntry[] {
  return messages.map((message) => {
    if (!message.clarifications?.length) {
      return message;
    }
    const next = { ...message };
    delete next.clarifications;
    return next;
  });
}

function ChatClarificationPanel({
  clarifications,
  disabled,
  onSkip,
  onSubmit,
}: {
  clarifications: CopilotClarification[];
  disabled: boolean;
  onSkip: () => void;
  onSubmit: (submission: ChatClarificationSubmission) => void;
}) {
  const { t } = useTranslation();
  const [selectedOptions, setSelectedOptions] = useState<Record<number, number>>({});
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const optionsFor = (clarification: CopilotClarification): CopilotClarificationOption[] =>
    clarification.options.length > 0
      ? clarification.options
      : [
          {
            label: t("knowledgeNetwork.copilotQuestionUseSuggestion"),
            recommended: true,
          },
        ];
  const complete = clarifications.every(
    (_clarification, index) => selectedOptions[index] !== undefined,
  );

  const submit = () => {
    if (!complete) {
      return;
    }
    const trimmedNote = note.trim();
    onSubmit({
      answers: clarifications.map((clarification, index) => ({
        question: clarification.question,
        option: optionsFor(clarification)[selectedOptions[index]],
      })),
      ...(trimmedNote ? { note: trimmedNote } : {}),
    });
  };

  return (
    <section aria-live="polite" className={styles.chatDecision}>
      <header className={styles.chatDecisionHeader}>
        <span className={styles.chatDecisionTitle}>
          <WarningOutlined />
          {t("knowledgeNetwork.copilotChatDecisionTitle", { count: clarifications.length })}
        </span>
        <span className={styles.chatDecisionHint}>
          {t("knowledgeNetwork.copilotChatDecisionHint")}
        </span>
      </header>
      <div className={styles.chatDecisionQuestions}>
        {clarifications.map((clarification, questionIndex) => (
          <fieldset
            className={styles.chatDecisionQuestion}
            key={`${clarification.id ?? ""}-${questionIndex}`}
          >
            <legend className={styles.chatDecisionQuestionText}>{clarification.question}</legend>
            {clarification.description ? (
              <div className={styles.chatDecisionQuestionDescription}>
                {clarification.description}
              </div>
            ) : null}
            <div className={styles.chatDecisionOptions}>
              {optionsFor(clarification).map((option, optionIndex) => {
                const selected = selectedOptions[questionIndex] === optionIndex;
                return (
                  <button
                    aria-pressed={selected}
                    className={`${styles.chatDecisionOption} ${
                      selected ? styles.chatDecisionOptionSelected : ""
                    }`}
                    disabled={disabled}
                    key={`${option.label}-${optionIndex}`}
                    onClick={() =>
                      setSelectedOptions((current) => ({
                        ...current,
                        [questionIndex]: optionIndex,
                      }))
                    }
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className={`${styles.chatDecisionRadio} ${
                        selected ? styles.chatDecisionRadioSelected : ""
                      }`}
                    />
                    <span className={styles.chatDecisionOptionBody}>
                      <span className={styles.chatDecisionOptionHeading}>
                        <span className={styles.chatDecisionOptionLabel}>{option.label}</span>
                        {option.recommended ? (
                          <span className={styles.chatDecisionRecommended}>
                            {t("knowledgeNetwork.copilotChatDecisionRecommended")}
                          </span>
                        ) : null}
                      </span>
                      {option.description ? (
                        <span className={styles.chatDecisionOptionDescription}>
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      {noteOpen ? (
        <div className={styles.chatDecisionNote}>
          <span className={styles.chatDecisionNoteLabel}>
            {t("knowledgeNetwork.copilotChatDecisionNoteLabel")}
          </span>
          <Input.TextArea
            aria-label={t("knowledgeNetwork.copilotChatDecisionNoteLabel")}
            autoFocus
            autoSize={{ maxRows: 4, minRows: 2 }}
            disabled={disabled}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("knowledgeNetwork.copilotChatDecisionNotePlaceholder")}
            value={note}
          />
        </div>
      ) : null}
      <div className={styles.chatDecisionFooter}>
        <button
          aria-expanded={noteOpen}
          className={styles.chatDecisionNoteToggle}
          disabled={disabled}
          onClick={() => setNoteOpen((current) => !current)}
          type="button"
        >
          {noteOpen
            ? t("knowledgeNetwork.copilotChatDecisionNoteHide")
            : t("knowledgeNetwork.copilotChatDecisionNoteToggle")}
        </button>
        <div className={styles.chatDecisionActions}>
          <AppButton disabled={disabled} onClick={onSkip} size="small" type="text">
            {t("knowledgeNetwork.copilotChatDecisionSkip")}
          </AppButton>
          <AppButton disabled={!complete || disabled} onClick={submit} size="small" type="primary">
            {t("knowledgeNetwork.copilotChatDecisionSubmit")}
          </AppButton>
        </div>
      </div>
    </section>
  );
}

export type OntologyCopilotDrawerProps = {
  open: boolean;
  onClose: () => void;
  /** 导入成功后回调，用于刷新知识网络列表。 */
  onImported?: () => void;
  /** 导入成功后跳转打开该知识网络（由列表页传入路由跳转）。 */
  onOpenNetwork?: (networkId: string) => void;
  /**
   * 展示形态：drawer 为右侧抽屉（列表页快速入口），inline 为工作台页面内嵌的一栏。
   * inline 时不再渲染遮罩与固定定位，整体高度交给父容器。
   */
  variant?: "drawer" | "inline";
  /** 会话历史注入的初始快照；传入时优先于全局草稿缓存（工作台切换会话用）。 */
  initialSnapshot?: CopilotSessionSnapshot | null;
  /** 草案 / 消息变化时回写快照；传入后不再写全局草稿缓存，由会话历史负责持久化。 */
  onSnapshotChange?: (snapshot: CopilotSessionSnapshot) => void;
  /** 导入成功后回传网络信息，供会话列表标记「已导入」。 */
  onImportedNetwork?: (payload: { networkId: string; networkName: string }) => void;
  /** 工作台预览里选中的对象，作为下一轮对话的聚焦上下文。 */
  focusedObject?: { id: string; name: string } | null;
  /** 清除聚焦对象（输入框上方的 chip 关闭按钮）。 */
  onClearFocusedObject?: () => void;
  /** 草案被模型或手动修改后回传发生变化的对象 id，供预览高亮。 */
  onChangeApplied?: (objectIds: string[]) => void;
  /** 工作台内嵌时首次生成草案自动折叠草案卡片，让对话保持主区。 */
  autoCollapseDraft?: boolean;
  /** 构建失败（模型不可用等）时回传，供上层禁用「导入到平台」。 */
  onBuildStateChange?: (failed: boolean) => void;
  /** 撤销/重做可用状态变化时回传，供工作台预览工具栏同步按钮状态。 */
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
};

/** 上传文件的两类用途：设计报告用于理解业务语义，数据表用于推导结构。 */
type CopilotUploadKind = "report" | "data";

type CopilotUploadItem = {
  file: File;
  kind: CopilotUploadKind;
};

/** 撤销栈深度上限，避免大草案占太多内存。 */
const MAX_DRAFT_HISTORY = 20;

/** 草案自动保存的 localStorage 键（同浏览器下次打开可恢复）。 */
const COPILOT_DRAFT_STORAGE_KEY = "bkn-studio:copilot-draft:v1";
/** 最近一次构建过程的步骤（恢复草案时一并展示）。 */
const COPILOT_STEPS_STORAGE_KEY = "bkn-studio:copilot-steps:v1";

function summarizeIr(ir: CopilotIr): CopilotProgressSummary {
  return {
    objects: ir.objectTypes.length,
    attributes: ir.objectTypes.reduce((sum, item) => sum + item.properties.length, 0),
    relations: ir.relations.length,
    actions: ir.actionTypes?.length ?? 0,
    risks: ir.riskTypes?.length ?? 0,
  };
}

type StoredCopilotSteps = {
  steps: CopilotAnalyzeStep[];
  summary: CopilotProgressSummary | null;
  savedAt: string;
};

type StoredCopilotDraft = {
  draft: CopilotIr;
  draftMode: "llm" | "heuristic";
  messages: ChatEntry[];
  binding: CopilotBindingStats | null;
  bindingDetails: CopilotBindingDetails | null;
  evidence: CopilotEvidenceStats | null;
  /** 数据库结构输入（DDL / dump）的解析统计。 */
  schema?: CopilotSchemaStats | null;
  /** 数据库结构输入时由模型生成的待确认问题。 */
  openQuestions?: string[];
  /** 增量演化：草案来自哪个已有知识网络（新建草案时为 null）。 */
  baseNetwork?: CopilotBaseNetwork | null;
  /** 本次草案对应的抽取 run id（M3b，用于抽取记录高亮）。 */
  runId?: string | null;
  /** 图谱编辑器里拖动后的节点位置。 */
  layout?: Record<string, { x: number; y: number }> | null;
  savedAt: number;
};

/** 供工作台预览直接编辑草案的句柄（预览图与抽屉共享同一份草案）。 */
export type OntologyCopilotDrawerHandle = {
  /** 应用一次草案修改（会进入撤销栈）。 */
  applyIr: (ir: CopilotIr) => void;
  /** 应用拖动后的节点位置。 */
  applyLayout: (positions: Record<string, GraphPosition>) => void;
  /** 打开某个对象的属性编辑器。 */
  editObject: (objectId: string) => void;
  /** 收起草案卡片（工作台预览打开时让出主区）。 */
  collapseDraft: () => void;
  /** 触发导入到平台（工作台预览头部复用）。 */
  importDraft: () => void;
  /** 撤销一次草案修改（工作台预览头部工具栏复用）。 */
  undoDraft: () => void;
  /** 重做一次被撤销的修改。 */
  redoDraft: () => void;
};

export const OntologyCopilotDrawer = forwardRef<
  OntologyCopilotDrawerHandle,
  OntologyCopilotDrawerProps
>(function OntologyCopilotDrawer(
  {
    open,
    onClose,
    onImported,
    onOpenNetwork,
    variant = "drawer",
    initialSnapshot,
    onSnapshotChange,
    onHistoryChange,
    onImportedNetwork,
    focusedObject = null,
    onClearFocusedObject,
    onChangeApplied,
    autoCollapseDraft = false,
    onBuildStateChange,
  },
  ref,
) {
  const { t } = useTranslation();
  const sessionIdRef = useRef(createCopilotSessionId());
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<CopilotUploadItem[]>([]);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraftState] = useState<CopilotIr | null>(null);
  const draftRef = useRef<CopilotIr | null>(null);
  const draftPastRef = useRef<CopilotIr[]>([]);
  const draftFutureRef = useRef<CopilotIr[]>([]);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });
  const [selfChecking, setSelfChecking] = useState(false);
  const runSelfCheck = useCallback(async () => {
    if (!draft || selfChecking) return;
    setSelfChecking(true);
    try {
      const result = await checkCopilotIr(draft);
      if (!result.ok) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `自检失败：${result.errors.join("；")}` },
        ]);
        return;
      }
      const { summary } = result;
      if (result.changed) {
        const repaired = prepareCopilotDraft(result.ir);
        draftRef.current = repaired;
        setDraftState(repaired);
      }
      const detail = result.issues
        .slice(0, 5)
        .map(
          (issue) =>
            `${issue.fixed ? "已修复" : issue.level === "error" ? "错误" : "提示"}：${issue.message}`,
        )
        .join("\n");
      const head = result.changed
        ? `已自检并修复 ${summary.fixed} 处问题，剩余 ${result.issues.length - summary.fixed} 条提示。`
        : `自检完成：没有需要修复的问题（${result.issues.length} 条提示）。`;
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: detail ? `${head}\n${detail}` : head },
      ]);
    } finally {
      setSelfChecking(false);
    }
  }, [draft, selfChecking]);

  const [synonymsOpen, setSynonymsOpen] = useState(false);
  const [synonymGroups, setSynonymGroups] = useState<CopilotSynonymGroup[]>([]);
  const [synonymBusy, setSynonymBusy] = useState(false);
  const [synonymError, setSynonymError] = useState("");
  const [synonymSelected, setSynonymSelected] = useState<Record<string, boolean>>({});
  const [synonymCanonical, setSynonymCanonical] = useState<Record<string, string>>({});
  const [audit, setAudit] = useState<CopilotExtractionAudit | null>(null);

  const openSynonyms = useCallback(async () => {
    if (!draft || synonymBusy) return;
    setSynonymBusy(true);
    setSynonymError("");
    try {
      const result = await findCopilotSynonyms(draft);
      if (!result.ok) {
        setSynonymError(result.errors.join("；"));
        return;
      }
      const selected: Record<string, boolean> = {};
      const canonical: Record<string, string> = {};
      for (const group of result.groups) {
        selected[group.id] = group.confidence !== "low";
        canonical[group.id] = group.canonicalId;
      }
      setSynonymGroups(result.groups);
      setSynonymSelected(selected);
      setSynonymCanonical(canonical);
      setSynonymsOpen(true);
    } catch (error) {
      setSynonymError(extractRequestErrorMessage(error) || String(error));
    } finally {
      setSynonymBusy(false);
    }
  }, [draft, synonymBusy]);

  const pendingSynonymGroups = useMemo(
    () => synonymGroups.filter((group) => synonymSelected[group.id]),
    [synonymGroups, synonymSelected],
  );

  const confirmSynonyms = useCallback(async () => {
    if (!draft || pendingSynonymGroups.length === 0 || synonymBusy) return;
    setSynonymBusy(true);
    setSynonymError("");
    try {
      const merges: CopilotSynonymMerge[] = pendingSynonymGroups.map((group) => ({
        objectIds: group.members.map((member) => member.objectId),
        canonicalId: synonymCanonical[group.id] ?? group.canonicalId,
      }));
      const result = await mergeCopilotSynonyms(draft, merges);
      if (!result.ok) {
        setSynonymError(result.errors.join("；"));
        return;
      }
      setDraftState(result.ir);
      setSynonymsOpen(false);
    } catch (error) {
      setSynonymError(extractRequestErrorMessage(error) || String(error));
    } finally {
      setSynonymBusy(false);
    }
  }, [draft, pendingSynonymGroups, synonymBusy, synonymCanonical]);

  const [draftMode, setDraftMode] = useState<"llm" | "heuristic">("heuristic");
  const [binding, setBinding] = useState<CopilotBindingStats | null>(null);
  const [bindingDetails, setBindingDetails] = useState<CopilotBindingDetails | null>(null);
  const [bindingOpen, setBindingOpen] = useState(false);
  const [evidence, setEvidence] = useState<CopilotEvidenceStats | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [schemaStats, setSchemaStats] = useState<CopilotSchemaStats | null>(null);
  const [baseline, setBaseline] = useState<CopilotSchemaBaseline | null>(null);
  const [chunkTrace, setChunkTrace] = useState<CopilotChunkTrace | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [runsOpen, setRunsOpen] = useState(false);
  const [masking, setMasking] = useState<{ columns: number; values: number } | null>(null);
  const [openQuestions, setOpenQuestions] = useState<string[]>([]);
  const [baseNetwork, setBaseNetwork] = useState<CopilotBaseNetwork | null>(null);
  const [basePickerOpen, setBasePickerOpen] = useState(false);
  const [baseNetworks, setBaseNetworks] = useState<CopilotBaseNetwork[]>([]);
  const [baseNetworksLoading, setBaseNetworksLoading] = useState(false);
  const [baseNetworkId, setBaseNetworkId] = useState<string | null>(null);
  const [baseLoading, setBaseLoading] = useState(false);
  const [analyzeWarnings, setAnalyzeWarnings] = useState<string[]>([]);
  const [fallbackNotice, setFallbackNotice] = useState<{ reason: string } | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeSteps, setAnalyzeSteps] = useState<CopilotAnalyzeStep[]>([]);
  const [analyzeSummary, setAnalyzeSummary] = useState<CopilotProgressSummary | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const extractDegraded =
    Boolean(analyzeError) ||
    analyzeSteps.some((step) => Boolean(step.error)) ||
    Boolean(fallbackNotice);
  const [stepsPersisted, setStepsPersisted] = useState(false);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftQuery, setDraftQuery] = useState("");
  const [objectScope, setObjectScope] = useState<ObjectScope>("all");
  const [endpointFilter, setEndpointFilter] = useState("all");
  const [selectedObjects, setSelectedObjects] = useState<string[]>([]);
  const [selectedRelations, setSelectedRelations] = useState<string[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [checkingModel, setCheckingModel] = useState(false);
  const modelVerifiedRef = useRef(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [draftCollapsed, setDraftCollapsed] = useState(false);
  const [draftView, setDraftView] = useState<"list" | "graph">("list");
  const autoCollapsedRef = useRef(false);
  // 工作台内嵌：首次生成草案后收起草案卡片，把主区留给对话，图谱在右侧预览里看。
  useEffect(() => {
    if (!autoCollapseDraft || !draft || autoCollapsedRef.current) {
      return;
    }
    autoCollapsedRef.current = true;
    setDraftCollapsed(true);
  }, [autoCollapseDraft, draft]);
  const [graphFullscreen, setGraphFullscreen] = useState(false);
  const [graphLayout, setGraphLayout] = useState<Record<string, GraphPosition>>({});
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const [partialImportOpen, setPartialImportOpen] = useState(false);
  const [importedName, setImportedName] = useState<string | null>(null);
  const [importedId, setImportedId] = useState<string | null>(null);
  const [importedKind, setImportedKind] = useState<"created" | "updated">("created");

  /** 导入成功后把网络信息回传给会话历史（用于「已导入」状态与回链）。 */
  const importedNotifiedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!importedId || !onImportedNetwork) {
      return;
    }
    if (importedNotifiedRef.current === importedId) {
      return;
    }
    importedNotifiedRef.current = importedId;
    onImportedNetwork({ networkId: importedId, networkName: importedName ?? importedId });
  }, [importedId, importedName, onImportedNetwork]);
  const [importError, setImportError] = useState<string | null>(null);
  const [introspectOpen, setIntrospectOpen] = useState(false);
  const [introspectBusy, setIntrospectBusy] = useState(false);
  const [introspectTesting, setIntrospectTesting] = useState(false);
  const [introspectError, setIntrospectError] = useState<string | null>(null);
  const [introspectMessage, setIntrospectMessage] = useState<string | null>(null);
  const [autoAttach, setAutoAttach] = useState(true);
  // 平台不接受 data_properties[].mapped_field，字段级绑定只能靠「列名与属性名一致」的视图。
  const [autoAlignViews, setAutoAlignViews] = useState(true);
  const [attachNotice, setAttachNotice] = useState<string | null>(null);
  const [indexPlan, setIndexPlan] = useState<CopilotIndexPlan | null>(null);
  const [indexBusy, setIndexBusy] = useState(false);
  const [indexNotice, setIndexNotice] = useState<string | null>(null);
  const [embeddingModelId, setEmbeddingModelId] = useState("");
  // 「先选表再生成」：大库一次读 200 张表既慢又杂，先列出来让用户勾选。
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [tablePickerLoading, setTablePickerLoading] = useState(false);
  const [tablePickerError, setTablePickerError] = useState<string | null>(null);
  const [tableOptions, setTableOptions] = useState<CopilotIntrospectTable[]>([]);
  const [tableSelected, setTableSelected] = useState<string[]>([]);
  const [tableQuery, setTableQuery] = useState("");
  const filteredTableOptions = useMemo(() => {
    const query = tableQuery.trim().toLowerCase();
    if (!query) {
      return tableOptions;
    }
    return tableOptions.filter(
      (table) =>
        table.name.toLowerCase().includes(query) ||
        (table.comment ?? "").toLowerCase().includes(query),
    );
  }, [tableOptions, tableQuery]);
  const previousDraftIdsRef = useRef<{ objects: string[]; relations: string[] }>({
    objects: [],
    relations: [],
  });

  /** 草案变化时同步选择集：移除已删除项，新增项默认选中（保留用户手动取消）。 */
  useEffect(() => {
    if (!draft) {
      previousDraftIdsRef.current = { objects: [], relations: [] };
      setSelectedObjects((current) => (current.length === 0 ? current : []));
      setSelectedRelations((current) => (current.length === 0 ? current : []));
      return;
    }
    const objectIds = draft.objectTypes.map((item) => item.id);
    const relationIds = draft.relations.map((item) => item.id);
    const previous = previousDraftIdsRef.current;
    const addedObjects = objectIds.filter((id) => !previous.objects.includes(id));
    const addedRelations = relationIds.filter((id) => !previous.relations.includes(id));
    previousDraftIdsRef.current = { objects: objectIds, relations: relationIds };
    setSelectedObjects((current) => {
      const kept = current.filter((id) => objectIds.includes(id));
      return [...kept, ...addedObjects.filter((id) => !kept.includes(id))];
    });
    setSelectedRelations((current) => {
      const kept = current.filter((id) => relationIds.includes(id));
      return [...kept, ...addedRelations.filter((id) => !kept.includes(id))];
    });
  }, [draft]);
  const [introspectForm, setIntrospectForm] = useState<CopilotIntrospectTarget>({
    dialect: "mysql",
    flavor: "mysql",
    host: "127.0.0.1",
    port: 3306,
    database: "",
    user: "",
    password: "",
    sampling: "standard",
    sslMode: "prefer",
  });
  const [introspectSsh, setIntrospectSsh] = useState<CopilotSshConfig & { enabled: boolean }>({
    enabled: false,
    host: "",
    port: 22,
    user: "",
    password: "",
    privateKey: "",
  });
  const [savedConnections, setSavedConnections] = useState<SavedCopilotConnection[]>(() =>
    readSavedConnections(),
  );
  const [ingestionOpen, setIngestionOpen] = useState(false);
  const [ingestionLoading, setIngestionLoading] = useState(false);
  const [ingestionBusy, setIngestionBusy] = useState(false);
  const [ingestionError, setIngestionError] = useState<string | null>(null);
  const [ingestionSpaceId, setIngestionSpaceId] = useState("");
  const [ingestionSpace, setIngestionSpace] = useState("");
  const [ingestionDatasets, setIngestionDatasets] = useState<CopilotIngestionDataset[]>([]);
  const [ingestionDatasetIds, setIngestionDatasetIds] = useState<string[]>([]);
  const [ingestionTableIds, setIngestionTableIds] = useState<Record<string, string[]>>({});
  const [reportGraphSources, setReportGraphSources] = useState<ReportGraphCollection[]>([]);
  const [reportGraphSourceIds, setReportGraphSourceIds] = useState<string[]>([]);
  const [reportGraphRecordTypes, setReportGraphRecordTypes] = useState<
    Record<string, ReportGraphRecordType[]>
  >({});
  const [timelineImportOpen, setTimelineImportOpen] = useState(false);
  const [timelineImportDatasetId, setTimelineImportDatasetId] = useState("");
  const [timelineImportTableId, setTimelineImportTableId] = useState("");
  const [timelineImportLoading, setTimelineImportLoading] = useState(false);
  const [timelineImportBusy, setTimelineImportBusy] = useState(false);
  const [timelineImportError, setTimelineImportError] = useState<string | null>(null);
  const [timelineValidation, setTimelineValidation] =
    useState<MaritimeTimelineNormalizationResult | null>(null);
  const [timelineImportResult, setTimelineImportResult] =
    useState<MaritimeTimelineImportResult | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  /** 同步撤销/重做可用状态，让按钮在历史变化后刷新。 */
  const syncHistoryState = useCallback(() => {
    setHistoryState({
      canUndo: draftPastRef.current.length > 0,
      canRedo: draftFutureRef.current.length > 0,
    });
  }, []);

  useEffect(() => {
    onHistoryChange?.(historyState);
  }, [historyState, onHistoryChange]);

  /**
   * 草案唯一写入口：支持值和函数两种写法。
   * 与 useState 的区别是会自动把上一版草案压入撤销栈（生成新草案时也一样，可撤回）。
   */
  const setDraft = useCallback(
    (value: CopilotIr | null | ((current: CopilotIr | null) => CopilotIr | null)) => {
      const current = draftRef.current;
      const rawNext = typeof value === "function" ? value(current) : value;
      const next = rawNext ? normalizeCopilotObjectColors(rawNext) : rawNext;
      if (next === current) {
        return;
      }
      if (current) {
        draftPastRef.current = [...draftPastRef.current.slice(-(MAX_DRAFT_HISTORY - 1)), current];
        draftFutureRef.current = [];
      }
      draftRef.current = next;
      setDraftState(next);
      syncHistoryState();
    },
    [syncHistoryState],
  );

  /** 不记历史、直接清空草案（「清空」按钮用）。 */
  const [relationEditingId, setRelationEditingId] = useState<string | null>(null);
  const [relationForm, setRelationForm] = useState({
    name: "",
    source: "",
    target: "",
    cardinality: "",
    description: "",
  });
  const [relationError, setRelationError] = useState("");
  const [materialOpen, setMaterialOpen] = useState(false);
  const [materialText, setMaterialText] = useState("");
  const [materialFiles, setMaterialFiles] = useState<File[]>([]);
  const [materialBusy, setMaterialBusy] = useState(false);
  const [materialError, setMaterialError] = useState("");
  const [materialSummary, setMaterialSummary] = useState<CopilotMergeMaterialSummary | null>(null);
  const materialUploadRef = useRef<HTMLInputElement | null>(null);

  const editingRelation = draft?.relations.find((item) => item.id === relationEditingId) ?? null;

  const openRelationEditor = useCallback(
    (relationId: string) => {
      const relation = draft?.relations.find((item) => item.id === relationId);
      if (!relation) return;
      setRelationEditingId(relationId);
      setRelationError("");
      setRelationForm({
        name: relation.name,
        source: relation.source,
        target: relation.target,
        cardinality: relation.cardinality ?? "",
        description: relation.description ?? "",
      });
    },
    [draft],
  );

  const closeRelationEditor = useCallback(() => {
    setRelationEditingId(null);
    setRelationError("");
  }, []);

  const saveRelationEditor = useCallback(() => {
    if (!draft || !relationEditingId) return;
    const name = relationForm.name.trim();
    if (!name) {
      setRelationError(t("knowledgeNetwork.copilotRelationNameRequired"));
      return;
    }
    if (
      !relationForm.source ||
      !relationForm.target ||
      relationForm.source === relationForm.target
    ) {
      setRelationError(t("knowledgeNetwork.copilotRelationEndpointInvalid"));
      return;
    }
    setDraft((current) =>
      current
        ? {
            ...current,
            relations: current.relations.map((item) =>
              item.id === relationEditingId
                ? {
                    ...item,
                    name,
                    source: relationForm.source,
                    target: relationForm.target,
                    cardinality:
                      relationForm.cardinality === ""
                        ? undefined
                        : (relationForm.cardinality as CopilotIrRelation["cardinality"]),
                    description: relationForm.description.trim(),
                  }
                : item,
            ),
          }
        : current,
    );
    closeRelationEditor();
  }, [draft, relationEditingId, relationForm, setDraft, closeRelationEditor, t]);

  const pickMaterialFile = useCallback((file: File) => {
    setMaterialFiles((current) =>
      current.some((item) => item.name === file.name) ? current : [...current, file],
    );
    return false;
  }, []);

  const handleAbsorbMaterial = useCallback(async () => {
    if (!draft || materialBusy) return;
    setMaterialBusy(true);
    setMaterialError("");
    setMaterialSummary(null);
    setAnalyzeSteps([]);
    setAnalyzeSummary(null);
    setStepsPersisted(false);
    try {
      const reportFiles = materialFiles.filter((file) =>
        /.(docx?|pdf|pptx?|md|markdown|txt|html?)$/i.test(file.name),
      );
      const dataFiles = materialFiles.filter((file) =>
        /.(xlsx?|csv|tsv|json|sql|ya?ml|ddl)$/i.test(file.name),
      );
      const analyzed = await analyzeCopilot({
        dataFiles,
        networkName: draft.networkName,
        reportFiles,
        text: materialText,
      });
      if (!analyzed.ok) {
        setMaterialError(analyzed.errors.join("；"));
        return;
      }
      const merged = await mergeCopilotMaterial(draft, analyzed.ir);
      if (!merged.ok) {
        setMaterialError(merged.errors.join("；"));
        return;
      }
      setDraft(merged.ir);
      setMaterialSummary(merged.summary);
      setMaterialText("");
      setMaterialFiles([]);
    } catch (error) {
      setMaterialError(extractRequestErrorMessage(error) || String(error));
    } finally {
      setMaterialBusy(false);
    }
  }, [draft, materialBusy, materialFiles, materialText, setDraft]);

  const resetDraft = useCallback(() => {
    draftPastRef.current = [];
    draftFutureRef.current = [];
    draftRef.current = null;
    setDraftState(null);
    setGraphLayout({});
    syncHistoryState();
    try {
      window.localStorage.removeItem(COPILOT_DRAFT_STORAGE_KEY);
    } catch {
      // localStorage 不可用时忽略（隐私模式等）。
    }
  }, [syncHistoryState]);

  const undoDraft = useCallback(() => {
    const current = draftRef.current;
    const previous = draftPastRef.current.at(-1);
    if (!current || !previous) {
      return;
    }
    draftPastRef.current = draftPastRef.current.slice(0, -1);
    draftFutureRef.current = [current, ...draftFutureRef.current].slice(0, MAX_DRAFT_HISTORY);
    draftRef.current = previous;
    setDraftState(previous);
    syncHistoryState();
  }, [syncHistoryState]);

  const redoDraft = useCallback(() => {
    const current = draftRef.current;
    const next = draftFutureRef.current[0];
    if (!current || !next) {
      return;
    }
    draftFutureRef.current = draftFutureRef.current.slice(1);
    draftPastRef.current = [...draftPastRef.current.slice(-(MAX_DRAFT_HISTORY - 1)), current];
    draftRef.current = next;
    setDraftState(next);
    syncHistoryState();
  }, [syncHistoryState]);

  /** 会话模式下只在挂载时注入一次快照，避免页面回写快照时把编辑中的状态冲掉。 */
  const hydratedSnapshotRef = useRef(false);

  /** 打开抽屉时恢复上次未清空的草案（同浏览器）；会话模式改用注入快照。 */
  useEffect(() => {
    if (!open || draftRef.current) {
      return;
    }
    try {
      let saved: StoredCopilotDraft | null = null;
      if (onSnapshotChange) {
        if (hydratedSnapshotRef.current) {
          return;
        }
        hydratedSnapshotRef.current = true;
        if (!initialSnapshot) {
          return;
        }
        saved = {
          ...initialSnapshot,
          draft: initialSnapshot.draft ?? undefined,
        } as StoredCopilotDraft;
        if (!initialSnapshot.draft) {
          // 只有对话、还没有草案的会话：恢复消息即可，不覆盖空草案。
          setMessages(
            Array.isArray(initialSnapshot.messages) ? initialSnapshot.messages.slice(-40) : [],
          );
          setRunId(initialSnapshot.runId ?? null);
          setGraphLayout(initialSnapshot.layout ?? {});
          return;
        }
      } else {
        const raw = window.localStorage.getItem(COPILOT_DRAFT_STORAGE_KEY);
        if (!raw) {
          return;
        }
        saved = JSON.parse(raw) as StoredCopilotDraft;
      }
      if (!saved?.draft || !Array.isArray(saved.draft.objectTypes)) {
        return;
      }
      const restoredDraft = saved.baseNetwork
        ? normalizeCopilotObjectColors(saved.draft)
        : prepareCopilotDraft(saved.draft);
      draftRef.current = restoredDraft;
      setDraftState(restoredDraft);
      setDraftMode(saved.draftMode === "llm" ? "llm" : "heuristic");
      setMessages(Array.isArray(saved.messages) ? saved.messages.slice(-40) : []);
      setBinding(saved.binding ?? null);
      setBindingDetails(saved.bindingDetails ?? null);
      setEvidence(saved.evidence ?? null);
      setSchemaStats(saved.schema ?? null);
      setBaseline(null);
      setChunkTrace(null);
      setRunId(saved.runId ?? null);
      setGraphLayout(saved.layout ?? {});
      setOpenQuestions(Array.isArray(saved.openQuestions) ? saved.openQuestions : []);
      setBaseNetwork(saved.baseNetwork ?? null);
      const rawSteps = window.localStorage.getItem(COPILOT_STEPS_STORAGE_KEY);
      if (rawSteps) {
        const parsed = JSON.parse(rawSteps) as StoredCopilotSteps | CopilotAnalyzeStep[];
        const savedSteps = Array.isArray(parsed) ? parsed : parsed.steps;
        if (Array.isArray(savedSteps)) {
          setAnalyzeSteps(savedSteps.slice(-12));
        }
        const savedSummary = Array.isArray(parsed) ? null : parsed.summary;
        if (savedSummary) {
          setAnalyzeSummary(savedSummary);
        }
        setStepsPersisted(true);
      }
    } catch {
      // 损坏的本地缓存直接忽略，不阻塞使用。
    }
  }, [open, initialSnapshot, onSnapshotChange]);

  /** 构建步骤与汇总变化时写入本地缓存，重新打开抽屉仍能看到上次过程。 */
  useEffect(() => {
    if (!open || analyzeSteps.length === 0) {
      return;
    }
    try {
      const payload: StoredCopilotSteps = {
        steps: analyzeSteps,
        summary: analyzeSummary,
        savedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(COPILOT_STEPS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // 忽略存储失败
    }
  }, [analyzeSteps, analyzeSummary, open]);

  /** 用 ref 持有回写函数，避免父组件每次渲染传新函数导致自动保存反复触发。 */
  const onSnapshotChangeRef = useRef(onSnapshotChange);
  useEffect(() => {
    onSnapshotChangeRef.current = onSnapshotChange;
  }, [onSnapshotChange]);

  const onChangeAppliedRef = useRef(onChangeApplied);
  useEffect(() => {
    onChangeAppliedRef.current = onChangeApplied;
  }, [onChangeApplied]);

  /** 草案变化后对比对象 id，把新增/修改的对象回传给工作台做预览高亮。 */
  const previousDraftRef = useRef<CopilotIr | null>(null);
  useEffect(() => {
    const previous = previousDraftRef.current;
    previousDraftRef.current = draft;
    if (!previous || !draft) {
      return;
    }
    const before = new Map(previous.objectTypes.map((object) => [object.id, object]));
    const changed = draft.objectTypes
      .filter((object) => {
        const saved = before.get(object.id);
        return !saved || JSON.stringify(saved) !== JSON.stringify(object);
      })
      .map((object) => object.id);
    if (changed.length > 0) {
      onChangeAppliedRef.current?.(changed);
    }
  }, [draft]);

  /** 草案/消息变化时自动保存：会话模式回写快照，否则写全局草稿缓存（清空会删除）。 */
  useEffect(() => {
    if (!open) {
      return;
    }
    const payload: CopilotSessionSnapshot = {
      draft,
      draftMode,
      messages: messages.slice(-40),
      binding,
      bindingDetails,
      evidence,
      schema: schemaStats,
      openQuestions,
      baseNetwork,
      runId,
      layout: graphLayout,
      savedAt: Date.now(),
    };
    if (onSnapshotChangeRef.current) {
      onSnapshotChangeRef.current(payload);
      return;
    }
    try {
      if (!draft) {
        window.localStorage.removeItem(COPILOT_DRAFT_STORAGE_KEY);
        return;
      }
      const stored: StoredCopilotDraft = {
        draft,
        draftMode,
        messages: messages.slice(-40),
        binding,
        bindingDetails,
        evidence,
        schema: schemaStats,
        openQuestions,
        baseNetwork,
        runId,
        layout: graphLayout,
        savedAt: payload.savedAt,
      };
      window.localStorage.setItem(COPILOT_DRAFT_STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // 存储超限时忽略，不影响主流程。
    }
  }, [
    open,
    draft,
    draftMode,
    messages,
    binding,
    bindingDetails,
    evidence,
    schemaStats,
    openQuestions,
    baseNetwork,
    runId,
    graphLayout,
  ]);

  /** Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y 撤销重做（输入框内不拦截）。 */
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName ?? "";
      if (tagName === "INPUT" || tagName === "TEXTAREA" || target?.isContentEditable) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          redoDraft();
        } else {
          undoDraft();
        }
      } else if (key === "y") {
        event.preventDefault();
        redoDraft();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, redoDraft, undoDraft]);

  const pickFile = useCallback((file: File, kind: CopilotUploadKind) => {
    const raw = (file as File & { originFileObj?: File }).originFileObj ?? file;
    setFiles((prev) =>
      prev.some((item) => item.file.name === raw.name) ? prev : [...prev, { file: raw, kind }],
    );
    return false;
  }, []);

  const beforeUploadReport = useCallback<NonNullable<UploadProps["beforeUpload"]>>(
    (file) => pickFile(file, "report"),
    [pickFile],
  );

  const beforeUploadData = useCallback<NonNullable<UploadProps["beforeUpload"]>>(
    (file) => pickFile(file, "data"),
    [pickFile],
  );

  useEffect(() => {
    const node = messagesRef.current;
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages, progress]);
  const handleSend = useCallback(
    async (overrideText?: string) => {
      const text = (overrideText ?? input).trim();
      if (!text || streaming || checkingModel) {
        return;
      }
      const content = focusedObject
        ? `${t("knowledgeNetwork.copilotFocusPrefix", { name: focusedObject.name })}\n${text}`
        : text;

      const outgoing: ChatEntry[] = [
        ...clearChatClarifications(messages),
        { role: "user", content },
      ];
      setMessages([...outgoing, { role: "assistant", content: "" }]);
      if (!overrideText) {
        setInput("");
      }
      setStreaming(true);
      setProgress(null);
      setError(null);
      if (draft && draft.objectTypes.length + draft.relations.length > 16) {
        setDraftCollapsed(true);
      }

      try {
        await streamCopilotChat({
          sessionId: sessionIdRef.current,
          messages: outgoing,
          draft,
          onEvent: (event) => {
            if (event.type === "status") {
              const stageKey = `knowledgeNetwork.copilotStage${event.stage === "replying" ? "Replying" : event.stage === "applying" ? "Applying" : "Thinking"}`;
              setProgress(t(stageKey));
              return;
            }
            if (event.type === "delta") {
              setProgress(null);
              setMessages((prev) => {
                const next = [...prev];
                const last = next.at(-1);
                if (last?.role === "assistant") {
                  next[next.length - 1] = { ...last, content: last.content + event.text };
                }
                return next;
              });
              return;
            }
            if (event.type === "error") {
              setError(event.message ?? t("knowledgeNetwork.copilotError"));
              return;
            }
            if (event.type === "done") {
              if (event.ir) {
                setDraft(event.ir);
                setDraftMode("llm");
                setDraftQuery("");
                setObjectScope("all");
                setEndpointFilter("all");
              }
              if (event.applied && event.applied.length > 0) {
                setMessages((prev) => {
                  const next = [...prev];
                  const last = next.at(-1);
                  if (last?.role === "assistant") {
                    next[next.length - 1] = { ...last, applied: event.applied };
                  }
                  return next;
                });
              }
              if (event.note) {
                setMessages((prev) => {
                  const next = [...prev];
                  const last = next.at(-1);
                  if (last?.role === "assistant") {
                    next[next.length - 1] = {
                      ...last,
                      content: `${last.content}\n（${event.note}）`,
                    };
                  }
                  return next;
                });
              }
              if (event.clarifications && event.clarifications.length > 0) {
                setMessages((prev) => {
                  const next = [...prev];
                  const last = next.at(-1);
                  if (last?.role === "assistant") {
                    next[next.length - 1] = {
                      ...last,
                      clarifications: event.clarifications,
                    };
                  }
                  return next;
                });
              }
            }
          },
        });
      } catch {
        setError(t("knowledgeNetwork.copilotError"));
      } finally {
        setStreaming(false);
        setProgress(null);
      }
    },
    [checkingModel, draft, focusedObject, input, messages, streaming, t, setDraft],
  );

  function openQuestionOptions(question: string) {
    const normalized = question.toLowerCase();
    if (/编号|唯一|主键|primary|unique|identifier/.test(normalized)) {
      return [
        t("knowledgeNetwork.copilotQuestionOptionUseCurrent"),
        t("knowledgeNetwork.copilotQuestionOptionAutoId"),
        t("knowledgeNetwork.copilotQuestionSkip"),
      ];
    }
    if (
      /独立对象|单独.{0,6}对象|单独管理|选项值|码表|separate object|code table|enum/.test(
        normalized,
      )
    ) {
      return [
        t("knowledgeNetwork.copilotQuestionOptionKeep"),
        t("knowledgeNetwork.copilotQuestionOptionMerge"),
        t("knowledgeNetwork.copilotQuestionSkip"),
      ];
    }
    if (/业务对象|业务说明|识别|关联|business object|recogn|relationship/.test(normalized)) {
      return [
        t("knowledgeNetwork.copilotQuestionOptionCurrent"),
        t("knowledgeNetwork.copilotQuestionOptionAdjust"),
        t("knowledgeNetwork.copilotQuestionSkip"),
      ];
    }
    return [
      t("knowledgeNetwork.copilotQuestionUseSuggestion"),
      t("knowledgeNetwork.copilotQuestionSkip"),
    ];
  }

  function answerOpenQuestion(question: string, option: string) {
    setOpenQuestions((current) => current.filter((item) => item !== question));
    if (option === t("knowledgeNetwork.copilotQuestionSkip")) {
      return;
    }
    void handleSend(`关于“${question}”，我的选择是：${option}。请按这个选择继续调整草案。`);
  }

  function submitChatClarifications(submission: ChatClarificationSubmission) {
    const answers = submission.answers
      .map((item) =>
        t("knowledgeNetwork.copilotChatDecisionAnswer", {
          option: item.option.label,
          question: item.question,
        }),
      )
      .join("\n");
    const note = submission.note
      ? t("knowledgeNetwork.copilotChatDecisionNote", { note: submission.note })
      : "";
    void handleSend(t("knowledgeNetwork.copilotChatDecisionReply", { answers, note }));
  }

  function dismissChatClarifications(messageIndex: number) {
    setMessages((current) =>
      current.map((message, index) => {
        if (index !== messageIndex || !message.clarifications?.length) {
          return message;
        }
        const next = { ...message };
        delete next.clarifications;
        return next;
      }),
    );
  }

  /** 把一次分析结果整体落到界面状态：上传生成与数据库内省共用。 */
  const applyAnalyzeResult = useCallback(
    (result: Extract<AnalyzeCopilotResult, { ok: true }>) => {
      const prepared = prepareCopilotDraft(result.ir);
      setDraft(prepared);
      setDraftMode(result.mode);
      setBinding(result.binding ?? null);
      setBindingDetails(result.bindingDetails ?? null);
      setBindingOpen(false);
      setEvidence(result.evidence ?? null);
      setEvidenceOpen(false);
      setSchemaStats(result.schema ?? null);
      setBaseline(result.schemaBaseline ?? null);
      setChunkTrace(result.chunkTrace ?? null);
      setRunId(result.runId ?? null);
      setMasking(result.masking ?? null);
      setOpenQuestions(result.openQuestions ?? []);
      setAudit(result.audit ?? null);
      setAnalyzeWarnings(result.warnings);
      setFallbackNotice(result.mode === "heuristic" ? { reason: result.llmError ?? "" } : null);
      setDraftQuery("");
      setObjectScope("all");
      setEndpointFilter("all");
      setSelectedObjects(prepared.objectTypes.map((item) => item.id));
      setSelectedRelations(prepared.relations.map((item) => item.id));
      setIndexPlan(null);
      setIndexNotice(null);
    },
    [setDraft],
  );

  /** 导入成功后生成检索索引建议，并读取平台已有的 embedding 模型。 */
  const prepareIndexPlan = useCallback(async (ir: CopilotIr) => {
    setIndexNotice(null);
    try {
      const result = await compileCopilotIndexPlan(ir);
      if (!result.ok || result.plan.suggestions.length === 0) {
        setIndexPlan(null);
        return;
      }
      setIndexPlan(result.plan);
      const models = await listCopilotEmbeddingModels();
      setEmbeddingModelId(models[0]?.id ?? "");
    } catch {
      setIndexPlan(null);
    }
  }, []);

  /** 按勾选过滤 IR：对象仅保留选中；关系要求两端都选中；行动跟随绑定对象；风险全保留；概念分组裁剪。 */
  const buildSelectedDraft = useCallback(
    (
      ir: CopilotIr,
      objectIdList: string[] = selectedObjects,
      relationIdList: string[] = selectedRelations,
    ): CopilotIr => {
      const objectIds = new Set(objectIdList);
      const relationIds = new Set(relationIdList);
      const relations = ir.relations.filter(
        (relation) =>
          relationIds.has(relation.id) &&
          objectIds.has(relation.source) &&
          objectIds.has(relation.target),
      );
      const actionTypes = (ir.actionTypes ?? []).filter((action) =>
        objectIds.has(action.boundObject),
      );
      const conceptGroups = (ir.conceptGroups ?? [])
        .map((group) => ({
          ...group,
          objectTypes: group.objectTypes.filter((id) => objectIds.has(id)),
        }))
        .filter((group) => group.objectTypes.length > 0);
      return {
        ...ir,
        objectTypes: ir.objectTypes.filter((item) => objectIds.has(item.id)),
        relations,
        actionTypes,
        riskTypes: ir.riskTypes ?? [],
        conceptGroups,
      };
    },
    [selectedObjects, selectedRelations],
  );

  /** 一键建索引：更新资源索引配置并触发平台索引构建任务。 */
  const handleBuildIndex = useCallback(async () => {
    if (!indexPlan || indexBusy) {
      return;
    }
    setIndexBusy(true);
    setIndexNotice(t("knowledgeNetwork.copilotIndexRunning"));
    try {
      const result = await applyCopilotIndexPlan(indexPlan, {
        embeddingModel: embeddingModelId || undefined,
      });
      const completed = result.tasks.filter((task) => task.status === "completed").length;
      const failed = result.tasks.filter((task) => task.status === "failed").length;
      const fulltext = result.tasks.reduce((sum, task) => sum + task.fulltextFields.length, 0);
      const vector = result.tasks.reduce((sum, task) => sum + task.vectorFields.length, 0);
      setIndexNotice(
        t("knowledgeNetwork.copilotIndexDone", {
          completed,
          failed,
          fulltext,
          vector,
          warning: result.warnings.length > 0 ? `；${result.warnings.slice(0, 2).join("；")}` : "",
        }),
      );
    } catch (cause) {
      setIndexNotice(
        t("knowledgeNetwork.copilotIndexFailed", {
          error: cause instanceof Error ? cause.message : String(cause),
        }),
      );
    } finally {
      setIndexBusy(false);
    }
  }, [embeddingModelId, indexBusy, indexPlan, t]);

  /** 打开数据库连接弹窗：默认值保留上次输入。 */
  const openIntrospect = useCallback(() => {
    setIntrospectError(null);
    setIntrospectMessage(null);
    setIntrospectOpen(true);
  }, []);

  /** 把表单里的 schema 输入拆成多 schema（逗号分隔），供后端跨 schema 读取。 */
  const buildIntrospectTarget = useCallback(
    (overrides?: Partial<CopilotIntrospectTarget>): CopilotIntrospectTarget => {
      const raw = (introspectForm.schema ?? "").trim();
      const schemaList = raw
        .split(/[,，]/)
        .map((item) => item.trim())
        .filter(Boolean);
      return {
        dialect: introspectForm.dialect,
        flavor: introspectForm.flavor,
        host: introspectForm.host,
        port: introspectForm.port,
        database: introspectForm.database,
        user: introspectForm.user,
        password: introspectForm.password,
        schema: schemaList[0],
        schemas: schemaList.length > 0 ? schemaList : undefined,
        sampling: introspectForm.sampling ?? "standard",
        sslMode: introspectForm.sslMode ?? "prefer",
        sslCa: (introspectForm.sslCa ?? "").trim() || undefined,
        ssh:
          introspectSsh.enabled && introspectSsh.host.trim() && introspectSsh.user.trim()
            ? {
                host: introspectSsh.host.trim(),
                port: introspectSsh.port ?? 22,
                user: introspectSsh.user.trim(),
                password: introspectSsh.password || undefined,
                privateKey: introspectSsh.privateKey?.trim() || undefined,
                passphrase: introspectSsh.passphrase || undefined,
              }
            : undefined,
        ...overrides,
      };
    },
    [introspectForm, introspectSsh],
  );

  /** 记住当前连接（不保存密码）。 */
  const saveCurrentConnection = () => {
    const target = buildIntrospectTarget();
    const record = buildSavedConnection(`${target.user}@${target.host}`, {
      dialect: target.dialect,
      flavor: target.flavor,
      host: target.host,
      port: target.port,
      database: target.database,
      schema: introspectForm.schema,
      user: target.user,
      sampling: target.sampling,
      sslMode: target.sslMode,
      useSsh: introspectSsh.enabled,
      sshHost: introspectSsh.host,
      sshPort: introspectSsh.port,
      sshUser: introspectSsh.user,
    });
    const next = [
      record,
      ...savedConnections.filter(
        (item) =>
          !(
            item.host === record.host &&
            item.user === record.user &&
            item.dialect === record.dialect
          ),
      ),
    ];
    setSavedConnections(next);
    writeSavedConnections(next);
    setIntrospectMessage(t("knowledgeNetwork.copilotConnectionSaved"));
  };

  /** 选中一条已保存连接，回填表单（密码仍需手输）。 */
  const applySavedConnection = (item: SavedCopilotConnection) => {
    setIntrospectForm((prev) => ({
      ...prev,
      dialect: item.dialect,
      flavor: item.flavor,
      host: item.host,
      port: item.port,
      database: item.database ?? "",
      schema: item.schema ?? "",
      user: item.user,
      sampling: item.sampling ?? prev.sampling,
      sslMode: item.sslMode ?? "prefer",
    }));
    setIntrospectSsh((prev) => ({
      ...prev,
      enabled: Boolean(item.useSsh),
      host: item.sshHost ?? "",
      port: item.sshPort ?? 22,
      user: item.sshUser ?? "",
      password: "",
      privateKey: "",
    }));
    setIntrospectMessage(null);
    setIntrospectError(null);
  };

  /** 删除一条已保存连接。 */
  const deleteSavedConnection = (id: string) => {
    setSavedConnections((prev) => {
      const next = prev.filter((item) => item.id !== id);
      writeSavedConnections(next);
      return next;
    });
  };

  /** 测试数据库连接（只读，最多读元数据）。 */
  const handleIntrospectTest = useCallback(async () => {
    if (introspectTesting) {
      return;
    }
    setIntrospectTesting(true);
    setIntrospectError(null);
    setIntrospectMessage(null);
    try {
      const result = await testCopilotDatabaseConnection(buildIntrospectTarget());
      if (!result.ok) {
        setIntrospectError(result.errors.join("；"));
        return;
      }
      setIntrospectMessage(
        t("knowledgeNetwork.copilotIntrospectTestOk", {
          version: result.serverVersion || "-",
          tables: result.tables,
        }),
      );
    } catch {
      setIntrospectError(t("knowledgeNetwork.copilotIntrospectFailed"));
    } finally {
      setIntrospectTesting(false);
    }
  }, [buildIntrospectTarget, introspectTesting, t]);

  /** 自动接入：在平台建数据源与资源 → 编译带资源绑定的载荷 → 直接导入。 */
  const attachAndImport = useCallback(
    async (ir: CopilotIr, target: CopilotIntrospectTarget) => {
      setAttachNotice(t("knowledgeNetwork.copilotAttachRunning"));
      setImportError(null);
      setImportedName(null);
      setImportedId(null);
      try {
        const planResult = await compileCopilotAttachPlan(ir, target);
        if (!planResult.ok) {
          setAttachNotice(null);
          setImportError(planResult.errors.join("；"));
          return;
        }
        // 平台不接受 data_properties[].mapped_field（0.1.5/0.2.1 都 400），
        // 因此在业务库上建「列名 = 本体属性名」的视图，让平台走同名列隐式绑定。
        const nameOverrides: Record<string, string> = {};
        let viewCount = 0;
        if (autoAlignViews) {
          const viewPlans = planResult.plan.bindings
            .filter((binding) => binding.properties.length > 0)
            .map((binding) => ({
              objectId: binding.objectId,
              viewName: `v_${binding.objectId}`.replace(/[^A-Za-z0-9_]/g, "_").slice(0, 60),
              tableName: binding.resourceName,
              columns: binding.properties,
            }))
            .filter((view) => view.columns.length > 0);
          if (viewPlans.length > 0) {
            const aligned = await createCopilotAlignmentViews(
              target,
              viewPlans.map(({ viewName, tableName, columns }) => ({
                viewName,
                tableName,
                columns,
              })),
            );
            for (const view of viewPlans) {
              if (aligned.created.includes(view.viewName)) {
                nameOverrides[view.objectId] = view.viewName;
                viewCount += 1;
              }
            }
          }
        }
        const attached = await attachCopilotDataSource(planResult.plan, { nameOverrides });
        const resourceBindings: Record<string, { id: string; name?: string }> = {};
        for (const binding of planResult.plan.bindings) {
          const id = attached.resourceIds[binding.objectId];
          if (id) {
            resourceBindings[binding.objectId] = {
              id,
              name: nameOverrides[binding.objectId] ?? binding.resourceName,
            };
          }
        }
        const compiled = await compileCopilotKnPayload(ir, { resourceBindings });
        if (!compiled.ok) {
          setAttachNotice(null);
          setImportError(compiled.errors.join("；"));
          return;
        }
        let bound = true;
        try {
          // 必须用默认的 preserve 绑定策略：binding_policy=detach 会让平台丢弃对象上的 data_source。
          await importKnowledgeNetwork(compiled.payload, baseNetwork ? "overwrite" : undefined);
        } catch (cause) {
          // 平台若拒绝对象级 data_source，退化为「只导入本体」，资源仍已创建、可手工绑定。
          bound = false;
          const fallback = await compileCopilotKnPayload(ir);
          if (!fallback.ok) {
            throw cause;
          }
          await importKnowledgeNetwork(fallback.payload, baseNetwork ? "overwrite" : undefined);
        }
        setImportedKind(baseNetwork ? "updated" : "created");
        setImportedName(ir.networkName);
        setImportedId(ir.networkId);
        setAttachNotice(
          bound
            ? t("knowledgeNetwork.copilotAttachOk", {
                catalog: attached.catalogName,
                created: attached.createdResources,
                reused: attached.reusedResources,
              })
            : t("knowledgeNetwork.copilotAttachFallback", { catalog: attached.catalogName }),
        );
        if (viewCount > 0) {
          setAttachNotice(`${t("knowledgeNetwork.copilotAlignViewsOk", { count: viewCount })}`);
        }
        void onImported?.();
        void prepareIndexPlan(ir);
      } catch (cause) {
        setAttachNotice(null);
        setImportError(
          extractRequestErrorMessage(cause) ||
            t("knowledgeNetwork.copilotAttachFailed", { error: "" }),
        );
      }
    },
    [autoAlignViews, baseNetwork, onImported, prepareIndexPlan, t],
  );
  /** 用给定（或全部）表读取数据库结构并生成本体草案。 */
  const runIntrospectWithTables = useCallback(
    async (tables?: string[]) => {
      if (introspectBusy) {
        return;
      }
      setIntrospectBusy(true);
      setIntrospectError(null);
      setIntrospectMessage(null);
      setAnalyzeSteps([]);
      setAnalyzeSummary(null);
      setStepsPersisted(false);
      const mergeStep = (step: CopilotAnalyzeStep) => {
        setAnalyzeSteps((prev) => [...prev.filter((item) => item.id !== step.id), step]);
      };
      try {
        const target = buildIntrospectTarget(tables && tables.length > 0 ? { tables } : undefined);
        const result = await introspectCopilotDatabaseStream(target, { onStep: mergeStep });
        if (!result.ok) {
          setIntrospectError(
            result.errors.join("；") || t("knowledgeNetwork.copilotIntrospectFailed"),
          );
          return;
        }
        setAnalyzeSummary(summarizeIr(result.ir));
        applyAnalyzeResult(result);
        setIntrospectOpen(false);
        if (autoAttach) {
          void attachAndImport(result.ir, target);
        }
      } catch {
        setIntrospectError(t("knowledgeNetwork.copilotIntrospectFailed"));
      } finally {
        setIntrospectBusy(false);
      }
    },
    [applyAnalyzeResult, attachAndImport, autoAttach, buildIntrospectTarget, introspectBusy, t],
  );

  /** 先列出可读表，让用户勾选后再生成（表很多时避免一次读全库）。 */
  const handleIntrospectRun = useCallback(async () => {
    if (introspectBusy || tablePickerLoading) {
      return;
    }
    setIntrospectError(null);
    setIntrospectMessage(null);
    setTablePickerLoading(true);
    setTablePickerError(null);
    try {
      const listed = await listCopilotDatabaseTables(buildIntrospectTarget());
      if (!listed.ok) {
        setIntrospectError(
          listed.errors.join("；") || t("knowledgeNetwork.copilotIntrospectFailed"),
        );
        return;
      }
      setTableOptions(listed.tables);
      setTableSelected(listed.tables.map((table) => table.name));
      setTableQuery("");
      setTablePickerOpen(true);
    } catch {
      setIntrospectError(t("knowledgeNetwork.copilotIntrospectFailed"));
    } finally {
      setTablePickerLoading(false);
    }
  }, [buildIntrospectTarget, introspectBusy, tablePickerLoading, t]);

  const confirmTablePicker = useCallback(() => {
    if (tableSelected.length === 0) {
      setTablePickerError(t("knowledgeNetwork.copilotTableNoneSelected"));
      return;
    }
    setTablePickerOpen(false);
    void runIntrospectWithTables(tableSelected);
  }, [runIntrospectWithTables, t, tableSelected]);

  /** 打开「从数据入库选数据集」弹窗并加载数据集清单。 */
  const openIngestionPicker = useCallback(async () => {
    setIngestionOpen(true);
    setIngestionError(null);
    setIngestionLoading(true);
    try {
      const result = await listCopilotIngestionDatasets();
      const graphSources = await listReportGraphSources(result.spaceId).catch(() => []);
      setIngestionSpaceId(result.spaceId);
      setIngestionSpace(result.spaceName);
      setIngestionDatasets(result.datasets);
      setReportGraphSources(graphSources);
      setIngestionTableIds((current) => normalizeIngestionTableIds(result.datasets, current));
      setIngestionDatasetIds((current) => {
        const available = new Set(result.datasets.map((item) => item.id));
        return current.filter((id) => available.has(id));
      });
      setReportGraphRecordTypes((current) => {
        const next: Record<string, ReportGraphRecordType[]> = {};
        for (const source of graphSources) {
          const existing = current[source.id];
          if (existing?.length) {
            next[source.id] = REPORT_GRAPH_RECORD_TYPES.filter((type) => existing.includes(type));
          }
        }
        return next;
      });
      setReportGraphSourceIds((current) => {
        const available = new Set(graphSources.map((item) => item.id));
        return current.filter((id) => available.has(id));
      });
    } catch {
      setIngestionError(t("knowledgeNetwork.copilotIngestionFailed"));
    } finally {
      setIngestionLoading(false);
    }
  }, [t]);

  /** 选择数据集时为多表数据集默认带上全部工作表，同时清理已取消数据集的表选择。 */
  const handleIngestionDatasetsChange = useCallback(
    (values: string[]) => {
      const nextDatasetIds = orderIngestionDatasetIds(ingestionDatasets, values);
      setIngestionDatasetIds(nextDatasetIds);
      setIngestionTableIds((current) => {
        const next: Record<string, string[]> = {};
        nextDatasetIds.forEach((datasetId) => {
          const dataset = ingestionDatasets.find((item) => item.id === datasetId);
          if (!dataset) return;
          const validIds = new Set((dataset.tables ?? []).map((table) => table.id));
          const existing = (current[datasetId] ?? []).filter(
            (tableId) => validIds.size === 0 || validIds.has(tableId),
          );
          next[datasetId] = existing.length > 0 ? existing : defaultIngestionTableIds(dataset);
        });
        return next;
      });
    },
    [ingestionDatasets],
  );

  const handleReportGraphSourcesChange = useCallback(
    (values: string[]) => {
      const nextIds = orderReportGraphSourceIds(reportGraphSources, values);
      setReportGraphSourceIds(nextIds);
      setReportGraphRecordTypes((current) => {
        const next: Record<string, ReportGraphRecordType[]> = {};
        for (const sourceId of nextIds) {
          next[sourceId] = current[sourceId]?.length
            ? current[sourceId]
            : [...DEFAULT_REPORT_GRAPH_RECORD_TYPES];
        }
        return next;
      });
    },
    [reportGraphSources],
  );

  const selectedIngestionTableCount = useMemo(
    () =>
      ingestionDatasetIds.reduce((sum, datasetId) => {
        const dataset = ingestionDatasets.find((item) => item.id === datasetId);
        if (!dataset) return sum;
        const tableCount =
          (dataset.tables?.length ?? 0) > 1
            ? (ingestionTableIds[datasetId]?.length ?? 0)
            : (dataset.tables?.length ?? 1);
        return sum + tableCount;
      }, 0),
    [ingestionDatasetIds, ingestionDatasets, ingestionTableIds],
  );

  const selectedReportGraphRecordTypeCount = useMemo(
    () =>
      reportGraphSourceIds.reduce(
        (sum, sourceId) => sum + (reportGraphRecordTypes[sourceId]?.length ?? 0),
        0,
      ),
    [reportGraphRecordTypes, reportGraphSourceIds],
  );

  /** 把数据入库数据集的前 N 条记录转成 CSV，交给既有分析链路生成草案。 */
  const handleIngestionGenerate = useCallback(async () => {
    const selectedDatasets = ingestionDatasets.filter((item) =>
      ingestionDatasetIds.includes(item.id),
    );
    const selectedReportGraphs = reportGraphSources.filter((item) =>
      reportGraphSourceIds.includes(item.id),
    );
    if (
      (selectedDatasets.length === 0 && selectedReportGraphs.length === 0) ||
      ingestionBusy ||
      selectedDatasets.some(
        (dataset) =>
          (dataset.tables?.length ?? 0) > 1 && (ingestionTableIds[dataset.id]?.length ?? 0) === 0,
      ) ||
      selectedReportGraphs.some((source) => (reportGraphRecordTypes[source.id]?.length ?? 0) === 0)
    ) {
      return;
    }
    setIngestionBusy(true);
    setIngestionError(null);
    setAnalyzeSteps([]);
    setAnalyzeSummary(null);
    setStepsPersisted(false);
    const mergeStep = (step: CopilotAnalyzeStep) => {
      setAnalyzeSteps((prev) => [...prev.filter((item) => item.id !== step.id), step]);
    };
    try {
      const datasetSamples = (
        await Promise.all(
          selectedDatasets.map((dataset) => {
            const tableIds =
              (dataset.tables?.length ?? 0) > 1
                ? (ingestionTableIds[dataset.id] ?? [])
                : [ingestionTableIds[dataset.id]?.[0] ?? ""];
            return Promise.all(
              tableIds.map((tableId) => buildCopilotIngestionSample(dataset, tableId)),
            );
          }),
        )
      ).flat();
      const reportGraphSamples =
        selectedReportGraphs.length > 0
          ? (
              await Promise.all(
                selectedReportGraphs.map((source) =>
                  buildReportGraphCopilotSamples(
                    ingestionSpaceId,
                    source,
                    reportGraphRecordTypes[source.id] ?? DEFAULT_REPORT_GRAPH_RECORD_TYPES,
                  ),
                ),
              )
            ).flat()
          : [];
      const samples = [...datasetSamples, ...reportGraphSamples];
      if (samples.length === 0) {
        return;
      }
      const sourceNames = [
        ...selectedDatasets.map((dataset) => dataset.name),
        ...selectedReportGraphs.map((source) => source.name),
      ];
      const result = await analyzeCopilotStream({
        text: t("knowledgeNetwork.copilotIngestionPrompt", {
          name: sourceNames.join("、"),
        }),
        dataFiles: samples.map((sample) => sample.file),
        networkName: "",
        onStep: mergeStep,
      });
      if (!result.ok) {
        setIngestionError(result.errors.join("；"));
        return;
      }
      setAnalyzeSummary(summarizeIr(result.ir));
      applyAnalyzeResult(result);
      setIngestionOpen(false);
    } catch (error) {
      if (error instanceof EmptyReportGraphSampleError) {
        setIngestionError(
          t("knowledgeNetwork.copilotReportGraphEmptyType", {
            name: error.collectionName,
            type: t(REPORT_GRAPH_RECORD_TYPE_LABEL_KEYS[error.recordType]),
          }),
        );
        return;
      }
      setIngestionError(
        error instanceof Error && error.message
          ? error.message
          : t("knowledgeNetwork.copilotIngestionFailed"),
      );
    } finally {
      setIngestionBusy(false);
    }
  }, [
    applyAnalyzeResult,
    ingestionBusy,
    ingestionDatasetIds,
    ingestionDatasets,
    ingestionSpaceId,
    ingestionTableIds,
    reportGraphRecordTypes,
    reportGraphSourceIds,
    reportGraphSources,
    t,
  ]);

  const openTimelineDatasetImport = useCallback(async () => {
    if (!importedId) return;
    setTimelineImportOpen(true);
    setTimelineImportError(null);
    setTimelineValidation(null);
    setTimelineImportResult(null);
    setTimelineImportLoading(true);
    try {
      const result = await listCopilotIngestionDatasets();
      setIngestionSpace(result.spaceName);
      setIngestionDatasets(result.datasets);
      setTimelineImportDatasetId((current) => current || result.datasets[0]?.id || "");
      setTimelineImportTableId(
        (current) =>
          current ||
          result.datasets[0]?.defaultTableId ||
          (result.datasets[0]?.tables?.length === 1 ? result.datasets[0]?.tables?.[0]?.id : "") ||
          "",
      );
    } catch (error) {
      setTimelineImportError(
        error instanceof Error && error.message
          ? error.message
          : t("knowledgeNetwork.copilotTimelineDatasetLoadFailed"),
      );
    } finally {
      setTimelineImportLoading(false);
    }
  }, [importedId, t]);

  const handleTimelineDatasetImport = useCallback(async () => {
    if (!importedId || !timelineImportDatasetId || timelineImportBusy) return;
    setTimelineImportBusy(true);
    setTimelineImportError(null);
    setTimelineValidation(null);
    setTimelineImportResult(null);
    try {
      const normalized = await loadPlatformMaritimeTimelineDataset(
        timelineImportDatasetId,
        timelineImportTableId,
      );
      setTimelineValidation(normalized);
      if (!normalized.ok) {
        setTimelineImportError(t("knowledgeNetwork.copilotTimelineDatasetValidationFailed"));
        return;
      }
      const imported = await importNormalizedMaritimeTimelineDataset(importedId, normalized);
      setTimelineImportResult(imported);
    } catch (error) {
      setTimelineImportError(error instanceof Error ? error.message : String(error));
    } finally {
      setTimelineImportBusy(false);
    }
  }, [importedId, t, timelineImportBusy, timelineImportDatasetId, timelineImportTableId]);

  const handleGenerate = useCallback(async () => {
    if (analyzing || checkingModel) {
      return;
    }
    const text =
      input.trim() ||
      messages
        .filter((message) => message.role === "user")
        .map((message) => message.content)
        .join("\n");

    if (!text && files.length === 0) {
      setDraftError(t("knowledgeNetwork.copilotNoInput"));
      return;
    }

    // 构建前先快速验证模型连接；连不上时立即提示并打开模型设置，避免卡在完整构建超时。
    if (!modelVerifiedRef.current) {
      setCheckingModel(true);
      setDraftError(null);
      let connectionError = "";
      try {
        const settings = await getCopilotModelSettings().catch(() => null);
        if (settings && settings.mode !== "none") {
          let timer: number | undefined;
          const probe = await Promise.race([
            testCopilotModelSettings({}),
            new Promise<{ ok: false; error: string }>((resolve) => {
              timer = window.setTimeout(
                () =>
                  resolve({
                    ok: false,
                    error: t("knowledgeNetwork.copilotModelCheckTimeout", { seconds: 12 }),
                  }),
                12_000,
              );
            }),
          ]).finally(() => {
            if (timer !== undefined) window.clearTimeout(timer);
          });
          if (!probe.ok) {
            connectionError = probe.error || t("knowledgeNetwork.copilotModelCheckFailed");
          }
        }
      } finally {
        setCheckingModel(false);
      }
      if (connectionError) {
        setDraftError(t("knowledgeNetwork.copilotModelNotReady", { error: connectionError }));
        setSettingsOpen(true);
        return;
      }
      modelVerifiedRef.current = true;
    }

    setAnalyzing(true);
    setDraftError(null);
    setAnalyzeError(null);
    setAnalyzeSteps([]);
    setAnalyzeSummary(null);
    setStepsPersisted(false);
    const controller = new AbortController();
    analyzeAbortRef.current = controller;
    const mergeStep = (step: CopilotAnalyzeStep) => {
      setAnalyzeSteps((prev) => [...prev.filter((item) => item.id !== step.id), step]);
    };
    try {
      const result = await analyzeCopilotStream({
        text,
        reportFiles: files.filter((item) => item.kind === "report").map((item) => item.file),
        dataFiles: files.filter((item) => item.kind === "data").map((item) => item.file),
        networkName: "",
        onStep: mergeStep,
        signal: controller.signal,
      });
      if (!result.ok) {
        const message = result.errors.join("；") || t("knowledgeNetwork.copilotAnalyzeFailed");
        setAnalyzeError(message);
        setDraftError(message);
        onBuildStateChange?.(true);
        return;
      }
      setAnalyzeSummary(summarizeIr(result.ir));
      applyAnalyzeResult(result);
      onBuildStateChange?.(false);
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") {
        setAnalyzeError(t("knowledgeNetwork.copilotAnalyzeCancelled"));
        return;
      }
      setAnalyzeError(t("knowledgeNetwork.copilotAnalyzeFailed"));
      setDraftError(t("knowledgeNetwork.copilotAnalyzeFailed"));
      onBuildStateChange?.(true);
    } finally {
      analyzeAbortRef.current = null;
      setAnalyzing(false);
    }
  }, [analyzing, applyAnalyzeResult, checkingModel, files, input, messages, onBuildStateChange, t]);

  const handleCancelAnalyze = useCallback(() => {
    analyzeAbortRef.current?.abort();
  }, []);

  /** 清空本轮：对话、草案、选择、上传文件全部回到初始状态。 */
  const handleClearDraft = useCallback(() => {
    resetDraft();
    setMessages([]);
    setFiles([]);
    setInput("");
    setDraftError(null);
    setError(null);
    setDraftQuery("");
    setObjectScope("all");
    setEndpointFilter("all");
    setSelectedObjects([]);
    setSelectedRelations([]);
    setDraftMode("heuristic");
    setBinding(null);
    setBindingDetails(null);
    setBindingOpen(false);
    setEvidence(null);
    setEvidenceOpen(false);
    setSchemaStats(null);
    setBaseline(null);
    setChunkTrace(null);
    setRunId(null);
    setMasking(null);
    setOpenQuestions([]);
    setBaseNetwork(null);
    setBaseNetworkId(null);
    setAnalyzeWarnings([]);
    setFallbackNotice(null);
    setAnalyzeSteps([]);
    setAnalyzeSummary(null);
    setAnalyzeError(null);
    setStepsPersisted(false);
    setTimelineImportOpen(false);
    setTimelineImportDatasetId("");
    setTimelineImportError(null);
    setTimelineValidation(null);
    setTimelineImportResult(null);
    try {
      window.localStorage.removeItem(COPILOT_STEPS_STORAGE_KEY);
    } catch {
      // 忽略
    }
  }, [resetDraft]);

  const applyMaritimeTemplate = useCallback(() => {
    const template = buildMaritimeTimelineTemplate();
    setDraft(template);
    setSelectedObjects(template.objectTypes.map((item) => item.id));
    setSelectedRelations(template.relations.map((item) => item.id));
    setMessages([
      {
        content: t("knowledgeNetwork.copilotMaritimeTemplateApplied"),
        role: "assistant",
      },
    ]);
    setFiles([]);
    setInput("");
    setDraftError(null);
    setError(null);
    setImportError(null);
    setImportedId(null);
    setImportedName(null);
    setTimelineImportOpen(false);
    setTimelineImportDatasetId("");
    setTimelineImportError(null);
    setTimelineValidation(null);
    setTimelineImportResult(null);
    setDraftMode("heuristic");
    setDraftCollapsed(false);
    setDraftView("list");
    setBinding(null);
    setBindingDetails(null);
    setEvidence(null);
    setSchemaStats(null);
    setBaseline(null);
    setChunkTrace(null);
    setRunId(null);
    setOpenQuestions([]);
    setBaseNetwork(null);
    setBaseNetworkId(null);
    setAnalyzeWarnings([]);
    setFallbackNotice(null);
    setAnalyzeSteps([]);
    setAnalyzeSummary(null);
    setAnalyzeError(null);
    setStepsPersisted(false);
  }, [setDraft, t]);

  const handleDownload = useCallback(async () => {
    if (!draft) {
      return;
    }
    try {
      await downloadCopilotPackage(buildSelectedDraft(draft));
    } catch {
      setDraftError(t("knowledgeNetwork.copilotAnalyzeFailed"));
    }
  }, [buildSelectedDraft, draft, t]);

  const handleDownloadBindingKit = useCallback(async () => {
    if (!draft) {
      return;
    }
    try {
      await downloadCopilotBindingKit(buildSelectedDraft(draft));
    } catch {
      setDraftError(t("knowledgeNetwork.copilotAnalyzeFailed"));
    }
  }, [buildSelectedDraft, draft, t]);

  /** 打开「从已有网络开始」选择框，首次打开时拉取网络列表。 */
  const handleOpenBasePicker = useCallback(async () => {
    setBasePickerOpen(true);
    if (baseNetworks.length > 0 || baseNetworksLoading) {
      return;
    }
    setBaseNetworksLoading(true);
    setDraftError(null);
    try {
      setBaseNetworks(await listCopilotBaseNetworks());
    } catch (cause) {
      setDraftError(
        extractRequestErrorMessage(cause) || t("knowledgeNetwork.copilotBaseLoadFailed"),
      );
    } finally {
      setBaseNetworksLoading(false);
    }
  }, [baseNetworks.length, baseNetworksLoading, t]);

  /** 把选中的平台知识网络读成草案，作为增量演化的底稿。 */
  const handleLoadBase = useCallback(async () => {
    if (!baseNetworkId || baseLoading) {
      return;
    }
    setBaseLoading(true);
    setDraftError(null);
    try {
      const loaded = await loadCopilotBaseDraft(baseNetworkId);
      setDraft(loaded.ir);
      setSelectedObjects(loaded.ir.objectTypes.map((item) => item.id));
      setSelectedRelations(loaded.ir.relations.map((item) => item.id));
      setBaseNetwork(loaded.network);
      setBasePickerOpen(false);
      setBinding(null);
      setBindingDetails(null);
      setEvidence(null);
      setSchemaStats(null);
      setBaseline(null);
      setChunkTrace(null);
      setOpenQuestions([]);
      setAnalyzeWarnings([]);
      setFallbackNotice(null);
      setDraftCollapsed(false);
    } catch (cause) {
      setDraftError(
        extractRequestErrorMessage(cause) || t("knowledgeNetwork.copilotBaseLoadFailed"),
      );
    } finally {
      setBaseLoading(false);
    }
  }, [baseLoading, baseNetworkId, setDraft, t]);

  /**
   * 执行导入：`overwrite` 覆盖原网络（增量演化），`create` 另存为新网络（id/名称加副本后缀）。
   */
  const runImport = useCallback(
    async (mode: "create" | "overwrite") => {
      if (!draft || importingRef.current) {
        return;
      }
      importingRef.current = true;
      setImporting(true);
      setImportError(null);
      setImportedName(null);
      setImportedId(null);
      setImportedKind(mode === "overwrite" && baseNetwork ? "updated" : "created");
      try {
        const workingDraft = baseNetwork
          ? normalizeCopilotObjectColors(draft)
          : prepareCopilotDraft(draft);
        const beforeSelection = {
          objectIds: selectedObjects,
          relationIds: selectedRelations,
        };
        // 导入前先在本地做确定性检查：能自动修复的直接修掉，修不了的错误拦在这里，
        // 避免把明显不合法（关系端点缺失、ID 重复、主键非法）的草案推到平台再吃 400。
        const preflight = await checkCopilotIr(workingDraft);
        if (!preflight.ok) {
          setImportError(
            t("knowledgeNetwork.copilotPreflightFailed", {
              error: preflight.errors.join("；"),
            }),
          );
          return;
        }
        const blocking = preflight.issues.filter(
          (issue) => !issue.fixed && issue.level === "error",
        );
        if (blocking.length > 0) {
          const detail = blocking
            .slice(0, 5)
            .map((issue) => `- ${issue.message}`)
            .join("\n");
          setImportError(
            `${t("knowledgeNetwork.copilotPreflightBlocked", { count: blocking.length })}\n${detail}`,
          );
          return;
        }
        const repairedDraft = prepareCopilotDraft(preflight.ir);
        const remappedSelection = remapCopilotSelectionAfterRepair(
          workingDraft,
          repairedDraft,
          beforeSelection,
        );
        const selectionChanged =
          remappedSelection.objectIds.length !== selectedObjects.length ||
          remappedSelection.objectIds.some((id) => !selectedObjects.includes(id)) ||
          remappedSelection.relationIds.length !== selectedRelations.length ||
          remappedSelection.relationIds.some((id) => !selectedRelations.includes(id));
        if (preflight.changed || repairedDraft !== workingDraft || selectionChanged) {
          draftRef.current = repairedDraft;
          setDraftState(repairedDraft);
          setSelectedObjects(remappedSelection.objectIds);
          setSelectedRelations(remappedSelection.relationIds);
        }
        const filteredDraft = buildSelectedDraft(
          repairedDraft,
          remappedSelection.objectIds,
          remappedSelection.relationIds,
        );
        if (filteredDraft.objectTypes.length === 0) {
          setImportError(t("knowledgeNetwork.copilotImportNothingSelected"));
          return;
        }
        const compiled = await compileCopilotKnPayload(filteredDraft);
        if (!compiled.ok) {
          setImportError(compiled.errors.join("；"));
          return;
        }
        let appliedNetworkId = "";
        if (mode === "create" && baseNetwork) {
          // 另存为新网络：换 id 和名称，避免和原网络冲突。
          const suffix = Date.now().toString(36).slice(-5);
          const copyName = t("knowledgeNetwork.copilotCopyName", {
            name: repairedDraft.networkName,
          });
          const copyId = `${repairedDraft.networkId}_copy_${suffix}`;
          const payload = {
            ...compiled.payload,
            id: copyId,
            name: copyName,
          };
          await importKnowledgeNetwork(payload, undefined, "detach");
          appliedNetworkId = copyId;
          setImportedId(copyId);
          setImportedName(copyName);
        } else {
          // 平台对同一 id 只做新增时会返回 400（already exists）。首次导入且没有基准网络时，
          // 自动补一个短后缀重试一次，避免用户只看到一条原始英文报错。
          const sendImport = (payload: typeof compiled.payload) =>
            importKnowledgeNetwork(payload, baseNetwork ? "overwrite" : undefined, "detach");
          try {
            await sendImport(compiled.payload);
            if (baseNetwork) {
              await reconcileCopilotImportedNetwork(
                repairedDraft.networkId,
                repairedDraft.objectTypes.map((item) => item.id),
                repairedDraft.relations.map((item) => item.id),
              );
            }
            appliedNetworkId = repairedDraft.networkId;
            setImportedId(repairedDraft.networkId);
            setImportedName(repairedDraft.networkName);
          } catch (cause) {
            const message = extractRequestErrorMessage(cause) ?? "";
            if (baseNetwork || !/(KNIDExisted|already\s*exists|已(经)?存在)/i.test(message)) {
              throw cause;
            }
            const suffix = Date.now().toString(36).slice(-5);
            const uniqueId = `${repairedDraft.networkId}_${suffix}`;
            const errorCode =
              (
                cause as {
                  response?: { data?: { error_code?: string } };
                }
              ).response?.data?.error_code ?? "";
            const nameConflict =
              /KNNameExisted$/i.test(errorCode) ||
              /名称.*已(?:经)?存在|name.*already\s+exists/i.test(message);
            const uniqueName = nameConflict
              ? t("knowledgeNetwork.copilotImportRetryName", {
                  name: repairedDraft.networkName,
                  suffix,
                })
              : repairedDraft.networkName;
            await sendImport({
              ...compiled.payload,
              id: uniqueId,
              name: uniqueName,
            });
            appliedNetworkId = uniqueId;
            setImportedId(uniqueId);
            setImportedName(uniqueName);
          }
        }
        if (isMaritimeTimelineTemplate(filteredDraft) && appliedNetworkId) {
          try {
            await persistMaritimeTimelineRelationMappings(appliedNetworkId);
          } catch (cause) {
            setImportError(extractRequestErrorMessage(cause) ?? String(cause));
          }
        }
        void onImported?.();
        void prepareIndexPlan(filteredDraft);
      } catch (cause) {
        setImportError(
          extractRequestErrorMessage(cause) || t("knowledgeNetwork.copilotImportFailed"),
        );
      } finally {
        importingRef.current = false;
        setImporting(false);
      }
    },
    [
      baseNetwork,
      buildSelectedDraft,
      draft,
      onImported,
      prepareIndexPlan,
      selectedObjects,
      selectedRelations,
      t,
    ],
  );

  const handleImport = useCallback(() => {
    if (extractDegraded) {
      setDraftError(t("knowledgeNetwork.copilotImportBlockedDegraded"));
      return;
    }
    if (draft && draft.objectTypes.length > 1 && selectedObjects.length === 1) {
      setPartialImportOpen(true);
      return;
    }
    void runImport("overwrite");
  }, [draft, extractDegraded, runImport, selectedObjects.length, t]);

  const handleSaveAsNew = useCallback(() => runImport("create"), [runImport]);

  /** 改名时按新名称重算 slug；ASCII 名称才能得到稳定 id，中文则保留原 id。 */
  const renameObject = useCallback(
    (id: string, name: string) => {
      setDraft((current) => {
        if (!current) {
          return current;
        }
        const taken = new Set(
          current.objectTypes.filter((item) => item.id !== id).map((item) => item.id),
        );
        const slug = slugifyAscii(name);
        const nextId = slug && !taken.has(slug) ? slug : id;

        return {
          ...current,
          objectTypes: current.objectTypes.map((item) =>
            item.id === id ? { ...item, id: nextId, name } : item,
          ),
          relations:
            nextId === id
              ? current.relations
              : current.relations.map((relation) => {
                  const source = relation.source === id ? nextId : relation.source;
                  const target = relation.target === id ? nextId : relation.target;
                  if (source === relation.source && target === relation.target) {
                    return relation;
                  }
                  const used = new Set(
                    current.relations
                      .filter((item) => item.id !== relation.id)
                      .map((item) => item.id),
                  );
                  const nextRelationId = uniqueId(
                    slugifyAscii(`${source}_${target}`) ?? relation.id,
                    used,
                  );
                  return { ...relation, id: nextRelationId, source, target };
                }),
        };
      });
    },
    [setDraft],
  );

  const removeObject = useCallback(
    (id: string) => {
      setDraft((current) =>
        current
          ? {
              ...current,
              objectTypes: current.objectTypes.filter((item) => item.id !== id),
              relations: current.relations.filter(
                (relation) => relation.source !== id && relation.target !== id,
              ),
            }
          : current,
      );
    },
    [setDraft],
  );

  const addObject = useCallback(() => {
    setDraft((current) => {
      if (!current) {
        return current;
      }
      const used = new Set(current.objectTypes.map((item) => item.id));
      const index = current.objectTypes.length + 1;
      const name = `${t("knowledgeNetwork.copilotNewObject")} ${index}`;
      const id = uniqueId(slugifyAscii(name) ?? `obj_${index}`, used);
      return {
        ...current,
        objectTypes: [...current.objectTypes, { id, name, properties: [] }],
      };
    });
  }, [t, setDraft]);

  const addRelation = useCallback(() => {
    setDraft((current) => {
      if (!current || current.objectTypes.length < 2) {
        return current;
      }
      const source = current.objectTypes[0]?.id ?? "";
      const target = current.objectTypes[1]?.id ?? source;
      const used = new Set(current.relations.map((item) => item.id));
      const index = current.relations.length + 1;
      const id = uniqueId(slugifyAscii(`${source}_${target}`) ?? `rel_${index}`, used);
      return {
        ...current,
        relations: [
          ...current.relations,
          {
            id,
            name: `${t("knowledgeNetwork.copilotNewRelation")} ${index}`,
            source,
            target,
          },
        ],
      };
    });
  }, [t, setDraft]);

  const renameRelation = useCallback(
    (id: string, name: string) => {
      setDraft((current) =>
        current
          ? {
              ...current,
              relations: current.relations.map((item) =>
                item.id === id ? { ...item, name } : item,
              ),
            }
          : current,
      );
    },
    [setDraft],
  );

  const changeRelationEndpoint = useCallback(
    (id: string, side: "source" | "target", value: string) => {
      setDraft((current) => {
        if (!current) {
          return current;
        }
        return {
          ...current,
          relations: current.relations.map((relation) => {
            if (relation.id !== id || relation[side] === value) {
              return relation;
            }
            const source = side === "source" ? value : relation.source;
            const target = side === "target" ? value : relation.target;
            if (source === target) {
              return relation;
            }
            const used = new Set(
              current.relations.filter((item) => item.id !== id).map((item) => item.id),
            );
            const nextId = uniqueId(slugifyAscii(`${source}_${target}`) ?? relation.id, used);
            return { ...relation, id: nextId, source, target };
          }),
        };
      });
    },
    [setDraft],
  );

  const removeRelation = useCallback(
    (id: string) => {
      setDraft((current) =>
        current
          ? { ...current, relations: current.relations.filter((item) => item.id !== id) }
          : current,
      );
    },
    [setDraft],
  );

  // ---- 属性级编辑 ----
  const [propertyEditingId, setPropertyEditingId] = useState<string | null>(null);
  const [propertyRows, setPropertyRows] = useState<CopilotIrProperty[]>([]);
  const [propertyPrimaryKey, setPropertyPrimaryKey] = useState("");
  const [propertyDisplayKey, setPropertyDisplayKey] = useState("");

  const propertyEditingObject =
    draft?.objectTypes.find((item) => item.id === propertyEditingId) ?? null;

  const openPropertyEditor = useCallback((object: CopilotIrObjectType) => {
    setPropertyEditingId(object.id);
    setPropertyRows(object.properties.map((property) => ({ ...property })));
    setPropertyPrimaryKey(object.primaryKey ?? "");
    setPropertyDisplayKey(object.displayKey ?? "");
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      applyIr: (next: CopilotIr) => {
        setDraft(next);
      },
      applyLayout: (positions: Record<string, GraphPosition>) => {
        setGraphLayout(positions);
      },
      editObject: (objectId: string) => {
        const object = draftRef.current?.objectTypes.find((item) => item.id === objectId);
        if (object) {
          openPropertyEditor(object);
        }
      },
      collapseDraft: () => {
        setDraftCollapsed(true);
      },
      importDraft: () => {
        void handleImport();
      },
      undoDraft: () => {
        undoDraft();
      },
      redoDraft: () => {
        redoDraft();
      },
    }),
    [handleImport, openPropertyEditor, redoDraft, setDraft, undoDraft],
  );

  const closePropertyEditor = useCallback(() => {
    setPropertyEditingId(null);
    setPropertyRows([]);
    setPropertyPrimaryKey("");
    setPropertyDisplayKey("");
  }, []);

  const updatePropertyRow = useCallback((index: number, patch: Partial<CopilotIrProperty>) => {
    setPropertyRows((current) =>
      current.map((row, itemIndex) => (itemIndex === index ? { ...row, ...patch } : row)),
    );
  }, []);

  const addPropertyRow = useCallback(() => {
    setPropertyRows((current) => {
      const used = new Set(current.map((row) => row.name));
      let index = current.length + 1;
      while (used.has(`property_${index}`)) {
        index += 1;
      }
      return [
        ...current,
        {
          name: `property_${index}`,
          displayName: `${t("knowledgeNetwork.copilotNewProperty")} ${index}`,
          type: "string",
        },
      ];
    });
  }, [t]);

  const removePropertyRow = useCallback((index: number) => {
    setPropertyRows((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }, []);

  const savePropertyEditor = useCallback(() => {
    if (!propertyEditingId) {
      return;
    }
    const cleaned = propertyRows
      .map((row) => ({
        ...row,
        name: row.name.trim(),
        displayName: row.displayName?.trim() || undefined,
      }))
      .filter((row) => row.name.length > 0);
    const names = new Set(cleaned.map((row) => row.name));
    setDraft((current) =>
      current
        ? {
            ...current,
            objectTypes: current.objectTypes.map((item) =>
              item.id === propertyEditingId
                ? {
                    ...item,
                    properties: cleaned,
                    primaryKey: names.has(propertyPrimaryKey) ? propertyPrimaryKey : undefined,
                    displayKey: names.has(propertyDisplayKey) ? propertyDisplayKey : undefined,
                  }
                : item,
            ),
          }
        : current,
    );
    closePropertyEditor();
  }, [
    propertyEditingId,
    propertyRows,
    propertyPrimaryKey,
    propertyDisplayKey,
    setDraft,
    closePropertyEditor,
  ]);

  const objectOptions =
    draft?.objectTypes.map((item) => ({ label: item.name, value: item.id })) ?? [];

  const actionTypeOptions = [
    { label: t("knowledgeNetwork.copilotActionTypeAdd"), value: "add" },
    { label: t("knowledgeNetwork.copilotActionTypeModify"), value: "modify" },
    { label: t("knowledgeNetwork.copilotActionTypeDelete"), value: "delete" },
  ];

  const propertyTypeOptions: Array<{ label: string; value: CopilotIrProperty["type"] }> = [
    { label: "string", value: "string" },
    { label: "integer", value: "integer" },
    { label: "number", value: "number" },
    { label: "boolean", value: "boolean" },
    { label: "datetime", value: "datetime" },
  ];

  const boundObjectCount =
    draft?.objectTypes.filter((item) => Boolean(item.sourceTable)).length ?? 0;
  const draftQueryText = draftQuery.trim().toLowerCase();
  const matchesQuery = (name: string, id: string): boolean =>
    !draftQueryText || name.toLowerCase().includes(draftQueryText) || id.includes(draftQueryText);

  const scopedObjects =
    draft?.objectTypes.filter((item) => {
      if (objectScope === "with_props") {
        return item.properties.length > 0;
      }
      if (objectScope === "without_props") {
        return item.properties.length === 0;
      }
      return true;
    }) ?? [];
  const filteredObjects = scopedObjects.filter((item) => matchesQuery(item.name, item.id));

  const scopedRelations =
    draft?.relations.filter(
      (item) =>
        endpointFilter === "all" ||
        item.source === endpointFilter ||
        item.target === endpointFilter,
    ) ?? [];
  const filteredRelations = scopedRelations.filter((item) => matchesQuery(item.name, item.id));

  const allObjectsSelected =
    filteredObjects.length > 0 &&
    filteredObjects.every((item) => selectedObjects.includes(item.id));
  const someObjectsSelected = filteredObjects.some((item) => selectedObjects.includes(item.id));
  const allRelationsSelected =
    filteredRelations.length > 0 &&
    filteredRelations.every((item) => selectedRelations.includes(item.id));
  const someRelationsSelected = filteredRelations.some((item) =>
    selectedRelations.includes(item.id),
  );

  const toggleObject = useCallback((id: string, checked: boolean) => {
    setSelectedObjects((current) =>
      checked
        ? [...current.filter((item) => item !== id), id]
        : current.filter((item) => item !== id),
    );
  }, []);

  const toggleRelation = useCallback((id: string, checked: boolean) => {
    setSelectedRelations((current) =>
      checked
        ? [...current.filter((item) => item !== id), id]
        : current.filter((item) => item !== id),
    );
  }, []);

  const removeSelectedObjects = useCallback(() => {
    if (selectedObjects.length === 0) {
      return;
    }
    const removed = new Set(selectedObjects);
    setDraft((current) => {
      if (!current) {
        return current;
      }
      return {
        ...current,
        objectTypes: current.objectTypes.filter((item) => !removed.has(item.id)),
        relations: current.relations.filter(
          (item) => !removed.has(item.source) && !removed.has(item.target),
        ),
      };
    });
    setSelectedObjects([]);
  }, [selectedObjects, setDraft]);

  const removeSelectedRelations = useCallback(() => {
    if (selectedRelations.length === 0) {
      return;
    }
    const removed = new Set(selectedRelations);
    setDraft((current) =>
      current
        ? { ...current, relations: current.relations.filter((item) => !removed.has(item.id)) }
        : current,
    );
    setSelectedRelations([]);
  }, [selectedRelations, setDraft]);

  /** 分块抽取的运行信息：纯文本文档没有库表基线，也必须在界面上可见。 */
  const chunkTraceLine = chunkTrace ? (
    <>
      {t("knowledgeNetwork.copilotChunkTrace", {
        chunks: chunkTrace.chunks,
        covered: chunkTrace.coveredChars,
        total: chunkTrace.totalChars,
        failed: chunkTrace.failedChunks,
      })}
      {(chunkTrace.candidates ?? 0) > 0 || (chunkTrace.mergedObjects ?? 0) > 0
        ? ` · ${t("knowledgeNetwork.copilotChunkCandidates", {
            candidates: chunkTrace.candidates ?? 0,
            merged: chunkTrace.mergedObjects ?? 0,
            dropped: chunkTrace.selfRelationsDropped ?? 0,
          })}`
        : ""}
    </>
  ) : null;

  return (
    <Drawer
      className={styles.drawer}
      closable={variant === "drawer"}
      getContainer={variant === "inline" ? false : undefined}
      mask={variant === "inline" ? false : undefined}
      onClose={onClose}
      open={open}
      rootClassName={variant === "inline" ? styles.drawerRootInline : undefined}
      styles={
        variant === "inline"
          ? {
              content: { height: "100%" },
              wrapper: { boxShadow: "none", height: "100%", position: "relative", width: "100%" },
            }
          : undefined
      }
      title={
        <span className={styles.titleRow}>
          {t("knowledgeNetwork.copilotTitle")}
          <AppButton
            aria-label={t("knowledgeNetwork.copilotSettings")}
            icon={<SettingOutlined />}
            onClick={() => setSettingsOpen(true)}
            size="small"
            type="text"
          />
        </span>
      }
      width={variant === "inline" ? "100%" : 520}
    >
      <div className={styles.body}>
        <CopilotProgressPanel
          error={analyzeError ?? undefined}
          onCancel={handleCancelAnalyze}
          persisted={stepsPersisted}
          running={analyzing}
          steps={analyzeSteps}
          summary={draft ? summarizeIr(draft) : analyzeSummary}
        />
        <div className={styles.scrollArea}>
          {analyzeSteps.length === 0 ? (
            <p className={styles.intro}>{t("knowledgeNetwork.copilotIntro")}</p>
          ) : null}

          <section className={styles.panel}>
            <header className={styles.panelHeader}>
              <span className={styles.panelLabel}>{t("knowledgeNetwork.copilotChatLabel")}</span>
              {streaming ? (
                <span className={styles.panelHint}>{t("knowledgeNetwork.copilotStreaming")}</span>
              ) : null}
            </header>
            <div className={styles.messages} ref={messagesRef}>
              {messages.length === 0 ? (
                <div className={styles.emptyState}>
                  <RobotOutlined className={styles.emptyIcon} />
                  <span className={styles.placeholder}>
                    {draft
                      ? t("knowledgeNetwork.copilotDraftReadyHint")
                      : t("knowledgeNetwork.copilotEmpty")}
                  </span>
                  {!draft ? (
                    <AppButton onClick={applyMaritimeTemplate} size="small">
                      {t("knowledgeNetwork.copilotMaritimeTemplateApply")}
                    </AppButton>
                  ) : null}
                </div>
              ) : (
                <>
                  {messages.map((message, index) => (
                    <div key={`${message.role}-${index}`} className={styles.messageGroup}>
                      <div
                        className={`${styles.bubble} ${
                          message.role === "user" ? styles.userBubble : styles.assistantBubble
                        }`}
                      >
                        {message.content ||
                          (streaming && index === messages.length - 1 ? (
                            <span className={styles.typing}>{progress ?? ""}</span>
                          ) : null)}
                      </div>
                      {message.role === "assistant" &&
                      message.clarifications &&
                      message.clarifications.length > 0 ? (
                        <ChatClarificationPanel
                          clarifications={message.clarifications}
                          disabled={streaming}
                          onSkip={() => dismissChatClarifications(index)}
                          onSubmit={(submission) => submitChatClarifications(submission)}
                        />
                      ) : null}
                      {message.applied && message.applied.length > 0 ? (
                        <ul className={styles.appliedList}>
                          <li className={styles.appliedTitle}>
                            {t("knowledgeNetwork.copilotApplied")}
                          </li>
                          {message.applied.map((item) => (
                            <li className={styles.appliedItem} key={item}>
                              {item}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                </>
              )}
            </div>
          </section>

          {draft ? (
            <section className={styles.draft} data-collapsed={draftCollapsed ? "true" : "false"}>
              <header className={styles.draftHeader}>
                <span className={styles.draftTitle}>{t("knowledgeNetwork.copilotDraftTitle")}</span>
                <span className={styles.draftHeaderActions}>
                  <AppButton
                    aria-label={t("knowledgeNetwork.copilotUndo")}
                    disabled={!historyState.canUndo}
                    onClick={undoDraft}
                    size="small"
                    title={t("knowledgeNetwork.copilotUndo")}
                    type="text"
                  >
                    <UndoOutlined />
                  </AppButton>
                  <AppButton
                    aria-label={t("knowledgeNetwork.copilotRedo")}
                    disabled={!historyState.canRedo}
                    onClick={redoDraft}
                    size="small"
                    title={t("knowledgeNetwork.copilotRedo")}
                    type="text"
                  >
                    <RedoOutlined />
                  </AppButton>
                  <AppButton
                    aria-label={t("knowledgeNetwork.copilotAbsorbMaterial")}
                    icon={<CloudUploadOutlined />}
                    onClick={() => {
                      setMaterialOpen(true);
                    }}
                    size="small"
                    title={t("knowledgeNetwork.copilotAbsorbMaterial")}
                    type="text"
                  />
                  <AppButton
                    aria-label={t("knowledgeNetwork.copilotSynonyms")}
                    icon={<SwapOutlined />}
                    loading={synonymBusy}
                    onClick={() => {
                      void openSynonyms();
                    }}
                    size="small"
                    title={t("knowledgeNetwork.copilotSynonyms")}
                    type="text"
                  />
                  <AppButton
                    aria-label={t("knowledgeNetwork.copilotSelfCheck")}
                    icon={<CheckCircleOutlined />}
                    loading={selfChecking}
                    onClick={() => {
                      void runSelfCheck();
                    }}
                    size="small"
                    title={t("knowledgeNetwork.copilotSelfCheck")}
                    type="text"
                  />
                  <AppButton
                    aria-label={t("knowledgeNetwork.copilotGraphEdit")}
                    icon={<EditOutlined />}
                    onClick={() => {
                      setDraftView("graph");
                      setGraphFullscreen(true);
                    }}
                    size="small"
                    title={t("knowledgeNetwork.copilotGraphEdit")}
                    type="text"
                  />
                  <AppButton
                    aria-label={t("knowledgeNetwork.copilotRunsOpen")}
                    icon={<HistoryOutlined />}
                    onClick={() => {
                      setRunsOpen(true);
                    }}
                    size="small"
                    title={t("knowledgeNetwork.copilotRunsOpen")}
                    type="text"
                  />{" "}
                  <Tag color={draftMode === "llm" ? "blue" : "default"}>
                    {draftMode === "llm"
                      ? t("knowledgeNetwork.copilotModeLlm")
                      : t("knowledgeNetwork.copilotModeHeuristic")}
                  </Tag>
                  <span className={styles.viewToggleGroup}>
                    <AppButton
                      className={draftView === "list" ? styles.viewToggleActive : styles.viewToggle}
                      icon={<UnorderedListOutlined />}
                      onClick={() => setDraftView("list")}
                      size="small"
                      title={t("knowledgeNetwork.copilotViewList")}
                      type="text"
                    />
                    <AppButton
                      className={
                        draftView === "graph" ? styles.viewToggleActive : styles.viewToggle
                      }
                      icon={<ApartmentOutlined />}
                      onClick={() => setDraftView("graph")}
                      size="small"
                      title={t("knowledgeNetwork.copilotViewGraph")}
                      type="text"
                    />
                  </span>
                  <AppButton
                    onClick={() => setDraftCollapsed((current) => !current)}
                    size="small"
                    type="text"
                  >
                    {draftCollapsed
                      ? t("knowledgeNetwork.copilotExpandDraft")
                      : t("knowledgeNetwork.copilotCollapseDraft")}
                  </AppButton>
                  <AppButton danger size="small" type="text" onClick={handleClearDraft}>
                    {t("knowledgeNetwork.copilotClearDraft")}
                  </AppButton>
                </span>
              </header>
              <div className={styles.draftName}>{draft.networkName}</div>
              {baseNetwork ? (
                <div className={styles.draftMeta}>
                  <Tag color="geekblue">
                    {t("knowledgeNetwork.copilotBaseTag", { name: baseNetwork.name })}
                  </Tag>
                </div>
              ) : null}
              <div className={styles.draftMeta}>
                {t("knowledgeNetwork.copilotDraftSummary", {
                  objects: draft.objectTypes.length,
                  relations: draft.relations.length,
                })}
              </div>
              {boundObjectCount > 0 ? (
                <div className={styles.bindHint}>
                  {t("knowledgeNetwork.copilotBindingHint", {
                    bound: boundObjectCount,
                    total: draft.objectTypes.length,
                  })}
                </div>
              ) : null}
              {fallbackNotice ? (
                <div className={styles.fallbackBox}>
                  <div className={styles.fallbackTitle}>
                    <WarningOutlined />
                    <span>{t("knowledgeNetwork.copilotFallbackTitle")}</span>
                  </div>
                  <div className={styles.fallbackReason}>
                    {fallbackNotice.reason
                      ? t("knowledgeNetwork.copilotFallbackReason", {
                          reason: fallbackNotice.reason,
                        })
                      : t("knowledgeNetwork.copilotFallbackNoModel")}
                  </div>
                  <div className={styles.fallbackActions}>
                    <AppButton
                      disabled={analyzing}
                      loading={analyzing}
                      onClick={() => void handleGenerate()}
                      size="small"
                      type="primary"
                    >
                      {t("knowledgeNetwork.copilotFallbackRetry")}
                    </AppButton>
                    <AppButton onClick={() => setSettingsOpen(true)} size="small">
                      {t("knowledgeNetwork.copilotFallbackConfig")}
                    </AppButton>
                  </div>
                </div>
              ) : null}
              {analyzeWarnings.length > 0 ? (
                <div className={styles.warnBox}>
                  {analyzeWarnings.map((message) => (
                    <div className={styles.warnItem} key={message}>
                      <WarningOutlined />
                      <span>{message}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              {audit ? (
                <div
                  className={
                    audit.verdict === "too-fine"
                      ? styles.auditBarTooFine
                      : audit.verdict === "too-coarse"
                        ? styles.auditBarTooCoarse
                        : styles.auditBarFine
                  }
                >
                  <div className={styles.auditHeader}>
                    <WarningOutlined />
                    <span>
                      {audit.verdict === "too-fine"
                        ? t("knowledgeNetwork.copilotAuditTooFine")
                        : audit.verdict === "too-coarse"
                          ? t("knowledgeNetwork.copilotAuditTooCoarse")
                          : t("knowledgeNetwork.copilotAuditFine")}
                    </span>
                  </div>
                  <div className={styles.auditMetrics}>
                    {t("knowledgeNetwork.copilotAuditMetrics", {
                      ratio: audit.metrics.propertiesPerObject,
                      thin: audit.metrics.singlePropertyObjects,
                      objects: audit.metrics.objects,
                    })}
                  </div>
                  {audit.reasons[0] ? (
                    <div className={styles.auditReason}>{audit.reasons[0]}</div>
                  ) : null}
                  <div className={styles.auditHint}>{t("knowledgeNetwork.copilotAuditHint")}</div>
                </div>
              ) : null}
              {schemaStats ? (
                <div className={styles.schemaBox}>
                  <div className={styles.schemaTitle}>
                    {t("knowledgeNetwork.copilotSchemaTitle", {
                      dialect: schemaStats.dialect,
                      tables: schemaStats.tables,
                      columns: schemaStats.columns,
                    })}
                  </div>
                  <div className={styles.schemaMeta}>
                    {schemaStats.hasComments
                      ? t("knowledgeNetwork.copilotSchemaCommented", {
                          commentedTables: schemaStats.commentedTables,
                          tables: schemaStats.tables,
                          foreignKeys: schemaStats.foreignKeys,
                        })
                      : t("knowledgeNetwork.copilotSchemaNoComment")}
                  </div>
                  {openQuestions.length > 0 ? (
                    <div className={styles.questionBlock}>
                      <div className={styles.questionTitle}>
                        {t("knowledgeNetwork.copilotSchemaQuestions")}
                      </div>
                      <div className={styles.questionList}>
                        {openQuestions.map((question) => (
                          <div className={styles.questionCard} key={question}>
                            <div className={styles.questionText}>{question}</div>
                            <div className={styles.questionReason}>
                              {t("knowledgeNetwork.copilotQuestionReason")}
                            </div>
                            <div className={styles.questionOptions}>
                              {openQuestionOptions(question).map((option) => (
                                <AppButton
                                  disabled={streaming}
                                  key={option}
                                  onClick={() => answerOpenQuestion(question, option)}
                                  size="small"
                                >
                                  {option}
                                </AppButton>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {baseline ? (
                <div className={styles.qualityBox}>
                  <div className={styles.qualityHeader}>
                    <span className={styles.qualityTitle}>
                      {t("knowledgeNetwork.copilotQualityTitle")}
                    </span>
                  </div>
                  <div className={styles.qualityMetrics}>
                    {t("knowledgeNetwork.copilotQualityMetrics", {
                      objects: Math.round(baseline.quality.objectCoverage * 100),
                      relations: Math.round(baseline.quality.relationRecall * 100),
                      properties: Math.round(baseline.quality.propertyCoverage * 100),
                      ungrounded: Math.round(baseline.quality.ungroundedRatio * 100),
                    })}
                  </div>
                  <div className={styles.qualityAdjust}>
                    {t("knowledgeNetwork.copilotQualityAdjust", {
                      extra: baseline.quality.extraObjects,
                      demoted: baseline.quality.demotedTables,
                      ignored: baseline.quality.ignoredTables,
                    })}
                  </div>
                </div>
              ) : null}
              {chunkTrace ? (
                <div className={styles.qualityBox}>
                  <div className={styles.qualityHeader}>
                    <span className={styles.qualityTitle}>
                      {t("knowledgeNetwork.copilotChunkTitle")}
                    </span>
                  </div>
                  <div className={styles.qualityChunks}>{chunkTraceLine}</div>
                </div>
              ) : null}
              {masking && (masking.columns > 0 || masking.values > 0) ? (
                <div className={styles.maskNote}>
                  <SafetyOutlined />
                  <span>
                    {t("knowledgeNetwork.copilotMaskedHint", {
                      columns: masking.columns,
                      values: masking.values,
                    })}
                  </span>
                </div>
              ) : null}
              {binding && binding.boundObjects > 0 ? (
                <div className={styles.bindingBox}>
                  <div className={styles.bindingHeader}>
                    <span className={styles.bindingTitle}>
                      {t("knowledgeNetwork.copilotBindingTitle", {
                        primaryKeys: binding.inferredPrimaryKeys,
                        relations: binding.inferredRelations,
                      })}
                    </span>
                    <AppButton
                      size="small"
                      type="text"
                      icon={<DownloadOutlined />}
                      onClick={() => void handleDownloadBindingKit()}
                    >
                      {t("knowledgeNetwork.copilotBindingKit")}
                    </AppButton>
                    <AppButton
                      size="small"
                      type="text"
                      onClick={() => setBindingOpen((open) => !open)}
                    >
                      {bindingOpen
                        ? t("knowledgeNetwork.copilotBindingHide")
                        : t("knowledgeNetwork.copilotBindingShow")}
                    </AppButton>
                  </div>
                  {bindingOpen && bindingDetails ? (
                    <div className={styles.bindingList}>
                      {bindingDetails.objects.map((item) => (
                        <div className={styles.bindingRow} key={item.objectId}>
                          <span className={styles.bindingRowName}>{item.objectName}</span>
                          <span className={styles.bindingRowMeta}>
                            {item.primaryKey
                              ? t("knowledgeNetwork.copilotBindingObjectMeta", {
                                  table: item.table,
                                  column: item.primaryKey.column,
                                  count: item.properties.length,
                                })
                              : t("knowledgeNetwork.copilotBindingObjectMetaNoPk", {
                                  table: item.table,
                                  count: item.properties.length,
                                })}
                          </span>
                        </div>
                      ))}
                      {bindingDetails.relations
                        .filter((item) => item.mapping.length > 0)
                        .map((item) => (
                          <div className={styles.bindingRow} key={item.relationId}>
                            <span className={styles.bindingRowName}>{item.relationName}</span>
                            <span className={styles.bindingRowMeta}>
                              {item.mapping
                                .map((pair) => `${pair.sourceProperty} → ${pair.targetProperty}`)
                                .join("；")}
                            </span>
                          </div>
                        ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {evidence && evidence.objectsWithEvidence > 0 ? (
                <div className={styles.bindingBox}>
                  <div className={styles.bindingHeader}>
                    <span className={styles.bindingTitle}>
                      {t("knowledgeNetwork.copilotEvidenceTitle", {
                        objects: evidence.objectsWithEvidence,
                        objectTotal: evidence.objects,
                        properties: evidence.propertiesWithEvidence,
                        propertyTotal: evidence.properties,
                      })}
                    </span>
                    <AppButton
                      size="small"
                      type="text"
                      onClick={() => setEvidenceOpen((open) => !open)}
                    >
                      {evidenceOpen
                        ? t("knowledgeNetwork.copilotEvidenceHide")
                        : t("knowledgeNetwork.copilotEvidenceShow")}
                    </AppButton>
                  </div>
                  {evidenceOpen ? (
                    <div className={styles.bindingList}>
                      {draft.objectTypes
                        .filter((object) => (object.evidence?.length ?? 0) > 0)
                        .map((object) => {
                          const first = object.evidence?.[0];
                          const propertyCount = object.properties.filter(
                            (property) => (property.evidence?.length ?? 0) > 0,
                          ).length;
                          return (
                            <div className={styles.bindingRow} key={object.id}>
                              <span className={styles.bindingRowName}>{object.name}</span>
                              <span className={styles.bindingRowMeta}>
                                {first
                                  ? `${first.source}${first.location ? ` · ${first.location}` : ""}`
                                  : ""}
                                {" · "}
                                {t("knowledgeNetwork.copilotEvidencePropertyCount", {
                                  count: propertyCount,
                                })}
                                {first ? ` · “${first.quote}”` : ""}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  ) : null}
                </div>
              ) : null}{" "}
              {draftCollapsed ? (
                <div className={styles.draftCollapsed}>
                  {draft.objectTypes.slice(0, 10).map((object) => (
                    <Tag key={object.id}>{object.name}</Tag>
                  ))}
                  {draft.objectTypes.length > 10 ? (
                    <Tag>+{draft.objectTypes.length - 10}</Tag>
                  ) : null}
                </div>
              ) : draftView === "graph" ? (
                <OntologyGraph
                  height={380}
                  ir={draft}
                  onFullscreen={() => setGraphFullscreen(true)}
                  width={480}
                />
              ) : (
                <>
                  <Input
                    allowClear
                    className={styles.draftSearch}
                    onChange={(event) => setDraftQuery(event.target.value)}
                    placeholder={t("knowledgeNetwork.copilotDraftSearch")}
                    size="small"
                    value={draftQuery}
                  />

                  <div className={styles.draftListHeader}>
                    <span>
                      {t("knowledgeNetwork.copilotObjectSection")} · {filteredObjects.length}
                      {draftQueryText ? ` / ${draft.objectTypes.length}` : ""}
                    </span>
                    <AppButton icon={<PlusOutlined />} onClick={addObject} size="small" type="text">
                      {t("knowledgeNetwork.copilotAddObject")}
                    </AppButton>
                  </div>
                  <div className={styles.draftToolbar}>
                    <Checkbox
                      checked={allObjectsSelected}
                      indeterminate={!allObjectsSelected && someObjectsSelected}
                      onChange={(event) =>
                        setSelectedObjects(
                          event.target.checked ? filteredObjects.map((item) => item.id) : [],
                        )
                      }
                    >
                      {t("knowledgeNetwork.copilotSelectAll")}
                    </Checkbox>
                    <Select
                      className={styles.draftScope}
                      onChange={(value: ObjectScope) => setObjectScope(value)}
                      options={[
                        { label: t("knowledgeNetwork.copilotScopeAll"), value: "all" },
                        { label: t("knowledgeNetwork.copilotScopeWithProps"), value: "with_props" },
                        {
                          label: t("knowledgeNetwork.copilotScopeWithoutProps"),
                          value: "without_props",
                        },
                      ]}
                      size="small"
                      value={objectScope}
                    />
                    <span className={styles.draftSelected}>
                      {t("knowledgeNetwork.copilotSelected", { count: selectedObjects.length })}
                    </span>
                    <AppButton
                      danger
                      disabled={selectedObjects.length === 0}
                      icon={<DeleteOutlined />}
                      onClick={removeSelectedObjects}
                      size="small"
                      type="text"
                    >
                      {t("knowledgeNetwork.copilotDeleteSelected")}
                    </AppButton>
                  </div>
                  {filteredObjects.length === 0 ? (
                    <span className={styles.draftHint}>{t("knowledgeNetwork.copilotNoMatch")}</span>
                  ) : (
                    <VirtualList
                      getKey={(item) => item.id}
                      items={filteredObjects}
                      renderRow={(object) => (
                        <>
                          <Checkbox
                            checked={selectedObjects.includes(object.id)}
                            onChange={(event) => toggleObject(object.id, event.target.checked)}
                          />
                          <Input
                            className={styles.draftRowName}
                            onChange={(event) => renameObject(object.id, event.target.value)}
                            size="small"
                            value={object.name}
                          />
                          <span className={styles.draftRowMeta}>{object.id}</span>
                          <AppButton
                            aria-label={`${t("knowledgeNetwork.copilotEditProperties")} ${object.name}`}
                            className={styles.draftDelete}
                            icon={<SettingOutlined />}
                            onClick={() => openPropertyEditor(object)}
                            size="small"
                            type="text"
                          />
                          <AppButton
                            aria-label={`${t("knowledgeNetwork.copilotDelete")} ${object.name}`}
                            className={styles.draftDelete}
                            icon={<DeleteOutlined />}
                            onClick={() => removeObject(object.id)}
                            size="small"
                            type="text"
                          />
                        </>
                      )}
                    />
                  )}

                  <div className={styles.draftListHeader}>
                    <span>
                      {t("knowledgeNetwork.copilotRelationSection")} · {filteredRelations.length}
                      {draftQueryText ? ` / ${draft.relations.length}` : ""}
                    </span>
                    <AppButton
                      disabled={draft.objectTypes.length < 2}
                      icon={<PlusOutlined />}
                      onClick={addRelation}
                      size="small"
                      type="text"
                    >
                      {t("knowledgeNetwork.copilotAddRelation")}
                    </AppButton>
                  </div>
                  <div className={styles.draftToolbar}>
                    <Checkbox
                      checked={allRelationsSelected}
                      indeterminate={!allRelationsSelected && someRelationsSelected}
                      onChange={(event) =>
                        setSelectedRelations(
                          event.target.checked ? filteredRelations.map((item) => item.id) : [],
                        )
                      }
                    >
                      {t("knowledgeNetwork.copilotSelectAll")}
                    </Checkbox>
                    <Select
                      className={styles.draftScope}
                      onChange={(value: string) => setEndpointFilter(value)}
                      options={[
                        { label: t("knowledgeNetwork.copilotAllEndpoints"), value: "all" },
                        ...objectOptions,
                      ]}
                      size="small"
                      value={endpointFilter}
                    />
                    <span className={styles.draftSelected}>
                      {t("knowledgeNetwork.copilotSelected", { count: selectedRelations.length })}
                    </span>
                    <AppButton
                      danger
                      disabled={selectedRelations.length === 0}
                      icon={<DeleteOutlined />}
                      onClick={removeSelectedRelations}
                      size="small"
                      type="text"
                    >
                      {t("knowledgeNetwork.copilotDeleteSelected")}
                    </AppButton>
                  </div>
                  {filteredRelations.length === 0 ? (
                    <span className={styles.draftHint}>
                      {draftQueryText || endpointFilter !== "all"
                        ? t("knowledgeNetwork.copilotNoMatch")
                        : t("knowledgeNetwork.copilotNoRelations")}
                    </span>
                  ) : (
                    <VirtualList
                      getKey={(item) => item.id}
                      items={filteredRelations}
                      renderRow={(relation: CopilotIrRelation) => (
                        <>
                          <Checkbox
                            checked={selectedRelations.includes(relation.id)}
                            onChange={(event) => toggleRelation(relation.id, event.target.checked)}
                          />
                          <Input
                            className={styles.draftRowName}
                            onChange={(event) => renameRelation(relation.id, event.target.value)}
                            size="small"
                            value={relation.name}
                          />
                          <Select
                            className={styles.draftEndpoint}
                            onChange={(value: string) =>
                              changeRelationEndpoint(relation.id, "source", value)
                            }
                            options={objectOptions}
                            size="small"
                            value={relation.source}
                          />
                          <span className={styles.draftRowMeta}>→</span>
                          <Select
                            className={styles.draftEndpoint}
                            onChange={(value: string) =>
                              changeRelationEndpoint(relation.id, "target", value)
                            }
                            options={objectOptions}
                            size="small"
                            value={relation.target}
                          />
                          <AppButton
                            aria-label={`${t("knowledgeNetwork.copilotEditRelation")} ${relation.name}`}
                            className={styles.draftDelete}
                            icon={<EditOutlined />}
                            onClick={() => openRelationEditor(relation.id)}
                            size="small"
                            type="text"
                          />
                          <AppButton
                            aria-label={`${t("knowledgeNetwork.copilotDelete")} ${relation.name}`}
                            className={styles.draftDelete}
                            icon={<DeleteOutlined />}
                            onClick={() => removeRelation(relation.id)}
                            size="small"
                            type="text"
                          />
                        </>
                      )}
                    />
                  )}
                </>
              )}
              {!draftCollapsed && draft.actionTypes && draft.actionTypes.length > 0 ? (
                <div className={styles.draftList}>
                  <div className={styles.draftListHeader}>
                    <span>
                      {t("knowledgeNetwork.copilotActionTypes", {
                        count: draft.actionTypes.length,
                      })}
                    </span>
                  </div>
                  {draft.actionTypes.map((action) => (
                    <div className={styles.draftRow} key={action.id}>
                      <Input
                        aria-label={action.name}
                        className={styles.draftRowInput}
                        onChange={(event) =>
                          setDraft((current) =>
                            current
                              ? {
                                  ...current,
                                  actionTypes: (current.actionTypes ?? []).map((item) =>
                                    item.id === action.id
                                      ? { ...item, name: event.target.value }
                                      : item,
                                  ),
                                }
                              : current,
                          )
                        }
                        size="small"
                        value={action.name}
                      />
                      <Select
                        className={styles.draftEndpoint}
                        onChange={(value: string) =>
                          setDraft((current) =>
                            current
                              ? {
                                  ...current,
                                  actionTypes: (current.actionTypes ?? []).map((item) =>
                                    item.id === action.id ? { ...item, boundObject: value } : item,
                                  ),
                                }
                              : current,
                          )
                        }
                        options={objectOptions}
                        size="small"
                        value={action.boundObject}
                      />
                      <Select
                        className={styles.draftEndpoint}
                        onChange={(value: string) =>
                          setDraft((current) =>
                            current
                              ? {
                                  ...current,
                                  actionTypes: (current.actionTypes ?? []).map((item) =>
                                    item.id === action.id
                                      ? {
                                          ...item,
                                          actionType: value as "add" | "modify" | "delete",
                                        }
                                      : item,
                                  ),
                                }
                              : current,
                          )
                        }
                        options={actionTypeOptions}
                        size="small"
                        value={action.actionType}
                      />
                      <AppButton
                        aria-label={`${t("knowledgeNetwork.copilotDelete")} ${action.name}`}
                        className={styles.draftDelete}
                        icon={<DeleteOutlined />}
                        onClick={() =>
                          setDraft((current) =>
                            current
                              ? {
                                  ...current,
                                  actionTypes: (current.actionTypes ?? []).filter(
                                    (item) => item.id !== action.id,
                                  ),
                                }
                              : current,
                          )
                        }
                        size="small"
                        type="text"
                      />
                    </div>
                  ))}
                </div>
              ) : null}
              {!draftCollapsed && draft.riskTypes && draft.riskTypes.length > 0 ? (
                <div className={styles.draftList}>
                  <div className={styles.draftListHeader}>
                    <span>
                      {t("knowledgeNetwork.copilotRiskTypes", { count: draft.riskTypes.length })}
                    </span>
                  </div>
                  {draft.riskTypes.map((risk) => (
                    <div className={styles.draftRow} key={risk.id}>
                      <Input
                        aria-label={risk.name}
                        className={styles.draftRowInput}
                        onChange={(event) =>
                          setDraft((current) =>
                            current
                              ? {
                                  ...current,
                                  riskTypes: (current.riskTypes ?? []).map((item) =>
                                    item.id === risk.id
                                      ? { ...item, name: event.target.value }
                                      : item,
                                  ),
                                }
                              : current,
                          )
                        }
                        size="small"
                        value={risk.name}
                      />
                      <span className={styles.draftRowMeta}>
                        {t("knowledgeNetwork.copilotRiskPolicyCount", {
                          count: risk.policies.length,
                        })}
                      </span>
                      <AppButton
                        aria-label={`${t("knowledgeNetwork.copilotDelete")} ${risk.name}`}
                        className={styles.draftDelete}
                        icon={<DeleteOutlined />}
                        onClick={() =>
                          setDraft((current) =>
                            current
                              ? {
                                  ...current,
                                  riskTypes: (current.riskTypes ?? []).filter(
                                    (item) => item.id !== risk.id,
                                  ),
                                }
                              : current,
                          )
                        }
                        size="small"
                        type="text"
                      />
                    </div>
                  ))}
                </div>
              ) : null}
              <div className={styles.draftHint}>{t("knowledgeNetwork.copilotDraftHint")}</div>
              {importedName ? (
                <div className={styles.importOk}>
                  <span>
                    {t(
                      importedKind === "updated"
                        ? "knowledgeNetwork.copilotImportOverwriteOk"
                        : "knowledgeNetwork.copilotImportOk",
                      { name: importedName },
                    )}
                  </span>
                  {importedId && onOpenNetwork ? (
                    <AppButton
                      className={styles.importOkAction}
                      onClick={() => onOpenNetwork(importedId)}
                      size="small"
                      type="text"
                    >
                      {t("knowledgeNetwork.copilotOpenNetwork")}
                    </AppButton>
                  ) : null}
                  {draft && importedId && isMaritimeTimelineTemplate(draft) ? (
                    <AppButton
                      className={styles.importOkAction}
                      onClick={() => void openTimelineDatasetImport()}
                      size="small"
                      type="text"
                    >
                      {t("knowledgeNetwork.copilotTimelineDatasetButton")}
                    </AppButton>
                  ) : null}
                </div>
              ) : null}
              {attachNotice ? <div className={styles.attachNotice}>{attachNotice}</div> : null}
              {importError ? <div className={styles.importError}>{importError}</div> : null}
              {indexPlan ? (
                <div className={styles.indexBox}>
                  <div className={styles.indexTitle}>
                    {t("knowledgeNetwork.copilotIndexTitle", {
                      objects: indexPlan.summary.objects,
                      fulltext: indexPlan.summary.fulltextFields,
                      vector: indexPlan.summary.vectorFields,
                    })}
                  </div>
                  {embeddingModelId ? null : (
                    <div className={styles.indexHint}>
                      {t("knowledgeNetwork.copilotIndexNoEmbedding")}
                    </div>
                  )}
                  {indexNotice ? <div className={styles.indexNotice}>{indexNotice}</div> : null}
                  <AppButton
                    icon={<ThunderboltOutlined />}
                    loading={indexBusy}
                    onClick={() => void handleBuildIndex()}
                    size="small"
                  >
                    {t("knowledgeNetwork.copilotIndexBuild")}
                  </AppButton>
                </div>
              ) : null}
              <div className={styles.draftActions}>
                <span className={styles.importSelectionCount}>
                  {t("knowledgeNetwork.copilotImportSelectionCount", {
                    selected: selectedObjects.length,
                    total: draft.objectTypes.length,
                    relations: selectedRelations.length,
                    relationTotal: draft.relations.length,
                  })}
                </span>
                <AppButton icon={<DownloadOutlined />} onClick={() => void handleDownload()}>
                  {t("knowledgeNetwork.copilotDownload")}
                </AppButton>
                {baseNetwork ? (
                  <AppButton
                    disabled={importing}
                    onClick={() => void handleSaveAsNew()}
                    type="default"
                  >
                    {t("knowledgeNetwork.copilotSaveAsNew")}
                  </AppButton>
                ) : null}
                {extractDegraded ? (
                  <div className={styles.bindHint}>
                    {t("knowledgeNetwork.copilotImportBlockedDegraded")}
                  </div>
                ) : null}
                <AppButton
                  disabled={importing || extractDegraded}
                  icon={<CloudUploadOutlined />}
                  loading={importing}
                  onClick={() => void handleImport()}
                  type="primary"
                >
                  {importing
                    ? t("knowledgeNetwork.copilotImporting")
                    : baseNetwork
                      ? t("knowledgeNetwork.copilotUpdateExisting")
                      : t("knowledgeNetwork.copilotImport")}
                </AppButton>
              </div>
            </section>
          ) : null}
        </div>

        <section className={styles.composer}>
          <div className={styles.fileRow}>
            <Upload
              accept=".docx,.pdf,.pptx,.md,.markdown,.txt,.html,.htm,.doc"
              beforeUpload={beforeUploadReport}
              multiple
              showUploadList={false}
            >
              <AppButton icon={<FileTextOutlined />}>
                {t("knowledgeNetwork.copilotUploadReport")}
              </AppButton>
            </Upload>
            <Upload
              accept=".xlsx,.xls,.csv,.tsv,.json,.sql,.ddl,.yaml,.yml"
              beforeUpload={beforeUploadData}
              multiple
              showUploadList={false}
            >
              <AppButton icon={<TableOutlined />}>
                {t("knowledgeNetwork.copilotUploadData")}
              </AppButton>
            </Upload>
            <AppButton icon={<ApartmentOutlined />} onClick={() => void handleOpenBasePicker()}>
              {t("knowledgeNetwork.copilotBaseButton")}
            </AppButton>
            <AppButton icon={<DatabaseOutlined />} onClick={openIntrospect}>
              {t("knowledgeNetwork.copilotIntrospectOpen")}
            </AppButton>
            <AppButton icon={<InboxOutlined />} onClick={() => void openIngestionPicker()}>
              {t("knowledgeNetwork.copilotIngestionOpen")}
            </AppButton>
            {files.length > 0 ? (
              <span className={styles.fileList}>
                {files.map((item) => (
                  <span className={styles.fileChip} key={item.file.name}>
                    <Tag className={styles.fileKind}>
                      {item.kind === "report"
                        ? t("knowledgeNetwork.copilotKindReport")
                        : t("knowledgeNetwork.copilotKindData")}
                    </Tag>
                    {item.file.name}
                    <AppButton
                      aria-label={t("knowledgeNetwork.copilotRemoveFile")}
                      icon={<CloseOutlined />}
                      onClick={() =>
                        setFiles((prev) =>
                          prev.filter((entry) => entry.file.name !== item.file.name),
                        )
                      }
                      size="small"
                      type="text"
                    />
                  </span>
                ))}
              </span>
            ) : (
              <span className={styles.hint}>{t("knowledgeNetwork.copilotFileHint")}</span>
            )}
          </div>
          {focusedObject ? (
            <div className={styles.focusChip}>
              <span>{t("knowledgeNetwork.copilotFocusChip", { name: focusedObject.name })}</span>
              <AppButton
                aria-label={t("knowledgeNetwork.copilotFocusClear")}
                icon={<CloseOutlined />}
                onClick={() => onClearFocusedObject?.()}
                size="small"
                type="text"
              />
            </div>
          ) : null}
          {files.some((item) => item.kind === "report") &&
          files.some((item) => item.kind === "data") ? (
            <span className={styles.bothReady}>{t("knowledgeNetwork.copilotBothReady")}</span>
          ) : null}
          <Input.TextArea
            autoSize={{ maxRows: 6, minRows: 3 }}
            onChange={(event) => setInput(event.target.value)}
            onPressEnter={(event) => {
              if (event.shiftKey) return;
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              event.preventDefault();
              if (analyzing || streaming || checkingModel) return;
              if (draft) {
                if (input.trim()) void handleSend();
              } else {
                void handleGenerate();
              }
            }}
            placeholder={t("knowledgeNetwork.copilotInputPlaceholder")}
            variant="borderless"
            value={input}
          />
          {error ? <span className={styles.error}>{error}</span> : null}
          {draftError ? <span className={styles.error}>{draftError}</span> : null}
          {checkingModel ? (
            <span className={styles.hint}>{t("knowledgeNetwork.copilotModelChecking")}</span>
          ) : null}
          <div className={styles.actions}>
            <AppButton
              disabled={!input.trim() || checkingModel}
              loading={streaming}
              onClick={() => void handleSend()}
            >
              {streaming ? t("knowledgeNetwork.copilotSending") : t("knowledgeNetwork.copilotSend")}
            </AppButton>
            <AppButton
              icon={<ThunderboltOutlined />}
              loading={analyzing || checkingModel}
              onClick={() => void handleGenerate()}
              type="primary"
            >
              {checkingModel
                ? t("knowledgeNetwork.copilotModelChecking")
                : analyzing
                  ? t("knowledgeNetwork.copilotGenerating")
                  : t("knowledgeNetwork.copilotGenerate")}
            </AppButton>
          </div>
        </section>

        <CopilotModelSettingsModal
          onClose={() => {
            setSettingsOpen(false);
            modelVerifiedRef.current = false;
          }}
          onSaved={() => {
            modelVerifiedRef.current = false;
          }}
          open={settingsOpen}
        />

        <CopilotRunsModal
          highlightRunId={runId ?? undefined}
          onClose={() => {
            setRunsOpen(false);
          }}
          open={runsOpen}
        />

        <Modal
          destroyOnHidden
          footer={null}
          onCancel={() => setBasePickerOpen(false)}
          open={basePickerOpen}
          style={{ top: 120 }}
          title={t("knowledgeNetwork.copilotBaseTitle")}
          width={520}
        >
          <div className={styles.basePickerBody}>
            <Select
              loading={baseNetworksLoading}
              notFoundContent={baseNetworksLoading ? null : t("knowledgeNetwork.copilotBaseEmpty")}
              onChange={(value: string) => setBaseNetworkId(value)}
              options={baseNetworks.map((item) => ({ label: item.name, value: item.id }))}
              placeholder={t("knowledgeNetwork.copilotBasePlaceholder")}
              style={{ width: "100%" }}
              value={baseNetworkId ?? undefined}
            />
            <div className={styles.hint}>{t("knowledgeNetwork.copilotBaseHint")}</div>
            <div className={styles.basePickerActions}>
              <AppButton onClick={() => setBasePickerOpen(false)}>
                {t("knowledgeNetwork.copilotBaseCancel")}
              </AppButton>
              <AppButton
                disabled={!baseNetworkId}
                loading={baseLoading}
                onClick={() => void handleLoadBase()}
                type="primary"
              >
                {baseLoading
                  ? t("knowledgeNetwork.copilotBaseLoading")
                  : t("knowledgeNetwork.copilotBaseLoad")}
              </AppButton>
            </div>
          </div>
        </Modal>

        <Modal
          destroyOnHidden
          footer={null}
          onCancel={() => setGraphFullscreen(false)}
          open={graphFullscreen}
          style={{ top: 24 }}
          title={draft?.networkName ?? t("knowledgeNetwork.copilotViewGraph")}
          width="min(1180px, 96vw)"
        >
          {draft ? (
            <div className={styles.graphEditorBody}>
              <OntologyGraphEditor
                height={600}
                ir={draft}
                layout={graphLayout}
                onChange={setDraft}
                onEditProperties={(object) => {
                  setGraphFullscreen(false);
                  openPropertyEditor(object);
                }}
                onLayoutChange={setGraphLayout}
                width={1160}
              />
            </div>
          ) : null}
        </Modal>

        <Modal
          destroyOnHidden
          footer={null}
          onCancel={() => setIntrospectOpen(false)}
          open={introspectOpen}
          style={{ top: 100 }}
          title={t("knowledgeNetwork.copilotIntrospectTitle")}
          width={588}
        >
          <div className={styles.introspectBody}>
            <div className={styles.introspectHint}>
              {t("knowledgeNetwork.copilotIntrospectHint")}
            </div>
            {savedConnections.length > 0 ? (
              <div className={styles.savedRow}>
                {savedConnections.map((item) => (
                  <Tag
                    className={styles.savedTag}
                    closable
                    key={item.id}
                    onClose={(event) => {
                      event.preventDefault();
                      deleteSavedConnection(item.id);
                    }}
                  >
                    <button
                      className={styles.savedName}
                      onClick={() => applySavedConnection(item)}
                      type="button"
                    >
                      {item.name}
                    </button>
                  </Tag>
                ))}
              </div>
            ) : null}
            <div className={styles.introspectRow}>
              <Select
                onChange={(value: string) => {
                  const meta = getCopilotDatabaseMeta(value as never);
                  setIntrospectForm((prev) => ({
                    ...prev,
                    dialect: meta.dialect,
                    flavor: meta.flavor,
                    port: meta.defaultPort,
                  }));
                }}
                options={COPILOT_DATABASE_OPTIONS}
                style={{ minWidth: 168 }}
                value={introspectForm.flavor ?? "mysql"}
              />
              <Input
                onChange={(event) =>
                  setIntrospectForm((prev) => ({ ...prev, host: event.target.value }))
                }
                placeholder={t("knowledgeNetwork.copilotIntrospectHost")}
                value={introspectForm.host}
              />
              <Input
                onChange={(event) =>
                  setIntrospectForm((prev) => ({
                    ...prev,
                    port: Number(event.target.value) || undefined,
                  }))
                }
                placeholder={t("knowledgeNetwork.copilotIntrospectPort")}
                style={{ width: 96 }}
                value={introspectForm.port ?? ""}
              />
            </div>
            <div className={styles.introspectRow}>
              <Input
                onChange={(event) =>
                  setIntrospectForm((prev) => ({ ...prev, database: event.target.value }))
                }
                placeholder={t(getCopilotDatabaseMeta(introspectForm.flavor).databaseLabelKey)}
                value={introspectForm.database}
              />
              <Input
                onChange={(event) =>
                  setIntrospectForm((prev) => ({ ...prev, schema: event.target.value }))
                }
                placeholder={t(getCopilotDatabaseMeta(introspectForm.flavor).schemaLabelKey)}
                value={introspectForm.schema ?? ""}
              />
            </div>
            <div className={styles.introspectRow}>
              <Select
                onChange={(value: CopilotIntrospectSampling) =>
                  setIntrospectForm((prev) => ({ ...prev, sampling: value }))
                }
                options={[
                  { value: "fast", label: t("knowledgeNetwork.copilotSamplingFast") },
                  { value: "standard", label: t("knowledgeNetwork.copilotSamplingStandard") },
                  { value: "deep", label: t("knowledgeNetwork.copilotSamplingDeep") },
                ]}
                style={{ width: 220 }}
                value={introspectForm.sampling ?? "standard"}
              />
              <span className={styles.introspectHint}>
                {t("knowledgeNetwork.copilotSamplingHint")}
              </span>
            </div>
            <div className={styles.introspectRow}>
              <Input
                onChange={(event) =>
                  setIntrospectForm((prev) => ({ ...prev, user: event.target.value }))
                }
                placeholder={t("knowledgeNetwork.copilotIntrospectUser")}
                value={introspectForm.user}
              />
              <Input.Password
                onChange={(event) =>
                  setIntrospectForm((prev) => ({ ...prev, password: event.target.value }))
                }
                placeholder={t("knowledgeNetwork.copilotIntrospectPassword")}
                value={introspectForm.password}
              />
            </div>
            <div className={styles.introspectRow}>
              <Select
                onChange={(value: CopilotSslMode) =>
                  setIntrospectForm((prev) => ({ ...prev, sslMode: value }))
                }
                options={[
                  { label: t("knowledgeNetwork.copilotSslDisable"), value: "disable" },
                  { label: t("knowledgeNetwork.copilotSslPrefer"), value: "prefer" },
                  { label: t("knowledgeNetwork.copilotSslRequire"), value: "require" },
                  { label: t("knowledgeNetwork.copilotSslVerifyCa"), value: "verify-ca" },
                  { label: t("knowledgeNetwork.copilotSslVerifyFull"), value: "verify-full" },
                ]}
                style={{ minWidth: 168 }}
                value={introspectForm.sslMode ?? "prefer"}
              />
              <span className={styles.introspectFieldHint}>
                {t("knowledgeNetwork.copilotSslHint")}
              </span>
            </div>
            {(introspectForm.sslMode ?? "prefer") !== "disable" ? (
              <div className={styles.introspectRow}>
                <Input.TextArea
                  autoSize={{ minRows: 1, maxRows: 3 }}
                  onChange={(event) =>
                    setIntrospectForm((prev) => ({ ...prev, sslCa: event.target.value }))
                  }
                  placeholder={t("knowledgeNetwork.copilotSslCa")}
                  value={introspectForm.sslCa ?? ""}
                />
              </div>
            ) : null}
            <div className={styles.introspectAttachRow}>
              <Checkbox
                checked={introspectSsh.enabled}
                onChange={(event) =>
                  setIntrospectSsh((prev) => ({ ...prev, enabled: event.target.checked }))
                }
              >
                {t("knowledgeNetwork.copilotSshEnable")}
              </Checkbox>
            </div>
            {introspectSsh.enabled ? (
              <>
                <div className={styles.introspectRow}>
                  <Input
                    onChange={(event) =>
                      setIntrospectSsh((prev) => ({ ...prev, host: event.target.value }))
                    }
                    placeholder={t("knowledgeNetwork.copilotSshHost")}
                    value={introspectSsh.host}
                  />
                  <Input
                    onChange={(event) =>
                      setIntrospectSsh((prev) => ({
                        ...prev,
                        port: Number(event.target.value) || 22,
                      }))
                    }
                    placeholder={t("knowledgeNetwork.copilotSshPort")}
                    value={introspectSsh.port ?? 22}
                  />
                </div>
                <div className={styles.introspectRow}>
                  <Input
                    onChange={(event) =>
                      setIntrospectSsh((prev) => ({ ...prev, user: event.target.value }))
                    }
                    placeholder={t("knowledgeNetwork.copilotSshUser")}
                    value={introspectSsh.user}
                  />
                  <Input.Password
                    onChange={(event) =>
                      setIntrospectSsh((prev) => ({
                        ...prev,
                        password: event.target.value,
                      }))
                    }
                    placeholder={t("knowledgeNetwork.copilotSshPassword")}
                    value={introspectSsh.password ?? ""}
                  />
                </div>
                <div className={styles.introspectRow}>
                  <Input.TextArea
                    autoSize={{ minRows: 2, maxRows: 4 }}
                    onChange={(event) =>
                      setIntrospectSsh((prev) => ({
                        ...prev,
                        privateKey: event.target.value,
                      }))
                    }
                    placeholder={t("knowledgeNetwork.copilotSshPrivateKey")}
                    value={introspectSsh.privateKey ?? ""}
                  />
                </div>
                <div className={styles.introspectAttachRow}>
                  <span className={styles.introspectFieldHint}>
                    {t("knowledgeNetwork.copilotSshHint")}
                  </span>
                </div>
              </>
            ) : null}
            <div className={styles.introspectAttachRow}>
              <AppButton onClick={saveCurrentConnection}>
                {t("knowledgeNetwork.copilotConnectionSave")}
              </AppButton>
              <span className={styles.introspectFieldHint}>
                {t("knowledgeNetwork.copilotConnectionSaveHint")}
              </span>
            </div>
            {introspectMessage ? (
              <div className={styles.introspectOk}>{introspectMessage}</div>
            ) : null}
            {introspectError ? (
              <div className={styles.introspectError}>{introspectError}</div>
            ) : null}
            <div className={styles.introspectAttachRow}>
              <Checkbox
                checked={autoAttach}
                onChange={(event) => setAutoAttach(event.target.checked)}
              >
                {t("knowledgeNetwork.copilotAutoAttach")}
              </Checkbox>
            </div>
            {autoAttach ? (
              <div className={styles.introspectAttachRow}>
                <Checkbox
                  checked={autoAlignViews}
                  onChange={(event) => setAutoAlignViews(event.target.checked)}
                >
                  {t("knowledgeNetwork.copilotAlignViews")}
                </Checkbox>
              </div>
            ) : null}
            <div className={styles.introspectActions}>
              <AppButton onClick={() => setIntrospectOpen(false)}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton loading={introspectTesting} onClick={() => void handleIntrospectTest()}>
                {t("knowledgeNetwork.copilotIntrospectTest")}
              </AppButton>
              <AppButton
                loading={introspectBusy}
                onClick={() => void handleIntrospectRun()}
                type="primary"
              >
                {t("knowledgeNetwork.copilotIntrospectRun")}
              </AppButton>
            </div>
          </div>
        </Modal>

        <Modal
          destroyOnHidden
          footer={null}
          onCancel={() => setTablePickerOpen(false)}
          open={tablePickerOpen}
          style={{ top: 80 }}
          title={t("knowledgeNetwork.copilotTablePickerTitle")}
          width={640}
        >
          <div className={styles.introspectBody}>
            <div className={styles.introspectHint}>
              {t("knowledgeNetwork.copilotTablePickerHint", {
                count: tableOptions.length,
                selected: tableSelected.length,
              })}
            </div>
            <div className={styles.tablePickerToolbar}>
              <Input
                allowClear
                onChange={(event) => setTableQuery(event.target.value)}
                placeholder={t("knowledgeNetwork.copilotTableSearch")}
                value={tableQuery}
              />
              <AppButton
                onClick={() =>
                  setTableSelected(
                    tableOptions
                      .filter((table) =>
                        table.name.toLowerCase().includes(tableQuery.trim().toLowerCase()),
                      )
                      .map((table) => table.name),
                  )
                }
              >
                {t("knowledgeNetwork.copilotTableSelectAll")}
              </AppButton>
              <AppButton onClick={() => setTableSelected([])}>
                {t("knowledgeNetwork.copilotTableClear")}
              </AppButton>
            </div>
            <div className={styles.tablePickerList}>
              {filteredTableOptions.length === 0 ? (
                <div className={styles.introspectHint}>
                  {t("knowledgeNetwork.copilotTableEmpty")}
                </div>
              ) : (
                filteredTableOptions.map((table) => (
                  <Checkbox
                    checked={tableSelected.includes(table.name)}
                    className={styles.tablePickerItem}
                    key={table.name}
                    onChange={(event) =>
                      setTableSelected((current) =>
                        event.target.checked
                          ? Array.from(new Set([...current, table.name]))
                          : current.filter((name) => name !== table.name),
                      )
                    }
                  >
                    <span className={styles.tablePickerName}>{table.name}</span>
                    {table.comment ? (
                      <span className={styles.tablePickerComment}>{table.comment}</span>
                    ) : null}
                    <span className={styles.tablePickerMeta}>
                      {t("knowledgeNetwork.copilotTableColumns", { count: table.columns })}
                    </span>
                  </Checkbox>
                ))
              )}
            </div>
            {tablePickerError ? (
              <div className={styles.introspectError}>{tablePickerError}</div>
            ) : null}
            <div className={styles.introspectActions}>
              <AppButton onClick={() => setTablePickerOpen(false)}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton type="primary" onClick={confirmTablePicker}>
                {t("knowledgeNetwork.copilotTableConfirm")}
              </AppButton>
            </div>
          </div>
        </Modal>

        <Modal
          destroyOnHidden
          footer={null}
          onCancel={() => setIngestionOpen(false)}
          open={ingestionOpen}
          style={{ top: 120 }}
          styles={{
            body: {
              maxHeight: "calc(100vh - 220px)",
              overflow: "auto",
            },
          }}
          title={t("knowledgeNetwork.copilotIngestionTitle")}
          width={760}
        >
          <div className={styles.introspectBody}>
            <div className={styles.introspectHint}>
              {t("knowledgeNetwork.copilotIngestionHint")}
            </div>
            {ingestionSpace ? (
              <div className={styles.introspectHint}>
                {t("knowledgeNetwork.copilotIngestionSpace", { name: ingestionSpace })}
              </div>
            ) : null}
            <div className={styles.introspectRow}>
              <Select
                allowClear
                aria-label={t("knowledgeNetwork.copilotIngestionSelect")}
                loading={ingestionLoading}
                mode="multiple"
                onChange={handleIngestionDatasetsChange}
                optionFilterProp="label"
                options={ingestionDatasets.map((item) => ({
                  label: `${item.name}（${item.recordCount} 条记录）`,
                  value: item.id,
                }))}
                placeholder={t("knowledgeNetwork.copilotIngestionSelect")}
                style={{ width: "100%" }}
                value={orderIngestionDatasetIds(ingestionDatasets, ingestionDatasetIds)}
              />
            </div>
            <div className={styles.introspectRow}>
              <Select
                allowClear
                aria-label={t("knowledgeNetwork.copilotReportGraphSelect")}
                loading={ingestionLoading}
                mode="multiple"
                onChange={handleReportGraphSourcesChange}
                optionFilterProp="label"
                options={reportGraphSources.map((item) => ({
                  label: t("knowledgeNetwork.copilotReportGraphOption", {
                    name: item.name,
                    count: item.report_count,
                  }),
                  value: item.id,
                }))}
                placeholder={t("knowledgeNetwork.copilotReportGraphSelect")}
                style={{ width: "100%" }}
                value={orderReportGraphSourceIds(reportGraphSources, reportGraphSourceIds)}
              />
            </div>
            {reportGraphSourceIds.length > 0 ? (
              <div className={styles.introspectHint}>
                {t("knowledgeNetwork.copilotReportGraphSummary", {
                  graphs: reportGraphSourceIds.length,
                  types: selectedReportGraphRecordTypeCount,
                })}
              </div>
            ) : null}
            {ingestionDatasetIds.length > 0 ? (
              <div className={styles.introspectHint}>
                {t("knowledgeNetwork.copilotIngestionSummary", {
                  datasets: ingestionDatasetIds.length,
                  tables: selectedIngestionTableCount,
                })}
              </div>
            ) : null}
            {ingestionDatasets
              .filter(
                (dataset) =>
                  ingestionDatasetIds.includes(dataset.id) && (dataset.tables?.length ?? 0) > 1,
              )
              .map((dataset) => (
                <div
                  key={dataset.id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    marginBottom: 12,
                  }}
                >
                  <div
                    style={{
                      alignItems: "center",
                      display: "flex",
                      gap: 8,
                      justifyContent: "space-between",
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{dataset.name}</span>
                    <span style={{ alignItems: "center", display: "inline-flex", gap: 4 }}>
                      <span className={styles.introspectHint}>
                        {t("knowledgeNetwork.copilotIngestionTablesSelected", {
                          selected: ingestionTableIds[dataset.id]?.length ?? 0,
                          total: dataset.tables?.length ?? 0,
                        })}
                      </span>
                      <AppButton
                        onClick={() =>
                          setIngestionTableIds((current) => ({
                            ...current,
                            [dataset.id]: (dataset.tables ?? []).map((table) => table.id),
                          }))
                        }
                        size="small"
                        type="text"
                      >
                        {t("knowledgeNetwork.copilotIngestionSelectAll")}
                      </AppButton>
                      <AppButton
                        onClick={() =>
                          setIngestionTableIds((current) => ({
                            ...current,
                            [dataset.id]: [],
                          }))
                        }
                        size="small"
                        type="text"
                      >
                        {t("knowledgeNetwork.copilotIngestionClearAll")}
                      </AppButton>
                    </span>
                  </div>
                  <Select
                    allowClear
                    aria-label={`${dataset.name} · ${t("knowledgeNetwork.dataImportTable")}（${t(
                      "knowledgeNetwork.copilotIngestionTableMultiHint",
                    )}）`}
                    mode="multiple"
                    onChange={(values: string[]) =>
                      setIngestionTableIds((current) => ({
                        ...current,
                        [dataset.id]: values,
                      }))
                    }
                    options={(dataset.tables ?? []).map((table) => ({
                      label: `${table.name}（${table.recordCount} 条记录）`,
                      value: table.id,
                    }))}
                    placeholder={`${dataset.name} · 请选择${t("knowledgeNetwork.dataImportTable")}（${t(
                      "knowledgeNetwork.copilotIngestionTableMultiHint",
                    )}）`}
                    style={{ width: "100%" }}
                    value={ingestionTableIds[dataset.id] ?? []}
                  />
                </div>
              ))}
            {reportGraphSources
              .filter((source) => reportGraphSourceIds.includes(source.id))
              .map((source) => (
                <div
                  key={source.id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    marginBottom: 12,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{source.name}</span>
                  <Checkbox.Group
                    options={REPORT_GRAPH_RECORD_TYPES.map((recordType) => ({
                      label: t(REPORT_GRAPH_RECORD_TYPE_LABEL_KEYS[recordType]),
                      value: recordType,
                    }))}
                    onChange={(values) =>
                      setReportGraphRecordTypes((current) => ({
                        ...current,
                        [source.id]: REPORT_GRAPH_RECORD_TYPES.filter((type) =>
                          values.includes(type),
                        ),
                      }))
                    }
                    value={reportGraphRecordTypes[source.id] ?? []}
                  />
                </div>
              ))}
            {!ingestionLoading &&
            ingestionDatasets.length === 0 &&
            reportGraphSources.length === 0 ? (
              <div className={styles.introspectHint}>
                {t("knowledgeNetwork.copilotIngestionEmpty")}
              </div>
            ) : null}
            {ingestionError ? <div className={styles.introspectError}>{ingestionError}</div> : null}
            <div className={styles.introspectActions}>
              <AppButton onClick={() => setIngestionOpen(false)}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton
                disabled={
                  (ingestionDatasetIds.length === 0 && reportGraphSourceIds.length === 0) ||
                  ingestionDatasets.some(
                    (dataset) =>
                      ingestionDatasetIds.includes(dataset.id) &&
                      (dataset.tables?.length ?? 0) > 1 &&
                      (ingestionTableIds[dataset.id]?.length ?? 0) === 0,
                  ) ||
                  reportGraphSourceIds.some(
                    (sourceId) => (reportGraphRecordTypes[sourceId]?.length ?? 0) === 0,
                  )
                }
                loading={ingestionBusy}
                onClick={() => void handleIngestionGenerate()}
                type="primary"
              >
                {t("knowledgeNetwork.copilotIngestionRun")}
              </AppButton>
            </div>
          </div>
        </Modal>

        <Modal
          destroyOnHidden
          footer={null}
          onCancel={() => setTimelineImportOpen(false)}
          open={timelineImportOpen}
          style={{ top: 100 }}
          title={t("knowledgeNetwork.copilotTimelineDatasetTitle")}
          width={620}
        >
          <div className={styles.introspectBody}>
            <div className={styles.introspectHint}>
              {t("knowledgeNetwork.copilotTimelineDatasetHint")}
            </div>
            {ingestionSpace ? (
              <div className={styles.introspectHint}>
                {t("knowledgeNetwork.copilotIngestionSpace", { name: ingestionSpace })}
              </div>
            ) : null}
            <div className={styles.introspectRow}>
              <Select
                loading={timelineImportLoading}
                onChange={(value: string) => {
                  setTimelineImportDatasetId(value);
                  const next = ingestionDatasets.find((item) => item.id === value);
                  setTimelineImportTableId(
                    next?.defaultTableId ||
                      (next?.tables?.length === 1 ? next.tables[0]?.id : "") ||
                      "",
                  );
                  setTimelineValidation(null);
                  setTimelineImportResult(null);
                  setTimelineImportError(null);
                }}
                options={ingestionDatasets.map((item) => ({
                  label: `${item.name}（${item.recordCount} 条记录）`,
                  value: item.id,
                }))}
                placeholder={t("knowledgeNetwork.copilotTimelineDatasetSelect")}
                style={{ width: "100%" }}
                value={timelineImportDatasetId || undefined}
              />
            </div>
            {(() => {
              const selected = ingestionDatasets.find(
                (item) => item.id === timelineImportDatasetId,
              );
              if ((selected?.tables?.length ?? 0) <= 1) return null;
              return (
                <div className={styles.introspectRow}>
                  <Select
                    onChange={(value: string) => {
                      setTimelineImportTableId(value);
                      setTimelineValidation(null);
                      setTimelineImportResult(null);
                    }}
                    options={(selected?.tables ?? []).map((table) => ({
                      label: `${table.name}（${table.recordCount} 条记录）`,
                      value: table.id,
                    }))}
                    placeholder={t("knowledgeNetwork.dataImportTable")}
                    style={{ width: "100%" }}
                    value={timelineImportTableId || undefined}
                  />
                </div>
              );
            })()}
            {!timelineImportLoading && ingestionDatasets.length === 0 ? (
              <div className={styles.introspectHint}>
                {t("knowledgeNetwork.copilotTimelineDatasetEmpty")}
              </div>
            ) : null}
            {timelineValidation ? (
              <div className={styles.indexBox}>
                <div className={styles.indexTitle}>
                  {t("knowledgeNetwork.copilotTimelineDatasetSummary", {
                    events: timelineValidation.summary.eventCount,
                    frames: timelineValidation.summary.frameCount,
                    locations: timelineValidation.summary.locationCount,
                    ports: timelineValidation.summary.portCount,
                    ships: timelineValidation.summary.shipCount,
                  })}
                </div>
                {timelineValidation.errors.length > 0 ? (
                  <div className={styles.introspectError}>
                    {timelineValidation.errors
                      .slice(0, 5)
                      .map((item) => item.message)
                      .join("；")}
                  </div>
                ) : null}
                {timelineValidation.warnings.length > 0 ? (
                  <div className={styles.introspectHint}>
                    {t("knowledgeNetwork.copilotTimelineDatasetWarnings", {
                      count: timelineValidation.warnings.length,
                      detail: timelineValidation.warnings
                        .slice(0, 3)
                        .map((item) => item.message)
                        .join("; "),
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}
            {timelineImportResult ? (
              <div className={styles.importOk}>
                <span>
                  {t("knowledgeNetwork.copilotTimelineDatasetImportOk", {
                    tables: timelineImportResult.tables
                      .map((item) => `${item.objectTypeName} ${item.written}`)
                      .join(" · "),
                  })}
                </span>
              </div>
            ) : null}
            {timelineImportError ? (
              <div className={styles.introspectError}>{timelineImportError}</div>
            ) : null}
            <div className={styles.introspectActions}>
              <AppButton onClick={() => setTimelineImportOpen(false)}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton
                disabled={
                  !timelineImportDatasetId ||
                  ((ingestionDatasets.find((item) => item.id === timelineImportDatasetId)?.tables
                    ?.length ?? 0) > 1 &&
                    !timelineImportTableId)
                }
                loading={timelineImportBusy}
                onClick={() => void handleTimelineDatasetImport()}
                type="primary"
              >
                {t("knowledgeNetwork.copilotTimelineDatasetRun")}
              </AppButton>
            </div>
          </div>
        </Modal>

        <Modal
          destroyOnHidden
          footer={null}
          onCancel={closePropertyEditor}
          open={Boolean(propertyEditingObject)}
          style={{ top: 80 }}
          title={t("knowledgeNetwork.copilotPropertiesTitle", {
            name: propertyEditingObject?.name ?? "",
          })}
          width={660}
        >
          <div className={styles.propertyBody}>
            <div className={styles.introspectHint}>
              {t("knowledgeNetwork.copilotPropertiesHint")}
            </div>
            <div className={styles.propertyKeyRow}>
              <Select
                aria-label={t("knowledgeNetwork.copilotPrimaryKey")}
                onChange={(value: string) => setPropertyPrimaryKey(value)}
                options={[
                  { label: t("knowledgeNetwork.copilotUnsetKey"), value: "" },
                  ...propertyRows
                    .filter((row) => row.name.trim().length > 0)
                    .map((row) => ({ label: row.name, value: row.name })),
                ]}
                placeholder={t("knowledgeNetwork.copilotPrimaryKey")}
                size="small"
                value={propertyPrimaryKey}
              />
              <Select
                aria-label={t("knowledgeNetwork.copilotDisplayKey")}
                onChange={(value: string) => setPropertyDisplayKey(value)}
                options={[
                  { label: t("knowledgeNetwork.copilotUnsetKey"), value: "" },
                  ...propertyRows
                    .filter((row) => row.name.trim().length > 0)
                    .map((row) => ({ label: row.name, value: row.name })),
                ]}
                placeholder={t("knowledgeNetwork.copilotDisplayKey")}
                size="small"
                value={propertyDisplayKey}
              />
            </div>
            <div className={styles.propertyTable}>
              {propertyRows.length === 0 ? (
                <span className={styles.draftHint}>
                  {t("knowledgeNetwork.copilotNoProperties")}
                </span>
              ) : (
                propertyRows.map((row, index) => (
                  <div className={styles.propertyRow} key={`${index}-${row.name}`}>
                    <Input
                      onChange={(event) => updatePropertyRow(index, { name: event.target.value })}
                      placeholder={t("knowledgeNetwork.copilotPropertyName")}
                      size="small"
                      value={row.name}
                    />
                    <Input
                      onChange={(event) =>
                        updatePropertyRow(index, {
                          displayName: event.target.value || undefined,
                        })
                      }
                      placeholder={t("knowledgeNetwork.copilotPropertyDisplayName")}
                      size="small"
                      value={row.displayName ?? ""}
                    />
                    <Select
                      aria-label={t("knowledgeNetwork.copilotPropertyType")}
                      onChange={(value: CopilotIrProperty["type"]) =>
                        updatePropertyRow(index, { type: value })
                      }
                      options={propertyTypeOptions}
                      size="small"
                      value={row.type}
                    />
                    <AppButton
                      aria-label={`${t("knowledgeNetwork.copilotDelete")} ${row.name}`}
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => removePropertyRow(index)}
                      size="small"
                      type="text"
                    />
                  </div>
                ))
              )}
            </div>
            <div className={styles.propertyActions}>
              <AppButton icon={<PlusOutlined />} onClick={addPropertyRow} size="small" type="text">
                {t("knowledgeNetwork.copilotAddProperty")}
              </AppButton>
              <AppButton onClick={closePropertyEditor}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton onClick={savePropertyEditor} type="primary">
                {t("knowledgeNetwork.copilotSaveProperties")}
              </AppButton>
            </div>
          </div>
        </Modal>
        <Modal
          footer={null}
          onCancel={() => setSynonymsOpen(false)}
          open={synonymsOpen}
          title={t("knowledgeNetwork.copilotSynonymTitle")}
          width={680}
        >
          <div className={styles.synonymBody}>
            <p className={styles.synonymHint}>
              {t("knowledgeNetwork.copilotSynonymHint", { count: synonymGroups.length })}
            </p>
            {synonymError ? <div className={styles.importError}>{synonymError}</div> : null}
            {synonymGroups.length === 0 ? (
              <p className={styles.synonymHint}>{t("knowledgeNetwork.copilotSynonymEmpty")}</p>
            ) : (
              <div className={styles.synonymList}>
                {synonymGroups.map((group) => (
                  <div className={styles.synonymItem} key={group.id}>
                    <div className={styles.synonymHeader}>
                      <Checkbox
                        checked={Boolean(synonymSelected[group.id])}
                        onChange={(event) =>
                          setSynonymSelected((current) => ({
                            ...current,
                            [group.id]: event.target.checked,
                          }))
                        }
                      >
                        <span className={styles.synonymNames}>
                          {group.members.map((member) => member.name).join(" / ")}
                        </span>
                      </Checkbox>
                      <Tag
                        color={
                          group.confidence === "high"
                            ? "green"
                            : group.confidence === "medium"
                              ? "gold"
                              : "default"
                        }
                      >
                        {group.confidence === "high"
                          ? t("knowledgeNetwork.copilotSynonymHigh")
                          : group.confidence === "medium"
                            ? t("knowledgeNetwork.copilotSynonymMedium")
                            : t("knowledgeNetwork.copilotSynonymLow")}
                      </Tag>
                    </div>
                    <div className={styles.synonymKeepRow}>
                      <span>{t("knowledgeNetwork.copilotSynonymKeep")}</span>
                      <Select
                        onChange={(value) =>
                          setSynonymCanonical((current) => ({ ...current, [group.id]: value }))
                        }
                        options={group.members.map((member) => ({
                          label: member.name,
                          value: member.objectId,
                        }))}
                        size="small"
                        style={{ width: 160 }}
                        value={synonymCanonical[group.id] ?? group.canonicalId}
                      />
                      <span className={styles.synonymReason}>
                        {group.members
                          .filter(
                            (member) =>
                              member.objectId !== (synonymCanonical[group.id] ?? group.canonicalId),
                          )
                          .map((member) => `${member.name}：${member.reason}`)
                          .join("；")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className={styles.propertyActions}>
              <span className={styles.synonymSelectedCount}>
                {t("knowledgeNetwork.copilotSynonymSelected", {
                  count: pendingSynonymGroups.length,
                })}
              </span>
              <AppButton onClick={() => setSynonymsOpen(false)}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton
                disabled={pendingSynonymGroups.length === 0}
                loading={synonymBusy}
                onClick={() => {
                  void confirmSynonyms();
                }}
                type="primary"
              >
                {t("knowledgeNetwork.copilotSynonymConfirm")}
              </AppButton>
            </div>
          </div>
        </Modal>
        <Modal
          footer={null}
          onCancel={closeRelationEditor}
          open={Boolean(relationEditingId)}
          title={`${t("knowledgeNetwork.copilotRelationTitle")}：${editingRelation?.name ?? ""}`}
          width={560}
        >
          <div className={styles.relationBody}>
            <label className={styles.relationField}>
              <span>{t("knowledgeNetwork.copilotRelationName")}</span>
              <Input
                onChange={(event) =>
                  setRelationForm((current) => ({ ...current, name: event.target.value }))
                }
                value={relationForm.name}
              />
            </label>
            <div className={styles.relationRow}>
              <label className={styles.relationField}>
                <span>{t("knowledgeNetwork.copilotRelationSource")}</span>
                <Select
                  onChange={(value: string) =>
                    setRelationForm((current) => ({ ...current, source: value }))
                  }
                  options={objectOptions}
                  value={relationForm.source}
                />
              </label>
              <label className={styles.relationField}>
                <span>{t("knowledgeNetwork.copilotRelationTarget")}</span>
                <Select
                  onChange={(value: string) =>
                    setRelationForm((current) => ({ ...current, target: value }))
                  }
                  options={objectOptions}
                  value={relationForm.target}
                />
              </label>
            </div>
            <label className={styles.relationField}>
              <span>{t("knowledgeNetwork.copilotRelationCardinality")}</span>
              <Select
                onChange={(value: string) =>
                  setRelationForm((current) => ({ ...current, cardinality: value }))
                }
                options={[
                  { label: t("knowledgeNetwork.copilotRelationCardinalityUnset"), value: "" },
                  { label: "1:1", value: "1:1" },
                  { label: "1:N", value: "1:N" },
                  { label: "N:1", value: "N:1" },
                  { label: "N:N", value: "N:N" },
                ]}
                value={relationForm.cardinality}
              />
            </label>
            <label className={styles.relationField}>
              <span>{t("knowledgeNetwork.copilotRelationDescription")}</span>
              <Input.TextArea
                autoSize={{ maxRows: 4, minRows: 2 }}
                onChange={(event) =>
                  setRelationForm((current) => ({ ...current, description: event.target.value }))
                }
                placeholder={t("knowledgeNetwork.copilotRelationDescription")}
                value={relationForm.description}
              />
            </label>
            {relationError ? <div className={styles.importError}>{relationError}</div> : null}
            <div className={styles.propertyActions}>
              <AppButton onClick={closeRelationEditor}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton onClick={saveRelationEditor} type="primary">
                {t("knowledgeNetwork.copilotSaveProperties")}
              </AppButton>
            </div>
          </div>
        </Modal>
        <Modal
          footer={null}
          onCancel={() => setMaterialOpen(false)}
          open={materialOpen}
          title={t("knowledgeNetwork.copilotAbsorbTitle")}
          width={640}
        >
          <div className={styles.relationBody}>
            <p className={styles.synonymHint}>{t("knowledgeNetwork.copilotAbsorbHint")}</p>
            <Input.TextArea
              autoSize={{ maxRows: 6, minRows: 3 }}
              onChange={(event) => setMaterialText(event.target.value)}
              placeholder={t("knowledgeNetwork.copilotAbsorbText")}
              value={materialText}
            />
            <div className={styles.materialFileRow}>
              <AppButton
                icon={<CloudUploadOutlined />}
                onClick={() => materialUploadRef.current?.click()}
                size="small"
              >
                {t("knowledgeNetwork.copilotAbsorbFile")}
              </AppButton>
              {materialFiles.map((file) => (
                <Tag
                  closable
                  key={file.name}
                  onClose={() =>
                    setMaterialFiles((current) => current.filter((item) => item.name !== file.name))
                  }
                >
                  {file.name}
                </Tag>
              ))}
              <input
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) pickMaterialFile(file);
                  event.target.value = "";
                }}
                ref={materialUploadRef}
                type="file"
              />
            </div>
            {materialError ? <div className={styles.importError}>{materialError}</div> : null}
            {materialSummary ? (
              <div className={styles.importOk}>
                <span>
                  {t("knowledgeNetwork.copilotAbsorbSummary", {
                    actions: materialSummary.addedActions,
                    conceptGroups: materialSummary.addedConceptGroups,
                    objects: materialSummary.addedObjects,
                    properties: materialSummary.addedProperties,
                    relations: materialSummary.addedRelations,
                    risks: materialSummary.addedRisks,
                  })}
                </span>
                <span className={styles.importOkAction}>
                  {t("knowledgeNetwork.copilotAbsorbKept")}
                </span>
              </div>
            ) : null}
            <div className={styles.propertyActions}>
              <AppButton onClick={() => setMaterialOpen(false)}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton
                disabled={materialText.trim() === "" && materialFiles.length === 0}
                loading={materialBusy}
                onClick={() => {
                  void handleAbsorbMaterial();
                }}
                type="primary"
              >
                {t("knowledgeNetwork.copilotAbsorbRun")}
              </AppButton>
            </div>
          </div>
        </Modal>
        <Modal
          footer={null}
          onCancel={() => setPartialImportOpen(false)}
          open={partialImportOpen}
          title={t("knowledgeNetwork.copilotImportPartialTitle")}
          width={520}
        >
          <div className={styles.relationBody}>
            <p className={styles.synonymHint}>
              {t("knowledgeNetwork.copilotImportPartialDescription", {
                selected: selectedObjects.length,
                total: draft?.objectTypes.length ?? 0,
              })}
            </p>
            <div className={styles.propertyActions}>
              <AppButton onClick={() => setPartialImportOpen(false)}>
                {t("knowledgeNetwork.copilotIntrospectCancel")}
              </AppButton>
              <AppButton
                onClick={() => {
                  setPartialImportOpen(false);
                  void runImport("overwrite");
                }}
                type="primary"
              >
                {t("knowledgeNetwork.copilotImportPartialConfirm", {
                  count: selectedObjects.length,
                })}
              </AppButton>
            </div>
          </div>
        </Modal>
      </div>
    </Drawer>
  );
});

OntologyCopilotDrawer.displayName = "OntologyCopilotDrawer";
