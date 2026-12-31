/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { AxiosRequestConfig } from "axios";

import { http } from "@/framework/request/http";
import {
  sanitizeDownloadFilename,
  triggerBrowserDownload,
} from "@/framework/download/file-download";
import type {
  AssertionView,
  DeadLetterView,
  EntityAlignmentView,
  EntityDetail,
  EntityMentionView,
  EntityView,
  EventView,
  EventAlignmentView,
  FactRevisionPage,
  HardCaseView,
  LexiconTermView,
  PageResult,
  ProjectionHistoryItem,
  ReportExportTask,
  ReportDetail,
  ReportGraphCapabilities,
  ReportGraphCollection,
  ReportGraphRuleCatalog,
  ReportGraphRulePackage,
  ReportGraphStatus,
  ReportExtractionRuleMode,
  ReportExtractionTableType,
  ReportRulePreview,
  ReportDerivedState,
  ReportGraphRuleProfile,
  ReportGraphSpace,
  ReportSourceText,
  ReportSummary,
  ReportAdapterRuleDraft,
  SubgraphView,
  SyncOverview,
  TimelineResult,
} from "@/modules/report-graph/types/report-graph";

const DATA_INGESTION_PREFIX = "/data-ingestion";
const PREFIX = `${DATA_INGESTION_PREFIX}/report-graph`;
const ACTIVE_SPACE_KEY = "report-graph.active-space";
const ACTIVE_GRAPH_PREFIX = "report-graph.active-graph.";
export const REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT = "report-graph:collections-changed";

let activeSpaceId = "";
let activeGraphId = "";

function selectedSpaceId() {
  if (activeSpaceId) {
    return activeSpaceId;
  }
  if (typeof window === "undefined") {
    return "";
  }
  return (
    window.localStorage.getItem(ACTIVE_SPACE_KEY) ||
    window.localStorage.getItem("data-ingestion.active-space") ||
    ""
  );
}

export type ReportGraphRequestScope = {
  spaceId: string;
  graphId?: string;
};

function scopedConfig(
  config: AxiosRequestConfig = {},
  scope: ReportGraphRequestScope = { spaceId: selectedSpaceId() },
): AxiosRequestConfig {
  const spaceId = scope.spaceId;
  if (!spaceId) {
    throw new Error("Please select a data space.");
  }
  const graphId = scope.graphId ?? activeGraphId;
  return {
    ...config,
    headers: {
      ...config.headers,
      "x-data-ingestion-space": spaceId,
      ...(graphId ? { "x-data-ingestion-graph": graphId } : {}),
    },
  };
}

const scopedHttp = {
  get: <T>(url: string, config?: AxiosRequestConfig) => http.get<T>(url, scopedConfig(config)),
  post: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    http.post<T>(url, data, scopedConfig(config)),
  put: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    http.put<T>(url, data, scopedConfig(config)),
  delete: <T = unknown>(url: string, config?: AxiosRequestConfig) =>
    http.delete<T>(url, scopedConfig(config)),
};

const scopedHttpFor = (scope: ReportGraphRequestScope) => ({
  get: <T>(url: string, config?: AxiosRequestConfig) =>
    http.get<T>(url, scopedConfig(config, scope)),
  post: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    http.post<T>(url, data, scopedConfig(config, scope)),
});

export type ReportIngestPayload = {
  file: File;
  graphId?: string;
  documentKey?: string;
  targetReportId?: string;
  title?: string;
  reportType?: string;
  issuer?: string;
  receiver?: string;
  issuedAt?: string;
  receivedAt?: string;
  classification?: string;
  securityScope?: string;
  extractionMode?: "auto" | "rules";
  ruleProfileId?: string;
  modelVersion?: string;
  modelId?: string;
  modelName?: string;
  tableType?: ReportExtractionTableType | "";
};

export type ReviewPayload = {
  targetType: "entity" | "assertion" | "event" | "time" | "publish";
  targetId: string;
  decision:
    | "approve"
    | "reject"
    | "publish"
    | "withdraw"
    | "correct_type"
    | "correct_direction"
    | "correct_time"
    | "correct_modality";
  reason?: string;
  correction?: Record<string, unknown>;
};

export type BatchReviewPayload = {
  items: Array<{
    targetType: "entity" | "assertion" | "event" | "entity_alignment" | "event_alignment";
    targetId: string;
    candidateId?: string;
  }>;
  decision: "approve" | "reject" | "publish";
  reason?: string;
};

type BatchReviewResponse = {
  processed: number;
  failed: number;
  errors: Array<{
    target_type: string;
    target_id: string;
    candidate_id: string;
    error: string;
  }>;
  results: Array<{
    id: string;
    target_type: string;
    target_id: string;
    decision: string;
    new_status: string;
  }>;
  sync: {
    processed: number;
    succeeded: number;
    skipped: number;
    failed: number;
    dead_lettered: number;
    error?: string;
  };
  saved?: boolean;
};

const MAX_BATCH_REVIEW_REQUEST_ITEMS = 500;

export const reportGraphService = {
  setActiveSpace(spaceId: string) {
    const nextSpaceId = spaceId.trim();
    if (activeSpaceId !== nextSpaceId) {
      activeGraphId = "";
    }
    activeSpaceId = nextSpaceId;
    if (typeof window !== "undefined" && activeSpaceId) {
      window.localStorage.setItem(ACTIVE_SPACE_KEY, activeSpaceId);
      window.localStorage.setItem("data-ingestion.active-space", activeSpaceId);
    }
  },

  setActiveGraph(graphId: string) {
    activeGraphId = graphId.trim();
    if (typeof window !== "undefined" && activeSpaceId) {
      window.localStorage.setItem(`${ACTIVE_GRAPH_PREFIX}${activeSpaceId}`, activeGraphId);
    }
  },

  rememberedGraphId() {
    if (typeof window === "undefined" || !selectedSpaceId()) {
      return "";
    }
    return window.localStorage.getItem(`${ACTIVE_GRAPH_PREFIX}${selectedSpaceId()}`) || "";
  },

  async listSpaces(): Promise<ReportGraphSpace[]> {
    const response = await http.get<ReportGraphSpace[]>(`${DATA_INGESTION_PREFIX}/spaces`);
    return response.data;
  },

  listGraphCollections: (
    options: {
      includeDeleted?: boolean;
    } = {},
  ) =>
    scopedHttp
      .get<ReportGraphCollection[]>(
        `${PREFIX}/graph-collections`,
        options.includeDeleted
          ? {
              params: {
                include_deleted: true,
              },
            }
          : undefined,
      )
      .then((response) => response.data),

  listGraphCollectionsForSpace: (
    spaceId: string,
    options: {
      includeDeleted?: boolean;
    } = {},
  ) =>
    scopedHttpFor({ spaceId })
      .get<ReportGraphCollection[]>(
        `${PREFIX}/graph-collections`,
        options.includeDeleted
          ? {
              params: {
                include_deleted: true,
              },
            }
          : undefined,
      )
      .then((response) => response.data),

  createGraphCollection: (payload: { name: string; description?: string }) =>
    scopedHttp
      .post<ReportGraphCollection>(`${PREFIX}/graph-collections`, payload)
      .then((response) => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT));
        }
        return response.data;
      }),

  capabilities: () =>
    scopedHttp
      .get<ReportGraphCapabilities>(`${PREFIX}/capabilities`)
      .then((response) => response.data),

  getRules: (mode: ReportExtractionRuleMode | "" = "") =>
    scopedHttp
      .get<ReportGraphRuleCatalog>(`${PREFIX}/rules`, mode ? { params: { mode } } : undefined)
      .then((response) => response.data),

  uploadRule: (
    file: File,
    name = "",
    options: {
      confirmedAdapterDraft?: boolean;
      sourceRuleProfileId?: string;
      ruleMode?: ReportExtractionRuleMode;
      tableType?: ReportExtractionTableType | "";
      targetCategory?: string;
      headerFingerprint?: string;
    } = {},
  ) => {
    const body = new FormData();
    body.append("file", file);
    body.append("name", name);
    if (options.confirmedAdapterDraft) {
      body.append("confirmed_adapter_draft", "true");
    }
    if (options.sourceRuleProfileId) {
      body.append("source_rule_profile_id", options.sourceRuleProfileId);
    }
    if (options.ruleMode) {
      body.append("rule_mode", options.ruleMode);
    }
    if (options.tableType) {
      body.append("table_type", options.tableType);
    }
    if (options.targetCategory) {
      body.append("target_category", options.targetCategory);
    }
    if (options.headerFingerprint) {
      body.append("header_fingerprint", options.headerFingerprint);
    }
    return scopedHttp
      .post<ReportGraphRuleProfile>(`${PREFIX}/rules`, body)
      .then((response) => response.data);
  },

  getRuleTemplate: (
    ruleFormat: "yaml" | "json" | "md" = "yaml",
    mode: ReportExtractionRuleMode | "" = "",
  ) =>
    scopedHttp
      .get<ReportGraphRulePackage>(`${PREFIX}/rules/template`, {
        params: { rule_format: ruleFormat, ...(mode ? { mode } : {}) },
      })
      .then((response) => response.data),

  getAdapterRuleTemplate: (
    adapter: "shooting_bulletin" | "annotated_image" | "spreadsheet_table",
    ruleFormat: "yaml" | "json" | "md" = "yaml",
    mode: ReportExtractionRuleMode | "" = "",
  ) =>
    scopedHttp
      .get<ReportGraphRulePackage>(`${PREFIX}/adapter-rules/template`, {
        params: { adapter, rule_format: ruleFormat, ...(mode ? { mode } : {}) },
      })
      .then((response) => response.data),

  getDerivationRuleTemplate: (
    ruleFormat: "yaml" | "json" = "yaml",
    mode: ReportExtractionRuleMode | "" = "",
  ) =>
    scopedHttp
      .get<ReportGraphRulePackage>(`${PREFIX}/derivation-rules/template`, {
        params: { rule_format: ruleFormat, ...(mode ? { mode } : {}) },
      })
      .then((response) => response.data),

  getRulePackage: (
    category:
      "document" | "shooting_bulletin" | "annotated_image" | "spreadsheet_table" | "derivation",
    mode: ReportExtractionRuleMode,
    ruleFormat: "yaml" | "json" | "md" = "yaml",
  ) =>
    scopedHttp
      .get<ReportGraphRulePackage>(`${PREFIX}/rule-packages/${category}`, {
        params: { mode, rule_format: ruleFormat },
      })
      .then((response) => response.data),

  compileAdapterRuleDraft: (
    ruleProfileId: string,
    adapter: "shooting_bulletin" | "annotated_image" | "spreadsheet_table",
    name = "",
    ruleMode: ReportExtractionRuleMode = "agent",
  ) =>
    scopedHttp
      .post<ReportAdapterRuleDraft>(`${PREFIX}/rules/compile-adapter-draft`, {
        rule_profile_id: ruleProfileId,
        adapter,
        name,
        rule_mode: ruleMode,
      })
      .then((response) => response.data),

  createSpreadsheetMappingDraft: (payload: {
    name?: string;
    pattern: "activity_record" | "entity_list" | "relation_table" | "cross_table";
    file_types?: Array<"csv" | "xlsx" | "xlsm">;
    sheets?: string[];
    header_row?: number;
    headers: string[];
    mapping: Record<string, unknown>;
  }) =>
    scopedHttp
      .post<
        ReportAdapterRuleDraft & {
          mode: ReportExtractionRuleMode;
          table_type: "spreadsheet_table";
          pattern: string;
          header_fingerprint: string;
          mapped_headers: Record<string, string>;
        }
      >(`${PREFIX}/rules/spreadsheet-mapping-draft`, payload)
      .then((response) => response.data),

  previewRule: (file: File, ruleProfileId: string, mode: ReportExtractionRuleMode | "" = "") => {
    const body = new FormData();
    body.append("file", file);
    body.append("rule_profile_id", ruleProfileId);
    if (mode) {
      body.append("rule_mode", mode);
    }
    return scopedHttp
      .post<ReportRulePreview>(`${PREFIX}/rules/preview`, body)
      .then((response) => response.data);
  },

  previewRuleDraft: (
    file: File,
    ruleContent: string,
    mode: ReportExtractionRuleMode = "no_agent",
  ) => {
    const body = new FormData();
    body.append("file", file);
    body.append("rule_content", ruleContent);
    body.append("rule_mode", mode);
    return scopedHttp
      .post<ReportRulePreview>(`${PREFIX}/rules/preview-draft`, body)
      .then((response) => response.data);
  },

  copyRule: (profileId: string, targetMode: ReportExtractionRuleMode) =>
    scopedHttp
      .post<ReportGraphRuleProfile>(`${PREFIX}/rules/${encodeURIComponent(profileId)}/copy`, {
        target_mode: targetMode,
      })
      .then((response) => response.data),

  deleteRule: (profileId: string) =>
    scopedHttp
      .delete<void>(`${PREFIX}/rules/${encodeURIComponent(profileId)}`)
      .then(() => undefined),

  listReports: (params: { page?: number; pageSize?: number; q?: string; status?: string }) =>
    scopedHttp
      .get<PageResult<ReportSummary>>(`${PREFIX}/reports`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
          q: params.q || undefined,
          status: params.status || undefined,
        },
      })
      .then((response) => response.data),

  getReport: (reportId: string) =>
    scopedHttp
      .get<ReportDetail>(`${PREFIX}/reports/${encodeURIComponent(reportId)}`)
      .then((response) => response.data),

  getReportChunks: (reportId: string, params: { page?: number; pageSize?: number } = {}) =>
    scopedHttp
      .get<PageResult<ReportDetail["chunks"][number]>>(
        `${PREFIX}/reports/${encodeURIComponent(reportId)}/chunks`,
        {
          params: {
            page: params.page ?? 1,
            page_size: params.pageSize ?? 20,
          },
        },
      )
      .then((response) => response.data),

  getReportMentions: (reportId: string, params: { page?: number; pageSize?: number } = {}) =>
    scopedHttp
      .get<PageResult<EntityMentionView>>(
        `${PREFIX}/reports/${encodeURIComponent(reportId)}/mentions`,
        {
          params: {
            page: params.page ?? 1,
            page_size: params.pageSize ?? 20,
          },
        },
      )
      .then((response) => response.data),

  getReportAssertions: (
    reportId: string,
    params: { page?: number; pageSize?: number; status?: string } = {},
  ) =>
    scopedHttp
      .get<PageResult<AssertionView>>(
        `${PREFIX}/reports/${encodeURIComponent(reportId)}/assertions`,
        {
          params: {
            page: params.page ?? 1,
            page_size: params.pageSize ?? 20,
            status: params.status || undefined,
          },
        },
      )
      .then((response) => response.data),

  getReportEvents: (reportId: string, params: { page?: number; pageSize?: number } = {}) =>
    scopedHttp
      .get<PageResult<EventView>>(`${PREFIX}/reports/${encodeURIComponent(reportId)}/events`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((response) => response.data),

  deleteReport: (reportId: string) =>
    scopedHttp
      .delete<{
        deleted_report_id: string;
        deleted_entity_ids: string[];
        deleted_assertion_ids: string[];
        retained_assertion_ids: string[];
        deleted_event_ids: string[];
        deleted_evidence_ids: string[];
        deleted_chunk_ids: string[];
        projection_deletes: number;
        storage_errors: string[];
        sync?: {
          processed: number;
          succeeded: number;
          skipped: number;
          failed: number;
          dead_lettered: number;
          error?: string;
        };
      }>(`${PREFIX}/reports/${encodeURIComponent(reportId)}`)
      .then((response) => response.data),

  compareRuns: (reportId: string, leftRunId: string, rightRunId: string) =>
    scopedHttp
      .get<{
        report_id: string;
        left: Record<string, unknown>;
        right: Record<string, unknown>;
        counts_delta: Record<string, number>;
        differences: {
          mentions_added: string[];
          mentions_removed: string[];
          assertions_added: string[];
          assertions_removed: string[];
          events_added: string[];
          events_removed: string[];
        };
      }>(`${PREFIX}/reports/${encodeURIComponent(reportId)}/runs/compare`, {
        params: {
          left_run_id: leftRunId,
          right_run_id: rightRunId,
        },
      })
      .then((response) => response.data),

  getReportSourceBlob: (reportId: string, versionId = "") =>
    scopedHttp
      .get<Blob>(`${PREFIX}/reports/${encodeURIComponent(reportId)}/source`, {
        params: versionId ? { version_id: versionId } : undefined,
        responseType: "blob",
      })
      .then((response) => response.data),

  getReportText: (
    reportId: string,
    params: {
      chunkStart?: number;
      charOffset?: number;
      chunkLimit?: number;
      maxChars?: number;
      versionId?: string;
    } = {},
  ) => {
    const url = `${PREFIX}/reports/${encodeURIComponent(reportId)}/text`;
    const hasParams =
      params.chunkStart !== undefined ||
      params.charOffset !== undefined ||
      params.chunkLimit !== undefined ||
      params.maxChars !== undefined ||
      Boolean(params.versionId);
    return scopedHttp
      .get<ReportSourceText>(
        url,
        hasParams
          ? {
              params: {
                chunk_start: params.chunkStart,
                char_offset: params.charOffset,
                chunk_limit: params.chunkLimit,
                max_chars: params.maxChars,
                version_id: params.versionId || undefined,
              },
            }
          : undefined,
      )
      .then((response) => response.data);
  },

  retryRun: (runId: string) =>
    scopedHttp
      .post<{
        report_id: string;
        run_id: string;
        status: string;
        counts: Record<string, number>;
        error: string;
      }>(`${PREFIX}/runs/${encodeURIComponent(runId)}/retry`)
      .then((response) => response.data),

  cancelRun: (runId: string, reason = "") =>
    scopedHttp
      .post<{
        run_id: string;
        status: string;
        cancellation: Record<string, unknown>;
        execution_mode: string;
        checkpoint_resume: boolean;
        requeue_semantics: string;
      }>(`${PREFIX}/runs/${encodeURIComponent(runId)}/cancel`, {
        reason,
      })
      .then((response) => response.data),

  ingestReport: (payload: ReportIngestPayload) => {
    const body = new FormData();
    body.append("file", payload.file);
    body.append("graph_id", payload.graphId ?? activeGraphId);
    body.append("document_key", payload.documentKey ?? "");
    body.append("target_report_id", payload.targetReportId ?? "");
    body.append("title", payload.title ?? "");
    body.append("report_type", payload.reportType ?? "report");
    body.append("issuer", payload.issuer ?? "");
    body.append("receiver", payload.receiver ?? "");
    body.append("issued_at", payload.issuedAt ?? "");
    body.append("received_at", payload.receivedAt ?? "");
    body.append("classification", payload.classification ?? "internal");
    body.append("security_scope", payload.securityScope ?? "default");
    body.append("extraction_mode", payload.extractionMode ?? "auto");
    body.append("model_version", payload.modelVersion ?? "rules-report-extractor-v7");
    body.append("model_id", payload.modelId ?? "");
    body.append("model_name", payload.modelName ?? "");
    body.append("rule_profile_id", payload.ruleProfileId ?? "");
    if (payload.tableType) {
      body.append("table_type", payload.tableType);
    }
    body.append("wait", "false");
    return scopedHttp
      .post<{
        report_id: string;
        run_id: string;
        status: string;
        reused: boolean;
        counts: Record<string, number>;
        model: {
          model_id: string;
          model_name: string;
          resolution: string;
        } | null;
        rules: {
          source: string;
          profile_id: string;
          version: string;
        };
      }>(`${PREFIX}/reports`, body)
      .then((response) => response.data);
  },

  listEntities: (params: {
    page?: number;
    pageSize?: number;
    q?: string;
    entityType?: string;
    status?: string;
    reportId?: string;
    excludeAligned?: boolean;
  }) =>
    scopedHttp
      .get<PageResult<EntityView>>(`${PREFIX}/entities`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
          q: params.q || undefined,
          entity_type: params.entityType || undefined,
          status: params.status || undefined,
          report_id: params.reportId || undefined,
          exclude_aligned: params.excludeAligned || undefined,
        },
      })
      .then((response) => response.data),

  listEntitiesForGraph: (
    spaceId: string,
    graphId: string,
    params: {
      page?: number;
      pageSize?: number;
      q?: string;
      entityType?: string;
      status?: string;
      reportId?: string;
      excludeAligned?: boolean;
    },
  ) =>
    scopedHttpFor({ spaceId, graphId })
      .get<PageResult<EntityView>>(`${PREFIX}/entities`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
          q: params.q || undefined,
          entity_type: params.entityType || undefined,
          status: params.status || undefined,
          report_id: params.reportId || undefined,
          exclude_aligned: params.excludeAligned || undefined,
        },
      })
      .then((response) => response.data),

  getEntity: (entityId: string) =>
    scopedHttp
      .get<EntityDetail>(`${PREFIX}/entities/${encodeURIComponent(entityId)}`)
      .then((response) => response.data),

  listEntityAlignments: (params: { page?: number; pageSize?: number } = {}) =>
    scopedHttp
      .get<PageResult<EntityAlignmentView>>(`${PREFIX}/entity-alignments`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((response) => response.data),

  reviewEntityAlignment: (payload: {
    sourceEntityId: string;
    candidateEntityId: string;
    decision: "approve" | "reject";
    reason?: string;
  }) =>
    scopedHttp
      .post<{
        decision: string;
        source_entity_id: string;
        candidate_entity_id: string;
      }>(`${PREFIX}/entity-alignments/review`, {
        source_entity_id: payload.sourceEntityId,
        candidate_entity_id: payload.candidateEntityId,
        decision: payload.decision,
        reason: payload.reason ?? "",
      })
      .then((response) => response.data),

  getSubgraph: (
    entityId: string,
    params: {
      hops?: number;
      maxNodes?: number;
      page?: number;
      pageSize?: number;
      mode?: "canonical" | "evidence";
      evidenceDepth?: "summary" | "assertion" | "evidence";
      includeUnreviewed?: boolean;
      relationTypes?: string[];
      at?: string;
      startAt?: string;
      endAt?: string;
      asOfSystemTime?: string;
      includeHistory?: boolean;
      includeSuperseded?: boolean;
    },
  ) =>
    scopedHttp
      .get<SubgraphView>(`${PREFIX}/entities/${encodeURIComponent(entityId)}/subgraph`, {
        params: {
          hops: params.hops ?? 1,
          max_nodes: params.maxNodes,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 100,
          mode: params.mode ?? "canonical",
          evidence_depth: params.evidenceDepth ?? "summary",
          include_unreviewed: params.includeUnreviewed ?? false,
          relation_types: params.relationTypes?.join(",") || undefined,
          at: params.at || undefined,
          start_at: params.startAt || undefined,
          end_at: params.endAt || undefined,
          as_of_system_time: params.asOfSystemTime || undefined,
          include_history: params.includeHistory || undefined,
          include_superseded: params.includeSuperseded || undefined,
        },
      })
      .then((response) => response.data),

  getGraphOverview: (params: {
    page?: number;
    pageSize?: number;
    maxNodes?: number;
    mode?: "canonical" | "evidence";
    evidenceDepth?: "summary" | "assertion" | "evidence";
    includeUnreviewed?: boolean;
    relationTypes?: string[];
    at?: string;
    startAt?: string;
    endAt?: string;
    asOfSystemTime?: string;
    includeHistory?: boolean;
    includeSuperseded?: boolean;
    includeEvents?: boolean;
  }) =>
    scopedHttp
      .get<SubgraphView>(`${PREFIX}/graph-overview`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 100,
          max_nodes: params.maxNodes,
          mode: params.mode ?? "canonical",
          evidence_depth: params.evidenceDepth ?? "summary",
          include_unreviewed: params.includeUnreviewed ?? false,
          relation_types: params.relationTypes?.join(",") || undefined,
          at: params.at || undefined,
          start_at: params.startAt || undefined,
          end_at: params.endAt || undefined,
          as_of_system_time: params.asOfSystemTime || undefined,
          include_history: params.includeHistory || undefined,
          include_superseded: params.includeSuperseded || undefined,
          ...(params.includeEvents !== undefined ? { include_events: params.includeEvents } : {}),
        },
      })
      .then((response) => response.data),

  listAssertions: (params: {
    page?: number;
    pageSize?: number;
    predicate?: string;
    subjectEntityId?: string;
    objectEntityId?: string;
    status?: string;
    q?: string;
    at?: string;
    startAt?: string;
    endAt?: string;
    asOfSystemTime?: string;
    includeHistory?: boolean;
    includeSuperseded?: boolean;
  }) =>
    scopedHttp
      .get<PageResult<AssertionView>>(`${PREFIX}/assertions`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
          predicate: params.predicate || undefined,
          subject_entity_id: params.subjectEntityId || undefined,
          object_entity_id: params.objectEntityId || undefined,
          status: params.status || undefined,
          q: params.q || undefined,
          at: params.at || undefined,
          start_at: params.startAt || undefined,
          end_at: params.endAt || undefined,
          as_of_system_time: params.asOfSystemTime || undefined,
          include_history: params.includeHistory || undefined,
          include_superseded: params.includeSuperseded || undefined,
        },
      })
      .then((response) => response.data),

  listAssertionsForGraph: (
    spaceId: string,
    graphId: string,
    params: {
      page?: number;
      pageSize?: number;
      predicate?: string;
      subjectEntityId?: string;
      objectEntityId?: string;
      status?: string;
      q?: string;
      at?: string;
      startAt?: string;
      endAt?: string;
      asOfSystemTime?: string;
      includeHistory?: boolean;
      includeSuperseded?: boolean;
    },
  ) =>
    scopedHttpFor({ spaceId, graphId })
      .get<PageResult<AssertionView>>(`${PREFIX}/assertions`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
          predicate: params.predicate || undefined,
          subject_entity_id: params.subjectEntityId || undefined,
          object_entity_id: params.objectEntityId || undefined,
          status: params.status || undefined,
          q: params.q || undefined,
          at: params.at || undefined,
          start_at: params.startAt || undefined,
          end_at: params.endAt || undefined,
          as_of_system_time: params.asOfSystemTime || undefined,
          include_history: params.includeHistory || undefined,
          include_superseded: params.includeSuperseded || undefined,
        },
      })
      .then((response) => response.data),

  getAssertion: (assertionId: string) =>
    scopedHttp
      .get<AssertionView>(`${PREFIX}/assertions/${encodeURIComponent(assertionId)}`)
      .then((response) => response.data),

  listEvents: (params: {
    page?: number;
    pageSize?: number;
    q?: string;
    status?: string;
    at?: string;
    startAt?: string;
    endAt?: string;
    asOfSystemTime?: string;
    includeHistory?: boolean;
    includeSuperseded?: boolean;
  }) =>
    scopedHttp
      .get<PageResult<EventView>>(`${PREFIX}/events`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
          q: params.q || undefined,
          status: params.status || undefined,
          at: params.at || undefined,
          start_at: params.startAt || undefined,
          end_at: params.endAt || undefined,
          as_of_system_time: params.asOfSystemTime || undefined,
          include_history: params.includeHistory || undefined,
          include_superseded: params.includeSuperseded || undefined,
        },
      })
      .then((response) => response.data),

  listEventsForGraph: (
    spaceId: string,
    graphId: string,
    params: {
      page?: number;
      pageSize?: number;
      q?: string;
      status?: string;
      at?: string;
      startAt?: string;
      endAt?: string;
      asOfSystemTime?: string;
      includeHistory?: boolean;
      includeSuperseded?: boolean;
    },
  ) =>
    scopedHttpFor({ spaceId, graphId })
      .get<PageResult<EventView>>(`${PREFIX}/events`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
          q: params.q || undefined,
          status: params.status || undefined,
          at: params.at || undefined,
          start_at: params.startAt || undefined,
          end_at: params.endAt || undefined,
          as_of_system_time: params.asOfSystemTime || undefined,
          include_history: params.includeHistory || undefined,
          include_superseded: params.includeSuperseded || undefined,
        },
      })
      .then((response) => response.data),

  getEvent: (eventId: string) =>
    scopedHttp
      .get<EventView>(`${PREFIX}/events/${encodeURIComponent(eventId)}`)
      .then((response) => response.data),

  listEventAlignments: (params: { page?: number; pageSize?: number } = {}) =>
    scopedHttp
      .get<PageResult<EventAlignmentView>>(`${PREFIX}/event-alignments`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((response) => response.data),

  reviewEventAlignment: (payload: {
    alignmentId: string;
    decision: "approve" | "reject";
    reason?: string;
  }) =>
    scopedHttp
      .post<{
        decision: string;
        alignment_id: string;
        source_event_id: string;
        target_event_id: string;
        moved_assertions: number;
      }>(`${PREFIX}/event-alignments/review`, {
        alignment_id: payload.alignmentId,
        decision: payload.decision,
        reason: payload.reason ?? "",
      })
      .then((response) => response.data),

  timeline: (params: {
    reportId?: string;
    at?: string;
    startAt?: string;
    endAt?: string;
    asOfSystemTime?: string;
    includeHistory?: boolean;
    includeSuperseded?: boolean;
    page?: number;
    pageSize?: number;
    maxItems?: number;
  }) =>
    scopedHttp
      .get<TimelineResult>(
        params.reportId
          ? `${PREFIX}/reports/${encodeURIComponent(params.reportId)}/timeline`
          : `${PREFIX}/timeline`,
        {
          params: {
            at: params.at || undefined,
            start_at: params.startAt || undefined,
            end_at: params.endAt || undefined,
            as_of_system_time: params.asOfSystemTime || undefined,
            include_history: params.includeHistory || undefined,
            include_superseded: params.includeSuperseded || undefined,
            page: params.page ?? undefined,
            page_size: params.pageSize ?? undefined,
            limit: params.maxItems ?? undefined,
          },
        },
      )
      .then((response) => response.data),

  getAssertionRevisions: (
    assertionId: string,
    params: { page?: number; pageSize?: number; includeSnapshots?: boolean } = {},
  ) =>
    scopedHttp
      .get<FactRevisionPage>(`${PREFIX}/assertions/${encodeURIComponent(assertionId)}/revisions`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 50,
          include_snapshots: params.includeSnapshots ?? true,
        },
      })
      .then((response) => response.data),

  getEventRevisions: (
    eventId: string,
    params: { page?: number; pageSize?: number; includeSnapshots?: boolean } = {},
  ) =>
    scopedHttp
      .get<FactRevisionPage>(`${PREFIX}/events/${encodeURIComponent(eventId)}/revisions`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 50,
          include_snapshots: params.includeSnapshots ?? true,
        },
      })
      .then((response) => response.data),

  async getFactRevision(
    targetType: "assertion" | "event",
    targetId: string,
    revisionId: string,
  ): Promise<FactRevisionPage["revisions"][number] | null> {
    const pageSize = 200;
    let page = 1;
    let total = Number.POSITIVE_INFINITY;
    while ((page - 1) * pageSize < total) {
      const result =
        targetType === "assertion"
          ? await reportGraphService.getAssertionRevisions(targetId, {
              page,
              pageSize,
            })
          : await reportGraphService.getEventRevisions(targetId, {
              page,
              pageSize,
            });
      const revision = result.revisions.find((item) => item.id === revisionId);
      if (revision) {
        return revision;
      }
      total = result.total;
      if (!result.next_cursor) {
        break;
      }
      page += 1;
    }
    return null;
  },

  replaceEvent: (payload: {
    eventId: string;
    replacementEventId: string;
    reason: string;
    evidenceIds?: string[];
  }) =>
    scopedHttp
      .post<{
        source_event_id: string;
        replacement_event_id: string;
        source_revision: Record<string, unknown>;
        replacement_revision: Record<string, unknown>;
        changed_assertions: Array<{ assertion_id: string; revision_id: string }>;
        sync?: Record<string, unknown>;
      }>(`${PREFIX}/events/${encodeURIComponent(payload.eventId)}/replace`, {
        replacement_event_id: payload.replacementEventId,
        reason: payload.reason,
        evidence_ids: payload.evidenceIds ?? [],
      })
      .then((response) => response.data),

  getEvidence: (evidenceId: string) =>
    scopedHttp
      .get<{
        evidence: import("@/modules/report-graph/types/report-graph").EvidenceView;
        report: {
          id: string;
          title: string;
          source_uri: string;
          classification: string;
        };
        chunk: {
          id: string;
          text: string;
          char_start: number;
          char_end: number;
          page_start: number | null;
          page_end: number | null;
          paragraph_start: number | null;
          paragraph_end: number | null;
        } | null;
      }>(`${PREFIX}/evidence/${encodeURIComponent(evidenceId)}`)
      .then((response) => response.data),

  review: (payload: ReviewPayload) =>
    scopedHttp
      .post<{
        id: string;
        target_id: string;
        decision: string;
        new_status: string;
        saved?: boolean;
        sync?: {
          failed?: number;
          error?: string;
        };
      }>(`${PREFIX}/reviews`, {
        target_type: payload.targetType,
        target_id: payload.targetId,
        decision: payload.decision,
        reason: payload.reason ?? "",
        correction: payload.correction ?? {},
      })
      .then((response) => response.data),

  batchReview: async (payload: BatchReviewPayload): Promise<BatchReviewResponse> => {
    const aggregate: BatchReviewResponse = {
      processed: 0,
      failed: 0,
      errors: [],
      results: [],
      sync: {
        processed: 0,
        succeeded: 0,
        skipped: 0,
        failed: 0,
        dead_lettered: 0,
      },
      saved: false,
    };
    for (let offset = 0; offset < payload.items.length; offset += MAX_BATCH_REVIEW_REQUEST_ITEMS) {
      const items = payload.items.slice(offset, offset + MAX_BATCH_REVIEW_REQUEST_ITEMS);
      try {
        const response = await scopedHttp.post<BatchReviewResponse>(`${PREFIX}/reviews/batch`, {
          items: items.map((item) => ({
            target_type: item.targetType,
            target_id: item.targetId,
            candidate_id: item.candidateId ?? "",
          })),
          decision: payload.decision,
          reason: payload.reason ?? "",
        });
        const result = response.data;
        const sync = result.sync ?? aggregate.sync;
        aggregate.processed += result.processed ?? 0;
        aggregate.failed += result.failed ?? 0;
        aggregate.errors.push(...(result.errors ?? []));
        aggregate.results.push(...(result.results ?? []));
        aggregate.saved = aggregate.saved || Boolean(result.saved);
        aggregate.sync.processed += sync.processed ?? 0;
        aggregate.sync.succeeded += sync.succeeded ?? 0;
        aggregate.sync.skipped += sync.skipped ?? 0;
        aggregate.sync.failed += sync.failed ?? 0;
        aggregate.sync.dead_lettered += sync.dead_lettered ?? 0;
        aggregate.sync.error ||= sync.error;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        aggregate.failed += items.length;
        aggregate.errors.push(
          ...items.map((item) => ({
            target_type: item.targetType,
            target_id: item.targetId,
            candidate_id: item.candidateId ?? "",
            error: message,
          })),
        );
        break;
      }
    }
    return aggregate;
  },

  mergeEntity: (payload: { sourceEntityId: string; targetEntityId: string; reason?: string }) =>
    scopedHttp
      .post<{
        source_entity_id: string;
        target_entity_id: string;
        affected_mentions: number;
        affected_relations: number;
      }>(`${PREFIX}/entities/merge`, {
        source_entity_id: payload.sourceEntityId,
        target_entity_id: payload.targetEntityId,
        reason: payload.reason ?? "",
      })
      .then((response) => response.data),

  splitEntity: (payload: {
    sourceEntityId: string;
    mentionIds: string[];
    canonicalName: string;
    entityType: string;
    reason?: string;
  }) =>
    scopedHttp
      .post<{
        source_entity_id: string;
        new_entity_id: string;
        affected_mentions: number;
        affected_relations: number;
      }>(`${PREFIX}/entities/split`, {
        source_entity_id: payload.sourceEntityId,
        mention_ids: payload.mentionIds,
        canonical_name: payload.canonicalName,
        entity_type: payload.entityType,
        reason: payload.reason ?? "",
      })
      .then((response) => response.data),

  createEntity: (payload: {
    entityType: string;
    canonicalName: string;
    attributes: Record<string, unknown>;
    reason?: string;
  }) =>
    scopedHttp
      .post<EntityDetail>(`${PREFIX}/entities`, {
        entity_type: payload.entityType,
        canonical_name: payload.canonicalName,
        attributes: payload.attributes,
        reason: payload.reason ?? "",
      })
      .then((response) => response.data),

  updateEntity: (
    entityId: string,
    payload: {
      entityType?: string;
      canonicalName?: string;
      attributes?: Record<string, unknown>;
      reason?: string;
    },
  ) =>
    scopedHttp
      .put<EntityDetail>(`${PREFIX}/entities/${encodeURIComponent(entityId)}`, {
        entity_type: payload.entityType,
        canonical_name: payload.canonicalName,
        attributes: payload.attributes,
        reason: payload.reason ?? "",
      })
      .then((response) => response.data),

  deleteEntity: (entityId: string, reason: string) =>
    scopedHttp
      .delete<{
        deleted_entity_id: string;
        removed_relations: number;
        updated_events: number;
        current_version_number: number;
      }>(`${PREFIX}/entities/${encodeURIComponent(entityId)}`, {
        params: { reason },
      })
      .then((response) => response.data),

  createAssertion: (payload: {
    subjectEntityId: string;
    predicate: string;
    objectEntityId?: string | null;
    occurredAt?: string | null;
    validFrom?: string | null;
    validTo?: string | null;
    modality?: string;
    sourceStance?: string;
    confidence?: number;
    reason?: string;
  }) =>
    scopedHttp
      .post<AssertionView>(`${PREFIX}/assertions`, {
        subject_entity_id: payload.subjectEntityId,
        predicate: payload.predicate,
        object_entity_id: payload.objectEntityId || null,
        occurred_at: payload.occurredAt ?? null,
        valid_from: payload.validFrom ?? null,
        valid_to: payload.validTo ?? null,
        modality: payload.modality ?? "actual",
        source_stance: payload.sourceStance ?? "unconfirmed",
        confidence: payload.confidence ?? 1,
        reason: payload.reason ?? "",
      })
      .then((response) => response.data),

  updateAssertion: (
    assertionId: string,
    payload: {
      subjectEntityId?: string;
      predicate?: string;
      objectEntityId?: string | null;
      occurredAt?: string | null;
      validFrom?: string | null;
      validTo?: string | null;
      modality?: string;
      sourceStance?: string;
      confidence?: number;
      reason?: string;
    },
  ) =>
    scopedHttp
      .put<AssertionView>(`${PREFIX}/assertions/${encodeURIComponent(assertionId)}`, {
        subject_entity_id: payload.subjectEntityId,
        predicate: payload.predicate,
        object_entity_id: payload.objectEntityId,
        occurred_at: payload.occurredAt,
        valid_from: payload.validFrom,
        valid_to: payload.validTo,
        modality: payload.modality,
        source_stance: payload.sourceStance,
        confidence: payload.confidence,
        reason: payload.reason ?? "",
      })
      .then((response) => response.data),

  deleteAssertion: (assertionId: string, reason: string) =>
    scopedHttp
      .delete<{
        deleted_assertion_id: string;
        current_version_number: number;
      }>(`${PREFIX}/assertions/${encodeURIComponent(assertionId)}`, {
        params: { reason },
      })
      .then((response) => response.data),

  deleteAssertions: (assertionIds: string[], reason: string) =>
    scopedHttp
      .post<{
        deleted_assertion_ids: string[];
        deleted_count: number;
        current_version_number: number;
      }>(`${PREFIX}/assertions/batch-delete`, {
        assertion_ids: assertionIds,
        reason,
      })
      .then((response) => response.data),

  listTerms: (params: { q?: string; page?: number; pageSize?: number }) =>
    scopedHttp
      .get<PageResult<LexiconTermView>>(`${PREFIX}/terms`, {
        params: {
          q: params.q || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 50,
        },
      })
      .then((response) => response.data),

  createTerm: (payload: {
    surfaceForm: string;
    canonicalMeaning: string;
    entityType: string;
    aliases: string[];
    abbreviations: string[];
    scope: string;
    confidence: number;
    reviewStatus: string;
  }) =>
    scopedHttp
      .post<LexiconTermView>(`${PREFIX}/terms`, {
        surface_form: payload.surfaceForm,
        canonical_meaning: payload.canonicalMeaning,
        entity_type: payload.entityType,
        aliases: payload.aliases,
        abbreviations: payload.abbreviations,
        phonetic_keys: [],
        scope: payload.scope,
        confidence: payload.confidence,
        examples: [],
        negative_examples: [],
        review_status: payload.reviewStatus,
      })
      .then((response) => response.data),

  getSync: () => scopedHttp.get<SyncOverview>(`${PREFIX}/sync`).then((response) => response.data),

  getProjectionHistory: (
    params: {
      kind?: "" | "sync" | "rebuild";
      page?: number;
      pageSize?: number;
    } = {},
  ) =>
    scopedHttp
      .get<{
        items: ProjectionHistoryItem[];
        total: number;
        page: number;
        page_size: number;
        sync_total: number;
        rebuild_total: number;
        retention_days: number;
      }>(`${PREFIX}/sync/history`, {
        params: {
          kind: params.kind || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((response) => response.data),

  createReportExport: (payload: {
    report_ids?: string[];
    graph_id?: string;
    version_mode?: "current" | "selected" | "all";
    version_ids?: string[];
    format?: "json" | "jsonl" | "xlsx" | "csv_zip" | "zip";
    issued_after?: string;
    issued_before?: string;
    review_status?: string;
    entity_types?: string[];
    relation_types?: string[];
    confidence_min?: number | null;
    include_source?: boolean;
    include_text?: boolean;
    include_evidence?: boolean;
    include_review?: boolean;
  }) =>
    scopedHttp
      .post<ReportExportTask>(`${PREFIX}/exports`, {
        report_ids: payload.report_ids ?? [],
        graph_id: payload.graph_id ?? "",
        version_mode: payload.version_mode ?? "current",
        version_ids: payload.version_ids ?? [],
        format: payload.format ?? "zip",
        issued_after: payload.issued_after ?? "",
        issued_before: payload.issued_before ?? "",
        review_status: payload.review_status ?? "",
        entity_types: payload.entity_types ?? [],
        relation_types: payload.relation_types ?? [],
        confidence_min: payload.confidence_min ?? null,
        include_source: payload.include_source ?? true,
        include_text: payload.include_text ?? true,
        include_evidence: payload.include_evidence ?? true,
        include_review: payload.include_review ?? false,
      })
      .then((response) => response.data),

  listReportExports: (
    params: {
      graphId?: string;
      status?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) =>
    scopedHttp
      .get<{
        items: ReportExportTask[];
        total: number;
        page: number;
        page_size: number;
      }>(`${PREFIX}/exports`, {
        params: {
          graph_id: params.graphId || undefined,
          status: params.status || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((response) => response.data),

  getReportExport: (exportId: string) =>
    scopedHttp
      .get<ReportExportTask>(`${PREFIX}/exports/${encodeURIComponent(exportId)}`)
      .then((response) => response.data),

  cancelReportExport: (exportId: string) =>
    scopedHttp
      .post<ReportExportTask>(`${PREFIX}/exports/${encodeURIComponent(exportId)}/cancel`)
      .then((response) => response.data),

  retryReportExport: (exportId: string) =>
    scopedHttp
      .post<ReportExportTask>(`${PREFIX}/exports/${encodeURIComponent(exportId)}/retry`)
      .then((response) => response.data),

  downloadReportExport: (exportId: string, filename: string) =>
    scopedHttp
      .get<Blob>(`${PREFIX}/exports/${encodeURIComponent(exportId)}/download`, {
        responseType: "blob",
      })
      .then((response) => {
        triggerBrowserDownload(
          response.data,
          sanitizeDownloadFilename(filename, `report-export-${exportId}`),
        );
      }),

  getGraphStatus: () =>
    scopedHttp.get<ReportGraphStatus>(`${PREFIX}/graph-status`).then((response) => response.data),

  listDerivedStates: (params: { status?: string; subjectEntityId?: string } = {}) =>
    scopedHttp
      .get<{ items: ReportDerivedState[]; total: number }>(`${PREFIX}/derived-states`, {
        params: {
          status: params.status || undefined,
          subject_entity_id: params.subjectEntityId || undefined,
        },
      })
      .then((response) => response.data),

  recomputeDerivedStates: () =>
    scopedHttp
      .post<{ items: ReportDerivedState[] }>(`${PREFIX}/derived-states/recompute`, {})
      .then((response) => response.data),

  processSync: () =>
    scopedHttp
      .post<{
        processed: number;
        succeeded: number;
        skipped: number;
        failed: number;
        dead_lettered: number;
      }>(`${PREFIX}/sync/process`, {
        limit: 200,
        worker_id: "studio-report-graph",
        max_attempts: 8,
      })
      .then((response) => response.data),

  listDeadLetters: (params: { page?: number; pageSize?: number }) =>
    scopedHttp
      .get<PageResult<DeadLetterView>>(`${PREFIX}/sync/dead-letters`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((response) => response.data),

  replayDeadLetter: (deadLetterId: string) =>
    scopedHttp
      .post<{ outbox_id: string; status: string }>(
        `${PREFIX}/sync/dead-letters/${encodeURIComponent(deadLetterId)}/replay`,
      )
      .then((response) => response.data),

  reconcile: () =>
    scopedHttp
      .post<{
        consistent: boolean;
        graph_id: string;
        drift_count: number;
        count_drift: Record<string, { relational: number; outbox: number; graph: number }>;
        relational_counts: Record<string, number>;
        outbox_counts: Record<string, number>;
        graph_counts: Record<string, number>;
        summary_digest: string;
        outbox_aggregates: number;
        graph_aggregates: number;
      }>(`${PREFIX}/sync/reconcile`)
      .then((response) => response.data),

  rebuild: (projectionVersion: string) =>
    scopedHttp
      .post<{
        projection_version: {
          id: string;
          version: string;
          status: string;
          summary: Record<string, string | number>;
        };
        sync: {
          processed: number;
          succeeded: number;
          failed: number;
        };
      }>(`${PREFIX}/sync/rebuild`, {
        projection_version: projectionVersion,
        activate: true,
      })
      .then((response) => response.data),

  activateProjectionVersion: (projectionId: string) =>
    scopedHttp
      .post<{
        id: string;
        version: string;
        status: string;
        activated_at: string | null;
      }>(`${PREFIX}/sync/projection-versions/${encodeURIComponent(projectionId)}/activate`)
      .then((response) => response.data),

  rollbackProjectionVersion: (projectionId: string) =>
    scopedHttp
      .post<{
        id: string;
        graph_id: string;
        version: string;
        storage_version: string;
        status: string;
        activated_at: string | null;
      }>(`${PREFIX}/sync/projection-versions/${encodeURIComponent(projectionId)}/rollback`)
      .then((response) => response.data),

  listHardCases: (params: { status?: string; page?: number; pageSize?: number }) =>
    scopedHttp
      .get<PageResult<HardCaseView>>(`${PREFIX}/hard-cases`, {
        params: {
          status: params.status || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((response) => response.data),

  createHardCase: (payload: {
    reportId?: string;
    targetType: string;
    targetId: string;
    reason: string;
    notes?: string;
    tags?: string[];
  }) =>
    scopedHttp
      .post<HardCaseView>(`${PREFIX}/hard-cases`, {
        report_id: payload.reportId || null,
        target_type: payload.targetType,
        target_id: payload.targetId,
        reason: payload.reason,
        notes: payload.notes ?? "",
        tags: payload.tags ?? [],
      })
      .then((response) => response.data),

  resolveHardCase: (hardCaseId: string) =>
    scopedHttp
      .post<HardCaseView>(`${PREFIX}/hard-cases/${encodeURIComponent(hardCaseId)}/resolve`)
      .then((response) => response.data),
};
