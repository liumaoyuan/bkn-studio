/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { AxiosRequestConfig } from "axios";

import i18n from "@/app/locales/i18n";
import { http } from "@/framework/request/http";
import { getRuntimeConfig } from "@/framework/runtime/config";
import {
  sanitizeDownloadFilename,
  triggerBrowserDownload,
} from "@/framework/download/file-download";
import type {
  DataIngestionAgentApprovalBatchResult,
  DataIngestionAgentManifest,
  DataIngestionAgentSession,
  DataIngestionAgentSessionDetail,
  DataIngestionAgentStreamEvent,
  DataIngestionAgentStreamResult,
  DataIngestionAgentSkill,
  DataIngestionAgentStatus,
  DataIngestionAttachmentInspection,
  DataIngestionAutoScanJob,
  DataIngestionBatchPlan,
  DataIngestionControlDatabaseRequest,
  DataIngestionControlDatabaseStatus,
  DataIngestionControlDatabaseTestResult,
  DataIngestionCustomMcpTool,
  DataIngestionCustomSkill,
  DataIngestionDatabaseCatalog,
  DataIngestionDataSource,
  DataIngestionDataAsset,
  DataIngestionDataTaskQueue,
  DataIngestionDataset,
  DataIngestionDatasetContract,
  DataIngestionDatasetPublication,
  DataIngestionDatasetRecord,
  DataIngestionDatasetSchema,
  DataIngestionDatasetTable,
  DataIngestionDatasetVersion,
  DataIngestionExportTask,
  DataIngestionExcelSheetRunItem,
  DataIngestionQualityReport,
  DataIngestionInspection,
  DataIngestionOverview,
  DataIngestionPipelineTemplate,
  DataIngestionProvenanceBackfillResult,
  DataIngestionQualityCheck,
  DataIngestionReplacementPreview,
  DataIngestionRun,
  DataIngestionRunListItem,
  DataIngestionScanRun,
  DataIngestionScanSchedulerStatus,
  DataIngestionSheetParsePlan,
  DataIngestionSpace,
  DataIngestionSourceRoute,
  DataIngestionSourceRoutePlan,
  DataIngestionSourceRouteSpec,
  DataIngestionStorageInfo,
  DataIngestionStructuredProfile,
  DataIngestionStructuredProfileConfig,
  DataIngestionTableMatchPreview,
  DataIngestionUnifiedTask,
  JsonObject,
} from "@/modules/data-ingestion/types/data-ingestion";

const PREFIX = "/data-ingestion";
const DATASET_PAGE_SIZE = 200;
const ACTIVE_SPACE_STORAGE_KEY = "data-ingestion.active-space";
let activeDataSpaceId = "";
let activeDataGraphId = "";
let allowStoredSpaceFallback = true;

async function loadAllDatasetPages<T>(
  loadPage: (page: number, pageSize: number) => Promise<{ items: T[]; total: number }>,
): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  while (true) {
    const result = await loadPage(page, DATASET_PAGE_SIZE);
    items.push(...result.items);
    if (!result.items.length || items.length >= result.total) {
      return items;
    }
    page += 1;
  }
}

function isDatasetPageUnsupported(error: unknown): boolean {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return status === 404 || status === 405;
}

async function loadLegacyDatasets(
  q: string,
  options: { targetableOnly?: boolean },
): Promise<DataIngestionDataset[]> {
  const response = await scopedHttp.get<DataIngestionDataset[]>(`${PREFIX}/datasets`, {
    params: {
      q: q || undefined,
      ...(options.targetableOnly ? { targetable: true } : {}),
    },
  });
  return response.data;
}

function readableMessage(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value && typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return "";
}

export function setDataIngestionSpace(spaceId: string) {
  activeDataSpaceId = spaceId.trim();
  activeDataGraphId = "";
  if (activeDataSpaceId) {
    allowStoredSpaceFallback = true;
  }
  if (typeof window !== "undefined" && activeDataSpaceId) {
    window.localStorage.setItem(ACTIVE_SPACE_STORAGE_KEY, activeDataSpaceId);
  }
}

export function clearDataIngestionSpace() {
  activeDataSpaceId = "";
  activeDataGraphId = "";
  allowStoredSpaceFallback = false;
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(ACTIVE_SPACE_STORAGE_KEY);
  }
}

export function setDataIngestionGraph(graphId: string) {
  activeDataGraphId = graphId.trim();
}

function scopedConfig(config: AxiosRequestConfig = {}): AxiosRequestConfig {
  const spaceId =
    activeDataSpaceId ||
    (allowStoredSpaceFallback && typeof window !== "undefined"
      ? window.localStorage.getItem(ACTIVE_SPACE_STORAGE_KEY) || ""
      : "");
  if (!spaceId) {
    throw new Error(i18n.t("dataIngestion.errors.selectSpace"));
  }
  return {
    ...config,
    headers: {
      ...config.headers,
      "x-data-ingestion-space": spaceId,
      ...(activeDataGraphId ? { "x-data-ingestion-graph": activeDataGraphId } : {}),
    },
  };
}

function agentSessionConfig(
  sessionId: string,
  config: AxiosRequestConfig = {},
): AxiosRequestConfig {
  return scopedConfig({
    ...config,
    headers: {
      ...config.headers,
      "x-data-ingestion-agent-session-id": sessionId,
    },
  });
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

async function openAgentStream(path: string, init: RequestInit, retry = true): Promise<Response> {
  const spaceId =
    activeDataSpaceId ||
    (allowStoredSpaceFallback && typeof window !== "undefined"
      ? window.localStorage.getItem(ACTIVE_SPACE_STORAGE_KEY) || ""
      : "");
  if (!spaceId) {
    throw new Error(i18n.t("dataIngestion.errors.selectSpace"));
  }
  const runtimeConfig = getRuntimeConfig();
  const token = runtimeConfig.auth.tokenManager.getAccessToken();
  const baseUrl = runtimeConfig.apiBaseUrl.replace(/\/$/, "");
  const headers = new Headers(init.headers);
  headers.set("Accept", "text/event-stream");
  headers.set("Accept-Language", runtimeConfig.locale);
  headers.set("x-data-ingestion-space", spaceId);
  if (activeDataGraphId) {
    headers.set("x-data-ingestion-graph", activeDataGraphId);
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const response = await fetch(`${baseUrl}${PREFIX}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });
  if (response.status === 401 && retry) {
    try {
      const refreshedToken = await runtimeConfig.auth.tokenManager.refreshAccessToken();
      if (refreshedToken) {
        return openAgentStream(path, init, false);
      }
    } catch {
      runtimeConfig.auth.tokenManager.onAuthFailure?.();
    }
    runtimeConfig.auth.tokenManager.onAuthFailure?.();
  }
  if (!response.ok) {
    const body = await response.text();
    let detail = body;
    try {
      const parsed = JSON.parse(body) as { detail?: unknown; message?: unknown };
      detail = readableMessage(parsed.detail ?? parsed.message) || body;
    } catch {
      // Keep the original response body.
    }
    throw new Error(detail || `HTTP ${response.status}`);
  }
  return response;
}

async function* readAgentStream(response: Response): AsyncGenerator<DataIngestionAgentStreamEvent> {
  if (!response.body) {
    throw new Error(i18n.t("dataIngestion.errors.streamUnavailable"));
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  function parseBlock(block: string): DataIngestionAgentStreamEvent | null {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) {
      return null;
    }
    return JSON.parse(data) as DataIngestionAgentStreamEvent;
  }

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let boundary = buffer.search(/\r?\n\r?\n/);
    while (boundary >= 0) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + (buffer[boundary] === "\r" ? 4 : 2));
      const event = parseBlock(block);
      if (event) {
        yield event;
      }
      boundary = buffer.search(/\r?\n\r?\n/);
    }
    if (done) {
      const event = parseBlock(buffer);
      if (event) {
        yield event;
      }
      break;
    }
  }
}

async function consumeAgentStream(
  response: Response,
  onEvent: (event: DataIngestionAgentStreamEvent) => void,
): Promise<DataIngestionAgentStreamResult> {
  let session: DataIngestionAgentSessionDetail | null = null;
  let error = "";
  for await (const event of readAgentStream(response)) {
    onEvent(event);
    const eventSession = "session" in event ? event.session : null;
    if (
      eventSession &&
      typeof eventSession === "object" &&
      "messages" in eventSession &&
      "approvals" in eventSession
    ) {
      session = eventSession as DataIngestionAgentSessionDetail;
    }
    if (event.type === "error") {
      error = readableMessage(event.message) || i18n.t("dataIngestion.errors.agentFailed");
    }
  }
  return { error, session };
}

export const dataIngestionService = {
  getControlDatabaseStatus: () =>
    http.get<DataIngestionControlDatabaseStatus>(`${PREFIX}/bootstrap/status`).then((r) => r.data),

  testControlDatabase: (payload: DataIngestionControlDatabaseRequest) =>
    http
      .post<DataIngestionControlDatabaseTestResult>(`${PREFIX}/bootstrap/test`, payload)
      .then((r) => r.data),

  configureControlDatabase: (payload: DataIngestionControlDatabaseRequest) =>
    http
      .post<DataIngestionControlDatabaseStatus>(`${PREFIX}/bootstrap/control-database`, payload)
      .then((r) => r.data),

  listDataSpaces: () => http.get<DataIngestionSpace[]>(`${PREFIX}/spaces`).then((r) => r.data),

  createDataSpace: (payload: { name: string; slug: string; database_url: string }) =>
    http.post<DataIngestionSpace>(`${PREFIX}/spaces`, payload).then((r) => r.data),

  testDataSpaceConnection: (databaseUrl: string) =>
    http
      .post<{
        connected: boolean;
        schema_initialized: boolean;
        database_label: string;
      }>(`${PREFIX}/spaces/test-connection`, { database_url: databaseUrl })
      .then((r) => r.data),

  deleteDataSpace: (spaceId: string) =>
    http.delete<void>(`${PREFIX}/spaces/${encodeURIComponent(spaceId)}`).then((r) => r.data),

  setDefaultDataSpace: (spaceId: string) =>
    http
      .put<DataIngestionSpace>(`${PREFIX}/spaces/${encodeURIComponent(spaceId)}/default`)
      .then((r) => r.data),

  testDataSpace: (spaceId: string) =>
    http
      .post<{
        id: string;
        status: string;
        database_label: string;
        connected: boolean;
        schema_initialized: boolean;
      }>(`${PREFIX}/spaces/${spaceId}/test`)
      .then((r) => r.data),

  syncDataSpaceCatalog: (spaceId: string) =>
    http
      .post<{
        catalog_id: string;
        created: boolean;
        discovery_started: boolean;
        database_label: string;
      }>(`${PREFIX}/spaces/${encodeURIComponent(spaceId)}/catalog-sync`)
      .then((r) => r.data),

  overview: () => scopedHttp.get<DataIngestionOverview>(`${PREFIX}/overview`).then((r) => r.data),

  listDataAssets: (
    params: {
      q?: string;
      assetType?: string;
      includeDeleted?: boolean;
      page?: number;
      pageSize?: number;
    } = {},
  ) =>
    scopedHttp
      .get<{
        items: DataIngestionDataAsset[];
        total: number;
        page: number;
        page_size: number;
      }>(`${PREFIX}/data-assets`, {
        params: {
          q: params.q || undefined,
          asset_type: params.assetType || undefined,
          include_deleted: params.includeDeleted || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 100,
        },
      })
      .then((r) => r.data),

  deleteReportGraphCollection: (
    graphId: string,
    options: { permanent?: boolean; reason: string },
  ) =>
    scopedHttp
      .delete<{
        deleted_graph_id: string;
        name: string;
        mode: "soft" | "hard";
        lifecycle_status?: string;
        current_version_number?: number;
        deleted_reports: number;
        deleted_entities: number;
        deleted_assertions: number;
        deleted_events: number;
      }>(`${PREFIX}/report-graph/graph-collections/${encodeURIComponent(graphId)}`, {
        params: {
          confirm: true,
          permanent: Boolean(options.permanent),
          reason: options.reason,
        },
      })
      .then((r) => r.data),

  restoreReportGraphCollection: (graphId: string, reason: string) =>
    scopedHttp
      .post<{
        restored_graph_id: string;
        name: string;
        lifecycle_status: string;
        current_version_number: number;
      }>(
        `${PREFIX}/report-graph/graph-collections/${encodeURIComponent(graphId)}/restore`,
        undefined,
        { params: { confirm: true, reason } },
      )
      .then((r) => r.data),

  listReportGraphCollectionVersions: (graphId: string) =>
    scopedHttp
      .get<
        Array<{
          id: string;
          graph_id: string;
          version_number: number;
          operation_type: string;
          lifecycle_status: string;
          reason: string;
          actor: string;
          snapshot: Record<string, unknown>;
          created_at: string | null;
        }>
      >(`${PREFIX}/report-graph/graph-collections/${encodeURIComponent(graphId)}/versions`)
      .then((r) => r.data),

  listDataAssetTasks: (
    params: {
      q?: string;
      taskType?: "ingestion" | "report_extraction";
      status?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) =>
    scopedHttp
      .get<{
        items: DataIngestionUnifiedTask[];
        total: number;
        page: number;
        page_size: number;
        queue: DataIngestionDataTaskQueue;
      }>(`${PREFIX}/data-assets/tasks`, {
        params: {
          q: params.q || undefined,
          task_type: params.taskType || undefined,
          status: params.status || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((r) => ({
        ...r.data,
        items: r.data.items.map((item) => ({
          ...item,
          can_cancel: item.can_cancel || ["queued", "running"].includes(item.status),
          can_requeue: Boolean(item.can_requeue ?? item.can_resume),
        })),
      })),

  listDataAssetTasksForSpace: (
    spaceId: string,
    params: {
      q?: string;
      taskType?: "ingestion" | "report_extraction";
      status?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) =>
    http
      .get<{
        items: DataIngestionUnifiedTask[];
        total: number;
        page: number;
        page_size: number;
        queue: DataIngestionDataTaskQueue;
      }>(`${PREFIX}/data-assets/tasks`, {
        headers: { "x-data-ingestion-space": spaceId },
        params: {
          q: params.q || undefined,
          task_type: params.taskType || undefined,
          status: params.status || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      })
      .then((r) => ({
        ...r.data,
        items: r.data.items.map((item) => ({
          ...item,
          can_cancel: item.can_cancel || ["queued", "running"].includes(item.status),
          can_requeue: Boolean(item.can_requeue ?? item.can_resume),
        })),
      })),

  cancelDataAssetTask: (runId: string) =>
    scopedHttp
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/data-assets/tasks/report_extraction/${encodeURIComponent(runId)}/cancel`,
      )
      .then((r) => r.data),

  cancelDataAssetTaskForSpace: (spaceId: string, runId: string) =>
    http
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/data-assets/tasks/report_extraction/${encodeURIComponent(runId)}/cancel`,
        undefined,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  resumeDataAssetTask: (runId: string) =>
    scopedHttp
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/data-assets/tasks/report_extraction/${encodeURIComponent(runId)}/resume`,
      )
      .then((r) => r.data),

  requeueDataAssetTask: (runId: string) =>
    scopedHttp
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/data-assets/tasks/report_extraction/${encodeURIComponent(runId)}/requeue`,
      )
      .then((r) => r.data),

  requeueDataAssetTaskForSpace: (spaceId: string, runId: string) =>
    http
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/data-assets/tasks/report_extraction/${encodeURIComponent(runId)}/requeue`,
        undefined,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  retryReportExtractionTaskForSpace: (spaceId: string, graphId: string, runId: string) =>
    http
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/report-graph/runs/${encodeURIComponent(runId)}/retry`,
        undefined,
        {
          headers: {
            "x-data-ingestion-space": spaceId,
            "x-data-ingestion-graph": graphId,
          },
        },
      )
      .then((r) => r.data),

  cancelReportExtractionTaskForSpace: (spaceId: string, graphId: string, runId: string) =>
    http
      .post<{ run_id: string; status: string }>(
        `${PREFIX}/report-graph/runs/${encodeURIComponent(runId)}/cancel`,
        { reason: "" },
        {
          headers: {
            "x-data-ingestion-space": spaceId,
            "x-data-ingestion-graph": graphId,
          },
        },
      )
      .then((r) => r.data),

  listSources: () =>
    scopedHttp.get<DataIngestionDataSource[]>(`${PREFIX}/sources`).then((r) => r.data),

  createSource: (payload: { name: string; source_type: string; config: Record<string, unknown> }) =>
    scopedHttp.post<DataIngestionDataSource>(`${PREFIX}/sources`, payload).then((r) => r.data),

  updateSource: (
    sourceId: string,
    payload: Partial<{ name: string; source_type: string; config: Record<string, unknown> }>,
  ) =>
    scopedHttp
      .put<DataIngestionDataSource>(`${PREFIX}/sources/${encodeURIComponent(sourceId)}`, payload)
      .then((r) => r.data),

  testSource: (sourceId: string) =>
    scopedHttp
      .post<DataIngestionDataSource & { test_result?: Record<string, unknown> }>(
        `${PREFIX}/sources/${sourceId}/test`,
      )
      .then((r) => r.data),

  inspectSourceDatabase: (payload: {
    source_id?: string;
    source_type: string;
    config: Record<string, unknown>;
    table_name?: string;
  }) =>
    scopedHttp
      .post<DataIngestionDatabaseCatalog>(`${PREFIX}/sources/database-catalog`, payload)
      .then((r) => r.data),

  getSource: (sourceId: string) =>
    scopedHttp
      .get<DataIngestionDataSource>(`${PREFIX}/sources/${encodeURIComponent(sourceId)}`)
      .then((r) => r.data),

  getSourceCatalog: (
    sourceId: string,
    params: { page?: number; pageSize?: number; q?: string; kind?: string } = {},
  ) =>
    scopedHttp
      .get<Record<string, unknown>>(`${PREFIX}/sources/${encodeURIComponent(sourceId)}/catalog`, {
        params: {
          page: params.page ?? 1,
          page_size: params.pageSize ?? 200,
          q: params.q || undefined,
          kind: params.kind || undefined,
        },
      })
      .then((r) => r.data),

  listSourceRoutes: (sourceId: string) =>
    scopedHttp
      .get<DataIngestionSourceRoute[]>(`${PREFIX}/source-routes`, {
        params: { source_id: sourceId },
      })
      .then((r) => r.data),

  planSourceRoutes: (sourceId: string, routes: DataIngestionSourceRouteSpec[]) =>
    scopedHttp
      .post<DataIngestionSourceRoutePlan>(`${PREFIX}/source-routes/plan`, {
        source_id: sourceId,
        routes,
      })
      .then((r) => r.data),

  createSourceRoutes: (sourceId: string, routes: DataIngestionSourceRouteSpec[]) =>
    scopedHttp
      .post<DataIngestionSourceRoute[]>(`${PREFIX}/source-routes`, {
        source_id: sourceId,
        routes,
      })
      .then((r) => r.data),

  deleteSourceRoute: (routeId: string) =>
    scopedHttp.delete(`${PREFIX}/source-routes/${encodeURIComponent(routeId)}`),

  planSourceIngestion: (sourceId: string) =>
    scopedHttp
      .post<Record<string, unknown>>(
        `${PREFIX}/sources/${encodeURIComponent(sourceId)}/ingestion-plan`,
      )
      .then((r) => r.data),

  deleteSource: (sourceId: string) =>
    scopedHttp.delete(`${PREFIX}/sources/${encodeURIComponent(sourceId)}`),

  listDatasetsPage: (
    q = "",
    options: {
      targetableOnly?: boolean;
      page?: number;
      pageSize?: number;
    } = {},
  ) =>
    scopedHttp
      .get<{
        items: DataIngestionDataset[];
        total: number;
        page: number;
        page_size: number;
      }>(`${PREFIX}/datasets/page`, {
        params: {
          q: q || undefined,
          page: options.page ?? 1,
          page_size: Math.min(Math.max(1, options.pageSize ?? 100), DATASET_PAGE_SIZE),
          ...(options.targetableOnly ? { targetable: true } : {}),
        },
      })
      .then((r) => r.data),

  listDatasets: async (q = "", options: { targetableOnly?: boolean } = {}) => {
    try {
      return await loadAllDatasetPages((page, pageSize) =>
        dataIngestionService.listDatasetsPage(q, {
          ...options,
          page,
          pageSize,
        }),
      );
    } catch (error) {
      if (!isDatasetPageUnsupported(error)) {
        throw error;
      }
      return loadLegacyDatasets(q, options);
    }
  },

  findDatasetByName: (datasetRef: string, options: { targetableOnly?: boolean } = {}) =>
    scopedHttp
      .get<{
        status: string;
        match: string;
        reason: string;
        dataset: DataIngestionDataset | null;
        candidates: DataIngestionDataset[];
      }>(`${PREFIX}/datasets/resolve`, {
        params: {
          ref: datasetRef,
          ...(options.targetableOnly ? { targetable: true } : {}),
        },
      })
      .then((r) => r.data),

  validateDatasetName: (name: string, datasetId = "") =>
    scopedHttp
      .get<{
        name: string;
        normalized_name: string;
        valid: boolean;
        available: boolean;
        conflict_dataset_id: string | null;
        conflict_dataset_name: string;
      }>(`${PREFIX}/datasets/validate-name`, {
        params: { name, dataset_id: datasetId || undefined },
      })
      .then((r) => r.data),

  createDataset: (payload: {
    name: string;
    description: string;
    data_type: string;
    storage_mode?: "auto" | "shared" | "dedicated";
    upsert_keys?: string[];
  }) => {
    const body = new FormData();
    body.append("name", payload.name);
    body.append("description", payload.description);
    body.append("data_type", payload.data_type);
    body.append("storage_mode", payload.storage_mode ?? "dedicated");
    body.append("upsert_keys", (payload.upsert_keys ?? []).join(","));
    return scopedHttp.post<DataIngestionDataset>(`${PREFIX}/datasets`, body).then((r) => r.data);
  },

  updateDataset: (
    datasetId: string,
    payload: {
      name?: string;
      description?: string;
      data_type?: string;
      upsert_keys?: string[];
    },
  ) =>
    scopedHttp
      .put<DataIngestionDataset>(`${PREFIX}/datasets/${encodeURIComponent(datasetId)}`, payload)
      .then((r) => r.data),

  deleteDataset: (
    datasetId: string,
    params?: { permanent?: boolean; reason?: string; confirm?: boolean },
  ) =>
    scopedHttp.delete(`${PREFIX}/datasets/${encodeURIComponent(datasetId)}`, {
      params: {
        permanent: params?.permanent ?? false,
        reason: params?.reason || "删除数据集",
        confirm: params?.confirm ?? true,
      },
    }),

  restoreDataset: (datasetId: string, payload: { reason: string; confirm?: boolean }) =>
    scopedHttp
      .post<DataIngestionDataset>(`${PREFIX}/datasets/${encodeURIComponent(datasetId)}/restore`, {
        reason: payload.reason,
        confirm: payload.confirm ?? true,
      })
      .then((r) => r.data),

  getDataset: (datasetId: string) =>
    scopedHttp
      .get<DataIngestionDataset>(`${PREFIX}/datasets/${encodeURIComponent(datasetId)}`)
      .then((r) => r.data),

  getDatasetSchema: (datasetId: string, sampleSize = 200) =>
    scopedHttp
      .get<DataIngestionDatasetSchema>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/schema`,
        { params: { sample_size: sampleSize } },
      )
      .then((r) => r.data),

  getDatasetQuality: (datasetId: string, sampleSize = 200) =>
    scopedHttp
      .get<DataIngestionQualityReport>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/quality`,
        { params: { sample_size: sampleSize } },
      )
      .then((r) => r.data),

  startFullDatasetQualityCheck: (datasetId: string) =>
    scopedHttp
      .post<DataIngestionQualityCheck>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/quality-checks`,
      )
      .then((r) => r.data),

  getLatestFullDatasetQualityCheck: (datasetId: string) =>
    scopedHttp
      .get<DataIngestionQualityCheck>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/quality-checks/latest`,
      )
      .then((r) => r.data),

  backfillDatasetProvenance: (datasetId: string) =>
    scopedHttp
      .post<DataIngestionProvenanceBackfillResult>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/provenance/backfill`,
      )
      .then((r) => r.data),

  getDatasetContract: (datasetId: string, sampleSize = 200) =>
    scopedHttp
      .get<DataIngestionDatasetContract>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/contract`,
        { params: { sample_size: sampleSize } },
      )
      .then((r) => r.data),

  getDatasetPublication: (datasetId: string) =>
    scopedHttp
      .get<DataIngestionDatasetPublication>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/publication`,
      )
      .then((r) => r.data),

  publishDataset: (datasetId: string) =>
    scopedHttp
      .post<DataIngestionDatasetPublication>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/publish`,
      )
      .then((r) => r.data),

  listTemplates: () =>
    scopedHttp.get<DataIngestionPipelineTemplate[]>(`${PREFIX}/templates`).then((r) => r.data),

  getTemplate: (templateCode: string) =>
    scopedHttp
      .get<DataIngestionPipelineTemplate>(`${PREFIX}/templates/${encodeURIComponent(templateCode)}`)
      .then((r) => r.data),

  listStructuredProfiles: (query = "") =>
    scopedHttp
      .get<DataIngestionStructuredProfile[]>(`${PREFIX}/structured-parse-profiles`, {
        params: { q: query || undefined },
      })
      .then((r) => r.data),

  getStructuredProfile: (profileId: string, version = 0) =>
    scopedHttp
      .get<DataIngestionStructuredProfile>(
        `${PREFIX}/structured-parse-profiles/${encodeURIComponent(profileId)}`,
        { params: { version } },
      )
      .then((r) => r.data),

  createStructuredProfile: (payload: {
    name: string;
    description?: string;
    config: DataIngestionStructuredProfileConfig;
  }) =>
    scopedHttp
      .post<DataIngestionStructuredProfile>(`${PREFIX}/structured-parse-profiles`, payload)
      .then((r) => r.data),

  updateStructuredProfile: (
    profileId: string,
    payload: {
      name?: string;
      description?: string;
      config?: DataIngestionStructuredProfileConfig;
    },
  ) =>
    scopedHttp
      .put<DataIngestionStructuredProfile>(
        `${PREFIX}/structured-parse-profiles/${encodeURIComponent(profileId)}`,
        payload,
      )
      .then((r) => r.data),

  copyStructuredProfile: (
    profileId: string,
    payload: { name: string; description?: string; version?: number },
  ) =>
    scopedHttp
      .post<DataIngestionStructuredProfile>(
        `${PREFIX}/structured-parse-profiles/${encodeURIComponent(profileId)}/copy`,
        payload,
      )
      .then((r) => r.data),

  validateStructuredProfile: (config: DataIngestionStructuredProfileConfig) =>
    scopedHttp
      .post<{
        valid: boolean;
        checksum: string;
        normalized_config: DataIngestionStructuredProfileConfig;
      }>(`${PREFIX}/structured-parse-profiles/validate`, { config })
      .then((r) => r.data),

  getStorageInfo: () =>
    scopedHttp.get<DataIngestionStorageInfo>(`${PREFIX}/storage/info`).then((r) => r.data),

  inspectUpload: (
    file: File,
    sheetPlans?: DataIngestionSheetParsePlan[],
    structuredProfile?: DataIngestionStructuredProfileConfig,
  ) => {
    const body = new FormData();
    body.append("file", file);
    if (sheetPlans?.length) {
      body.append("sheet_plans", JSON.stringify(sheetPlans));
    }
    if (structuredProfile) {
      body.append("structured_profile", JSON.stringify(structuredProfile));
    }
    return scopedHttp
      .post<DataIngestionInspection>(`${PREFIX}/uploads/inspect`, body)
      .then((r) => r.data);
  },

  createRun: (payload: {
    file: File;
    datasetId: string;
    templateCode: string;
    batchId?: string;
    bulkBatchId?: string;
    sourceId?: string;
    parsePlan?: DataIngestionSheetParsePlan;
    structuredProfile?: DataIngestionStructuredProfileConfig;
    structuredProfileId?: string;
    structuredProfileVersion?: number;
    resourceKey?: string;
    memberKey?: string;
  }) => {
    const body = new FormData();
    body.append("file", payload.file);
    body.append("dataset_id", payload.datasetId);
    if (payload.batchId) {
      body.append("batch_id", payload.batchId);
    }
    if (payload.bulkBatchId) {
      body.append("bulk_batch_id", payload.bulkBatchId);
    }
    body.append("template_code", payload.templateCode);
    if (payload.sourceId) {
      body.append("source_id", payload.sourceId);
    }
    if (payload.parsePlan) {
      body.append("parse_plan", JSON.stringify(payload.parsePlan));
    }
    if (payload.structuredProfile) {
      body.append("structured_profile", JSON.stringify(payload.structuredProfile));
    }
    if (payload.structuredProfileId) {
      body.append("structured_profile_id", payload.structuredProfileId);
    }
    if (payload.structuredProfileVersion) {
      body.append("structured_profile_version", String(payload.structuredProfileVersion));
    }
    if (payload.resourceKey) {
      body.append("resource_key", payload.resourceKey);
    }
    if (payload.memberKey) {
      body.append("member_key", payload.memberKey);
    }
    return scopedHttp.post<DataIngestionRun>(`${PREFIX}/runs`, body).then((r) => r.data);
  },

  createExcelSheetRuns: (payload: {
    file: File;
    datasetId: string;
    templateCode: string;
    batchId?: string;
    bulkBatchId?: string;
    sourceId?: string;
    sheetNames: string[];
    sheetPlans?: DataIngestionSheetParsePlan[];
    resourceKey?: string;
    memberKey?: string;
  }) => {
    const body = new FormData();
    body.append("file", payload.file);
    body.append("dataset_id", payload.datasetId);
    if (payload.batchId) {
      body.append("batch_id", payload.batchId);
    }
    if (payload.bulkBatchId) {
      body.append("bulk_batch_id", payload.bulkBatchId);
    }
    body.append("template_code", payload.templateCode);
    body.append("sheet_names", JSON.stringify(payload.sheetNames));
    if (payload.sheetPlans?.length) {
      body.append("sheet_plans", JSON.stringify(payload.sheetPlans));
    }
    if (payload.sourceId) {
      body.append("source_id", payload.sourceId);
    }
    if (payload.resourceKey) {
      body.append("resource_key", payload.resourceKey);
    }
    if (payload.memberKey) {
      body.append("member_key", payload.memberKey);
    }
    return scopedHttp
      .post<{ items: DataIngestionExcelSheetRunItem[] }>(`${PREFIX}/runs/excel-sheets`, body)
      .then((r) => r.data.items);
  },

  listRuns: (params?: { status?: string; datasetId?: string; limit?: number }) =>
    scopedHttp
      .get<DataIngestionRunListItem[]>(`${PREFIX}/runs`, {
        params: {
          status: params?.status,
          dataset_id: params?.datasetId,
          limit: params?.limit ?? 100,
        },
      })
      .then((r) => r.data),

  listRunsForSpace: (
    spaceId: string,
    params?: { status?: string; datasetId?: string; limit?: number },
  ) =>
    http
      .get<DataIngestionRunListItem[]>(`${PREFIX}/runs`, {
        headers: { "x-data-ingestion-space": spaceId },
        params: {
          status: params?.status,
          dataset_id: params?.datasetId,
          limit: params?.limit ?? 100,
        },
      })
      .then((r) => r.data),

  listRunsForSpacePage: (
    spaceId: string,
    params?: {
      page?: number;
      pageSize?: number;
      status?: string;
      datasetId?: string;
    },
  ) =>
    http
      .get<{
        items: DataIngestionRunListItem[];
        page: number;
        page_size: number;
        total: number;
      }>(`${PREFIX}/runs/page`, {
        headers: { "x-data-ingestion-space": spaceId },
        params: {
          page: params?.page ?? 1,
          page_size: params?.pageSize ?? 200,
          status: params?.status || undefined,
          dataset_id: params?.datasetId || undefined,
        },
      })
      .then((r) => r.data),

  async listAllRunsForSpace(spaceId: string, params?: { status?: string; datasetId?: string }) {
    const items: DataIngestionRunListItem[] = [];
    let page = 1;
    let total = 0;
    do {
      const result = await dataIngestionService.listRunsForSpacePage(spaceId, {
        ...params,
        page,
        pageSize: 200,
      });
      items.push(...result.items);
      total = result.total;
      if (!result.items.length) {
        break;
      }
      page += 1;
    } while (items.length < total);
    return items;
  },

  listDatasetsForSpacePage: (spaceId: string, page = 1, pageSize = 200) =>
    http
      .get<{
        items: DataIngestionDataset[];
        total: number;
        page: number;
        page_size: number;
      }>(`${PREFIX}/datasets/page`, {
        headers: { "x-data-ingestion-space": spaceId },
        params: { page, page_size: pageSize },
      })
      .then((result) => result.data),

  listDatasetsForSpace: (spaceId: string) =>
    loadAllDatasetPages(async (page, pageSize) => {
      const result = await http.get<{
        items: DataIngestionDataset[];
        total: number;
        page: number;
        page_size: number;
      }>(`${PREFIX}/datasets/page`, {
        headers: { "x-data-ingestion-space": spaceId },
        params: { page, page_size: pageSize },
      });
      return result.data;
    }),

  getRunForSpace: (spaceId: string, runId: string) =>
    http
      .get<DataIngestionRun>(`${PREFIX}/runs/${encodeURIComponent(runId)}`, {
        headers: { "x-data-ingestion-space": spaceId },
      })
      .then((r) => r.data),

  deleteRun: (runId: string) => scopedHttp.delete(`${PREFIX}/runs/${encodeURIComponent(runId)}`),

  deleteRunForSpace: (spaceId: string, runId: string) =>
    http.delete(`${PREFIX}/runs/${encodeURIComponent(runId)}`, {
      headers: { "x-data-ingestion-space": spaceId },
    }),

  getRun: (runId: string) =>
    scopedHttp.get<DataIngestionRun>(`${PREFIX}/runs/${runId}`).then((r) => r.data),

  retryRun: (runId: string) =>
    scopedHttp.post<DataIngestionRun>(`${PREFIX}/runs/${runId}/retry`).then((r) => r.data),

  cancelRun: (runId: string) =>
    scopedHttp
      .post<DataIngestionRun>(`${PREFIX}/runs/${encodeURIComponent(runId)}/cancel`)
      .then((r) => r.data),

  downloadRunAsset: (runId: string, filename: string) =>
    scopedHttp
      .get<Blob>(`${PREFIX}/runs/${runId}/asset`, { responseType: "blob" })
      .then((response) => {
        triggerBrowserDownload(response.data, sanitizeDownloadFilename(filename, `run-${runId}`));
      }),

  downloadRunCleaningRejected: (runId: string, filename: string) =>
    scopedHttp
      .get<Blob>(`${PREFIX}/runs/${encodeURIComponent(runId)}/cleaning/rejected`, {
        responseType: "blob",
      })
      .then((response) => {
        triggerBrowserDownload(
          response.data,
          sanitizeDownloadFilename(filename, `run-${runId}-cleaning-rejected.jsonl`),
        );
      }),

  getRunAssetBlob: (runId: string) =>
    scopedHttp
      .get<Blob>(`${PREFIX}/runs/${encodeURIComponent(runId)}/asset`, { responseType: "blob" })
      .then((response) => response.data),

  getRunAssetPreview: (runId: string) =>
    scopedHttp
      .get<Blob>(`${PREFIX}/runs/${encodeURIComponent(runId)}/asset/preview`, {
        responseType: "blob",
      })
      .then((response) => response.data),

  getRunAssetPreviewForSpace: (spaceId: string, runId: string) =>
    http
      .get<Blob>(`${PREFIX}/runs/${encodeURIComponent(runId)}/asset/preview`, {
        headers: { "x-data-ingestion-space": spaceId },
        responseType: "blob",
      })
      .then((response) => response.data),

  getRunVideoPreview: (runId: string) =>
    scopedHttp
      .get<Blob>(`${PREFIX}/runs/${encodeURIComponent(runId)}/asset/stream`, {
        responseType: "blob",
      })
      .then((response) => response.data),

  listRecords: (datasetId: string, params?: { page?: number; pageSize?: number; query?: string }) =>
    scopedHttp
      .get<{
        total: number;
        page: number;
        page_size: number;
        items: DataIngestionDatasetRecord[];
      }>(`${PREFIX}/datasets/${datasetId}/records`, {
        params: {
          page: params?.page ?? 1,
          page_size: params?.pageSize ?? 20,
          q: params?.query || undefined,
        },
      })
      .then((r) => r.data),

  listRecordsForSpace: (
    spaceId: string,
    datasetId: string,
    params?: { page?: number; pageSize?: number; query?: string; runId?: string },
  ) =>
    http
      .get<{
        total: number;
        page: number;
        page_size: number;
        items: DataIngestionDatasetRecord[];
      }>(`${PREFIX}/datasets/${encodeURIComponent(datasetId)}/records`, {
        headers: { "x-data-ingestion-space": spaceId },
        params: {
          page: params?.page ?? 1,
          page_size: params?.pageSize ?? 20,
          q: params?.query || undefined,
          ...(params?.runId ? { run_id: params.runId } : {}),
        },
      })
      .then((r) => r.data),

  listDatasetTables: (datasetId: string) =>
    scopedHttp
      .get<DataIngestionDatasetTable[]>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables`,
      )
      .then((r) => r.data),

  listDatasetTablesForSpace: (spaceId: string, datasetId: string) =>
    http
      .get<DataIngestionDatasetTable[]>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables`,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  previewDatasetTableMatch: (
    datasetId: string,
    payload: {
      filename: string;
      template_code: string;
      source_object?: string;
      source_id?: string | null;
      sheet_name?: string;
      explicit_table_id?: string;
      inspection: JsonObject;
    },
  ) =>
    scopedHttp
      .post<DataIngestionTableMatchPreview>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/table-match-preview`,
        payload,
      )
      .then((r) => r.data),

  getDatasetTableContract: (datasetId: string, tableId: string, sampleSize = 200) =>
    scopedHttp
      .get<DataIngestionDatasetContract>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/contract`,
        { params: { sample_size: sampleSize } },
      )
      .then((r) => r.data),

  listTableRecordsForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    params?: { page?: number; pageSize?: number; query?: string; runId?: string },
  ) =>
    http
      .get<{
        total: number;
        page: number;
        page_size: number;
        table_id: string;
        table_name: string;
        items: DataIngestionDatasetRecord[];
      }>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/records`,
        {
          headers: { "x-data-ingestion-space": spaceId },
          params: {
            page: params?.page ?? 1,
            page_size: params?.pageSize ?? 20,
            q: params?.query || undefined,
            ...(params?.runId ? { run_id: params.runId } : {}),
          },
        },
      )
      .then((r) => r.data),

  getTableRecordDetailForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    recordId: string,
  ) =>
    http
      .get<DataIngestionDatasetRecord>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/records/${encodeURIComponent(recordId)}`,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  getTableRecordByStableIdForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    stableRecordId: string,
  ) =>
    http
      .get<DataIngestionDatasetRecord>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/records/by-stable-id/${encodeURIComponent(stableRecordId)}`,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  updateTableRecordsForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    payload: {
      updates: Array<{
        record_id?: string;
        stable_record_id?: string;
        payload: JsonObject;
        replace_payload?: boolean;
      }>;
      expected_current_run_id?: string;
      reason: string;
      confirm?: boolean;
      replace_payload?: boolean;
      replace_editable_payload?: boolean;
      action?: "edit" | "replace";
      field_schema?: Array<Record<string, unknown>>;
      field_mappings?: Record<string, string>;
    },
  ) =>
    http
      .post<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/records/update`,
        payload,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  deleteTableRecordsForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    payload: {
      record_ids: string[];
      expected_current_run_id?: string;
      reason: string;
      confirm?: boolean;
      permanent?: boolean;
    },
  ) =>
    http
      .post<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/records/delete`,
        payload,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  replaceTableRecordFileForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    recordId: string,
    payload: {
      file: File;
      reason: string;
      expected_current_run_id?: string;
      confirm?: boolean;
    },
  ) => {
    const body = new FormData();
    body.append("file", payload.file);
    body.append("reason", payload.reason);
    body.append("expected_current_run_id", payload.expected_current_run_id ?? "");
    body.append("confirm", String(payload.confirm ?? true));
    return http
      .post<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/records/${encodeURIComponent(recordId)}/replace-file`,
        body,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data);
  },

  previewTableRecordFileReplacementForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    recordId: string,
    payload: {
      file: File;
      sheet_name?: string;
    },
  ) => {
    const body = new FormData();
    body.append("file", payload.file);
    if (payload.sheet_name) body.append("sheet_name", payload.sheet_name);
    return http
      .post<DataIngestionReplacementPreview>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/records/${encodeURIComponent(recordId)}/replace-file/preview`,
        body,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data);
  },

  replaceDatasetTableFileForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    payload: {
      file: File;
      reason: string;
      expected_current_run_id?: string;
      confirm?: boolean;
      sheet_name?: string;
    },
  ) => {
    const body = new FormData();
    body.append("file", payload.file);
    body.append("reason", payload.reason);
    body.append("expected_current_run_id", payload.expected_current_run_id ?? "");
    body.append("confirm", String(payload.confirm ?? true));
    if (payload.sheet_name) body.append("sheet_name", payload.sheet_name);
    return http
      .post<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/replace-file`,
        body,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data);
  },

  previewDatasetTableFileReplacementForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    payload: {
      file: File;
      sheet_name?: string;
    },
  ) => {
    const body = new FormData();
    body.append("file", payload.file);
    if (payload.sheet_name) body.append("sheet_name", payload.sheet_name);
    return http
      .post<DataIngestionReplacementPreview>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/replace-file/preview`,
        body,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data);
  },

  listTableVersionsForSpace: (spaceId: string, datasetId: string, tableId: string) =>
    http
      .get<{
        dataset_id: string;
        table_id: string;
        table_name: string;
        current_run_id: string;
        current_version_number: number;
        table_revision: number;
        items: DataIngestionDatasetVersion[];
      }>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/versions`,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  listDatasetVersionsSummary: (datasetId: string) =>
    scopedHttp
      .get<{
        dataset_id: string;
        table_count: number;
        items: DataIngestionDatasetVersion[];
      }>(`${PREFIX}/datasets/${encodeURIComponent(datasetId)}/versions`)
      .then((r) => r.data),

  listTableVersionRecordsForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    runId: string,
    params?: { page?: number; pageSize?: number },
  ) =>
    http
      .get<{
        total: number;
        page: number;
        page_size: number;
        source: string;
        table?: DataIngestionDatasetTable;
        items: DataIngestionDatasetRecord[];
      }>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/versions/${encodeURIComponent(runId)}/records`,
        {
          headers: { "x-data-ingestion-space": spaceId },
          params: {
            page: params?.page ?? 1,
            page_size: params?.pageSize ?? 20,
          },
        },
      )
      .then((r) => r.data),

  listAllVersions: (params?: {
    datasetId?: string;
    tableId?: string;
    assetType?: "dataset" | "report_graph";
    graphId?: string;
    groupBy?: "dataset";
    scope?: string;
    sourceType?: string;
    operationType?: string;
    startedAfter?: string;
    startedBefore?: string;
    page?: number;
    pageSize?: number;
  }) =>
    scopedHttp
      .get<{
        items: Array<
          DataIngestionDatasetVersion & {
            dataset_name?: string;
            batch_id?: string;
            source_type?: string;
          }
        >;
        total: number;
        group_total?: number;
        page: number;
        page_size: number;
        stats: {
          datasets_with_versions: number;
          current_versions: number;
          history_versions: number;
          duplicate_skips: number;
          latest_updated_at: string | null;
        };
      }>(`${PREFIX}/versions`, {
        params: {
          dataset_id: params?.datasetId || undefined,
          table_id: params?.tableId || undefined,
          asset_type: params?.assetType || undefined,
          graph_id: params?.graphId || undefined,
          group_by: params?.groupBy || undefined,
          scope: params?.scope || undefined,
          source_type: params?.sourceType || undefined,
          operation_type: params?.operationType || undefined,
          started_after: params?.startedAfter || undefined,
          started_before: params?.startedBefore || undefined,
          page: params?.page ?? 1,
          page_size: params?.pageSize ?? 20,
        },
      })
      .then((r) => r.data),

  compareTableVersionsForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    leftRunId: string,
    rightRunId: string,
  ) =>
    http
      .get<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/versions/compare`,
        {
          headers: { "x-data-ingestion-space": spaceId },
          params: { left_run_id: leftRunId, right_run_id: rightRunId },
        },
      )
      .then((r) => r.data),

  restorePreviewTableVersionForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    runId: string,
  ) =>
    http
      .get<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/versions/${encodeURIComponent(runId)}/restore-preview`,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  restoreTableVersionForSpace: (
    spaceId: string,
    datasetId: string,
    tableId: string,
    runId: string,
    payload: { expected_current_run_id: string; reason: string; confirm: boolean },
  ) =>
    http
      .post<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/versions/${encodeURIComponent(runId)}/restore`,
        payload,
        { headers: { "x-data-ingestion-space": spaceId } },
      )
      .then((r) => r.data),

  deleteDatasetTable: (
    datasetId: string,
    tableId: string,
    params?: {
      reason?: string;
      expected_current_run_id?: string;
      permanent?: boolean;
      confirm?: boolean;
    },
  ) =>
    scopedHttp.delete(
      `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}`,
      {
        params: {
          reason: params?.reason || "删除整表",
          expected_current_run_id: params?.expected_current_run_id || undefined,
          permanent: params?.permanent ?? false,
          confirm: params?.confirm ?? true,
        },
      },
    ),

  restoreDatasetTable: (
    datasetId: string,
    tableId: string,
    payload: { reason: string; confirm?: boolean },
  ) =>
    scopedHttp
      .post<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/restore`,
        payload,
      )
      .then((r) => r.data),

  publishDatasetTable: (datasetId: string, tableId: string) =>
    scopedHttp
      .post<Record<string, unknown>>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/publish`,
      )
      .then((r) => r.data),

  createDatasetTableQualityCheck: (datasetId: string, tableId: string) =>
    scopedHttp
      .post<DataIngestionQualityCheck>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/tables/${encodeURIComponent(tableId)}/quality-checks`,
      )
      .then((r) => r.data),

  listDatasetExports: (params?: {
    datasetId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }) =>
    scopedHttp
      .get<{
        items: DataIngestionExportTask[];
        total: number;
        page: number;
        page_size: number;
      }>(`${PREFIX}/exports`, {
        params: {
          dataset_id: params?.datasetId || undefined,
          status: params?.status || undefined,
          page: params?.page ?? 1,
          page_size: params?.pageSize ?? 20,
        },
      })
      .then((r) => r.data),

  createDatasetExport: (
    datasetId: string,
    payload: {
      table_ids?: string[];
      export_format: "csv" | "xlsx" | "json" | "jsonl" | "zip";
      include_history?: boolean;
      include_raw?: boolean;
      profile?: "legacy" | "clean" | "clean_with_provenance" | "archive";
      provenance_fields?: string[];
      filters?: JsonObject;
    },
  ) =>
    scopedHttp
      .post<DataIngestionExportTask>(
        `${PREFIX}/datasets/${encodeURIComponent(datasetId)}/exports`,
        payload,
      )
      .then((r) => r.data),

  getDatasetExport: (exportId: string) =>
    scopedHttp
      .get<DataIngestionExportTask>(`${PREFIX}/exports/${encodeURIComponent(exportId)}`)
      .then((r) => r.data),

  cancelDatasetExport: (exportId: string) =>
    scopedHttp
      .post<DataIngestionExportTask>(`${PREFIX}/exports/${encodeURIComponent(exportId)}/cancel`)
      .then((r) => r.data),

  retryDatasetExport: (exportId: string) =>
    scopedHttp
      .post<DataIngestionExportTask>(`${PREFIX}/exports/${encodeURIComponent(exportId)}/retry`)
      .then((r) => r.data),

  downloadDatasetExport: (exportId: string, filename: string) =>
    scopedHttp
      .get<Blob>(`${PREFIX}/exports/${encodeURIComponent(exportId)}/download`, {
        responseType: "blob",
      })
      .then((response) => {
        triggerBrowserDownload(
          response.data,
          sanitizeDownloadFilename(filename, `dataset-export-${exportId}`),
        );
      }),

  listScanJobs: () =>
    scopedHttp.get<DataIngestionAutoScanJob[]>(`${PREFIX}/auto-scan/jobs`).then((r) => r.data),

  getScanStatus: () =>
    scopedHttp
      .get<DataIngestionScanSchedulerStatus>(`${PREFIX}/auto-scan/status`)
      .then((r) => r.data),

  updateScanConcurrency: (maxConcurrency: number) =>
    scopedHttp
      .put<{ max_concurrency: number; active_jobs: number }>(`${PREFIX}/auto-scan/concurrency`, {
        max_concurrency: maxConcurrency,
      })
      .then((r) => r.data),

  createScanJob: (payload: Record<string, unknown>) =>
    scopedHttp
      .post<DataIngestionAutoScanJob>(`${PREFIX}/auto-scan/jobs`, payload)
      .then((r) => r.data),

  listScanRuns: (params?: { jobId?: string; status?: string; limit?: number }) =>
    scopedHttp
      .get<DataIngestionScanRun[]>(`${PREFIX}/auto-scan/runs`, {
        params: {
          job_id: params?.jobId || undefined,
          status: params?.status || undefined,
          limit: params?.limit ?? 100,
        },
      })
      .then((r) => r.data),

  getScanRun: (scanRunId: string) =>
    scopedHttp
      .get<DataIngestionScanRun>(`${PREFIX}/auto-scan/runs/${encodeURIComponent(scanRunId)}`)
      .then((r) => r.data),

  listScanRunsForSpace: (
    spaceId: string,
    params?: { jobId?: string; status?: string; limit?: number },
  ) =>
    http
      .get<DataIngestionScanRun[]>(`${PREFIX}/auto-scan/runs`, {
        headers: { "x-data-ingestion-space": spaceId },
        params: {
          job_id: params?.jobId || undefined,
          status: params?.status || undefined,
          limit: params?.limit ?? 100,
        },
      })
      .then((r) => r.data),

  getScanRunForSpace: (spaceId: string, scanRunId: string) =>
    http
      .get<DataIngestionScanRun>(`${PREFIX}/auto-scan/runs/${encodeURIComponent(scanRunId)}`, {
        headers: { "x-data-ingestion-space": spaceId },
      })
      .then((r) => r.data),

  updateScanJob: (jobId: string, payload: Record<string, unknown>) =>
    scopedHttp
      .put<DataIngestionAutoScanJob>(`${PREFIX}/auto-scan/jobs/${jobId}`, payload)
      .then((r) => r.data),

  runScanJob: (jobId: string) =>
    scopedHttp
      .post<DataIngestionAutoScanJob>(`${PREFIX}/auto-scan/jobs/${jobId}/run?wait=false`)
      .then((r) => r.data),

  pauseScanJob: (jobId: string) =>
    scopedHttp
      .post<{ id: string; status: string }>(
        `${PREFIX}/auto-scan/jobs/${encodeURIComponent(jobId)}/pause`,
      )
      .then((r) => r.data),

  resumeScanJob: (jobId: string) =>
    scopedHttp
      .post<{ id: string; status: string; next_scan_at: string }>(
        `${PREFIX}/auto-scan/jobs/${encodeURIComponent(jobId)}/resume`,
      )
      .then((r) => r.data),

  retryScanEvent: (
    scanRunId: string,
    eventId: string,
    payload?: {
      parse_plan?: DataIngestionSheetParsePlan;
      sheet_plans?: Record<string, DataIngestionSheetParsePlan>;
    },
  ) =>
    scopedHttp
      .post<{
        event: {
          id: string;
          status: string;
          message: string;
          ingestion_run_id: string | null;
          details: JsonObject;
        };
        job_status: string;
        scan_state: JsonObject;
      }>(
        `${PREFIX}/auto-scan/runs/${encodeURIComponent(scanRunId)}/events/${encodeURIComponent(
          eventId,
        )}/retry`,
        payload ?? {},
      )
      .then((r) => r.data),

  runSourceIngestion: async (payload: {
    datasetId: string;
    name: string;
    path?: string;
    scanType: string;
    sourceId: string;
    templateCode: string;
    structuredProfileId?: string;
    structuredProfileVersion?: number;
  }) => {
    const job = await scopedHttp
      .post<DataIngestionAutoScanJob>(`${PREFIX}/auto-scan/jobs`, {
        dataset_id: payload.datasetId,
        enabled: true,
        file_pattern: "*",
        interval_seconds: 86_400,
        name: payload.name,
        path: payload.path || "",
        recursive: true,
        scan_type: payload.scanType,
        source_id: payload.sourceId,
        template_code: payload.templateCode,
        ...(payload.structuredProfileId
          ? {
              structured_profile_id: payload.structuredProfileId,
              structured_profile_version: payload.structuredProfileVersion || 0,
            }
          : {}),
      })
      .then((response) => response.data);
    try {
      const completedJob = await scopedHttp
        .post<DataIngestionAutoScanJob>(
          `${PREFIX}/auto-scan/jobs/${job.id}/run?drain=${
            payload.scanType === "database" ? "false" : "true"
          }`,
        )
        .then((response) => response.data);
      const run = completedJob.last_run_id
        ? await scopedHttp
            .get<DataIngestionRun>(`${PREFIX}/runs/${encodeURIComponent(completedJob.last_run_id)}`)
            .then((response) => response.data)
        : null;
      return {
        job: completedJob,
        run,
        unchanged: completedJob.scan_state?.unchanged === true,
      };
    } finally {
      await scopedHttp
        .delete<{ deleted: boolean }>(`${PREFIX}/auto-scan/jobs/${job.id}`)
        .catch(() => undefined);
    }
  },

  deleteScanJob: (jobId: string) =>
    scopedHttp.delete<{ deleted: boolean }>(`${PREFIX}/auto-scan/jobs/${jobId}`),

  getAgentManifest: (agentKey = "marine-data-ingestion-agent") =>
    scopedHttp
      .get<DataIngestionAgentManifest>(`${PREFIX}/agent/manifest`, {
        params: { agent_key: agentKey },
      })
      .then((r) => r.data),

  getAgentSkill: (agentKey = "marine-data-ingestion-agent") =>
    scopedHttp
      .get<DataIngestionAgentSkill>(`${PREFIX}/agent/skill`, {
        params: { agent_key: agentKey },
      })
      .then((r) => r.data),

  listCustomMcpTools: () =>
    scopedHttp
      .get<DataIngestionCustomMcpTool[]>(`${PREFIX}/capabilities/mcp-tools`)
      .then((r) => r.data),

  createCustomMcpTool: (payload: {
    name: string;
    display_name: string;
    description: string;
    read_only: boolean;
    requires_approval: boolean;
    tool_type: "http";
    config: Record<string, unknown>;
    enabled: boolean;
  }) =>
    scopedHttp
      .post<DataIngestionCustomMcpTool>(`${PREFIX}/capabilities/mcp-tools`, payload)
      .then((r) => r.data),

  updateCustomMcpTool: (
    toolId: string,
    payload: Partial<{
      display_name: string;
      description: string;
      read_only: boolean;
      requires_approval: boolean;
      config: Record<string, unknown>;
      enabled: boolean;
    }>,
  ) =>
    scopedHttp
      .put<DataIngestionCustomMcpTool>(
        `${PREFIX}/capabilities/mcp-tools/${encodeURIComponent(toolId)}`,
        payload,
      )
      .then((r) => r.data),

  deleteCustomMcpTool: (toolId: string) =>
    scopedHttp.delete(`${PREFIX}/capabilities/mcp-tools/${encodeURIComponent(toolId)}`),

  listCustomSkills: () =>
    scopedHttp.get<DataIngestionCustomSkill[]>(`${PREFIX}/capabilities/skills`).then((r) => r.data),

  createCustomSkill: (payload: {
    name: string;
    display_name: string;
    description: string;
    content: string;
    enabled: boolean;
  }) =>
    scopedHttp
      .post<DataIngestionCustomSkill>(`${PREFIX}/capabilities/skills`, payload)
      .then((r) => r.data),

  updateCustomSkill: (
    skillId: string,
    payload: Partial<{
      display_name: string;
      description: string;
      content: string;
      enabled: boolean;
    }>,
  ) =>
    scopedHttp
      .put<DataIngestionCustomSkill>(
        `${PREFIX}/capabilities/skills/${encodeURIComponent(skillId)}`,
        payload,
      )
      .then((r) => r.data),

  deleteCustomSkill: (skillId: string) =>
    scopedHttp.delete(`${PREFIX}/capabilities/skills/${encodeURIComponent(skillId)}`),

  getAgentStatus: () =>
    scopedHttp.get<DataIngestionAgentStatus>(`${PREFIX}/agent/status`).then((r) => r.data),

  listAgentSessions: (agentKey = "marine-data-ingestion-agent") =>
    scopedHttp
      .get<DataIngestionAgentSession[]>(`${PREFIX}/agent/sessions`, {
        params: { agent_key: agentKey },
      })
      .then((r) => r.data),

  createAgentSession: (title = "", agentKey = "marine-data-ingestion-agent") =>
    scopedHttp
      .post<DataIngestionAgentSession>(`${PREFIX}/agent/sessions`, {
        title,
        agent_key: agentKey,
      })
      .then((r) => r.data),

  getAgentSession: (sessionId: string) =>
    scopedHttp
      .get<DataIngestionAgentSessionDetail>(`${PREFIX}/agent/sessions/${sessionId}`)
      .then((r) => r.data),

  listAgentBatchPlans: (sessionId: string) =>
    scopedHttp
      .get<DataIngestionBatchPlan[]>(`${PREFIX}/agent/batches`, {
        headers: { "x-data-ingestion-agent-session-id": sessionId },
      })
      .then((r) => r.data),

  inspectAgentAttachments: (sessionId: string, attachmentIds: string[]) =>
    scopedHttp
      .post<DataIngestionAttachmentInspection>(
        `${PREFIX}/agent/batches/inspect`,
        { attachment_ids: attachmentIds },
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  createAgentBatchPlan: (
    sessionId: string,
    payload: {
      data_space_id?: string;
      attachment_ids: string[];
      groups: Array<{
        data_type_group: string;
        template_code: string;
        attachment_ids: string[];
        dataset_ref?: string;
        target_dataset_id?: string;
        target_dataset_name?: string;
        dataset_action?: string;
        dataset_create_spec?: Record<string, unknown>;
      }>;
    },
  ) =>
    scopedHttp
      .post<DataIngestionBatchPlan>(
        `${PREFIX}/agent/batches`,
        payload,
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  updateAgentBatchPlan: (
    sessionId: string,
    planId: string,
    groups: Array<{
      group_id: string;
      dataset_ref?: string;
      target_dataset_id?: string;
      target_dataset_name?: string;
      dataset_action?: string;
      dataset_create_spec?: Record<string, unknown>;
    }>,
  ) =>
    scopedHttp
      .put<DataIngestionBatchPlan>(
        `${PREFIX}/agent/batches/${encodeURIComponent(planId)}`,
        { groups },
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  approveAgentBatchPlan: (sessionId: string, planId: string) =>
    scopedHttp
      .post<DataIngestionBatchPlan>(
        `${PREFIX}/agent/batches/${encodeURIComponent(planId)}/approve`,
        {},
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  createAgentBatchDatasets: (sessionId: string, planId: string) =>
    scopedHttp
      .post<DataIngestionBatchPlan>(
        `${PREFIX}/agent/batches/${encodeURIComponent(planId)}/datasets`,
        {},
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  executeAgentBatch: (sessionId: string, planId: string) =>
    scopedHttp
      .post<DataIngestionBatchPlan>(
        `${PREFIX}/agent/batches/${encodeURIComponent(planId)}/execute`,
        {},
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  getAgentBatchStatus: (sessionId: string, planId: string) =>
    scopedHttp
      .get<DataIngestionBatchPlan>(
        `${PREFIX}/agent/batches/${encodeURIComponent(planId)}/status`,
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  retryAgentBatch: (sessionId: string, planId: string, itemIds: string[] = []) =>
    scopedHttp
      .post<DataIngestionBatchPlan>(
        `${PREFIX}/agent/batches/${encodeURIComponent(planId)}/retry`,
        { item_ids: itemIds },
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  cancelAgentBatch: (sessionId: string, planId: string) =>
    scopedHttp
      .post<DataIngestionBatchPlan>(
        `${PREFIX}/agent/batches/${encodeURIComponent(planId)}/cancel`,
        {},
        agentSessionConfig(sessionId),
      )
      .then((r) => r.data),

  deleteAgentSession: (sessionId: string, force = false) =>
    scopedHttp.delete(`${PREFIX}/agent/sessions/${sessionId}`, {
      params: force ? { force: true } : undefined,
    }),

  sendAgentMessage: (sessionId: string, content: string) =>
    scopedHttp
      .post<DataIngestionAgentSessionDetail>(`${PREFIX}/agent/sessions/${sessionId}/messages`, {
        content,
      })
      .then((r) => r.data),

  streamAgentMessage: async (
    sessionId: string,
    content: string,
    onEvent: (event: DataIngestionAgentStreamEvent) => void,
    signal?: AbortSignal,
  ) => {
    const response = await openAgentStream(`/agent/sessions/${sessionId}/messages/stream`, {
      body: JSON.stringify({ content }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
      signal,
    });
    return consumeAgentStream(response, onEvent);
  },

  sendAgentMessageWithAttachment: (sessionId: string, content: string, file: File) => {
    const body = new FormData();
    body.append("content", content);
    body.append("file", file);
    return scopedHttp
      .post<DataIngestionAgentSessionDetail>(
        `${PREFIX}/agent/sessions/${sessionId}/messages/attachment`,
        body,
      )
      .then((r) => r.data);
  },

  streamAgentMessageWithAttachment: async (
    sessionId: string,
    content: string,
    file: File,
    onEvent: (event: DataIngestionAgentStreamEvent) => void,
    signal?: AbortSignal,
  ) => {
    const body = new FormData();
    body.append("content", content);
    body.append("file", file);
    const response = await openAgentStream(
      `/agent/sessions/${sessionId}/messages/attachment/stream`,
      {
        body,
        method: "POST",
        signal,
      },
    );
    return consumeAgentStream(response, onEvent);
  },

  streamAgentMessageWithAttachments: async (
    sessionId: string,
    content: string,
    files: File[],
    onEvent: (event: DataIngestionAgentStreamEvent) => void,
    signal?: AbortSignal,
  ) => {
    const body = new FormData();
    body.append("content", content);
    files.forEach((file) => body.append("files", file));
    const response = await openAgentStream(
      `/agent/sessions/${sessionId}/messages/attachments/stream`,
      {
        body,
        method: "POST",
        signal,
      },
    );
    return consumeAgentStream(response, onEvent);
  },

  approveAgentTool: (sessionId: string, approvalId: string, reason: string) =>
    scopedHttp
      .post<DataIngestionAgentSessionDetail>(
        `${PREFIX}/agent/sessions/${sessionId}/approvals/${approvalId}/approve`,
        { reason },
      )
      .then((r) => r.data),

  approveAgentToolsBatch: (sessionId: string, approvalIds: string[], reason: string) =>
    scopedHttp
      .post<DataIngestionAgentApprovalBatchResult>(
        `${PREFIX}/agent/sessions/${sessionId}/approvals/approve-batch`,
        { approval_ids: approvalIds, reason },
      )
      .then((r) => r.data),

  streamApproveAgentTool: async (
    sessionId: string,
    approvalId: string,
    reason: string,
    onEvent: (event: DataIngestionAgentStreamEvent) => void,
  ) => {
    const response = await openAgentStream(
      `/agent/sessions/${sessionId}/approvals/${approvalId}/approve/stream`,
      {
        body: JSON.stringify({ reason }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      },
    );
    return consumeAgentStream(response, onEvent);
  },

  rejectAgentTool: (sessionId: string, approvalId: string, reason: string) =>
    scopedHttp
      .post<DataIngestionAgentSessionDetail>(
        `${PREFIX}/agent/sessions/${sessionId}/approvals/${approvalId}/reject`,
        { reason },
      )
      .then((r) => r.data),

  streamRejectAgentTool: async (
    sessionId: string,
    approvalId: string,
    reason: string,
    onEvent: (event: DataIngestionAgentStreamEvent) => void,
  ) => {
    const response = await openAgentStream(
      `/agent/sessions/${sessionId}/approvals/${approvalId}/reject/stream`,
      {
        body: JSON.stringify({ reason }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      },
    );
    return consumeAgentStream(response, onEvent);
  },

  addAgentMemory: (sessionId: string, key: string, value: string) =>
    scopedHttp.post(`${PREFIX}/agent/sessions/${sessionId}/memories`, { key, value }),

  deleteAgentMemory: (sessionId: string, memoryId: string) =>
    scopedHttp.delete(`${PREFIX}/agent/sessions/${sessionId}/memories/${memoryId}`),
};
