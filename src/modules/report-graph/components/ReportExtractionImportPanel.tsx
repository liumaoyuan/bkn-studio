/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  ApartmentOutlined,
  CloudUploadOutlined,
  FileTextOutlined,
  RobotOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  Upload,
} from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { REPORT_EXTRACTION_ACCEPTED_FILE_TYPES } from "@/modules/data-ingestion/lib/report-input-types";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import { bulkBatchService } from "@/modules/data-ingestion/services/bulk-batch.service";
import type { DataIngestionInspection } from "@/modules/data-ingestion/types/data-ingestion";
import { UniformZipError, expandUniformZip } from "@/modules/data-ingestion/lib/uniform-zip";
import {
  ReportExtractionModeGuide,
  type ReportExtractionExecutionMode,
} from "@/modules/report-graph/components/ReportExtractionModeGuide";
import { ReportExtractionRulesPanel } from "@/modules/report-graph/components/ReportExtractionRulesPanel";
import {
  REPORT_RULE_CATEGORIES,
  reportRuleCategory,
  reportRuleCategoryLabelKey,
  reportRuleProfilesForCategory,
  type ReportRuleCategory,
} from "@/modules/report-graph/lib/report-rule-categories";
import { reportExtractionBatchService } from "@/modules/report-graph/services/report-extraction-batch.service";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { ReportExtractionBatchResult } from "@/modules/report-graph/types/report-extraction-batch";
import type {
  ReportGraphCollection,
  ReportGraphRuleCatalog,
  ReportGraphRuleProfile,
  ReportExtractionTableType,
  ReportRulePreview,
  ReportAdapterRuleDraft,
  ReportSummary,
} from "@/modules/report-graph/types/report-graph";

const DEFAULT_REQUEST_FILE_LIMIT = 20;
const REPORT_UPLOAD_INSPECTION_CONCURRENCY = 3;
const IMAGE_SUFFIXES = new Set([".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"]);
const SHOOTING_SUFFIXES = new Set([".csv", ".xlsx", ".xlsm"]);
const DOCUMENT_SUFFIXES = new Set([".txt", ".md", ".docx", ".pdf"]);

type AdapterKey = "tabular" | "annotated_image" | "general" | "zip";
type ZipGroup = "document_group" | "tabular_group" | "media_group" | "mixed" | "unknown";
type ZipAnalysis = {
  group: ZipGroup;
  detail: string;
  fileTypes: readonly string[];
};
type FileInspectionState = {
  status: "checking" | "ready" | "failed";
  inspection?: DataIngestionInspection;
  error?: string;
};
type MappingPattern = "activity_record" | "entity_list" | "relation_table" | "cross_table";
type MappingRole =
  | "ship"
  | "unit"
  | "location"
  | "start"
  | "end"
  | "activity"
  | "entity_name"
  | "subject"
  | "object"
  | "time";
type MappingDraftResult = ReportAdapterRuleDraft & {
  mode: "no_agent";
  table_type: "spreadsheet_table";
  pattern: MappingPattern;
  header_fingerprint: string;
  mapped_headers: Record<string, string>;
};

function fileAdapterKind(file: File): AdapterKey {
  const name = file.name.toLowerCase();
  const suffix = name.slice(name.lastIndexOf("."));
  if (suffix === ".zip") {
    return "zip";
  }
  if (SHOOTING_SUFFIXES.has(suffix)) {
    return "tabular";
  }
  if (IMAGE_SUFFIXES.has(suffix)) {
    return "annotated_image";
  }
  return "general";
}

function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function fileSuffix(file: File) {
  const name = file.name.toLowerCase();
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index) : "";
}

function zipGroupFromMembers(members: File[]): ZipGroup {
  const groups = new Set<ZipGroup>();
  for (const member of members) {
    const suffix = fileSuffix(member);
    if (SHOOTING_SUFFIXES.has(suffix)) {
      groups.add("tabular_group");
    } else if (IMAGE_SUFFIXES.has(suffix)) {
      groups.add("media_group");
    } else if (DOCUMENT_SUFFIXES.has(suffix)) {
      groups.add("document_group");
    }
  }
  return groups.size === 1 ? [...groups][0] : "mixed";
}

function zipAnalysisKey(file: File) {
  return fileKey(file);
}

function profileApplicableFileTypes(profile: ReportGraphRuleProfile): Set<string> {
  const raw = profile.applicable_file_types ?? profile.metadata?.applicable_file_types;
  if (Array.isArray(raw) && raw.length) {
    return new Set(
      raw
        .filter((item): item is string => typeof item === "string")
        .map((item) => {
          const normalized = item.toLowerCase();
          return normalized.startsWith(".") ? normalized : `.${normalized}`;
        })
        .filter((item) => item !== ".zip"),
    );
  }
  const adapter = profileAdapter(profile);
  if (adapter === "annotated_image") {
    return IMAGE_SUFFIXES;
  }
  if (adapter === "shooting_bulletin" || adapter === "spreadsheet_table") {
    return SHOOTING_SUFFIXES;
  }
  return DOCUMENT_SUFFIXES;
}

function metadataRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function previewHeaderSummary(metadata: Record<string, unknown>) {
  const entries = metadata.recognized_headers;
  if (!Array.isArray(entries)) {
    return "";
  }
  return entries
    .map((entry) => {
      const record = metadataRecord(entry);
      const headers = Array.isArray(record.headers)
        ? record.headers.filter((item): item is string => typeof item === "string")
        : [];
      const prefix = [record.file, record.sheet].filter(Boolean).join("#");
      return headers.length ? `${prefix ? `${prefix}: ` : ""}${headers.join("、")}` : "";
    })
    .filter(Boolean)
    .join("；");
}

function previewMappedColumns(metadata: Record<string, unknown>) {
  const mapped = metadataRecord(metadata.mapped_columns);
  return Object.entries(mapped)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string")
    .map(([key, value]) => `${key}→${value}`)
    .join("、");
}

function previewMissingColumns(metadata: Record<string, unknown>) {
  return Array.isArray(metadata.missing_columns)
    ? metadata.missing_columns.filter((item): item is string => typeof item === "string").join("、")
    : "";
}

function profileAdapter(profile: ReportGraphRuleProfile): string {
  const value = profile.adapter ?? profile.metadata?.adapter;
  return typeof value === "string" ? value : "";
}

function profileCompatibleWithFiles(
  profile: ReportGraphRuleProfile,
  files: File[],
  zipAnalysis: Record<string, ZipAnalysis> = {},
  tableType: ReportExtractionTableType | "" = "",
): boolean {
  if (!files.length) {
    return true;
  }
  const adapter = profileAdapter(profile);
  const applicableFileTypes = profileApplicableFileTypes(profile);
  for (const file of files) {
    const kind = fileAdapterKind(file);
    if (kind === "zip") {
      const analysis = zipAnalysis[zipAnalysisKey(file)];
      if (!analysis || analysis.group === "unknown") {
        continue;
      }
      if (analysis.group === "mixed") {
        return false;
      }
      if (analysis.group === "tabular_group") {
        if (adapter !== "shooting_bulletin" && adapter !== "spreadsheet_table") {
          return false;
        }
        if (tableType && adapter !== tableType) {
          return false;
        }
      } else if (analysis.group === "media_group") {
        if (adapter !== "annotated_image") {
          return false;
        }
      } else if (analysis.group === "document_group") {
        if (adapter) {
          return false;
        }
      }
      if (
        analysis.fileTypes.length &&
        analysis.fileTypes.some((suffix) => !applicableFileTypes.has(suffix))
      ) {
        return false;
      }
      continue;
    }
    if (!applicableFileTypes.has(fileSuffix(file))) {
      return false;
    }
    if (!adapter) {
      if (kind !== "general") {
        return false;
      }
    } else if (adapter === "shooting_bulletin" || adapter === "spreadsheet_table") {
      if (kind !== "tabular") {
        return false;
      }
      if (tableType && adapter !== tableType) {
        return false;
      }
    } else if (adapter === "annotated_image") {
      if (kind !== "annotated_image") {
        return false;
      }
    } else {
      return false;
    }
  }
  return true;
}

function inspectionColumns(file: File, inspections: Record<string, FileInspectionState>): string[] {
  return inspections[fileKey(file)]?.inspection?.columns ?? [];
}

function inspectionHeaderFingerprint(
  file: File,
  inspections: Record<string, FileInspectionState>,
): string {
  const metadata = inspections[fileKey(file)]?.inspection?.metadata;
  return typeof metadata?.header_fingerprint === "string" ? metadata.header_fingerprint : "";
}

function suggestMappingColumns(headers: string[]): Partial<Record<MappingRole, string>> {
  const find = (tokens: string[]) =>
    headers.find((header) => {
      const normalized = header.toLowerCase();
      return tokens.some((token) => normalized.includes(token));
    }) ?? "";
  return {
    ship: find(["舰号", "舷号", "ship", "unit"]),
    unit: find(["单位", "所属", "unit"]),
    location: find(["地点", "位置", "港口", "海域", "location"]),
    start: find(["开始", "起始", "start"]),
    end: find(["结束", "end"]),
    activity: find(["活动", "任务", "状态", "activity"]),
    entity_name: find(["名称", "舰号", "舷号", "name"]),
    subject: find(["主体", "舰号", "ship", "subject"]),
    object: find(["客体", "地点", "港口", "object"]),
    time: find(["时间", "日期", "time", "date"]),
  };
}

export function ReportExtractionImportPanel({
  spaceId,
  spaceName,
  canUseAgent,
  onOpenAgent,
  onOpenReportGraph,
}: {
  spaceId: string;
  spaceName: string;
  canUseAgent: boolean;
  onOpenAgent: () => void;
  onOpenReportGraph: (graphId: string, reportId: string) => void;
}) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const requestedMode =
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("mode");
  const requestedGraphId =
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.search).get("graphId")?.trim() || "";
  const initialMode: ReportExtractionExecutionMode =
    requestedMode === "agent" || requestedMode === "no_agent"
      ? requestedMode
      : canUseAgent
        ? "agent"
        : "no_agent";
  const [mode, setMode] = useState<ReportExtractionExecutionMode>(initialMode);
  const [graphs, setGraphs] = useState<ReportGraphCollection[]>([]);
  const [graphId, setGraphId] = useState("");
  const [ruleCatalog, setRuleCatalog] = useState<ReportGraphRuleCatalog | null>(null);
  const [ruleAssignments, setRuleAssignments] = useState<
    Partial<Record<ReportRuleCategory, string>>
  >({});
  const [loadingRules, setLoadingRules] = useState(false);
  const [uploadingRule, setUploadingRule] = useState(false);
  const [downloadingRule, setDownloadingRule] = useState<"" | "yaml" | "json">("");
  const [downloadingAdapterRule, setDownloadingAdapterRule] = useState(false);
  const [previewingRule, setPreviewingRule] = useState(false);
  const [rulePreview, setRulePreview] = useState<ReportRulePreview | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [zipAnalysis, setZipAnalysis] = useState<Record<string, ZipAnalysis>>({});
  const [fileInspections, setFileInspections] = useState<Record<string, FileInspectionState>>({});
  const [reportTableTypes, setReportTableTypes] = useState<
    Record<string, ReportExtractionTableType | "">
  >({});
  const [rulesDrawerOpen, setRulesDrawerOpen] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [mappingPattern, setMappingPattern] = useState<MappingPattern>("activity_record");
  const [mappingName, setMappingName] = useState(() =>
    t("dataIngestion.reportExtractionModes.noAgent.mappingDefaultName"),
  );
  const [mappingSheet, setMappingSheet] = useState("");
  const [mappingHeaderRow, setMappingHeaderRow] = useState(1);
  const [mappingValues, setMappingValues] = useState<Partial<Record<MappingRole, string>>>({});
  const [mappingPredicate, setMappingPredicate] = useState("位于");
  const [mappingLookupSheet, setMappingLookupSheet] = useState("");
  const [mappingLookupColumns, setMappingLookupColumns] = useState<string[]>([]);
  const [mappingDraft, setMappingDraft] = useState<MappingDraftResult | null>(null);
  const [mappingPreview, setMappingPreview] = useState<ReportRulePreview | null>(null);
  const [mappingBusy, setMappingBusy] = useState(false);
  const [savingMappedRule, setSavingMappedRule] = useState(false);
  const [documentOperation, setDocumentOperation] = useState<"new" | "update">("new");
  const [targetReportId, setTargetReportId] = useState("");
  const [reportOptions, setReportOptions] = useState<ReportSummary[]>([]);
  const [loadingGraphs, setLoadingGraphs] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [requestFileLimit, setRequestFileLimit] = useState(DEFAULT_REQUEST_FILE_LIMIT);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReportExtractionBatchResult | null>(null);
  const graphRequestIdRef = useRef(0);
  const ruleRequestIdRef = useRef(0);
  const spaceIdRef = useRef(spaceId);

  useEffect(() => {
    spaceIdRef.current = spaceId;
    setResult(null);
  }, [spaceId]);

  useEffect(() => {
    void bulkBatchService
      .config()
      .then((config) => {
        setRequestFileLimit(Math.max(1, config.request_file_limit));
      })
      .catch(() => setRequestFileLimit(DEFAULT_REQUEST_FILE_LIMIT));
  }, []);

  const loadGraphs = useCallback(async () => {
    const requestId = ++graphRequestIdRef.current;
    if (!spaceId) {
      setGraphs([]);
      setGraphId("");
      return;
    }
    setLoadingGraphs(true);
    setError("");
    try {
      reportGraphService.setActiveSpace(spaceId);
      const items = await reportGraphService.listGraphCollections();
      if (requestId !== graphRequestIdRef.current || spaceIdRef.current !== spaceId) {
        return;
      }
      const active = items.filter((item) => item.status === "active");
      setGraphs(active);
      setGraphId(
        (current) =>
          (active.some((item) => item.id === current) ? current : "") ||
          (active.some((item) => item.id === requestedGraphId) ? requestedGraphId : "") ||
          active.find((item) => item.is_default)?.id ||
          active[0]?.id ||
          "",
      );
    } catch (cause) {
      if (requestId === graphRequestIdRef.current) {
        setError(extractRequestErrorMessage(cause));
      }
    } finally {
      if (requestId === graphRequestIdRef.current) {
        setLoadingGraphs(false);
      }
    }
  }, [requestedGraphId, spaceId]);

  useEffect(() => {
    void loadGraphs();
  }, [loadGraphs]);

  const loadRules = useCallback(async () => {
    const requestId = ++ruleRequestIdRef.current;
    if (!spaceId) {
      setRuleCatalog(null);
      setRuleAssignments({});
      return;
    }
    setLoadingRules(true);
    try {
      reportGraphService.setActiveSpace(spaceId);
      const catalog = await reportGraphService.getRules("no_agent");
      if (requestId !== ruleRequestIdRef.current || spaceIdRef.current !== spaceId) {
        return;
      }
      setRuleCatalog(catalog);
      setRuleAssignments((current) => {
        const next = { ...current };
        for (const category of REPORT_RULE_CATEGORIES) {
          const profileId = next[category];
          if (
            profileId &&
            !catalog.user_profiles.some(
              (profile) =>
                profile.id === profileId &&
                profile.no_agent_compatible !== false &&
                reportRuleCategory(profile) === category,
            )
          ) {
            delete next[category];
          }
        }
        return next;
      });
    } catch (cause) {
      if (requestId === ruleRequestIdRef.current) {
        setError(extractRequestErrorMessage(cause));
      }
    } finally {
      if (requestId === ruleRequestIdRef.current) {
        setLoadingRules(false);
      }
    }
  }, [spaceId]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  async function inspectSelectedFile(file: File) {
    const key = fileKey(file);
    setFileInspections((current) => {
      if (current[key]?.status === "ready" || current[key]?.status === "checking") {
        return current;
      }
      return { ...current, [key]: { status: "checking" } };
    });
    try {
      const inspection = await dataIngestionService.inspectUpload(file);
      setFileInspections((current) => ({
        ...current,
        [key]: { status: "ready", inspection },
      }));
    } catch (cause) {
      setFileInspections((current) => ({
        ...current,
        [key]: {
          status: "failed",
          error: extractRequestErrorMessage(cause),
        },
      }));
    }
  }

  async function inspectSelectedFiles(nextFiles: File[]) {
    const queue = nextFiles.filter(
      (file, index, all) =>
        all.findIndex((candidate) => fileKey(candidate) === fileKey(file)) === index,
    );
    await Promise.all(
      Array.from(
        { length: Math.min(REPORT_UPLOAD_INSPECTION_CONCURRENCY, queue.length) },
        async () => {
          for (;;) {
            const file = queue.shift();
            if (!file) return;
            await inspectSelectedFile(file);
          }
        },
      ),
    );
  }

  useEffect(() => {
    const zipFiles = files.filter((file) => fileAdapterKind(file) === "zip");
    if (!zipFiles.length) {
      setZipAnalysis({});
      return;
    }
    let cancelled = false;
    void Promise.all(
      zipFiles.map(async (file) => {
        try {
          const members = await expandUniformZip(file);
          return [
            zipAnalysisKey(file),
            {
              group: zipGroupFromMembers(members),
              detail: "",
              fileTypes: members.map(fileSuffix),
            },
          ] as const;
        } catch (cause) {
          const code = cause instanceof UniformZipError ? cause.code : "";
          return [
            zipAnalysisKey(file),
            {
              group: code === "mixed_types" ? "mixed" : "unknown",
              detail: cause instanceof Error ? cause.message : String(cause),
              fileTypes: [],
            },
          ] as const;
        }
      }),
    ).then((entries) => {
      if (!cancelled) {
        const next: Record<string, ZipAnalysis> = {};
        for (const [key, value] of entries) {
          next[key] = value;
        }
        setZipAnalysis(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [files]);

  useEffect(() => {
    if (!spaceId || !graphId || documentOperation !== "update") {
      setReportOptions([]);
      setTargetReportId("");
      return;
    }
    let cancelled = false;
    reportGraphService.setActiveSpace(spaceId);
    reportGraphService.setActiveGraph(graphId);
    void reportGraphService
      .listReports({ page: 1, pageSize: 200 })
      .then((page) => {
        if (!cancelled) {
          setReportOptions(page.entries);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(extractRequestErrorMessage(cause));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [documentOperation, graphId, spaceId]);

  const selectMode = useCallback((nextMode: ReportExtractionExecutionMode) => {
    setMode(nextMode);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("mode", nextMode);
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);

  useEffect(() => {
    if (!canUseAgent && mode === "agent") {
      selectMode("no_agent");
    }
  }, [canUseAgent, mode, selectMode]);

  async function submitNoAgent() {
    if (!files.length) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.fileRequired"));
      return;
    }
    if (!graphId) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.graphRequired"));
      return;
    }
    if (missingTableTypeFiles.length) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.tableTypeRequired"));
      return;
    }
    if (needsGenericMapping) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.mappingRuleRequired"));
      return;
    }
    if (mixedZipFiles.length) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.mixedZipNotSupported"));
      return;
    }
    if (invalidRuleFiles.length) {
      message.warning(
        t("dataIngestion.reportExtractionModes.noAgent.ruleIncompatibleWithFiles", {
          files: invalidRuleFiles.map((file) => file.name).join("、"),
        }),
      );
      return;
    }
    if (documentOperation === "update" && files.length !== 1) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.updateSingleFile"));
      return;
    }
    if (documentOperation === "update" && !targetReportId) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.updateTargetRequired"));
      return;
    }
    setSubmitting(true);
    setError("");
    const submittedSpaceId = spaceId;
    const submittedGraphId = graphId;
    try {
      const assignments = files.map((file, index) => {
        const category = fileCategory(file);
        return {
          index: index + 1,
          rule_profile_id: category ? ruleAssignments[category] || "" : "",
          table_type: tableFiles.includes(file) ? tableTypeForFile(file) : "",
        };
      });
      let response: ReportExtractionBatchResult;
      if (files.length <= requestFileLimit) {
        const firstAssignment = assignments[0];
        const uniform = assignments.every(
          (item) =>
            item.rule_profile_id === firstAssignment.rule_profile_id &&
            item.table_type === firstAssignment.table_type,
        );
        response = uniform
          ? await reportExtractionBatchService.submit(
              files,
              submittedGraphId,
              firstAssignment.rule_profile_id,
              documentOperation === "update" ? targetReportId : "",
              firstAssignment.table_type,
            )
          : await reportExtractionBatchService.submit(
              files,
              submittedGraphId,
              "",
              documentOperation === "update" ? targetReportId : "",
              "",
              assignments,
            );
      } else {
        let bulkBatchId = "";
        const combinedItems: ReportExtractionBatchResult["items"] = [];
        let combinedResponse: ReportExtractionBatchResult | null = null;
        for (let start = 0; start < files.length; start += requestFileLimit) {
          const chunkFiles = files.slice(start, start + requestFileLimit);
          const chunkAssignments = assignments
            .slice(start, start + requestFileLimit)
            .map((assignment, index) => ({ ...assignment, index: index + 1 }));
          const firstAssignment = chunkAssignments[0];
          const uniform = chunkAssignments.every(
            (item) =>
              item.rule_profile_id === firstAssignment.rule_profile_id &&
              item.table_type === firstAssignment.table_type,
          );
          const chunkResponse = uniform
            ? await reportExtractionBatchService.submit(
                chunkFiles,
                submittedGraphId,
                firstAssignment.rule_profile_id,
                documentOperation === "update" ? targetReportId : "",
                firstAssignment.table_type,
                [],
                bulkBatchId,
                start + requestFileLimit < files.length,
              )
            : await reportExtractionBatchService.submit(
                chunkFiles,
                submittedGraphId,
                "",
                documentOperation === "update" ? targetReportId : "",
                "",
                chunkAssignments,
                bulkBatchId,
                start + requestFileLimit < files.length,
              );
          bulkBatchId = chunkResponse.bulk_batch_id || chunkResponse.batch_id;
          if (combinedResponse) {
            combinedResponse = {
              batch_id: combinedResponse.batch_id,
              bulk_batch_id: combinedResponse.bulk_batch_id,
              status:
                combinedResponse.status === "accepted" && chunkResponse.status === "accepted"
                  ? "accepted"
                  : "partial",
              max_files: combinedResponse.max_files,
              concurrency: combinedResponse.concurrency,
              rule: combinedResponse.rule,
              items: combinedResponse.items,
            };
          } else {
            combinedResponse = chunkResponse;
          }
          combinedItems.push(
            ...chunkResponse.items.map((item) => ({
              ...item,
              index: start + item.index,
            })),
          );
        }
        const baseResponse = combinedResponse as ReportExtractionBatchResult;
        response = {
          batch_id: baseResponse.batch_id,
          bulk_batch_id: baseResponse.bulk_batch_id,
          status: baseResponse.status,
          max_files: baseResponse.max_files,
          concurrency: baseResponse.concurrency,
          rule: baseResponse.rule,
          items: combinedItems,
        };
      }
      if (spaceIdRef.current !== submittedSpaceId) {
        return;
      }
      setResult(response);
      setFiles([]);
      setFileInspections({});
      setZipAnalysis({});
      setReportTableTypes({});
      message.success(t("dataIngestion.reportExtractionModes.noAgent.submitted"));
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  }

  async function uploadStructuredRule(file: File) {
    setUploadingRule(true);
    setError("");
    try {
      const uploaded = await reportGraphService.uploadRule(file, file.name, {
        ruleMode: "no_agent",
        headerFingerprint:
          files.length === 1 ? inspectionHeaderFingerprint(files[0], fileInspections) : "",
      });
      await loadRules();
      if (uploaded.no_agent_compatible) {
        const category = reportRuleCategory(uploaded);
        if (category) {
          setRuleAssignments((current) => ({ ...current, [category]: uploaded.id }));
        }
      }
      message.success(t("dataIngestion.reportExtractionModes.noAgent.ruleUploaded"));
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setUploadingRule(false);
    }
    return Upload.LIST_IGNORE;
  }

  async function downloadRuleTemplate(ruleFormat: "yaml" | "json") {
    setDownloadingRule(ruleFormat);
    try {
      const template = await reportGraphService.getRuleTemplate(ruleFormat, "no_agent");
      const blob = new Blob([template.content], {
        type: ruleFormat === "json" ? "application/json" : "application/yaml",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = template.filename;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setDownloadingRule("");
    }
  }

  const allStructuredRules = useMemo(
    () =>
      ruleCatalog?.user_profiles.filter((profile) =>
        profile.rule_mode ? profile.rule_mode === "no_agent" : profile.no_agent_compatible,
      ) ?? [],
    [ruleCatalog],
  );
  const structuredRules = useMemo(() => allStructuredRules, [allStructuredRules]);
  const defaultRule = ruleCatalog?.default;
  const profilesByCategory = useMemo(
    () =>
      Object.fromEntries(
        REPORT_RULE_CATEGORIES.map((category) => [
          category,
          reportRuleProfilesForCategory(structuredRules, category),
        ]),
      ) as Record<ReportRuleCategory, ReportGraphRuleProfile[]>,
    [structuredRules],
  );
  const selectedRulesByCategory = useMemo(() => {
    const selected: Partial<Record<ReportRuleCategory, ReportGraphRuleProfile>> = {};
    for (const category of REPORT_RULE_CATEGORIES) {
      const selectedId = ruleAssignments[category];
      const profile = profilesByCategory[category].find((item) => item.id === selectedId);
      if (profile) {
        selected[category] = profile;
      }
    }
    return selected;
  }, [profilesByCategory, ruleAssignments]);
  const mixedZipFiles = files.filter(
    (file) => zipAnalysis[zipAnalysisKey(file)]?.group === "mixed",
  );
  const tableFiles = files.filter(
    (file) =>
      fileAdapterKind(file) === "tabular" ||
      zipAnalysis[zipAnalysisKey(file)]?.group === "tabular_group",
  );
  const tableTypeForFile = (file: File): ReportExtractionTableType | "" =>
    reportTableTypes[fileKey(file)] || "";
  const fileCategory = (file: File): ReportRuleCategory | "" => {
    const kind = fileAdapterKind(file);
    if (kind === "tabular") {
      const selectedType = tableTypeForFile(file);
      if (selectedType === "spreadsheet_table") {
        return "spreadsheet_table";
      }
      return selectedType === "shooting_bulletin" ? "shooting_bulletin" : "";
    }
    if (kind === "annotated_image") {
      return "annotated_image";
    }
    if (kind === "general") {
      return "document";
    }
    const group = zipAnalysis[zipAnalysisKey(file)]?.group;
    if (group === "tabular_group") {
      const selectedType = tableTypeForFile(file);
      if (selectedType === "spreadsheet_table") {
        return "spreadsheet_table";
      }
      return selectedType === "shooting_bulletin" ? "shooting_bulletin" : "";
    }
    if (group === "media_group") {
      return "annotated_image";
    }
    if (group === "document_group") {
      return "document";
    }
    return "";
  };
  const missingTableTypeFiles = tableFiles.filter((file) => !tableTypeForFile(file));
  const genericTableFiles = tableFiles.filter(
    (file) => tableTypeForFile(file) === "spreadsheet_table",
  );
  const selectedSpreadsheetRule = selectedRulesByCategory.spreadsheet_table;
  const needsGenericMapping =
    genericTableFiles.length > 0 &&
    (!selectedSpreadsheetRule || profileAdapter(selectedSpreadsheetRule) !== "spreadsheet_table");
  const invalidRuleFiles = files.filter((file) => {
    const category = fileCategory(file);
    if (!category) {
      return false;
    }
    if (category === "spreadsheet_table" && !selectedSpreadsheetRule) {
      return true;
    }
    const rule = selectedRulesByCategory[category];
    if (!rule) {
      return false;
    }
    if (category === "spreadsheet_table" && rule.header_fingerprint) {
      const fingerprint = inspectionHeaderFingerprint(file, fileInspections);
      if (fingerprint && fingerprint !== rule.header_fingerprint) {
        return true;
      }
    }
    return !profileCompatibleWithFiles(
      rule,
      [file],
      zipAnalysis,
      tableFiles.includes(file) ? tableTypeForFile(file) : "",
    );
  });
  const singleFileCategory = files.length === 1 ? fileCategory(files[0]) : "";
  const previewRuleForSingleFile = singleFileCategory
    ? selectedRulesByCategory[singleFileCategory]
    : undefined;
  const singleInspection = useMemo(
    () => (files.length === 1 ? fileInspections[fileKey(files[0])] : undefined),
    [fileInspections, files],
  );
  const currentColumns = useMemo(
    () => (files.length === 1 ? inspectionColumns(files[0], fileInspections) : []),
    [fileInspections, files],
  );
  const selectedFileTypes = Array.from(
    new Set(files.map((file) => fileSuffix(file).replace(/^\./, "")).filter(Boolean)),
  );

  useEffect(() => {
    const activeKeys = new Set(files.map(fileKey));
    setReportTableTypes((current) => {
      const entries = Object.entries(current).filter(([key]) => activeKeys.has(key));
      if (entries.length === Object.keys(current).length) {
        return current;
      }
      return Object.fromEntries(entries);
    });
  }, [files]);

  useEffect(() => {
    setRulePreview(null);
  }, [files, ruleAssignments, zipAnalysis]);

  const ruleAdapterLabel = (profile: ReportGraphRuleProfile) => {
    const adapter = profileAdapter(profile);
    if (adapter === "shooting_bulletin") {
      return t("dataIngestion.reportExtractionModes.noAgent.adapterShootingBulletin");
    }
    if (adapter === "annotated_image") {
      return t("dataIngestion.reportExtractionModes.noAgent.adapterAnnotatedImage");
    }
    if (adapter === "spreadsheet_table") {
      return t("dataIngestion.reportExtractionModes.noAgent.adapterSpreadsheetTable");
    }
    return t("dataIngestion.reportExtractionModes.noAgent.adapterGeneral");
  };

  const triggerDownload = (filename: string, content: string, mediaType: string) => {
    const blob = new Blob([content], { type: mediaType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  async function downloadAdapterRuleTemplate() {
    setDownloadingAdapterRule(true);
    setError("");
    try {
      const kinds = files.map(fileAdapterKind);
      const selectedAdapter = Object.values(selectedRulesByCategory)
        .map((profile) => (profile ? profileAdapter(profile) : ""))
        .find(
          (adapter) =>
            adapter === "shooting_bulletin" ||
            adapter === "annotated_image" ||
            adapter === "spreadsheet_table",
        );
      const selectedTableType = tableFiles
        .map((file) => tableTypeForFile(file))
        .find((value) => value === "shooting_bulletin" || value === "spreadsheet_table");
      const adapter =
        selectedAdapter ||
        selectedTableType ||
        (kinds.length > 0 && kinds.every((kind) => kind === "annotated_image" || kind === "zip")
          ? "annotated_image"
          : "shooting_bulletin");
      const template = await reportGraphService.getAdapterRuleTemplate(adapter, "yaml", "no_agent");
      triggerDownload(template.filename, template.content, "application/yaml");
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setDownloadingAdapterRule(false);
    }
  }

  async function previewSelectedRule() {
    if (!previewRuleForSingleFile || files.length !== 1) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.previewNoAdapter"));
      return;
    }
    setPreviewingRule(true);
    setError("");
    try {
      const preview = await reportGraphService.previewRule(
        files[0],
        previewRuleForSingleFile.id,
        "no_agent",
      );
      setRulePreview(preview);
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
      setRulePreview(null);
    } finally {
      setPreviewingRule(false);
    }
  }

  const mappingSheetOptions = useMemo(() => {
    const sheets = singleInspection?.inspection?.sheets ?? [];
    return sheets
      .filter((sheet) => sheet.state !== "hidden")
      .map((sheet) => ({ label: sheet.name, value: sheet.name }));
  }, [singleInspection]);

  const mappingSheetColumns = useMemo(() => {
    if (!mappingSheet) {
      return currentColumns;
    }
    return (
      singleInspection?.inspection?.sheets.find((sheet) => sheet.name === mappingSheet)?.columns ??
      currentColumns
    );
  }, [currentColumns, mappingSheet, singleInspection]);

  const lookupSheetColumns = useMemo(() => {
    if (!mappingLookupSheet) {
      return [];
    }
    return (
      singleInspection?.inspection?.sheets.find((sheet) => sheet.name === mappingLookupSheet)
        ?.columns ?? []
    );
  }, [mappingLookupSheet, singleInspection]);

  function openMappingBuilder() {
    if (files.length !== 1) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.mappingSingleFile"));
      return;
    }
    if (!currentColumns.length) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.mappingHeadersPending"));
      return;
    }
    const metadataSheet = singleInspection?.inspection?.metadata?.sheet_name;
    const activeSheet =
      singleInspection?.inspection?.sheets.find((sheet) => sheet.is_active)?.name ||
      (typeof metadataSheet === "string" ? metadataSheet : "");
    setMappingPattern("activity_record");
    setMappingName(t("dataIngestion.reportExtractionModes.noAgent.mappingDefaultName"));
    setMappingSheet(activeSheet);
    setMappingHeaderRow(singleInspection?.inspection?.header_row ?? 1);
    setMappingValues(suggestMappingColumns(currentColumns));
    setMappingPredicate("位于");
    setMappingLookupSheet("");
    setMappingLookupColumns([]);
    setMappingDraft(null);
    setMappingPreview(null);
    setMappingOpen(true);
  }

  async function generateMappingPreview() {
    if (!files[0] || !currentColumns.length) {
      return;
    }
    const mapping: Record<string, unknown> = {
      ...mappingValues,
      relation_predicate: mappingPredicate,
      lookup_sheet: mappingLookupSheet,
      lookup_columns: mappingLookupColumns,
      lookup_headers:
        mappingLookupSheet && lookupSheetColumns.length ? lookupSheetColumns : currentColumns,
    };
    setMappingBusy(true);
    setError("");
    try {
      const draft = (await reportGraphService.createSpreadsheetMappingDraft({
        name: mappingName,
        pattern: mappingPattern,
        sheets: mappingSheet ? [mappingSheet] : [],
        header_row: mappingHeaderRow,
        headers: mappingSheetColumns,
        mapping,
      })) as MappingDraftResult;
      const preview = await reportGraphService.previewRuleDraft(
        files[0],
        draft.content,
        "no_agent",
      );
      setMappingDraft(draft);
      setMappingPreview(preview);
    } catch (cause) {
      setMappingDraft(null);
      setMappingPreview(null);
      setError(extractRequestErrorMessage(cause));
    } finally {
      setMappingBusy(false);
    }
  }

  async function saveMappedRule() {
    if (!mappingDraft) {
      return;
    }
    setSavingMappedRule(true);
    setError("");
    try {
      const file = new File([mappingDraft.content], `${mappingName}.yaml`, {
        type: "application/yaml",
      });
      const uploaded = await reportGraphService.uploadRule(file, mappingName, {
        ruleMode: "no_agent",
        tableType: "spreadsheet_table",
        headerFingerprint: mappingDraft.header_fingerprint,
      });
      await loadRules();
      setRuleAssignments((current) => ({
        ...current,
        spreadsheet_table: uploaded.id,
      }));
      setMappingOpen(false);
      message.success(t("dataIngestion.reportExtractionModes.noAgent.mappingSaved"));
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setSavingMappedRule(false);
    }
  }

  function mappingHeaderSelect(
    label: string,
    role: MappingRole,
    columns: string[] = mappingSheetColumns,
  ) {
    return (
      <Form.Item key={role} label={label} style={{ marginBottom: 10 }}>
        <Select
          allowClear
          onChange={(value) => {
            setMappingValues((current) => ({ ...current, [role]: value || "" }));
            setMappingDraft(null);
            setMappingPreview(null);
          }}
          options={columns.map((column) => ({ label: column, value: column }))}
          placeholder={t("dataIngestion.reportExtractionModes.noAgent.mappingSelectHeader")}
          showSearch
          value={mappingValues[role] || undefined}
        />
      </Form.Item>
    );
  }

  return (
    <>
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <ReportExtractionModeGuide currentMode={mode} onSelect={selectMode} selectable />
        {mode === "agent" ? (
          <Card
            extra={
              <Button
                disabled={!canUseAgent}
                icon={<RobotOutlined />}
                onClick={onOpenAgent}
                type="primary"
              >
                {t("dataIngestion.reportExtractionModes.agent.open")}
              </Button>
            }
            title={t("dataIngestion.reportExtractionModes.agent.title")}
          >
            <Space direction="vertical" size={12}>
              <Alert
                description={t("dataIngestion.reportExtractionModes.agent.pageHint")}
                message={t("dataIngestion.reportExtractionModes.agent.pageTitle")}
                showIcon
                type="info"
              />
              <Space direction="vertical" size={4}>
                <Typography.Text>
                  {t("reportGraph.space.label")}：{spaceName || spaceId}
                </Typography.Text>
                <Typography.Text>
                  {t("reportGraph.graphCollection.label")}：
                  {t("dataIngestion.reportExtractionModes.agent.selectOnPage")}
                </Typography.Text>
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.ruleLabel")}：
                  {t("dataIngestion.reportExtractionModes.agent.rules")}
                </Typography.Text>
              </Space>
            </Space>
          </Card>
        ) : (
          <Card
            loading={loadingGraphs}
            title={
              <Space>
                <ApartmentOutlined />
                <span>{t("dataIngestion.reportExtractionModes.noAgent.formTitle")}</span>
              </Space>
            }
          >
            <Form layout="vertical">
              <Form.Item label={t("reportGraph.space.label")}>
                <Typography.Text>{spaceName || spaceId}</Typography.Text>
              </Form.Item>
              <Form.Item label={t("reportGraph.graphCollection.label")} required>
                <Select
                  onChange={(value) => {
                    setGraphId(value);
                    setResult(null);
                  }}
                  options={graphs.map((graph) => ({
                    label: t("reportGraph.graphCollection.option", {
                      name: graph.name,
                      count: graph.report_count,
                    }),
                    value: graph.id,
                  }))}
                  placeholder={t("reportGraph.graphCollection.placeholder")}
                  value={graphId || undefined}
                />
              </Form.Item>
              <Form.Item label={t("dataIngestion.reportExtractionModes.noAgent.documentOperation")}>
                <Select
                  onChange={(value: "new" | "update") => {
                    setDocumentOperation(value);
                    setTargetReportId("");
                    setResult(null);
                  }}
                  options={[
                    {
                      label: t("dataIngestion.reportExtractionModes.noAgent.operationNew"),
                      value: "new",
                    },
                    {
                      label: t("dataIngestion.reportExtractionModes.noAgent.operationUpdate"),
                      value: "update",
                    },
                  ]}
                  value={documentOperation}
                />
              </Form.Item>
              {documentOperation === "update" ? (
                <Form.Item
                  extra={t("dataIngestion.reportExtractionModes.noAgent.updateTargetHint")}
                  label={t("dataIngestion.reportExtractionModes.noAgent.updateTarget")}
                  required
                >
                  <Select
                    onChange={setTargetReportId}
                    optionFilterProp="label"
                    options={reportOptions.map((report) => ({
                      label: `${report.title} · ${report.id}`,
                      value: report.id,
                    }))}
                    placeholder={t(
                      "dataIngestion.reportExtractionModes.noAgent.updateTargetPlaceholder",
                    )}
                    showSearch
                    value={targetReportId || undefined}
                  />
                </Form.Item>
              ) : null}
              <Form.Item label={t("reportGraph.rules.templateConfigTitle")}>
                <Space direction="vertical" size={8} style={{ width: "100%" }}>
                  <Typography.Text type="secondary">
                    {t("reportGraph.rules.templateConfigHint")}
                  </Typography.Text>
                  {defaultRule ? (
                    <Typography.Text type="secondary">
                      {t("reportGraph.rules.systemDefaultSummary", {
                        name: defaultRule.name,
                        version: defaultRule.version,
                        checksum: defaultRule.checksum.slice(0, 12),
                      })}
                    </Typography.Text>
                  ) : null}
                  {REPORT_RULE_CATEGORIES.map((category) => {
                    const isSpreadsheet = category === "spreadsheet_table";
                    const categoryFiles = files.filter((file) => fileCategory(file) === category);
                    const selected = selectedRulesByCategory[category];
                    return (
                      <div
                        key={category}
                        style={{
                          alignItems: "center",
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 12,
                          width: "100%",
                        }}
                      >
                        <div style={{ minWidth: 190 }}>
                          <Typography.Text strong>
                            {t(reportRuleCategoryLabelKey(category))}
                          </Typography.Text>
                          <br />
                          <Typography.Text style={{ fontSize: 12 }} type="secondary">
                            {categoryFiles.length
                              ? categoryFiles.map((file) => file.name).join("、")
                              : t("reportGraph.rules.applicableTypes", {
                                  types:
                                    category === "document"
                                      ? "txt / md / docx / pdf"
                                      : category === "annotated_image"
                                        ? "jpg / png / webp / bmp / tiff"
                                        : "csv / xlsx / xlsm",
                                })}
                          </Typography.Text>
                        </div>
                        <Select
                          allowClear
                          data-testid={`no-agent-rule-select-${category}`}
                          loading={loadingRules}
                          options={[
                            {
                              disabled: isSpreadsheet,
                              label: isSpreadsheet
                                ? t("dataIngestion.reportExtractionModes.noAgent.noDefaultMapping")
                                : t(
                                    "dataIngestion.reportExtractionModes.noAgent.defaultRuleOption",
                                  ),
                              value: "",
                            },
                            ...profilesByCategory[category].map((profile) => {
                              const compatible =
                                categoryFiles.length === 0 ||
                                categoryFiles.every((file) =>
                                  profileCompatibleWithFiles(
                                    profile,
                                    [file],
                                    zipAnalysis,
                                    tableFiles.includes(file) ? tableTypeForFile(file) : "",
                                  ),
                                );
                              const fingerprintMatches = categoryFiles.some((file) => {
                                const fingerprint = inspectionHeaderFingerprint(
                                  file,
                                  fileInspections,
                                );
                                return Boolean(
                                  fingerprint && fingerprint === profile.header_fingerprint,
                                );
                              });
                              return {
                                disabled: !compatible,
                                label: `${profile.name} · ${ruleAdapterLabel(profile)} · ${
                                  profile.application_mode || "extend"
                                }${
                                  fingerprintMatches
                                    ? ` · ${t("dataIngestion.reportExtractionModes.noAgent.headerMatched")}`
                                    : ""
                                }${
                                  compatible
                                    ? ""
                                    : ` · ${t("dataIngestion.reportExtractionModes.noAgent.incompatibleRule")}`
                                }`,
                                value: profile.id,
                              };
                            }),
                          ]}
                          placeholder={
                            isSpreadsheet
                              ? t("reportGraph.rules.templateNoMappingPlaceholder")
                              : t("reportGraph.rules.templateDefaultOption")
                          }
                          style={{ flex: 1, minWidth: 260 }}
                          value={selected ? selected.id : isSpreadsheet ? undefined : ""}
                          onChange={(value) => {
                            setRuleAssignments((current) => {
                              const next = { ...current };
                              if (value) {
                                next[category] = value;
                              } else {
                                delete next[category];
                              }
                              return next;
                            });
                            setResult(null);
                          }}
                        />
                        <Space size={6} wrap>
                          {selected ? (
                            <>
                              <Tag color="green">{t("reportGraph.rules.templateUserSource")}</Tag>
                              <Typography.Text type="secondary">
                                {selected.version || "-"}
                              </Typography.Text>
                              <Typography.Text code>
                                {(selected.checksum || "").slice(0, 12) || "-"}
                              </Typography.Text>
                            </>
                          ) : isSpreadsheet ? (
                            <>
                              <Tag color="orange">
                                {t("reportGraph.rules.templateDefaultNoMappingOption")}
                              </Tag>
                              <Typography.Text type="secondary">
                                {t("reportGraph.rules.templateScope")}
                              </Typography.Text>
                            </>
                          ) : (
                            <Tag color="blue">{t("reportGraph.rules.templateDefaultOption")}</Tag>
                          )}
                        </Space>
                      </div>
                    );
                  })}
                  <Space wrap>
                    <Upload
                      accept=".json,.yaml,.yml"
                      beforeUpload={(file) => uploadStructuredRule(file)}
                      disabled={uploadingRule}
                      maxCount={1}
                      showUploadList={false}
                    >
                      <Button icon={<UploadOutlined />} loading={uploadingRule}>
                        {t("dataIngestion.reportExtractionModes.noAgent.uploadRule")}
                      </Button>
                    </Upload>
                    <Button
                      loading={downloadingRule === "yaml"}
                      onClick={() => void downloadRuleTemplate("yaml")}
                    >
                      {t("dataIngestion.reportExtractionModes.noAgent.downloadYamlRule")}
                    </Button>
                    <Button
                      loading={downloadingRule === "json"}
                      onClick={() => void downloadRuleTemplate("json")}
                    >
                      {t("dataIngestion.reportExtractionModes.noAgent.downloadJsonRule")}
                    </Button>
                    <Button
                      loading={downloadingAdapterRule}
                      onClick={() => void downloadAdapterRuleTemplate()}
                    >
                      {t("dataIngestion.reportExtractionModes.noAgent.downloadAdapterRule")}
                    </Button>
                    <Button
                      disabled={!previewRuleForSingleFile || files.length !== 1}
                      loading={previewingRule}
                      onClick={() => void previewSelectedRule()}
                    >
                      {previewingRule
                        ? t("dataIngestion.reportExtractionModes.noAgent.previewingRule")
                        : t("dataIngestion.reportExtractionModes.noAgent.previewRule")}
                    </Button>
                    {genericTableFiles.length > 0 ? (
                      <Button
                        disabled={files.length !== 1 || !currentColumns.length}
                        icon={<ApartmentOutlined />}
                        onClick={openMappingBuilder}
                        type={needsGenericMapping ? "primary" : "default"}
                      >
                        {t("dataIngestion.reportExtractionModes.noAgent.openMappingBuilder")}
                      </Button>
                    ) : null}
                    <Button onClick={() => setRulesDrawerOpen(true)}>
                      {t("dataIngestion.reportExtractionModes.noAgent.manageRules")}
                    </Button>
                  </Space>
                  {genericTableFiles.length > 0 && files.length !== 1 && needsGenericMapping ? (
                    <Typography.Text type="warning">
                      {t("dataIngestion.reportExtractionModes.noAgent.mappingSingleFile")}
                    </Typography.Text>
                  ) : null}
                  <Typography.Text type="secondary">
                    {t("dataIngestion.reportExtractionModes.noAgent.rulePickerHint")}
                  </Typography.Text>
                </Space>
              </Form.Item>
              <Form.Item label={t("dataIngestion.reportExtractionModes.noAgent.file")}>
                <Upload.Dragger
                  accept={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
                  beforeUpload={(nextFile, fileList) => {
                    const batch = fileList?.length ? fileList : [nextFile];
                    if (batch[0]?.uid !== nextFile.uid) {
                      return Upload.LIST_IGNORE;
                    }
                    const known = new Set(files.map((item) => fileKey(item)));
                    const additions = batch.filter((file) => !known.has(fileKey(file)));
                    if (additions.length) {
                      setFiles((current) => {
                        const currentKeys = new Set(current.map((item) => fileKey(item)));
                        return [
                          ...current,
                          ...additions.filter((file) => !currentKeys.has(fileKey(file))),
                        ];
                      });
                      void inspectSelectedFiles(additions);
                    }
                    setResult(null);
                    return Upload.LIST_IGNORE;
                  }}
                  disabled={submitting}
                  multiple
                  showUploadList={false}
                >
                  <p className="ant-upload-drag-icon">
                    <CloudUploadOutlined />
                  </p>
                  <p className="ant-upload-text">
                    {t("dataIngestion.reportExtractionModes.noAgent.uploadHint")}
                  </p>
                  <p className="ant-upload-hint">
                    {t("dataIngestion.reportExtractionModes.noAgent.batchHint", {
                      count: requestFileLimit,
                    })}
                  </p>
                </Upload.Dragger>
                {files.length ? (
                  <Space direction="vertical" size={4} style={{ marginTop: 10, width: "100%" }}>
                    {files.map((selected, index) => (
                      <Space key={`${selected.name}-${selected.lastModified}-${index}`} wrap>
                        <FileTextOutlined />
                        <Typography.Text>{selected.name}</Typography.Text>
                        <Typography.Text type="secondary">
                          {(selected.size / 1024).toFixed(1)} KB
                        </Typography.Text>
                        <Button
                          danger
                          onClick={() => {
                            const key = fileKey(selected);
                            setFiles((current) =>
                              current.filter((_, currentIndex) => currentIndex !== index),
                            );
                            setFileInspections((current) => {
                              const next = { ...current };
                              delete next[key];
                              return next;
                            });
                            setRulePreview(null);
                          }}
                          size="small"
                          type="link"
                        >
                          {t("dataIngestion.actions.remove")}
                        </Button>
                      </Space>
                    ))}
                  </Space>
                ) : null}
              </Form.Item>
              {tableFiles.length ? (
                <Form.Item
                  extra={t("dataIngestion.reportExtractionModes.noAgent.tableTypeHint")}
                  label={t("dataIngestion.reportExtractionModes.noAgent.tableType")}
                  required
                >
                  <Space direction="vertical" size={8} style={{ width: "100%" }}>
                    {tableFiles.length > 1 ? (
                      <Typography.Text type="secondary">
                        {t("dataIngestion.agent.tableTypePerFileHint")}
                      </Typography.Text>
                    ) : null}
                    {tableFiles.map((file, index) => {
                      const key = fileKey(file);
                      return (
                        <Space key={`${key}-table-type`} size={8} wrap>
                          {tableFiles.length > 1 ? (
                            <Typography.Text>{file.name}</Typography.Text>
                          ) : null}
                          <Select<ReportExtractionTableType>
                            data-testid={
                              index === 0
                                ? "no-agent-table-type-select"
                                : `no-agent-table-type-select-${index}`
                            }
                            onChange={(value) => {
                              setReportTableTypes((current) => ({
                                ...current,
                                [key]: value,
                              }));
                              setRulePreview(null);
                              setResult(null);
                            }}
                            options={[
                              {
                                label: t(
                                  "dataIngestion.reportExtractionModes.noAgent.tableTypeShooting",
                                ),
                                value: "shooting_bulletin",
                              },
                              {
                                label: t(
                                  "dataIngestion.reportExtractionModes.noAgent.tableTypeSpreadsheet",
                                ),
                                value: "spreadsheet_table",
                              },
                            ]}
                            placeholder={t(
                              "dataIngestion.reportExtractionModes.noAgent.tableTypePlaceholder",
                            )}
                            style={{ minWidth: 240 }}
                            value={tableTypeForFile(file) || undefined}
                          />
                        </Space>
                      );
                    })}
                  </Space>
                </Form.Item>
              ) : null}
              {files.length === 1 && singleInspection ? (
                <Card
                  size="small"
                  style={{ marginBottom: 12 }}
                  title={t("dataIngestion.reportExtractionModes.noAgent.fileInfoTitle")}
                >
                  {singleInspection.status === "ready" && singleInspection.inspection ? (
                    <Space direction="vertical" size={4} style={{ width: "100%" }}>
                      <Space wrap>
                        <Tag>{singleInspection.inspection.file_type}</Tag>
                        <Tag>
                          {t("dataIngestion.reportExtractionModes.noAgent.previewType")}：
                          {singleInspection.inspection.preview_type}
                        </Tag>
                        {singleInspection.inspection.sheets.length ? (
                          <Tag>
                            {t("dataIngestion.reportExtractionModes.noAgent.sheetCount", {
                              count: singleInspection.inspection.sheets.length,
                            })}
                          </Tag>
                        ) : null}
                      </Space>
                      {singleInspection.inspection.columns.length ? (
                        <Typography.Text type="secondary">
                          {t("dataIngestion.reportExtractionModes.noAgent.headers")}：
                          {singleInspection.inspection.columns.join("、")}
                        </Typography.Text>
                      ) : null}
                      {singleInspection.inspection.rows.length ? (
                        <pre
                          style={{
                            margin: 0,
                            maxHeight: 120,
                            overflow: "auto",
                            whiteSpace: "pre-wrap",
                            fontSize: 12,
                          }}
                        >
                          {JSON.stringify(singleInspection.inspection.rows.slice(0, 3), null, 2)}
                        </pre>
                      ) : null}
                    </Space>
                  ) : singleInspection.status === "failed" ? (
                    <Typography.Text type="danger">{singleInspection.error}</Typography.Text>
                  ) : (
                    <Space size={6}>
                      <Spin size="small" />
                      <Typography.Text type="secondary">
                        {t("dataIngestion.reportExtractionModes.noAgent.inspectingFile")}
                      </Typography.Text>
                    </Space>
                  )}
                </Card>
              ) : null}
              {mixedZipFiles.length ? (
                <Alert
                  description={t(
                    "dataIngestion.reportExtractionModes.noAgent.mixedZipDescription",
                    {
                      files: mixedZipFiles.map((file) => file.name).join("、"),
                    },
                  )}
                  message={t("dataIngestion.reportExtractionModes.noAgent.mixedZipTitle")}
                  showIcon
                  style={{ marginBottom: 12 }}
                  type="error"
                />
              ) : null}
              <Card
                size="small"
                title={t("dataIngestion.reportExtractionModes.noAgent.ruleCardTitle")}
              >
                <Space direction="vertical" size={6} style={{ width: "100%" }}>
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.ruleMode")}：{" "}
                    {t("dataIngestion.reportExtractionModes.noAgent.ruleModeValue")}
                  </Typography.Text>
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.fileType")}：{" "}
                    {selectedFileTypes.length ? selectedFileTypes.join(" / ") : "-"}
                  </Typography.Text>
                  {REPORT_RULE_CATEGORIES.map((category) => {
                    const selected = selectedRulesByCategory[category];
                    const isSpreadsheet = category === "spreadsheet_table";
                    if (!selected && !isSpreadsheet) {
                      return null;
                    }
                    return (
                      <Space key={`${category}-summary`} size={6} wrap>
                        <Typography.Text strong>
                          {t(reportRuleCategoryLabelKey(category))}：
                        </Typography.Text>
                        {selected ? (
                          <>
                            <Tag color="green">
                              {t("dataIngestion.reportExtractionModes.noAgent.userRuleSource")}
                            </Tag>
                            <Typography.Text>{selected.name}</Typography.Text>
                            <Typography.Text code>{selected.version || "-"}</Typography.Text>
                            <Typography.Text code>
                              {(selected.checksum || "").slice(0, 12) || "-"}
                            </Typography.Text>
                          </>
                        ) : (
                          <Tag color="orange">
                            {t("dataIngestion.reportExtractionModes.noAgent.noDefaultMapping")}
                          </Tag>
                        )}
                      </Space>
                    );
                  })}
                  <Typography.Text>
                    {t("reportGraph.rules.systemDefaultLabel")}：
                    <Typography.Text code>
                      {defaultRule?.name ||
                        t("dataIngestion.reportExtractionModes.noAgent.ruleProfileValue")}
                    </Typography.Text>
                    {" · "}
                    <Typography.Text code>{defaultRule?.version || "-"}</Typography.Text>
                  </Typography.Text>
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.engineVersion")}：
                    <Typography.Text code>
                      {t("dataIngestion.reportExtractionModes.noAgent.engineVersionValue")}
                    </Typography.Text>
                  </Typography.Text>
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.supportedEntities")}：
                    {t("dataIngestion.reportExtractionModes.noAgent.supportedEntitiesValue")}
                  </Typography.Text>
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.supportedRelations")}：
                    {t("dataIngestion.reportExtractionModes.noAgent.supportedRelationsValue")}
                  </Typography.Text>
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.supportedEvents")}：
                    {t("dataIngestion.reportExtractionModes.noAgent.supportedEventsValue")}
                  </Typography.Text>
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.ocr")}：
                    {t("dataIngestion.reportExtractionModes.noAgent.ocrValue")}
                  </Typography.Text>
                </Space>
              </Card>
              {rulePreview ? (
                <Card
                  size="small"
                  style={{ marginTop: 12 }}
                  title={t("dataIngestion.reportExtractionModes.noAgent.previewResult")}
                >
                  <Space direction="vertical" size={6} style={{ width: "100%" }}>
                    <Space wrap>
                      <Tag color="blue">
                        {rulePreview.rule.adapter} · {rulePreview.rule.application_mode}
                      </Tag>
                      <Tag>
                        {t("dataIngestion.reportExtractionModes.noAgent.previewEvents")}{" "}
                        {rulePreview.counts.events}
                      </Tag>
                      {rulePreview.counts.entities !== undefined ? (
                        <Tag>
                          {t("dataIngestion.reportExtractionModes.noAgent.previewEntities")}{" "}
                          {rulePreview.counts.entities}
                        </Tag>
                      ) : null}
                      <Tag>
                        {t("dataIngestion.reportExtractionModes.noAgent.previewMentions")}{" "}
                        {rulePreview.counts.mentions}
                      </Tag>
                      <Tag>
                        {t("dataIngestion.reportExtractionModes.noAgent.previewRelations")}{" "}
                        {rulePreview.counts.relations}
                      </Tag>
                      {rulePreview.counts.dedup !== undefined ? (
                        <Tag>
                          {t("dataIngestion.reportExtractionModes.noAgent.previewDedup")}{" "}
                          {rulePreview.counts.dedup}
                        </Tag>
                      ) : null}
                      {rulePreview.counts.skipped_rows !== undefined ? (
                        <Tag>
                          {t("dataIngestion.reportExtractionModes.noAgent.previewSkippedRows")}{" "}
                          {rulePreview.counts.skipped_rows}
                        </Tag>
                      ) : null}
                      <Typography.Text code>
                        {rulePreview.rule.checksum.slice(0, 12)}
                      </Typography.Text>
                    </Space>
                    {previewHeaderSummary(rulePreview.metadata) ? (
                      <Typography.Text type="secondary">
                        {t("dataIngestion.reportExtractionModes.noAgent.previewRecognizedHeaders")}
                        ：{previewHeaderSummary(rulePreview.metadata)}
                      </Typography.Text>
                    ) : null}
                    {previewMappedColumns(rulePreview.metadata) ? (
                      <Typography.Text type="secondary">
                        {t("dataIngestion.reportExtractionModes.noAgent.previewMappedColumns")}：
                        {previewMappedColumns(rulePreview.metadata)}
                      </Typography.Text>
                    ) : null}
                    {previewMissingColumns(rulePreview.metadata) ? (
                      <Typography.Text type="warning">
                        {t("dataIngestion.reportExtractionModes.noAgent.previewMissingColumns")}：
                        {previewMissingColumns(rulePreview.metadata)}
                      </Typography.Text>
                    ) : null}
                    {rulePreview.warnings.slice(0, 5).map((warning, index) => (
                      <Typography.Text key={`${warning.code || "warning"}-${index}`} type="warning">
                        {warning.code || "warning"}：{warning.message || ""}
                      </Typography.Text>
                    ))}
                    {rulePreview.samples.slice(0, 3).map((sample) => (
                      <div key={sample.record_id}>
                        <Typography.Text strong>{sample.title}</Typography.Text>
                        {sample.location_key ? (
                          <Tag style={{ marginLeft: 8 }} color="cyan">
                            {sample.location_key}
                          </Tag>
                        ) : null}
                        <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
                          {sample.mentions.map((item) => item.surface).join("、")}
                        </Typography.Text>
                      </div>
                    ))}
                  </Space>
                </Card>
              ) : null}
              {error ? (
                <Alert
                  message={t("dataIngestion.reportExtractionModes.noAgent.failed")}
                  description={error}
                  showIcon
                  style={{ marginTop: 12 }}
                  type="error"
                />
              ) : null}
              <Space style={{ marginTop: 16 }} wrap>
                <Button
                  disabled={
                    !files.length ||
                    !graphId ||
                    submitting ||
                    mixedZipFiles.length > 0 ||
                    missingTableTypeFiles.length > 0 ||
                    needsGenericMapping ||
                    invalidRuleFiles.length > 0
                  }
                  loading={submitting}
                  onClick={() => void submitNoAgent()}
                  type="primary"
                >
                  {t("dataIngestion.reportExtractionModes.noAgent.submit")}
                </Button>
                <Button icon={<ApartmentOutlined />} onClick={() => void loadGraphs()}>
                  {t("reportGraph.graphCollection.refresh")}
                </Button>
              </Space>
            </Form>
            {result ? (
              <Card
                size="small"
                style={{ marginTop: 16 }}
                title={t("dataIngestion.reportExtractionModes.noAgent.taskTitle")}
              >
                <Space direction="vertical" size={4}>
                  <Typography.Text>
                    {t("reportGraph.batchId")}：
                    <Typography.Text code>{result.batch_id}</Typography.Text>
                  </Typography.Text>
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.queueBoundary", {
                      files: result.max_files,
                      concurrency: result.concurrency,
                    })}
                  </Typography.Text>
                  {result.rule ? (
                    <Typography.Text>
                      {t("dataIngestion.reportExtractionModes.noAgent.resultRule")}：
                      <Typography.Text code>{result.rule.version}</Typography.Text>
                      {" · "}
                      {result.rule.application_mode}
                    </Typography.Text>
                  ) : null}
                  {result.items.map((item) => (
                    <Space key={`${item.index}-${item.filename}`} wrap>
                      <Tag color={item.status === "accepted" ? "green" : "red"}>
                        {t(
                          `dataIngestion.reportExtractionModes.noAgent.resultStatuses.${item.status}`,
                          { defaultValue: item.status },
                        )}
                      </Tag>
                      <Typography.Text>{item.filename}</Typography.Text>
                      {item.run_id ? <Typography.Text code>{item.run_id}</Typography.Text> : null}
                      {item.rule ? (
                        <Typography.Text type="secondary">
                          {item.rule.source === "user"
                            ? item.rule.version
                            : `${t(
                                "dataIngestion.reportExtractionModes.noAgent.defaultRuleSource",
                              )} · ${item.rule.version}`}
                        </Typography.Text>
                      ) : null}
                      {item.error ? (
                        <Typography.Text type="danger">{item.error}</Typography.Text>
                      ) : null}
                    </Space>
                  ))}
                </Space>
                <Button
                  icon={<ApartmentOutlined />}
                  onClick={() => {
                    const first = result.items.find((item) => item.status === "accepted");
                    if (first) {
                      onOpenReportGraph(graphId, first.report_id);
                    }
                  }}
                  type="link"
                >
                  {t("dataIngestion.reportExtractionModes.noAgent.openResult")}
                </Button>
              </Card>
            ) : null}
          </Card>
        )}
        {mode === "no_agent" && loadingGraphs && !graphs.length ? (
          <Space>
            <Spin size="small" />
            <Typography.Text type="secondary">
              {t("dataIngestion.reportExtractionModes.noAgent.loadingGraphs")}
            </Typography.Text>
          </Space>
        ) : null}
      </Space>
      <Drawer
        destroyOnHidden
        onClose={() => setRulesDrawerOpen(false)}
        open={rulesDrawerOpen}
        title={t("dataIngestion.reportExtractionModes.noAgent.manageRules")}
        width={960}
      >
        <ReportExtractionRulesPanel
          mode="no_agent"
          onChanged={() => loadRules()}
          spaceId={spaceId}
        />
      </Drawer>
      <Modal
        destroyOnHidden
        footer={
          <Space>
            <Button onClick={() => setMappingOpen(false)}>{t("reportGraph.actions.cancel")}</Button>
            <Button loading={mappingBusy} onClick={() => void generateMappingPreview()}>
              {t("dataIngestion.reportExtractionModes.noAgent.mappingGeneratePreview")}
            </Button>
            <Button
              disabled={!mappingDraft}
              loading={savingMappedRule}
              onClick={() => void saveMappedRule()}
              type="primary"
            >
              {t("dataIngestion.reportExtractionModes.noAgent.mappingSaveRule")}
            </Button>
          </Space>
        }
        onCancel={() => setMappingOpen(false)}
        open={mappingOpen}
        title={t("dataIngestion.reportExtractionModes.noAgent.mappingBuilderTitle")}
        width={900}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert
            description={t("dataIngestion.reportExtractionModes.noAgent.mappingRuleRequired")}
            message={t("dataIngestion.reportExtractionModes.noAgent.mappingBuilderTitle")}
            showIcon
            type="info"
          />
          <Form layout="vertical">
            <Form.Item label={t("dataIngestion.reportExtractionModes.noAgent.mappingName")}>
              <Input
                onChange={(event) => {
                  setMappingName(event.target.value);
                  setMappingDraft(null);
                  setMappingPreview(null);
                }}
                value={mappingName}
              />
            </Form.Item>
            <Space align="start" wrap>
              <Form.Item
                label={t("dataIngestion.reportExtractionModes.noAgent.mappingPattern")}
                style={{ width: 260 }}
              >
                <Select<MappingPattern>
                  onChange={(value) => {
                    setMappingPattern(value);
                    setMappingDraft(null);
                    setMappingPreview(null);
                  }}
                  options={[
                    {
                      label: t(
                        "dataIngestion.reportExtractionModes.noAgent.mappingPatternActivity",
                      ),
                      value: "activity_record",
                    },
                    {
                      label: t("dataIngestion.reportExtractionModes.noAgent.mappingPatternEntity"),
                      value: "entity_list",
                    },
                    {
                      label: t(
                        "dataIngestion.reportExtractionModes.noAgent.mappingPatternRelation",
                      ),
                      value: "relation_table",
                    },
                    {
                      label: t("dataIngestion.reportExtractionModes.noAgent.mappingPatternCross"),
                      value: "cross_table",
                    },
                  ]}
                  value={mappingPattern}
                />
              </Form.Item>
              {mappingSheetOptions.length > 1 ? (
                <Form.Item
                  label={t("dataIngestion.reportExtractionModes.noAgent.mappingSheet")}
                  style={{ width: 260 }}
                >
                  <Select
                    onChange={(value) => {
                      setMappingSheet(value || "");
                      setMappingDraft(null);
                      setMappingPreview(null);
                    }}
                    options={mappingSheetOptions}
                    value={mappingSheet || undefined}
                  />
                </Form.Item>
              ) : null}
              <Form.Item
                label={t("dataIngestion.reportExtractionModes.noAgent.mappingHeaderRow")}
                style={{ width: 140 }}
              >
                <InputNumber
                  min={1}
                  onChange={(value) => {
                    setMappingHeaderRow(Number(value || 1));
                    setMappingDraft(null);
                    setMappingPreview(null);
                  }}
                  value={mappingHeaderRow}
                />
              </Form.Item>
            </Space>
            <Space align="start" wrap size={16}>
              {mappingPattern === "activity_record" || mappingPattern === "cross_table" ? (
                <>
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingShip"),
                    "ship",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingUnit"),
                    "unit",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingLocation"),
                    "location",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingStart"),
                    "start",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingEnd"),
                    "end",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingActivity"),
                    "activity",
                  )}
                </>
              ) : null}
              {mappingPattern === "entity_list" ? (
                <>
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingEntityName"),
                    "entity_name",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingUnit"),
                    "unit",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingLocation"),
                    "location",
                  )}
                </>
              ) : null}
              {mappingPattern === "relation_table" ? (
                <>
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingSubject"),
                    "subject",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingObject"),
                    "object",
                  )}
                  {mappingHeaderSelect(
                    t("dataIngestion.reportExtractionModes.noAgent.mappingTime"),
                    "time",
                  )}
                </>
              ) : null}
              {mappingPattern !== "entity_list" ? (
                <Form.Item
                  label={t("dataIngestion.reportExtractionModes.noAgent.mappingPredicate")}
                  style={{ minWidth: 180 }}
                >
                  <Select
                    onChange={(value) => {
                      setMappingPredicate(value);
                      setMappingDraft(null);
                      setMappingPreview(null);
                    }}
                    options={["位于", "驻泊", "驶往", "隶属", "巡逻", "部署", "参与"].map(
                      (value) => ({ label: value, value }),
                    )}
                    value={mappingPredicate}
                  />
                </Form.Item>
              ) : null}
              {mappingPattern === "cross_table" ? (
                <>
                  <Form.Item
                    label={t("dataIngestion.reportExtractionModes.noAgent.mappingLookupSheet")}
                    style={{ minWidth: 220 }}
                  >
                    <Select
                      allowClear
                      onChange={(value) => {
                        setMappingLookupSheet(value || "");
                        setMappingLookupColumns([]);
                        setMappingDraft(null);
                        setMappingPreview(null);
                      }}
                      options={mappingSheetOptions.filter(
                        (option) => option.value !== mappingSheet,
                      )}
                      value={mappingLookupSheet || undefined}
                    />
                  </Form.Item>
                  <Form.Item
                    label={t("dataIngestion.reportExtractionModes.noAgent.mappingLookupColumns")}
                    style={{ minWidth: 240 }}
                  >
                    <Select
                      mode="multiple"
                      onChange={(values) => {
                        setMappingLookupColumns(values);
                        setMappingDraft(null);
                        setMappingPreview(null);
                      }}
                      options={lookupSheetColumns.map((column) => ({
                        label: column,
                        value: column,
                      }))}
                      value={mappingLookupColumns}
                    />
                  </Form.Item>
                </>
              ) : null}
            </Space>
          </Form>
          {mappingPreview ? (
            <Card
              size="small"
              title={t("dataIngestion.reportExtractionModes.noAgent.mappingRulePreview")}
            >
              <Space direction="vertical" size={6} style={{ width: "100%" }}>
                <Space wrap>
                  <Tag color="blue">
                    {t("dataIngestion.reportExtractionModes.noAgent.adapterSpreadsheetTable")}
                  </Tag>
                  <Tag>
                    {t("dataIngestion.reportExtractionModes.noAgent.previewEvents")}{" "}
                    {mappingPreview.counts.events}
                  </Tag>
                  <Tag>
                    {t("dataIngestion.reportExtractionModes.noAgent.previewEntities")}{" "}
                    {mappingPreview.counts.entities ?? mappingPreview.counts.mentions}
                  </Tag>
                  <Tag>
                    {t("dataIngestion.reportExtractionModes.noAgent.previewRelations")}{" "}
                    {mappingPreview.counts.relations}
                  </Tag>
                  <Tag>
                    {t("dataIngestion.reportExtractionModes.noAgent.previewDedup")}{" "}
                    {mappingPreview.counts.dedup ?? 0}
                  </Tag>
                  <Tag>
                    {t("dataIngestion.reportExtractionModes.noAgent.previewSkippedRows")}{" "}
                    {mappingPreview.counts.skipped_rows ?? 0}
                  </Tag>
                </Space>
                {previewHeaderSummary(mappingPreview.metadata) ? (
                  <Typography.Text type="secondary">
                    {t("dataIngestion.reportExtractionModes.noAgent.previewRecognizedHeaders")}：
                    {previewHeaderSummary(mappingPreview.metadata)}
                  </Typography.Text>
                ) : null}
                {previewMappedColumns(mappingPreview.metadata) ? (
                  <Typography.Text type="secondary">
                    {t("dataIngestion.reportExtractionModes.noAgent.previewMappedColumns")}：
                    {previewMappedColumns(mappingPreview.metadata)}
                  </Typography.Text>
                ) : null}
                {previewMissingColumns(mappingPreview.metadata) ? (
                  <Typography.Text type="warning">
                    {t("dataIngestion.reportExtractionModes.noAgent.previewMissingColumns")}：
                    {previewMissingColumns(mappingPreview.metadata)}
                  </Typography.Text>
                ) : null}
                {mappingDraft?.warnings.slice(0, 6).map((warning, index) => (
                  <Typography.Text key={`${warning}-${index}`} type="warning">
                    {warning}
                  </Typography.Text>
                ))}
              </Space>
            </Card>
          ) : null}
        </Space>
      </Modal>
    </>
  );
}
