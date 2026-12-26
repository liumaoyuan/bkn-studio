/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  ApiOutlined,
  CheckOutlined,
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  PaperClipOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
  RobotOutlined,
  SendOutlined,
  SettingOutlined,
  UserOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Empty,
  Input,
  List,
  Modal,
  Popconfirm,
  Progress,
  Row,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
} from "antd";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import { writeTextToClipboard } from "@/framework/compat/clipboard";
import { useAppServices } from "@/framework/context/use-app-services";
import { formatDateTimeYmdHms } from "@/framework/i18n/format";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { MarkdownText } from "@/framework/ui/common/MarkdownText";
import { DATA_INGESTION_AGENT_ACCEPTED_FILE_TYPES } from "@/modules/data-ingestion/lib/report-input-types";
import {
  UniformZipError,
  expandUniformZip,
  isZipFile,
} from "@/modules/data-ingestion/lib/uniform-zip";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionAgentManifest,
  DataIngestionAgentMessage,
  DataIngestionAgentSession,
  DataIngestionAgentSessionDetail,
  DataIngestionAgentSkill,
  DataIngestionAgentStatus,
  DataIngestionAgentStreamEvent,
  DataIngestionBatchGroup,
  DataIngestionBatchItem,
  DataIngestionBatchPlan,
  DataIngestionDataset,
} from "@/modules/data-ingestion/types/data-ingestion";
import type {
  ReportRuleAssignment,
  ReportRuleCategory,
} from "@/modules/report-graph/lib/report-rule-categories";
import { CustomMcpToolManager, CustomSkillManager } from "./CapabilityManager";
import styles from "./IngestionAgentPanel.module.css";
import {
  persistSelectedSessionId,
  readSelectedSessionId,
  targetableAgentDatasets,
} from "./agentSelection";

const CLIENT_TABLE_PAGINATION = {
  pageSize: 10,
  showSizeChanger: false,
  hideOnSinglePage: true,
};

const { Paragraph, Text, Title } = Typography;

function stringField(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

type IngestionAgentPanelProps = {
  agentKey?: string;
  acceptedFileTypes?: string;
  canCreate?: boolean;
  canManage?: boolean;
  interactionDisabled?: boolean;
  messageContext?: string;
  ruleAssignments?: Partial<Record<ReportRuleCategory, ReportRuleAssignment>>;
  sessionScopeKey?: string;
  onDataChanged?: () => void | Promise<void>;
  showBatchPlans?: boolean;
  showCapabilityManagers?: boolean;
  batchPollIntervalMs?: number;
};

type PendingAttachmentInspection = {
  status: "checking" | "ready" | "failed";
  fileType?: string;
  pipeline?: string;
  previewType?: string;
  columns?: string[];
  sheetNames?: string[];
  error?: string;
};

type ReportTableType = "" | "shooting_bulletin" | "spreadsheet_table";
type PendingZipGroup = "document_group" | "tabular_group" | "media_group" | "mixed" | "unknown";
type PendingZipAnalysis = {
  group: PendingZipGroup;
  fileTypes: string[];
};

const IMAGE_ATTACHMENT_SUFFIXES = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
]);
const TABLE_ATTACHMENT_SUFFIXES = new Set([
  ".csv",
  ".xlsx",
  ".xlsm",
  ".xml",
  ".json",
  ".jsonl",
  ".ndjson",
  ".yaml",
  ".yml",
  ".tsv",
]);
const DOCUMENT_ATTACHMENT_SUFFIXES = new Set([".txt", ".md", ".docx", ".pdf"]);

function attachmentKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function attachmentSuffix(file: File) {
  const name = file.name.toLowerCase();
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index) : "";
}

function zipGroupFromMembers(members: File[]): PendingZipGroup {
  const groups = new Set<PendingZipGroup>();
  for (const member of members) {
    const suffix = attachmentSuffix(member);
    if (TABLE_ATTACHMENT_SUFFIXES.has(suffix)) {
      groups.add("tabular_group");
    } else if (IMAGE_ATTACHMENT_SUFFIXES.has(suffix)) {
      groups.add("media_group");
    } else if (DOCUMENT_ATTACHMENT_SUFFIXES.has(suffix)) {
      groups.add("document_group");
    }
  }
  return groups.size === 1 ? [...groups][0] : "mixed";
}

function isTableAttachment(
  file: File,
  inspection?: PendingAttachmentInspection,
  zipAnalysis?: PendingZipAnalysis,
) {
  return (
    TABLE_ATTACHMENT_SUFFIXES.has(attachmentSuffix(file)) ||
    inspection?.previewType === "table" ||
    zipAnalysis?.group === "tabular_group"
  );
}

function attachmentCategory(
  file: File,
  inspection: PendingAttachmentInspection | undefined,
  zipAnalysis: PendingZipAnalysis | undefined,
  tableType: ReportTableType,
): ReportRuleCategory | "" {
  const suffix = attachmentSuffix(file);
  if (suffix === ".zip") {
    if (zipAnalysis?.group === "tabular_group") {
      if (tableType === "spreadsheet_table") {
        return "spreadsheet_table";
      }
      if (tableType === "shooting_bulletin") {
        return "shooting_bulletin";
      }
      return "";
    }
    if (zipAnalysis?.group === "media_group") {
      return "annotated_image";
    }
    if (zipAnalysis?.group === "document_group") {
      return "document";
    }
    if (zipAnalysis?.group === "mixed") {
      return "";
    }
  }
  if (isTableAttachment(file, inspection, zipAnalysis)) {
    if (tableType === "spreadsheet_table") {
      return "spreadsheet_table";
    }
    return tableType === "shooting_bulletin" ? "shooting_bulletin" : "";
  }
  if (IMAGE_ATTACHMENT_SUFFIXES.has(suffix) || inspection?.fileType === "image") {
    return "annotated_image";
  }
  if (
    DOCUMENT_ATTACHMENT_SUFFIXES.has(suffix) ||
    inspection?.previewType === "document" ||
    ["txt", "pdf", "document"].includes(inspection?.fileType || "")
  ) {
    return "document";
  }
  return "";
}

function safeText(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "-";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function isConflictError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  return (error as { response?: { status?: unknown } }).response?.status === 409;
}

function eventText(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "";
  }
  return safeText(value);
}

function McpToolList({
  onDelete,
  tools,
}: {
  onDelete?: (tool: DataIngestionAgentManifest["tools"][number]) => void;
  tools: DataIngestionAgentManifest["tools"];
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<DataIngestionAgentManifest["tools"][number] | null>(
    null,
  );

  return (
    <>
      <div className={styles.toolGrid}>
        {tools.map((tool) => (
          <Card
            className={styles.toolCard}
            hoverable
            key={tool.qualifiedName || tool.name}
            onClick={() => setSelected(tool)}
            size="small"
          >
            <div className={styles.toolHeader}>
              <div>
                <div className={styles.toolName}>{tool.display_name || tool.name}</div>
              </div>
              <Space size={4}>
                {tool.built_in ? <Tag color="gold">{t("dataIngestion.agent.builtIn")}</Tag> : null}
                <Tag color={tool.read_only ? "blue" : "orange"}>
                  {t(
                    tool.read_only
                      ? "dataIngestion.agent.readOnly"
                      : "dataIngestion.agent.requiresApproval",
                  )}
                </Tag>
              </Space>
            </div>
            <Paragraph className={styles.toolDescription}>{tool.description}</Paragraph>
            <div className={styles.toolMeta}>
              <Text className={styles.technicalLabel} type="secondary">
                {t("dataIngestion.agent.technicalName")}
              </Text>
              <Text className={styles.toolCode} code>
                {tool.qualifiedName || tool.name}
              </Text>
            </div>
          </Card>
        ))}
      </div>
      <Modal
        footer={
          selected && !selected.built_in && onDelete ? (
            <Popconfirm
              onConfirm={() => {
                onDelete(selected);
                setSelected(null);
              }}
              title={t("dataIngestion.agent.deleteConfirm")}
            >
              <Button danger>{t("dataIngestion.actions.delete")}</Button>
            </Popconfirm>
          ) : null
        }
        onCancel={() => setSelected(null)}
        open={Boolean(selected)}
        title={selected?.display_name || selected?.name}
      >
        {selected ? (
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label={t("dataIngestion.agent.fieldDescription")}>
              {selected.description || "-"}
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.agent.technicalName")}>
              <Text code>{selected.qualifiedName || selected.name}</Text>
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.agent.arguments")}>
              {selected.arguments?.length ? (
                <Space direction="vertical" size={2}>
                  {selected.arguments.map((argument) => (
                    <Text key={argument.name}>
                      <Text code>{argument.name}</Text> · {argument.type}
                      {argument.required ? ` · ${t("dataIngestion.agent.required")}` : ""}
                    </Text>
                  ))}
                </Space>
              ) : (
                "-"
              )}
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.agent.returns")}>
              {selected.returns || "-"}
            </Descriptions.Item>
            <Descriptions.Item label={t("dataIngestion.agent.lockState")}>
              {selected.locked
                ? t("dataIngestion.agent.builtInLocked")
                : t("dataIngestion.agent.userEditable")}
            </Descriptions.Item>
            {selected.config ? (
              <Descriptions.Item label={t("dataIngestion.agent.configuration")}>
                <pre className={styles.codePanel}>{JSON.stringify(selected.config, null, 2)}</pre>
              </Descriptions.Item>
            ) : null}
          </Descriptions>
        ) : null}
      </Modal>
    </>
  );
}

export function IngestionAgentPanel({
  agentKey = "marine-data-ingestion-agent",
  acceptedFileTypes = DATA_INGESTION_AGENT_ACCEPTED_FILE_TYPES,
  canCreate = true,
  canManage = true,
  interactionDisabled = false,
  messageContext = "",
  ruleAssignments = {},
  sessionScopeKey = "",
  onDataChanged,
  showBatchPlans = true,
  showCapabilityManagers = true,
  batchPollIntervalMs = 1500,
}: IngestionAgentPanelProps = {}) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCapabilityTab = searchParams.get("tab") || "overview";
  const [manifest, setManifest] = useState<DataIngestionAgentManifest | null>(null);
  const [skill, setSkill] = useState<DataIngestionAgentSkill | null>(null);
  const [agentStatus, setAgentStatus] = useState<DataIngestionAgentStatus | null>(null);
  const [sessions, setSessions] = useState<DataIngestionAgentSession[]>([]);
  const [detail, setDetail] = useState<DataIngestionAgentSessionDetail | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | undefined>(() =>
    readSelectedSessionId(agentKey, sessionScopeKey),
  );
  const [input, setInput] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<File[]>([]);
  const [pendingAttachmentInspections, setPendingAttachmentInspections] = useState<
    Record<string, PendingAttachmentInspection>
  >({});
  const [pendingZipAnalysis, setPendingZipAnalysis] = useState<Record<string, PendingZipAnalysis>>(
    {},
  );
  const [reportTableTypes, setReportTableTypes] = useState<Record<string, ReportTableType>>({});
  const [datasets, setDatasets] = useState<DataIngestionDataset[]>([]);
  const [batchPlans, setBatchPlans] = useState<DataIngestionBatchPlan[]>([]);
  const [selectedBatchPlanId, setSelectedBatchPlanId] = useState<string>();
  const [batchTargetDrafts, setBatchTargetDrafts] = useState<Record<string, string>>({});
  const [batchActionId, setBatchActionId] = useState<string>();
  const [batchPollRecovering, setBatchPollRecovering] = useState(false);
  const [memoryKey, setMemoryKey] = useState("");
  const [memoryValue, setMemoryValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState<string>();
  const [loadingSessionId, setLoadingSessionId] = useState<string>();
  const [resolvingApprovalId, setResolvingApprovalId] = useState<string>();
  const [streamActivity, setStreamActivity] = useState("");
  const [streamReasoning, setStreamReasoning] = useState("");
  const selectedSessionIdRef = useRef<string | undefined>(selectedSessionId);
  const sessionRequestSeqRef = useRef(0);
  const sessionListRequestSeqRef = useRef(0);
  const chatPanelRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const streamAbortRef = useRef<AbortController | null>(null);
  const isMessageGraphAgent = agentKey === "marine-message-graph-agent";
  const inputPlaceholder = t(
    isMessageGraphAgent
      ? "dataIngestion.agent.messageGraphInputPlaceholder"
      : "dataIngestion.agent.inputPlaceholder",
  );

  const resetSessionScopedUi = useCallback(() => {
    setDetail(null);
    setBatchPlans([]);
    setSelectedBatchPlanId(undefined);
    setBatchTargetDrafts({});
    setBatchActionId(undefined);
    setBatchPollRecovering(false);
    setMemoryKey("");
    setMemoryValue("");
    setInput("");
    setPendingAttachments([]);
    setPendingAttachmentInspections({});
    setPendingZipAnalysis({});
    setReportTableTypes({});
    setSending(false);
    setResolvingApprovalId(undefined);
    setStreamActivity("");
    setStreamReasoning("");
  }, []);

  const loadSession = useCallback(
    async (sessionId: string) => {
      if (selectedSessionIdRef.current !== sessionId) {
        resetSessionScopedUi();
      }
      const requestSeq = ++sessionRequestSeqRef.current;
      selectedSessionIdRef.current = sessionId;
      setSelectedSessionId(sessionId);
      persistSelectedSessionId(agentKey, sessionId, sessionScopeKey);
      const [next, plans] = await Promise.all([
        dataIngestionService.getAgentSession(sessionId),
        showBatchPlans
          ? dataIngestionService.listAgentBatchPlans(sessionId).catch(() => [])
          : Promise.resolve([]),
      ]);
      if (requestSeq !== sessionRequestSeqRef.current) {
        return;
      }
      setDetail(next);
      setBatchPlans(plans);
      setSelectedBatchPlanId((current) =>
        current && plans.some((plan) => plan.id === current) ? current : plans[0]?.id,
      );
      setBatchTargetDrafts(
        Object.fromEntries(
          plans.flatMap((plan) =>
            plan.groups.map((group) => [
              group.id,
              group.target_dataset_name || group.target_dataset_id || "",
            ]),
          ),
        ),
      );
      setSessions((current) =>
        current.map((item) =>
          item.id === next.id
            ? {
                ...item,
                status: next.status,
                title: next.title,
                updated_at: next.updated_at,
              }
            : item,
        ),
      );
      return next;
    },
    [agentKey, resetSessionScopedUi, sessionScopeKey, showBatchPlans],
  );

  const load = useCallback(async () => {
    const requestSeq = ++sessionListRequestSeqRef.current;
    setLoading(true);
    try {
      const [nextManifest, nextSkill, nextStatus, nextSessions, nextDatasets] = await Promise.all([
        dataIngestionService.getAgentManifest(agentKey),
        dataIngestionService.getAgentSkill(agentKey),
        dataIngestionService.getAgentStatus(),
        dataIngestionService.listAgentSessions(agentKey),
        showBatchPlans
          ? dataIngestionService.listDatasets("", { targetableOnly: true }).catch(() => [])
          : Promise.resolve([]),
      ]);
      if (requestSeq !== sessionListRequestSeqRef.current) {
        return;
      }
      setManifest(nextManifest);
      setSkill(nextSkill);
      setAgentStatus(nextStatus);
      setSessions(nextSessions);
      setDatasets(nextDatasets);
      const selected = selectedSessionIdRef.current;
      const target =
        nextSessions.find((session) => session.id === selected)?.id ?? nextSessions[0]?.id;
      if (target) {
        await loadSession(target);
      } else {
        selectedSessionIdRef.current = undefined;
        setSelectedSessionId(undefined);
        persistSelectedSessionId(agentKey, undefined, sessionScopeKey);
        setDetail(null);
      }
    } catch (error) {
      message.error(
        t("dataIngestion.errors.load", {
          message: extractRequestErrorMessage(error),
        }),
      );
    } finally {
      setLoading(false);
    }
  }, [agentKey, loadSession, message, sessionScopeKey, showBatchPlans, t]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionRequestSeqRef.current += 1;
      sessionListRequestSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    selectedSessionIdRef.current = selectedSessionId;
  }, [selectedSessionId]);

  useEffect(() => {
    const sessionId = detail?.id;
    const sessionStatus = detail?.status;
    if (
      !sessionId ||
      sessionStatus !== "running" ||
      sending ||
      Boolean(resolvingApprovalId) ||
      Boolean(loadingSessionId)
    ) {
      return;
    }
    let cancelled = false;
    let timer = 0;
    const poll = async () => {
      try {
        const next = await dataIngestionService.getAgentSession(sessionId);
        if (cancelled) {
          return;
        }
        setDetail((current) => (current?.id === next.id ? next : current));
        setSessions((current) =>
          current.map((item) =>
            item.id === next.id
              ? {
                  ...item,
                  status: next.status,
                  title: next.title,
                  updated_at: next.updated_at,
                }
              : item,
          ),
        );
      } catch {
        // Keep the current snapshot and retry while the session is active.
      } finally {
        if (!cancelled) {
          timer = window.setTimeout(() => void poll(), 2000);
        }
      }
    };
    timer = window.setTimeout(() => void poll(), 2000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [detail?.id, detail?.status, loadingSessionId, resolvingApprovalId, sending]);

  const mergeBatchPlan = useCallback((plan: DataIngestionBatchPlan, select = true) => {
    setBatchPlans((current) => [plan, ...current.filter((item) => item.id !== plan.id)]);
    if (select) {
      setSelectedBatchPlanId(plan.id);
    }
    setBatchTargetDrafts((current) => ({
      ...current,
      ...Object.fromEntries(
        plan.groups.map((group) => [
          group.id,
          group.target_dataset_name || group.target_dataset_id || current[group.id] || "",
        ]),
      ),
    }));
  }, []);

  const runningBatchPlanId = batchPlans.find(
    (plan) => plan.status === "running" && plan.session_id === detail?.id,
  )?.id;

  useEffect(() => {
    if (!showBatchPlans) {
      setBatchPollRecovering(false);
      return;
    }
    if (!runningBatchPlanId || !detail) {
      setBatchPollRecovering(false);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const plan = await dataIngestionService.getAgentBatchStatus(detail.id, runningBatchPlanId);
        if (!cancelled) {
          setBatchPollRecovering(false);
          mergeBatchPlan(plan, false);
        }
      } catch {
        if (!cancelled) {
          setBatchPollRecovering(true);
        }
      } finally {
        if (!cancelled) {
          timer = window.setTimeout(() => void poll(), Math.max(10, batchPollIntervalMs));
        }
      }
    };
    timer = window.setTimeout(() => void poll(), Math.max(10, batchPollIntervalMs));
    return () => {
      cancelled = true;
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [batchPollIntervalMs, detail, mergeBatchPlan, runningBatchPlanId, showBatchPlans]);

  useEffect(() => {
    const panel = chatPanelRef.current;
    if (!panel || !detail?.messages.length) {
      return;
    }
    window.requestAnimationFrame(() => {
      panel.scrollTop = panel.scrollHeight;
    });
  }, [detail?.id, detail?.messages.length, streamActivity, streamReasoning.length]);

  async function selectSession(sessionId: string) {
    if (loadingSessionId === sessionId) {
      return;
    }
    if (selectedSessionIdRef.current === sessionId && detail) {
      return;
    }
    setLoadingSessionId(sessionId);
    setInput("");
    setPendingAttachments([]);
    setPendingAttachmentInspections({});
    setPendingZipAnalysis({});
    setReportTableTypes({});
    try {
      await loadSession(sessionId);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setLoadingSessionId(undefined);
    }
  }

  async function refreshCurrentSession() {
    if (!detail || loadingSessionId) {
      return;
    }
    setLoadingSessionId(detail.id);
    try {
      await loadSession(detail.id);
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    } finally {
      setLoadingSessionId(undefined);
    }
  }

  async function createSession() {
    if (creatingSession || interactionDisabled) {
      return;
    }
    setCreatingSession(true);
    try {
      const session = await dataIngestionService.createAgentSession("", agentKey);
      sessionListRequestSeqRef.current += 1;
      sessionRequestSeqRef.current += 1;
      resetSessionScopedUi();
      setLoadingSessionId(undefined);
      selectedSessionIdRef.current = session.id;
      setSelectedSessionId(session.id);
      persistSelectedSessionId(agentKey, session.id, sessionScopeKey);
      setSessions((current) => [session, ...current.filter((item) => item.id !== session.id)]);
      setDetail({
        ...session,
        messages: [],
        approvals: [],
        memories: [],
      });
      message.success(t("dataIngestion.agent.sessionCreated"));
    } catch (error) {
      message.error(
        t("dataIngestion.errors.save", {
          message: extractRequestErrorMessage(error),
        }),
      );
    } finally {
      setCreatingSession(false);
    }
  }

  async function send() {
    const content = input.trim();
    const attachments = pendingAttachments;
    const tableAttachments = isMessageGraphAgent
      ? attachments.filter((attachment) =>
          isTableAttachment(
            attachment,
            pendingAttachmentInspections[attachmentKey(attachment)],
            pendingZipAnalysis[attachmentKey(attachment)],
          ),
        )
      : [];
    const mixedZipAttachment = attachments.find(
      (attachment) => pendingZipAnalysis[attachmentKey(attachment)]?.group === "mixed",
    );
    if (isMessageGraphAgent && mixedZipAttachment) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.mixedZipNotSupported"));
      return;
    }
    if (
      isMessageGraphAgent &&
      attachments.some(
        (attachment) =>
          pendingAttachmentInspections[attachmentKey(attachment)]?.status === "checking",
      )
    ) {
      message.warning(t("dataIngestion.import.waitForPreview"));
      return;
    }
    if (
      isMessageGraphAgent &&
      tableAttachments.some((attachment) => !reportTableTypes[attachmentKey(attachment)])
    ) {
      message.warning(t("dataIngestion.agent.tableTypeRequired"));
      return;
    }
    let mappingRuleMissing = false;
    const manifestLines = ["[本次附件处理清单]", "mode=agent"];
    if (isMessageGraphAgent && attachments.length) {
      manifestLines.push(`batch_id=agent-batch-${Date.now()}`);
      for (const attachment of attachments) {
        const key = attachmentKey(attachment);
        const inspection = pendingAttachmentInspections[key];
        const tableType = tableAttachments.includes(attachment) ? reportTableTypes[key] || "" : "";
        const category = attachmentCategory(
          attachment,
          inspection,
          pendingZipAnalysis[key],
          tableType,
        );
        const assignment = category ? ruleAssignments[category] : undefined;
        if (category === "spreadsheet_table" && !assignment?.profileId) {
          mappingRuleMissing = true;
        }
        manifestLines.push(
          [
            `- file_name=${attachment.name}`,
            `file_type=${inspection?.fileType || attachmentSuffix(attachment).replace(/^\./, "")}`,
            `category=${category || "unknown"}`,
            `table_type=${tableType}`,
            `rule_profile_id=${assignment?.profileId || ""}`,
            `rule_source=${assignment ? "user" : "default"}`,
          ].join("; "),
        );
      }
    }
    if (isMessageGraphAgent && mappingRuleMissing) {
      message.warning(t("dataIngestion.agent.mappingRuleRequired"));
      return;
    }
    const contextApplies = Boolean(
      messageContext.trim() &&
      (attachments.length > 0 || /入库|抽取|提交|导入|ingest|extract/i.test(content)),
    );
    const manifestContext =
      isMessageGraphAgent && attachments.length ? manifestLines.join("\n") : "";
    const contentWithContext = [
      contextApplies ? messageContext.trim() : "",
      manifestContext,
      content,
    ]
      .filter(Boolean)
      .join("\n\n");
    if (
      !detail ||
      detail.status === "running" ||
      pendingApprovals.length > 0 ||
      (!content && attachments.length === 0) ||
      !agentStatus?.configured ||
      interactionDisabled ||
      sending
    ) {
      return;
    }
    const sessionId = detail.id;
    const now = new Date().toISOString();
    const optimisticMessage: DataIngestionAgentMessage = {
      attachments: attachments.map((attachment, index) => ({
        file_path: "",
        file_type: "",
        filename: attachment.name,
        id: `pending-${Date.now()}-${index}`,
        media_type: attachment.type,
        recommended_pipeline: "",
        sha256: "",
        size: attachment.size,
      })),
      content: content || t("dataIngestion.agent.attachmentSent"),
      created_at: now,
      id: `pending-${Date.now()}`,
      name: "",
      role: "user",
      tool_call_id: "",
      tool_calls: [],
    };
    setSending(true);
    setStreamActivity(t("dataIngestion.agent.streamPreparing"));
    setStreamReasoning("");
    setInput("");
    setPendingAttachments([]);
    setPendingZipAnalysis({});
    setReportTableTypes({});
    setDetail((current) =>
      current?.id === sessionId
        ? {
            ...current,
            messages: [...current.messages, optimisticMessage],
            status: "running",
          }
        : current,
    );
    setSessions((current) =>
      current.map((item) =>
        item.id === sessionId ? { ...item, status: "running", updated_at: now } : item,
      ),
    );
    const controller = new AbortController();
    streamAbortRef.current?.abort();
    streamAbortRef.current = controller;
    try {
      const turnId = `stream-${Date.now()}`;
      const handleEvent = (event: DataIngestionAgentStreamEvent) => {
        if (!controller.signal.aborted && selectedSessionIdRef.current === sessionId) {
          handleAgentStreamEvent(event, turnId, sessionId);
        }
      };
      const result =
        attachments.length > 1
          ? await dataIngestionService.streamAgentMessageWithAttachments(
              sessionId,
              contentWithContext,
              attachments,
              handleEvent,
              controller.signal,
            )
          : attachments.length === 1
            ? await dataIngestionService.streamAgentMessageWithAttachment(
                sessionId,
                contentWithContext,
                attachments[0],
                handleEvent,
                controller.signal,
              )
            : await dataIngestionService.streamAgentMessage(
                sessionId,
                contentWithContext,
                handleEvent,
                controller.signal,
              );
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        selectedSessionIdRef.current !== sessionId
      ) {
        return;
      }
      if (result.session) {
        applySessionSnapshot(result.session);
      }
      if (result.error) {
        setStreamActivity("");
        message.error(result.error);
      } else {
        setPendingAttachmentInspections({});
      }
    } catch (error) {
      if (!mountedRef.current || selectedSessionIdRef.current !== sessionId) {
        return;
      }
      await loadSession(sessionId).catch(() => undefined);
      setInput((current) => current || content);
      setPendingAttachments((current) => (current.length ? current : attachments));
      setStreamActivity("");
      message.error(extractRequestErrorMessage(error));
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
      if (mountedRef.current && selectedSessionIdRef.current === sessionId) {
        await reconcileSession(sessionId);
        setStreamActivity("");
        setStreamReasoning("");
        setSending(false);
      }
    }
  }

  async function resolveApproval(approvalId: string, approve: boolean) {
    if (!detail || resolvingApprovalId || interactionDisabled) {
      return;
    }
    const sessionId = detail.id;
    const nextStatus = approve ? "approved" : "rejected";
    setResolvingApprovalId(approvalId);
    setStreamActivity(t("dataIngestion.agent.streamPreparing"));
    setStreamReasoning("");
    setDetail((current) =>
      current?.id === sessionId
        ? {
            ...current,
            approvals: current.approvals.map((approval) =>
              approval.id === approvalId
                ? {
                    ...approval,
                    resolved_at: new Date().toISOString(),
                    status: nextStatus,
                  }
                : approval,
            ),
            status: "running",
          }
        : current,
    );
    try {
      const turnId = `approval-${approvalId}-${Date.now()}`;
      const handleEvent = (event: DataIngestionAgentStreamEvent) => {
        if (selectedSessionIdRef.current === sessionId) {
          handleAgentStreamEvent(event, turnId, sessionId);
        }
      };
      const result = approve
        ? await dataIngestionService.streamApproveAgentTool(sessionId, approvalId, "", handleEvent)
        : await dataIngestionService.streamRejectAgentTool(sessionId, approvalId, "", handleEvent);
      if (selectedSessionIdRef.current !== sessionId) {
        return;
      }
      if (result.session) {
        applySessionSnapshot(result.session);
      }
      if (result.error) {
        setStreamActivity("");
        message.error(result.error);
      }
      message.success(t(approve ? "dataIngestion.agent.approved" : "dataIngestion.agent.rejected"));
    } catch (error) {
      if (selectedSessionIdRef.current === sessionId) {
        await loadSession(sessionId).catch(() => undefined);
        setStreamActivity("");
        message.error(extractRequestErrorMessage(error));
      }
    } finally {
      if (selectedSessionIdRef.current === sessionId) {
        await reconcileSession(sessionId);
      }
      if (approve) {
        try {
          await onDataChanged?.();
        } catch {
          // The parent owns its refresh error presentation.
        }
      }
      if (selectedSessionIdRef.current === sessionId) {
        setStreamActivity("");
        setStreamReasoning("");
        setResolvingApprovalId(undefined);
      }
    }
  }

  async function approveAllPending() {
    if (!detail || resolvingApprovalId || pendingApprovals.length === 0 || interactionDisabled) {
      return;
    }
    const sessionId = detail.id;
    const approvalIds = pendingApprovals.map((approval) => approval.id);
    setResolvingApprovalId("__all__");
    setStreamActivity(t("dataIngestion.agent.streamPreparing"));
    try {
      const result = await dataIngestionService.approveAgentToolsBatch(sessionId, approvalIds, "");
      if (selectedSessionIdRef.current !== sessionId) {
        return;
      }
      applySessionSnapshot(result.session);
      if (result.failed === 0) {
        message.success(
          t("dataIngestion.agent.approvedAll", {
            count: result.succeeded,
          }),
        );
      } else {
        message.warning(
          t("dataIngestion.agent.approvedAllPartial", {
            succeeded: result.succeeded,
            failed: result.failed,
          }),
        );
      }
    } catch (error) {
      if (selectedSessionIdRef.current === sessionId) {
        await loadSession(sessionId).catch(() => undefined);
        message.error(extractRequestErrorMessage(error));
      }
    } finally {
      if (selectedSessionIdRef.current === sessionId) {
        await reconcileSession(sessionId);
      }
      try {
        await onDataChanged?.();
      } catch {
        // The parent owns its refresh error presentation.
      }
      if (selectedSessionIdRef.current === sessionId) {
        setStreamActivity("");
        setStreamReasoning("");
        setResolvingApprovalId(undefined);
      }
    }
  }

  async function addMemory() {
    if (!detail || !memoryKey.trim() || !memoryValue.trim()) {
      return;
    }
    const sessionId = detail.id;
    try {
      await dataIngestionService.addAgentMemory(sessionId, memoryKey.trim(), memoryValue.trim());
      if (selectedSessionIdRef.current !== sessionId) {
        return;
      }
      setMemoryKey("");
      setMemoryValue("");
      await loadSession(sessionId);
    } catch (error) {
      if (selectedSessionIdRef.current === sessionId) {
        message.error(extractRequestErrorMessage(error));
      }
    }
  }

  async function deleteMemory(memoryId: string) {
    if (!detail) {
      return;
    }
    const sessionId = detail.id;
    try {
      await dataIngestionService.deleteAgentMemory(sessionId, memoryId);
      if (selectedSessionIdRef.current === sessionId) {
        await loadSession(sessionId);
      }
    } catch (error) {
      if (selectedSessionIdRef.current === sessionId) {
        message.error(extractRequestErrorMessage(error));
      }
    }
  }

  async function deleteSession(sessionId: string, force = false) {
    if (interactionDisabled) {
      return;
    }
    if (deletingSessionId) {
      return;
    }
    sessionListRequestSeqRef.current += 1;
    const previousSessions = sessions;
    const nextSessions = sessions.filter((session) => session.id !== sessionId);
    const deletedSelectedSession = selectedSessionIdRef.current === sessionId;
    const fallbackSessionId = deletedSelectedSession ? nextSessions[0]?.id : undefined;
    setDeletingSessionId(sessionId);
    setSessions(nextSessions);
    if (deletedSelectedSession) {
      selectedSessionIdRef.current = fallbackSessionId;
      setSelectedSessionId(fallbackSessionId);
      setDetail(null);
    }
    try {
      await dataIngestionService.deleteAgentSession(sessionId, force);
      message.success(t("dataIngestion.agent.sessionDeleted"));
      if (fallbackSessionId && selectedSessionIdRef.current === fallbackSessionId) {
        await loadSession(fallbackSessionId);
      }
    } catch (error) {
      setSessions(previousSessions);
      if (
        deletedSelectedSession &&
        (!fallbackSessionId || selectedSessionIdRef.current === fallbackSessionId)
      ) {
        selectedSessionIdRef.current = sessionId;
        setSelectedSessionId(sessionId);
        await loadSession(sessionId).catch(() => undefined);
      }
      if (isConflictError(error) && !force) {
        Modal.confirm({
          cancelText: t("dataIngestion.actions.cancel"),
          content: t("dataIngestion.agent.forceDeleteRunningContent"),
          okButtonProps: { danger: true },
          okText: t("dataIngestion.agent.forceDeleteRunningOk"),
          onOk: () => deleteSession(sessionId, true),
          title: t("dataIngestion.agent.forceDeleteRunningTitle"),
        });
      } else {
        message.error(extractRequestErrorMessage(error));
      }
    } finally {
      setDeletingSessionId(undefined);
    }
  }

  async function deleteCustomTool(tool: DataIngestionAgentManifest["tools"][number]) {
    try {
      await dataIngestionService.deleteCustomMcpTool(tool.id || tool.name);
      message.success(t("dataIngestion.agent.capabilityDeleted"));
      await load();
    } catch (error) {
      message.error(extractRequestErrorMessage(error));
    }
  }

  async function copyText(value: string) {
    try {
      await writeTextToClipboard(value);
      message.success(t("dataIngestion.agent.copied"));
    } catch {
      message.error(t("dataIngestion.agent.copy"));
    }
  }

  async function inspectPendingFile(file: File) {
    const key = attachmentKey(file);
    setPendingAttachmentInspections((current) => ({
      ...current,
      [key]: { status: "checking" },
    }));
    if (isZipFile(file)) {
      let zipAnalysis: PendingZipAnalysis;
      try {
        const members = await expandUniformZip(file);
        zipAnalysis = {
          group: zipGroupFromMembers(members),
          fileTypes: members.map(attachmentSuffix),
        };
      } catch (error) {
        zipAnalysis = {
          group:
            error instanceof UniformZipError && error.code === "mixed_types" ? "mixed" : "unknown",
          fileTypes: [],
        };
      }
      setPendingZipAnalysis((current) => ({
        ...current,
        [key]: zipAnalysis,
      }));
    }
    try {
      const inspection = await dataIngestionService.inspectUpload(file);
      setPendingAttachmentInspections((current) => ({
        ...current,
        [key]: {
          status: "ready",
          fileType: inspection.file_type,
          pipeline: inspection.recommended_pipeline,
          previewType: inspection.preview_type,
          columns: inspection.columns,
          sheetNames: inspection.sheets.map((sheet) => sheet.name),
        },
      }));
    } catch (error) {
      setPendingAttachmentInspections((current) => ({
        ...current,
        [key]: {
          status: "failed",
          error: extractRequestErrorMessage(error),
        },
      }));
    }
  }

  async function saveBatchTargets(plan: DataIngestionBatchPlan, sessionId: string) {
    if (!detail || plan.status !== "draft") {
      return plan;
    }
    const groups = plan.groups
      .map((group) => {
        const value = (batchTargetDrafts[group.id] || "").trim();
        const existing = targetableDatasets.find(
          (dataset) =>
            dataset.id === value ||
            dataset.name.trim().toLocaleLowerCase() === value.toLocaleLowerCase(),
        );
        if (!value) {
          return null;
        }
        if (existing) {
          return {
            group_id: group.id,
            dataset_ref: existing.id,
            target_dataset_id: existing.id,
            target_dataset_name: existing.name,
            dataset_action:
              group.dataset_action === "derive_excel_sheet_datasets"
                ? "derive_excel_sheet_datasets"
                : "use_existing",
          };
        }
        if (
          group.dataset_action === "create_dataset" ||
          group.dataset_action === "derive_excel_sheet_datasets"
        ) {
          return {
            group_id: group.id,
            dataset_ref: value,
            target_dataset_name: value,
            dataset_action: group.dataset_action,
            dataset_create_spec: {
              ...group.dataset_create_spec,
              name: value,
            },
          };
        }
        return {
          group_id: group.id,
          dataset_ref: value,
          target_dataset_name: value,
          dataset_action: "create_dataset",
          dataset_create_spec: {
            name: value,
            data_type:
              group.data_type_group === "tabular_group"
                ? "tabular"
                : group.data_type_group === "document_group"
                  ? "document"
                  : "media",
            upsert_keys: [],
          },
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    if (!groups.length) {
      return plan;
    }
    for (const group of groups) {
      if (
        group.dataset_action !== "create_dataset" &&
        group.dataset_action !== "derive_excel_sheet_datasets"
      ) {
        continue;
      }
      const validation = await dataIngestionService.validateDatasetName(
        group.target_dataset_name || group.dataset_ref || "",
      );
      if (!validation.available) {
        throw new Error(
          t("dataIngestion.agent.datasetNameUnavailable", {
            name: validation.conflict_dataset_name || group.target_dataset_name,
          }),
        );
      }
    }
    const updated = await dataIngestionService.updateAgentBatchPlan(sessionId, plan.id, groups);
    applyBatchPlan(updated, sessionId);
    return updated;
  }

  async function confirmAndExecuteBatch(plan: DataIngestionBatchPlan) {
    if (!detail || batchActionId || !canCreate || interactionDisabled) {
      return;
    }
    const sessionId = detail.id;
    setBatchActionId(plan.id);
    try {
      const updated = await saveBatchTargets(plan, sessionId);
      const approved =
        updated.status === "draft"
          ? await dataIngestionService.approveAgentBatchPlan(sessionId, updated.id)
          : updated;
      applyBatchPlan(approved, sessionId);
      const prepared = await dataIngestionService.createAgentBatchDatasets(sessionId, approved.id);
      applyBatchPlan(prepared, sessionId);
      const running = await dataIngestionService.executeAgentBatch(sessionId, prepared.id);
      applyBatchPlan(running, sessionId);
      if (selectedSessionIdRef.current === sessionId) {
        message.success(t("dataIngestion.agent.batchStarted"));
      }
    } catch (error) {
      if (selectedSessionIdRef.current === sessionId) {
        await loadSession(sessionId).catch(() => undefined);
        message.error(extractRequestErrorMessage(error));
      }
    } finally {
      if (selectedSessionIdRef.current === sessionId) {
        setBatchActionId(undefined);
      }
    }
  }

  async function retryBatch(plan: DataIngestionBatchPlan) {
    if (!detail || batchActionId || !canManage || interactionDisabled) {
      return;
    }
    const sessionId = detail.id;
    setBatchActionId(plan.id);
    try {
      applyBatchPlan(await dataIngestionService.retryAgentBatch(sessionId, plan.id), sessionId);
    } catch (error) {
      if (selectedSessionIdRef.current === sessionId) {
        message.error(extractRequestErrorMessage(error));
      }
    } finally {
      if (selectedSessionIdRef.current === sessionId) {
        setBatchActionId(undefined);
      }
    }
  }

  async function retryBatchItem(plan: DataIngestionBatchPlan, item: DataIngestionBatchItem) {
    if (!detail || batchActionId || !canManage || interactionDisabled) {
      return;
    }
    const sessionId = detail.id;
    setBatchActionId(plan.id);
    try {
      applyBatchPlan(
        await dataIngestionService.retryAgentBatch(sessionId, plan.id, [item.id]),
        sessionId,
      );
    } catch (error) {
      if (selectedSessionIdRef.current === sessionId) {
        message.error(extractRequestErrorMessage(error));
      }
    } finally {
      if (selectedSessionIdRef.current === sessionId) {
        setBatchActionId(undefined);
      }
    }
  }

  async function cancelBatch(plan: DataIngestionBatchPlan) {
    if (!detail || batchActionId || !canManage || interactionDisabled) {
      return;
    }
    const sessionId = detail.id;
    setBatchActionId(plan.id);
    try {
      applyBatchPlan(await dataIngestionService.cancelAgentBatch(sessionId, plan.id), sessionId);
    } catch (error) {
      if (selectedSessionIdRef.current === sessionId) {
        message.error(extractRequestErrorMessage(error));
      }
    } finally {
      if (selectedSessionIdRef.current === sessionId) {
        setBatchActionId(undefined);
      }
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) {
      return;
    }
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      return;
    }
    event.preventDefault();
    void send();
  }

  function applySessionSnapshot(snapshot: DataIngestionAgentSessionDetail) {
    if (selectedSessionIdRef.current !== snapshot.id) {
      return;
    }
    setDetail(snapshot);
    setSessions((current) =>
      current.map((item) =>
        item.id === snapshot.id
          ? {
              ...item,
              status: snapshot.status,
              title: snapshot.title,
              updated_at: snapshot.updated_at,
            }
          : item,
      ),
    );
  }

  function applyBatchPlan(plan: DataIngestionBatchPlan, sessionId: string) {
    if (selectedSessionIdRef.current !== sessionId) {
      return;
    }
    mergeBatchPlan(plan);
  }

  function selectBatchPlan(planId: string) {
    const plan = batchPlans.find((item) => item.id === planId);
    if (!plan) {
      return;
    }
    setSelectedBatchPlanId(plan.id);
    setBatchTargetDrafts((current) => ({
      ...current,
      ...Object.fromEntries(
        plan.groups.map((group) => [
          group.id,
          group.target_dataset_name || group.target_dataset_id || current[group.id] || "",
        ]),
      ),
    }));
  }

  async function reconcileSession(sessionId: string) {
    try {
      applySessionSnapshot(await dataIngestionService.getAgentSession(sessionId));
    } catch {
      // The streamed snapshot remains usable when final reconciliation fails.
    }
  }

  function handleAgentStreamEvent(
    event: DataIngestionAgentStreamEvent,
    turnId: string,
    sessionId: string,
  ) {
    if (selectedSessionIdRef.current !== sessionId) {
      return;
    }
    if (event.type === "assistant_start") {
      const messageId = `${turnId}-${event.round}`;
      setDetail((current) => {
        if (
          current?.id !== sessionId ||
          current.messages.some((message) => message.id === messageId)
        ) {
          return current;
        }
        return {
          ...current,
          messages: [
            ...current.messages,
            {
              attachments: [],
              content: "",
              created_at: new Date().toISOString(),
              id: messageId,
              name: "",
              role: "assistant",
              tool_call_id: "",
              tool_calls: [],
            },
          ],
          status: "running",
        };
      });
      return;
    }
    if (event.type === "content_delta") {
      const messageId = `${turnId}-${event.round}`;
      setDetail((current) =>
        current?.id === sessionId
          ? {
              ...current,
              messages: current.messages.map((message) =>
                message.id === messageId
                  ? { ...message, content: `${message.content}${event.content}` }
                  : message,
              ),
            }
          : current,
      );
      return;
    }
    if (event.type === "reasoning_delta") {
      setStreamReasoning((current) => `${current}${event.content}`);
      return;
    }
    if (event.type === "assistant_message") {
      const messageId = `${turnId}-${event.round}`;
      setDetail((current) => {
        if (current?.id !== sessionId) {
          return current;
        }
        const replacement: DataIngestionAgentMessage = {
          attachments: [],
          content: event.message.content,
          created_at: new Date().toISOString(),
          id: event.message.id,
          name: "",
          role: "assistant",
          tool_call_id: "",
          tool_calls: event.message.tool_calls,
        };
        const exists = current.messages.some((message) => message.id === messageId);
        return {
          ...current,
          messages: exists
            ? current.messages.map((message) => (message.id === messageId ? replacement : message))
            : [...current.messages, replacement],
        };
      });
      return;
    }
    if (event.type === "tool_start") {
      setStreamActivity(
        t("dataIngestion.agent.streamToolRunning", {
          name: eventText(event.name),
        }),
      );
      return;
    }
    if (event.type === "tool_result") {
      const result = "result" in event ? event.result : undefined;
      if (
        result &&
        typeof result === "object" &&
        "id" in result &&
        "groups" in result &&
        "items" in result
      ) {
        applyBatchPlan(result as DataIngestionBatchPlan, sessionId);
      }
      setStreamActivity(
        t("dataIngestion.agent.streamToolFinished", {
          name: eventText(event.name),
        }),
      );
      return;
    }
    if (event.type === "approval_resolved") {
      const approvalId = String(event.approval_id || "");
      const status = eventText(event.status);
      setDetail((current) =>
        current?.id === sessionId
          ? {
              ...current,
              approvals: current.approvals.map((approval) =>
                approval.id === approvalId ? { ...approval, status } : approval,
              ),
            }
          : current,
      );
      return;
    }
    if (event.type === "approvals_created") {
      setStreamActivity(t("dataIngestion.agent.streamWaitingApproval"));
      return;
    }
    if (event.type === "status") {
      const status = eventText(event.status);
      setDetail((current) => (current?.id === sessionId ? { ...current, status } : current));
      return;
    }
    const snapshot = "session" in event ? event.session : null;
    if (
      snapshot &&
      typeof snapshot === "object" &&
      "messages" in snapshot &&
      "approvals" in snapshot
    ) {
      applySessionSnapshot(snapshot as DataIngestionAgentSessionDetail);
      if (event.type === "done" || event.type === "error") {
        setStreamActivity("");
        setStreamReasoning("");
      }
    }
  }

  const pendingApprovals =
    detail?.approvals.filter((approval) => approval.status === "pending") ?? [];
  const pendingTableAttachments = isMessageGraphAgent
    ? pendingAttachments.filter((attachment) =>
        isTableAttachment(
          attachment,
          pendingAttachmentInspections[attachmentKey(attachment)],
          pendingZipAnalysis[attachmentKey(attachment)],
        ),
      )
    : [];
  const hasMixedZipAttachment =
    isMessageGraphAgent &&
    pendingAttachments.some(
      (attachment) => pendingZipAnalysis[attachmentKey(attachment)]?.group === "mixed",
    );
  const visibleMessages =
    detail?.messages.filter(
      (entry) =>
        entry.role !== "assistant" ||
        Boolean(entry.content?.trim()) ||
        Boolean(entry.tool_calls?.length) ||
        Boolean(entry.attachments?.length),
    ) ?? [];
  const selectedBatchPlan =
    batchPlans.find((plan) => plan.id === selectedBatchPlanId) ??
    batchPlans.find((plan) => plan.status === "running") ??
    batchPlans[0];
  const targetableDatasets = targetableAgentDatasets(datasets);
  const datasetOptions = targetableDatasets.map((dataset) => ({
    label: dataset.name,
    value: dataset.id,
  }));
  const plannedDatasetCreations =
    selectedBatchPlan?.groups.filter(
      (group) =>
        group.dataset_action === "create_dataset" ||
        group.dataset_action === "derive_excel_sheet_datasets",
    ) ?? [];
  const dshSnippet = manifest
    ? [
        "- id: mcp-marine-ingestion",
        "  name: '@deepseek-ai/dsh-mcp-client'",
        "  config:",
        "    serverName: marine_ingestion",
        "    transport: streamable-http",
        `    url: '${safeText(manifest.mcp.endpoint)}'`,
        "    headers:",
        "      Authorization: 'Bearer <openbkn-access-token>'",
      ].join("\n")
    : "";

  return (
    <div className={styles.workspace} data-loading={loading || undefined}>
      <section className={styles.agentIntro}>
        <span className={styles.agentIntroIcon}>
          <RobotOutlined />
        </span>
        <div className={styles.agentIntroCopy}>
          <Space align="center" size={10} wrap>
            <Title level={4}>{manifest?.name || t("dataIngestion.agent.title")}</Title>
            <Tag color="blue">MCP</Tag>
          </Space>
          <Paragraph>{manifest?.description || t("dataIngestion.agent.description")}</Paragraph>
        </div>
      </section>

      <Row className={styles.layout} gutter={[16, 16]}>
        <Col lg={8} xs={24}>
          <Card
            className={styles.sideCard}
            extra={
              <Space size={8}>
                <Button
                  aria-label={t("dataIngestion.actions.refresh")}
                  icon={<ReloadOutlined />}
                  loading={loading}
                  onClick={() => void load()}
                  size="small"
                  type="text"
                />
                <Tag color={agentStatus?.configured ? "green" : "orange"}>
                  {t(
                    agentStatus?.configured
                      ? "dataIngestion.agent.configured"
                      : "dataIngestion.agent.notConfigured",
                  )}
                </Tag>
              </Space>
            }
            title={t("dataIngestion.agent.sessions")}
          >
            <div
              className={styles.modelStatus}
              data-configured={agentStatus?.configured || undefined}
            >
              <div className={styles.modelStatusMain}>
                <span className={styles.modelStatusIcon}>
                  <ApiOutlined />
                </span>
                <div className={styles.modelStatusCopy}>
                  <Text strong>
                    {agentStatus?.default_model_name ||
                      t("dataIngestion.agent.platformDefaultModel")}
                  </Text>
                  <Text type="secondary">
                    {agentStatus?.configured
                      ? t("dataIngestion.agent.modelManagedByPlatform")
                      : t("dataIngestion.agent.noDefaultModel")}
                  </Text>
                </div>
              </div>
              <Button
                icon={<SettingOutlined />}
                onClick={() => {
                  void navigate("/model-resources/models?tab=llm");
                }}
                type="link"
              >
                {t("dataIngestion.agent.modelManagement")}
                <RightOutlined />
              </Button>
              {agentStatus?.error ? (
                <Text className={styles.modelStatusError} type="danger">
                  {t("dataIngestion.agent.modelStatusError")}
                </Text>
              ) : null}
            </div>
            <Button
              block
              disabled={interactionDisabled}
              icon={<PlusOutlined />}
              loading={creatingSession}
              onClick={() => void createSession()}
              type="primary"
            >
              {t("dataIngestion.actions.newSession")}
            </Button>
            <List
              className={styles.sessionList}
              dataSource={sessions}
              locale={{ emptyText: t("dataIngestion.agent.noSessions") }}
              renderItem={(session) => {
                const selected = selectedSessionId === session.id;
                return (
                  <List.Item
                    actions={[
                      <Popconfirm
                        key="delete"
                        disabled={interactionDisabled}
                        onConfirm={() => void deleteSession(session.id)}
                        title={t("dataIngestion.agent.deleteConfirm")}
                      >
                        <Button
                          danger
                          disabled={interactionDisabled}
                          icon={<DeleteOutlined />}
                          loading={deletingSessionId === session.id}
                          onClick={(event) => event.stopPropagation()}
                          type="link"
                        >
                          {t("dataIngestion.actions.delete")}
                        </Button>
                      </Popconfirm>,
                    ]}
                    className={`${styles.sessionRow} ${selected ? styles.sessionSelected : ""}`}
                    data-loading={loadingSessionId === session.id || undefined}
                    onClick={() => void selectSession(session.id)}
                  >
                    <List.Item.Meta
                      description={
                        <Space>
                          <Tag>{t(`dataIngestion.status.${session.status}`)}</Tag>
                          {loadingSessionId === session.id ? (
                            <Text type="secondary">{t("dataIngestion.agent.loadingSession")}</Text>
                          ) : null}
                          <Text type="secondary">{formatDateTimeYmdHms(session.updated_at)}</Text>
                        </Space>
                      }
                      title={session.title}
                    />
                  </List.Item>
                );
              }}
            />
          </Card>
        </Col>

        <Col lg={16} xs={24}>
          <Card
            className={styles.chatCard}
            extra={
              <Space>
                {detail ? <Tag>{t(`dataIngestion.status.${detail.status}`)}</Tag> : null}
                <Button
                  aria-label={t("dataIngestion.actions.refresh")}
                  icon={<ReloadOutlined />}
                  disabled={!detail || Boolean(loadingSessionId)}
                  onClick={() => void refreshCurrentSession()}
                  size="small"
                  type="text"
                />
              </Space>
            }
            title={detail?.title || t("dataIngestion.agent.title")}
          >
            {!detail ? (
              <Empty description={t("dataIngestion.agent.noSessionSelected")} />
            ) : (
              <>
                {pendingApprovals.length > 0 ? (
                  <>
                    <section className={styles.approvalPanel} data-testid="agent-approval-panel">
                      <div className={styles.approvalPanelHeader}>
                        <div className={styles.approvalPanelTitle}>
                          <span className={styles.approvalPanelIcon}>
                            <WarningOutlined />
                          </span>
                          <div>
                            <Text strong>{t("dataIngestion.agent.approvals")}</Text>
                            <Text className={styles.approvalPanelDescription} type="secondary">
                              {t("dataIngestion.agent.approvalPanelDescription", {
                                count: pendingApprovals.length,
                              })}
                            </Text>
                          </div>
                        </div>
                        <Space wrap>
                          <Tag color="warning">
                            {t("dataIngestion.agent.pendingApprovalCount", {
                              count: pendingApprovals.length,
                            })}
                          </Tag>
                          {pendingApprovals.length > 1 ? (
                            <Button
                              disabled={interactionDisabled}
                              icon={<CheckOutlined />}
                              loading={resolvingApprovalId === "__all__"}
                              onClick={() => void approveAllPending()}
                              type="primary"
                            >
                              {t("dataIngestion.agent.approveAll", {
                                count: pendingApprovals.length,
                              })}
                            </Button>
                          ) : null}
                        </Space>
                      </div>
                      <div className={styles.approvalList}>
                        {pendingApprovals.map((approval) => (
                          <Card className={styles.approvalCard} key={approval.id} size="small">
                            <div className={styles.approvalHeading}>
                              <Text strong>{approval.tool_name}</Text>
                              <Tag color="orange">{t("dataIngestion.agent.requiresApproval")}</Tag>
                            </div>
                            <Text className={styles.approvalReason} type="secondary">
                              {approval.reason || t("dataIngestion.agent.writeApproval")}
                            </Text>
                            <details className={styles.approvalDetails}>
                              <summary>{t("dataIngestion.agent.showApprovalArguments")}</summary>
                              <pre>{JSON.stringify(approval.arguments, null, 2)}</pre>
                            </details>
                            <Space className={styles.approvalActions}>
                              <Button
                                disabled={Boolean(resolvingApprovalId) || interactionDisabled}
                                icon={<CheckOutlined />}
                                loading={resolvingApprovalId === approval.id}
                                onClick={() => void resolveApproval(approval.id, true)}
                                type="primary"
                              >
                                {t("dataIngestion.actions.approve")}
                              </Button>
                              <Button
                                danger
                                icon={<CloseOutlined />}
                                disabled={Boolean(resolvingApprovalId) || interactionDisabled}
                                onClick={() => void resolveApproval(approval.id, false)}
                              >
                                {t("dataIngestion.actions.reject")}
                              </Button>
                            </Space>
                          </Card>
                        ))}
                      </div>
                    </section>
                    <Divider />
                  </>
                ) : null}

                {showBatchPlans && selectedBatchPlan ? (
                  <Card
                    className={styles.batchCard}
                    extra={
                      <Space wrap>
                        {batchPlans.length > 1 ? (
                          <Select
                            aria-label={t("dataIngestion.agent.batchHistory")}
                            onChange={selectBatchPlan}
                            options={batchPlans.map((plan, index) => ({
                              label: t("dataIngestion.agent.batchHistoryOption", {
                                index: batchPlans.length - index,
                                name:
                                  plan.items
                                    .slice(0, 2)
                                    .map((item) => item.filename)
                                    .join("、") || plan.id,
                                status: t(`dataIngestion.agent.batchStatus.${plan.status}`, {
                                  defaultValue: plan.status,
                                }),
                                time: formatDateTimeYmdHms(plan.created_at),
                              }),
                              value: plan.id,
                            }))}
                            style={{ minWidth: 260 }}
                            value={selectedBatchPlan.id}
                          />
                        ) : null}
                        <Tag color={selectedBatchPlan.status === "running" ? "processing" : "blue"}>
                          {t(`dataIngestion.agent.batchStatus.${selectedBatchPlan.status}`, {
                            defaultValue: selectedBatchPlan.status,
                          })}
                        </Tag>
                        <Button
                          disabled={
                            Boolean(batchActionId) ||
                            !canCreate ||
                            interactionDisabled ||
                            ["running", "completed", "completed_with_errors", "cancelled"].includes(
                              selectedBatchPlan.status,
                            )
                          }
                          loading={batchActionId === selectedBatchPlan.id}
                          onClick={() => void confirmAndExecuteBatch(selectedBatchPlan)}
                          type="primary"
                        >
                          {t("dataIngestion.agent.confirmBatch")}
                        </Button>
                        <Button
                          disabled={
                            Boolean(batchActionId) ||
                            !canManage ||
                            interactionDisabled ||
                            selectedBatchPlan.status === "running" ||
                            selectedBatchPlan.summary.failed === 0
                          }
                          onClick={() => void retryBatch(selectedBatchPlan)}
                        >
                          {t("dataIngestion.agent.retryFailed")}
                        </Button>
                        <Popconfirm
                          disabled={
                            Boolean(batchActionId) ||
                            !canManage ||
                            interactionDisabled ||
                            ["completed", "completed_with_errors", "cancelled"].includes(
                              selectedBatchPlan.status,
                            )
                          }
                          onConfirm={() => void cancelBatch(selectedBatchPlan)}
                          title={t("dataIngestion.agent.cancelBatchConfirm")}
                        >
                          <Button
                            danger
                            disabled={
                              Boolean(batchActionId) ||
                              !canManage ||
                              interactionDisabled ||
                              ["completed", "completed_with_errors", "cancelled"].includes(
                                selectedBatchPlan.status,
                              )
                            }
                          >
                            {t("dataIngestion.agent.cancelBatch")}
                          </Button>
                        </Popconfirm>
                      </Space>
                    }
                    size="small"
                    title={t("dataIngestion.agent.batchPlan")}
                  >
                    <Space direction="vertical" size={10} style={{ width: "100%" }}>
                      <Progress
                        percent={selectedBatchPlan.summary.progress}
                        size="small"
                        status={selectedBatchPlan.summary.failed ? "exception" : undefined}
                      />
                      <Space size={[12, 6]} wrap>
                        <Text>
                          {t("dataIngestion.agent.batchTotals", {
                            total: selectedBatchPlan.summary.total,
                            completed: selectedBatchPlan.summary.completed,
                            cancelled: selectedBatchPlan.summary.cancelled,
                            failed: selectedBatchPlan.summary.failed,
                            duplicate: selectedBatchPlan.summary.duplicate,
                          })}
                        </Text>
                        <Text type="secondary">
                          {t("dataIngestion.agent.batchRuns", {
                            count: selectedBatchPlan.summary.run_count,
                          })}
                        </Text>
                        <Text type="secondary">
                          {t("dataIngestion.agent.batchEstimate", {
                            datasets: selectedBatchPlan.summary.planned_dataset_creations ?? 0,
                            runs: selectedBatchPlan.summary.planned_run_count ?? 0,
                            sheets: selectedBatchPlan.summary.excel_sheet_count ?? 0,
                          })}
                        </Text>
                        <Text type="secondary">
                          {t("dataIngestion.agent.batchRows", {
                            inserted: selectedBatchPlan.summary.inserted_count,
                            updated: selectedBatchPlan.summary.updated_count,
                            duplicate: selectedBatchPlan.summary.duplicate_count,
                          })}
                        </Text>
                      </Space>
                      {selectedBatchPlan.warnings.length ? (
                        <Alert
                          description={selectedBatchPlan.warnings.join("；")}
                          message={t("dataIngestion.agent.batchWarnings")}
                          showIcon
                          type="warning"
                        />
                      ) : null}
                      {batchPollRecovering ? (
                        <Alert
                          description={t("dataIngestion.agent.batchPollRecoveringHint")}
                          message={t("dataIngestion.agent.batchPollRecovering")}
                          showIcon
                          type="info"
                        />
                      ) : null}
                      {plannedDatasetCreations.length ? (
                        <Alert
                          description={
                            <Descriptions column={1} size="small">
                              {plannedDatasetCreations.map((group) => {
                                const confirmation = group.dataset_confirmation;
                                const allowMixedDataTypes =
                                  confirmation?.allow_mixed_data_types ??
                                  Boolean(group.dataset_create_spec.allow_mixed_data_types);
                                const physicalTable =
                                  confirmation?.physical_table ||
                                  safeText(group.dataset_create_spec.planned_physical_table);
                                return (
                                  <Descriptions.Item
                                    key={group.id}
                                    label={
                                      confirmation?.name ||
                                      (safeText(group.dataset_create_spec.name) === "-"
                                        ? group.target_dataset_name
                                        : safeText(group.dataset_create_spec.name))
                                    }
                                  >
                                    <Space size={[10, 4]} wrap>
                                      <Text>
                                        {t("dataIngestion.agent.dataSpace")}:{" "}
                                        {selectedBatchPlan.data_space_id}
                                      </Text>
                                      <Text>
                                        {t("dataIngestion.agent.dataType")}:{" "}
                                        {confirmation?.data_type ||
                                          safeText(group.dataset_create_spec.data_type)}
                                      </Text>
                                      <Text>
                                        {t("dataIngestion.agent.mixedDataTypes")}:{" "}
                                        {t(
                                          allowMixedDataTypes
                                            ? "dataIngestion.agent.allowed"
                                            : "dataIngestion.agent.notAllowed",
                                        )}
                                      </Text>
                                      <Text>
                                        {t("dataIngestion.agent.storageMode")}:{" "}
                                        {confirmation?.storage_mode ||
                                          safeText(group.dataset_create_spec.storage_mode)}
                                      </Text>
                                      <Text>
                                        {t("dataIngestion.agent.physicalTable")}:{" "}
                                        <Text code>{physicalTable}</Text>
                                      </Text>
                                    </Space>
                                  </Descriptions.Item>
                                );
                              })}
                            </Descriptions>
                          }
                          message={t("dataIngestion.agent.datasetCreationConfirm", {
                            count: plannedDatasetCreations.length,
                          })}
                          showIcon
                          type="info"
                        />
                      ) : null}
                      <Table<DataIngestionBatchGroup>
                        columns={[
                          {
                            dataIndex: "data_type_group",
                            title: t("dataIngestion.agent.dataTypeGroup"),
                          },
                          {
                            dataIndex: "attachment_ids",
                            render: (ids: string[]) => `${ids.length}`,
                            title: t("dataIngestion.agent.fileCount"),
                          },
                          {
                            render: (_, group) => (
                              <Space size={[4, 4]} wrap>
                                {selectedBatchPlan.items
                                  .filter((item) => item.group_id === group.id)
                                  .map((item) => (
                                    <Tag key={item.id}>{item.filename}</Tag>
                                  ))}
                              </Space>
                            ),
                            title: t("dataIngestion.agent.includedFiles"),
                          },
                          {
                            render: (_, group) => {
                              const sheets = Array.from(
                                new Set(
                                  selectedBatchPlan.items
                                    .filter((item) => item.group_id === group.id)
                                    .flatMap((item) => item.sheet_names),
                                ),
                              );
                              return sheets.join("、") || "-";
                            },
                            title: t("dataIngestion.agent.sheets"),
                          },
                          {
                            dataIndex: "template_code",
                            render: (value: string, group) => {
                              const structuredProfile =
                                group.table_intent &&
                                typeof group.table_intent.structured_profile === "object" &&
                                group.table_intent.structured_profile !== null
                                  ? (group.table_intent.structured_profile as Record<
                                      string,
                                      unknown
                                    >)
                                  : null;
                              return (
                                <Space size={[4, 4]} wrap>
                                  <Text code>{value}</Text>
                                  {structuredProfile?.profile_id ? (
                                    <Tag color="blue">
                                      {t("dataIngestion.structuredProfile.title")} · v
                                      {safeText(structuredProfile.profile_version)}
                                    </Tag>
                                  ) : null}
                                </Space>
                              );
                            },
                            title: t("dataIngestion.agent.pipeline"),
                          },
                          {
                            render: (_, group) => (
                              <AutoComplete
                                disabled={
                                  Boolean(batchActionId) || selectedBatchPlan.status !== "draft"
                                }
                                onChange={(value) =>
                                  setBatchTargetDrafts((current) => ({
                                    ...current,
                                    [group.id]:
                                      datasets.find((dataset) => dataset.id === value)?.name ??
                                      value,
                                  }))
                                }
                                options={datasetOptions}
                                placeholder={t("dataIngestion.agent.targetDataset")}
                                value={
                                  batchTargetDrafts[group.id] || group.target_dataset_name || ""
                                }
                              />
                            ),
                            title: t("dataIngestion.agent.targetDataset"),
                            width: 220,
                          },
                          {
                            dataIndex: "dataset_action",
                            render: (action: string) => (
                              <Tag color={action === "use_existing" ? "blue" : "orange"}>
                                {t(`dataIngestion.agent.datasetAction.${action}`, {
                                  defaultValue: action,
                                })}
                              </Tag>
                            ),
                            title: t("dataIngestion.agent.datasetActionLabel"),
                          },
                          {
                            dataIndex: "status",
                            title: t("dataIngestion.agent.status"),
                          },
                        ]}
                        dataSource={selectedBatchPlan.groups}
                        key={`batch-groups-${selectedBatchPlan.id}`}
                        pagination={CLIENT_TABLE_PAGINATION}
                        rowKey="id"
                        scroll={{ x: 760 }}
                        size="small"
                      />
                      <Table<DataIngestionBatchItem>
                        columns={[
                          {
                            dataIndex: "filename",
                            title: t("dataIngestion.agent.filename"),
                          },
                          {
                            dataIndex: "file_type",
                            title: t("dataIngestion.agent.fileType"),
                          },
                          {
                            dataIndex: "sheet_names",
                            render: (values: string[]) => values.join("、") || "-",
                            title: t("dataIngestion.agent.sheets"),
                          },
                          {
                            dataIndex: "target_dataset_name",
                            title: t("dataIngestion.agent.targetDataset"),
                          },
                          {
                            key: "tableIntent",
                            title: t("dataIngestion.detail.tableName"),
                            render: (_, item) => {
                              const intent = item.table_intent ?? {};
                              const tableName =
                                item.target_table_name || stringField(intent.display_name);
                              const action = stringField(intent.table_action);
                              const reason = stringField(intent.reason);
                              return tableName ? (
                                <Space direction="vertical" size={0}>
                                  <Text>{tableName}</Text>
                                  <Space size={4}>
                                    {action ? <Tag>{action}</Tag> : null}
                                    {reason ? <Text type="secondary">{reason}</Text> : null}
                                  </Space>
                                </Space>
                              ) : (
                                "-"
                              );
                            },
                          },
                          {
                            dataIndex: "status",
                            render: (status: string) => (
                              <Tag color={status === "failed" ? "red" : "default"}>
                                {t(`dataIngestion.agent.itemStatus.${status}`, {
                                  defaultValue: status,
                                })}
                              </Tag>
                            ),
                            title: t("dataIngestion.agent.status"),
                          },
                          {
                            dataIndex: "run_ids",
                            render: (values: string[]) =>
                              values.length ? (
                                <Space size={[4, 4]} wrap>
                                  {values.map((value) => (
                                    <Tag key={value}>{value}</Tag>
                                  ))}
                                </Space>
                              ) : (
                                "-"
                              ),
                            title: t("dataIngestion.agent.runIds"),
                          },
                          {
                            dataIndex: "runs",
                            render: (
                              runs: DataIngestionBatchItem["runs"],
                              item: DataIngestionBatchItem,
                            ) =>
                              runs.length ? (
                                <Space direction="vertical" size={2}>
                                  {runs.map((run) => (
                                    <Text key={run.id}>
                                      {run.table_name ? `${run.table_name} · ` : ""}
                                      <Tag
                                        color={
                                          run.status === "failed"
                                            ? "red"
                                            : run.status === "completed"
                                              ? "green"
                                              : "blue"
                                        }
                                      >
                                        {run.sheet_name || run.run_id}
                                      </Tag>
                                      {run.status}
                                      {run.error ? ` · ${run.error}` : ""}
                                      {run.table_id && item.target_dataset_id ? (
                                        <Button
                                          onClick={() => {
                                            const params = new URLSearchParams({
                                              type: "dataset",
                                              dataset: item.target_dataset_id || "",
                                              table: run.table_id || "",
                                            });
                                            void navigate(
                                              `/version-management?${params.toString()}`,
                                            );
                                          }}
                                          size="small"
                                          type="link"
                                        >
                                          {t("dataIngestion.versions.shortTitle")}
                                        </Button>
                                      ) : null}
                                    </Text>
                                  ))}
                                </Space>
                              ) : (
                                "-"
                              ),
                            title: t("dataIngestion.agent.sheetStatus"),
                          },
                          {
                            dataIndex: "error",
                            ellipsis: true,
                            title: t("dataIngestion.agent.error"),
                          },
                          {
                            render: (_, item) =>
                              item.status === "failed" ? (
                                <Button
                                  disabled={Boolean(batchActionId) || !canManage}
                                  onClick={() => void retryBatchItem(selectedBatchPlan, item)}
                                  size="small"
                                  type="link"
                                >
                                  {t("dataIngestion.agent.retryItem")}
                                </Button>
                              ) : (
                                "-"
                              ),
                            title: t("dataIngestion.agent.actions"),
                          },
                        ]}
                        dataSource={selectedBatchPlan.items}
                        key={`batch-items-${selectedBatchPlan.id}`}
                        pagination={CLIENT_TABLE_PAGINATION}
                        rowKey="id"
                        scroll={{ x: 860 }}
                        size="small"
                      />
                    </Space>
                  </Card>
                ) : null}

                {showBatchPlans && selectedBatchPlan ? <Divider /> : null}

                {interactionDisabled ? (
                  <Alert
                    message={t("dataIngestion.agent.storageConfirmationRequired")}
                    showIcon
                    type="warning"
                  />
                ) : null}

                <div aria-live="polite" className={styles.chatPanel} ref={chatPanelRef}>
                  {visibleMessages.length === 0 ? (
                    <Empty
                      description={inputPlaceholder}
                      image={<RobotOutlined style={{ fontSize: 42 }} />}
                    />
                  ) : (
                    visibleMessages.map((entry) => {
                      const isUser = entry.role === "user";
                      const isTool = entry.role === "tool";
                      return (
                        <article
                          className={styles.messageRow}
                          data-role={entry.role}
                          key={entry.id}
                        >
                          <span className={styles.messageAvatar}>
                            {isUser ? <UserOutlined /> : <RobotOutlined />}
                          </span>
                          <div className={styles.messageBubble}>
                            <div className={styles.messageMeta}>
                              <Tag color={isUser ? "blue" : undefined}>
                                {t(`dataIngestion.agent.roles.${entry.role}`, {
                                  defaultValue: entry.role,
                                })}
                              </Tag>
                              {entry.name ? <Text type="secondary">{entry.name}</Text> : null}
                            </div>
                            {entry.content || entry.tool_calls?.length ? (
                              isTool ? (
                                <pre className={styles.toolResult}>
                                  {entry.content || JSON.stringify(entry.tool_calls, null, 2)}
                                </pre>
                              ) : (
                                <MarkdownText
                                  className={styles.messageText}
                                  text={entry.content || JSON.stringify(entry.tool_calls, null, 2)}
                                />
                              )
                            ) : null}
                            {entry.attachments?.length ? (
                              <Space className={styles.messageAttachments} size={[6, 6]} wrap>
                                {entry.attachments.map((attachment) => (
                                  <Tag
                                    icon={<PaperClipOutlined />}
                                    key={attachment.id}
                                    title={attachment.file_path}
                                  >
                                    {attachment.filename}
                                  </Tag>
                                ))}
                              </Space>
                            ) : null}
                          </div>
                        </article>
                      );
                    })
                  )}
                  {streamActivity || streamReasoning ? (
                    <div className={styles.streamProgress}>
                      <div className={styles.streamStatus}>
                        <span className={styles.streamPulse} />
                        <Text>{streamActivity || t("dataIngestion.agent.streamPreparing")}</Text>
                      </div>
                      {streamReasoning ? (
                        <div className={styles.reasoningPanel}>
                          <Text className={styles.reasoningLabel} type="secondary">
                            {t("dataIngestion.agent.streamReasoning")}
                          </Text>
                          <MarkdownText className={styles.reasoningText} text={streamReasoning} />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className={styles.composer}>
                  <div className={styles.composerHeading}>
                    <Space>
                      <span className={styles.composerIcon}>
                        <RobotOutlined />
                      </span>
                      <div>
                        <Text strong>{t("dataIngestion.agent.composerTitle")}</Text>
                        <Text className={styles.composerSubtitle} type="secondary">
                          {t(
                            isMessageGraphAgent
                              ? "dataIngestion.agent.messageGraphComposerSubtitle"
                              : "dataIngestion.agent.composerSubtitle",
                          )}
                        </Text>
                      </div>
                    </Space>
                    <Tag color={agentStatus?.configured ? "blue" : "orange"}>
                      {agentStatus?.default_model_name ||
                        t("dataIngestion.agent.platformDefaultModel")}
                    </Tag>
                  </div>
                  <Input.TextArea
                    autoSize={{ minRows: 3, maxRows: 8 }}
                    className={styles.composerInput}
                    disabled={
                      !agentStatus?.configured ||
                      interactionDisabled ||
                      sending ||
                      detail.status === "running" ||
                      pendingApprovals.length > 0
                    }
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder={inputPlaceholder}
                    value={input}
                  />
                  <div className={styles.composerAttachments}>
                    <Upload
                      accept={acceptedFileTypes}
                      beforeUpload={(file) => {
                        setPendingAttachments((current) =>
                          current.some(
                            (item) =>
                              item.name === file.name &&
                              item.size === file.size &&
                              item.lastModified === file.lastModified,
                          ) || current.length >= 20
                            ? current
                            : [...current, file],
                        );
                        void inspectPendingFile(file);
                        return Upload.LIST_IGNORE;
                      }}
                      disabled={
                        !agentStatus?.configured ||
                        interactionDisabled ||
                        sending ||
                        detail.status === "running" ||
                        pendingApprovals.length > 0
                      }
                      maxCount={20}
                      multiple
                      showUploadList={false}
                    >
                      <Button icon={<PaperClipOutlined />} size="small">
                        {t("dataIngestion.agent.attachFile")}
                      </Button>
                    </Upload>
                    {pendingAttachments.length ? (
                      <Space size={[4, 4]} wrap>
                        {pendingAttachments.map((attachment, index) => {
                          const key = attachmentKey(attachment);
                          const inspection = pendingAttachmentInspections[key];
                          const zipAnalysis = pendingZipAnalysis[key];
                          const tableType = pendingTableAttachments.includes(attachment)
                            ? reportTableTypes[key] || ""
                            : "";
                          const category = attachmentCategory(
                            attachment,
                            inspection,
                            zipAnalysis,
                            tableType,
                          );
                          const assignment = category ? ruleAssignments[category] : undefined;
                          const displayPipeline = isMessageGraphAgent
                            ? "report_graph_standard"
                            : inspection?.pipeline || "";
                          const configuredRule = category
                            ? assignment?.name ||
                              (category === "spreadsheet_table"
                                ? t("reportGraph.rules.templateDefaultNoMappingOption")
                                : t("dataIngestion.agent.defaultRuleShort"))
                            : "";
                          const ruleLabel = configuredRule
                            ? t("dataIngestion.agent.ruleConfiguredLabel", {
                                rule: configuredRule,
                              })
                            : "";
                          return (
                            <Tag
                              closable
                              color={
                                inspection?.status === "failed"
                                  ? "red"
                                  : inspection?.status === "ready"
                                    ? "blue"
                                    : undefined
                              }
                              icon={<PaperClipOutlined />}
                              key={`${attachment.name}-${attachment.size}-${index}`}
                              onClose={() => {
                                setPendingAttachments((current) =>
                                  current.filter((_, itemIndex) => itemIndex !== index),
                                );
                                setPendingAttachmentInspections((current) => {
                                  const next = { ...current };
                                  delete next[key];
                                  return next;
                                });
                                setPendingZipAnalysis((current) => {
                                  const next = { ...current };
                                  delete next[key];
                                  return next;
                                });
                                setReportTableTypes((current) => {
                                  const next = { ...current };
                                  delete next[key];
                                  return next;
                                });
                              }}
                              title={
                                [
                                  ruleLabel,
                                  inspection?.error,
                                  inspection?.sheetNames?.length
                                    ? `${t("dataIngestion.agent.sheetCount", {
                                        count: inspection.sheetNames.length,
                                      })}`
                                    : "",
                                  inspection?.columns?.length
                                    ? `${t("dataIngestion.agent.headerColumns")}: ${inspection.columns
                                        .slice(0, 12)
                                        .join("、")}`
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" | ") || undefined
                              }
                            >
                              {attachment.name}
                              {" · "}
                              {t(
                                inspection?.status === "ready"
                                  ? "dataIngestion.agent.attachmentInspectReady"
                                  : inspection?.status === "failed"
                                    ? "dataIngestion.agent.attachmentInspectFailed"
                                    : "dataIngestion.agent.attachmentInspectPending",
                                {
                                  type: inspection?.fileType || "",
                                  pipeline: displayPipeline,
                                },
                              )}
                            </Tag>
                          );
                        })}
                        {hasMixedZipAttachment ? (
                          <Text type="danger">
                            {t("dataIngestion.reportExtractionModes.noAgent.mixedZipNotSupported")}
                          </Text>
                        ) : null}
                        {pendingTableAttachments.length ? (
                          <Space direction="vertical" size={6} style={{ width: "100%" }}>
                            <Text type="secondary">
                              {t("dataIngestion.agent.tableTypePerFileHint")}
                            </Text>
                            {pendingTableAttachments.map((attachment, tableIndex) => {
                              const key = attachmentKey(attachment);
                              return (
                                <Space key={`${key}-table-type`} size={6} wrap>
                                  {pendingTableAttachments.length > 1 ? (
                                    <Text>{attachment.name}</Text>
                                  ) : null}
                                  <Select<ReportTableType>
                                    data-testid={
                                      tableIndex === 0
                                        ? "agent-table-type-select"
                                        : `agent-table-type-select-${tableIndex}`
                                    }
                                    onChange={(value) =>
                                      setReportTableTypes((current) => ({
                                        ...current,
                                        [key]: value,
                                      }))
                                    }
                                    options={[
                                      {
                                        label: t("dataIngestion.agent.tableTypeShooting"),
                                        value: "shooting_bulletin",
                                      },
                                      {
                                        label: t("dataIngestion.agent.tableTypeSpreadsheet"),
                                        value: "spreadsheet_table",
                                      },
                                    ]}
                                    placeholder={t("dataIngestion.agent.tableTypePlaceholder")}
                                    size="small"
                                    style={{ minWidth: 190 }}
                                    value={reportTableTypes[key] || undefined}
                                  />
                                </Space>
                              );
                            })}
                          </Space>
                        ) : null}
                        <Text type="secondary">
                          {t("dataIngestion.agent.attachmentsSummary", {
                            count: pendingAttachments.length,
                            size: (
                              pendingAttachments.reduce((total, item) => total + item.size, 0) /
                              (1024 * 1024)
                            ).toFixed(1),
                          })}
                        </Text>
                      </Space>
                    ) : (
                      <Text type="secondary">
                        {t(
                          isMessageGraphAgent
                            ? "dataIngestion.agent.messageGraphAttachmentHint"
                            : "dataIngestion.agent.attachmentHint",
                        )}
                      </Text>
                    )}
                  </div>
                  <div className={styles.composerFooter}>
                    <Text type="secondary">
                      {pendingApprovals.length
                        ? t("dataIngestion.agent.resolveApprovalFirst")
                        : interactionDisabled
                          ? t("dataIngestion.agent.storageConfirmationRequired")
                          : agentStatus?.configured
                            ? t("dataIngestion.agent.platformModelHint")
                            : t("dataIngestion.agent.noDefaultModel")}
                    </Text>
                    <Space align="center">
                      <Text className={styles.keyboardHint} type="secondary">
                        {t("dataIngestion.agent.sendShortcut")}
                      </Text>
                      <Button
                        disabled={
                          !agentStatus?.configured ||
                          interactionDisabled ||
                          detail.status === "running" ||
                          !!pendingApprovals.length ||
                          (!input.trim() && pendingAttachments.length === 0)
                        }
                        icon={<SendOutlined />}
                        loading={sending}
                        onClick={() => void send()}
                        size="large"
                        type="primary"
                      >
                        {t("dataIngestion.actions.send")}
                      </Button>
                    </Space>
                  </div>
                </div>

                <Divider />
                <Row gutter={[16, 16]}>
                  <Col className={styles.sectionBlock} span={24}>
                    <Title level={5}>{t("dataIngestion.agent.memories")}</Title>
                    <Space.Compact style={{ width: "100%" }}>
                      <Input
                        onChange={(event) => setMemoryKey(event.target.value)}
                        placeholder={t("dataIngestion.agent.memoryKey")}
                        value={memoryKey}
                      />
                      <Input
                        onChange={(event) => setMemoryValue(event.target.value)}
                        placeholder={t("dataIngestion.agent.memoryValue")}
                        value={memoryValue}
                      />
                      <Button onClick={() => void addMemory()}>
                        {t("dataIngestion.actions.addMemory")}
                      </Button>
                    </Space.Compact>
                    <List
                      dataSource={detail.memories}
                      renderItem={(memory) => (
                        <List.Item
                          actions={[
                            <Popconfirm
                              key="delete"
                              onConfirm={() => void deleteMemory(memory.id)}
                              title={t("dataIngestion.agent.deleteConfirm")}
                            >
                              <Button danger icon={<DeleteOutlined />} type="link" />
                            </Popconfirm>,
                          ]}
                        >
                          <Text strong>{memory.memory_key}</Text>
                          <Text>{memory.value}</Text>
                        </List.Item>
                      )}
                    />
                  </Col>
                </Row>
              </>
            )}
          </Card>
        </Col>
      </Row>

      <Card
        className={styles.capabilityCard}
        title={manifest?.name ? `${manifest.name} · MCP` : t("dataIngestion.agent.title")}
      >
        <Tabs
          activeKey={activeCapabilityTab}
          onChange={(key) => {
            const next = new URLSearchParams(searchParams);
            next.set("tab", key);
            setSearchParams(next, { replace: true });
          }}
          items={[
            {
              key: "overview",
              label: t("dataIngestion.agent.overview"),
              children: manifest ? (
                <Row gutter={[24, 16]}>
                  <Col md={12} xs={24}>
                    <Descriptions column={1} size="small" title={t("dataIngestion.agent.preset")}>
                      <Descriptions.Item label={t("dataIngestion.agent.presetMode")}>
                        {safeText(manifest.preset.mode)}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.agent.maxToolSteps")}>
                        {safeText(manifest.preset.maxToolSteps)}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.agent.toolResultMode")}>
                        {safeText(manifest.preset.toolResultMode)}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.agent.mcpEndpoint")}>
                        <Text code>{safeText(manifest.mcp.endpoint)}</Text>
                      </Descriptions.Item>
                      <Descriptions.Item label={t("dataIngestion.agent.skillPath")}>
                        {safeText(manifest.skill.path)}
                      </Descriptions.Item>
                    </Descriptions>
                  </Col>
                  <Col md={12} xs={24}>
                    <Title level={5}>{t("dataIngestion.agent.workflow")}</Title>
                    <List
                      dataSource={manifest.workflow}
                      renderItem={(item, index) => (
                        <List.Item>
                          <Space>
                            <Tag>{index + 1}</Tag>
                            <Text>{item}</Text>
                          </Space>
                        </List.Item>
                      )}
                    />
                  </Col>
                </Row>
              ) : (
                <Empty />
              ),
            },
            {
              key: "tools",
              label: t("dataIngestion.agent.tools"),
              children: (
                <Space direction="vertical" size={16} style={{ width: "100%" }}>
                  {showCapabilityManagers ? (
                    <CustomMcpToolManager onChanged={load} tools={manifest?.tools ?? []} />
                  ) : null}
                  <McpToolList
                    onDelete={(tool) => void deleteCustomTool(tool)}
                    tools={manifest?.tools ?? []}
                  />
                </Space>
              ),
            },
            {
              key: "skill",
              label: t("dataIngestion.agent.skillView"),
              children: (
                <Space direction="vertical" size={16} style={{ width: "100%" }}>
                  <Card
                    extra={
                      <Space>
                        <Tag color="gold">{t("dataIngestion.agent.builtInLocked")}</Tag>
                        <Button
                          icon={<CopyOutlined />}
                          onClick={() => void copyText(skill?.content || "")}
                        >
                          {t("dataIngestion.agent.copy")}
                        </Button>
                      </Space>
                    }
                    title={t("dataIngestion.agent.builtInSkill")}
                  >
                    <pre className={styles.codePanel}>{skill?.content || "-"}</pre>
                  </Card>
                  {showCapabilityManagers ? (
                    <CustomSkillManager onChanged={load} skills={skill?.custom ?? []} />
                  ) : null}
                </Space>
              ),
            },
            {
              key: "dsh",
              label: t("dataIngestion.agent.dshView"),
              children: (
                <>
                  <Button icon={<CopyOutlined />} onClick={() => void copyText(dshSnippet)}>
                    {t("dataIngestion.agent.copy")}
                  </Button>
                  <pre className={styles.codePanel}>{dshSnippet || "-"}</pre>
                </>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
