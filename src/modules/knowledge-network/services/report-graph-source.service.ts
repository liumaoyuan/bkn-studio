/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type {
  AssertionView,
  EntityView,
  EventView,
  ReportGraphCollection,
} from "@/modules/report-graph/types/report-graph";

export type ReportGraphRecordType = "entity" | "assertion" | "event";

export interface ReportGraphSourceRecord {
  id: string;
  graphId: string;
  recordType: ReportGraphRecordType;
  title: string;
  preview: string;
  payload: Record<string, unknown>;
  runId: string;
  createdAt: string;
}

export interface ReportGraphSourceRecordPage {
  items: ReportGraphSourceRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ReportGraphCopilotSample {
  fileName: string;
  file: File;
  rows: number;
  columns: string[];
  recordType: ReportGraphRecordType;
}

export const REPORT_GRAPH_RECORD_TYPES: ReportGraphRecordType[] = ["entity", "assertion", "event"];

export const REPORT_GRAPH_RECORD_TYPE_LABEL_KEYS: Record<ReportGraphRecordType, string> = {
  assertion: "knowledgeNetwork.reportGraphRecordTypeAssertion",
  entity: "knowledgeNetwork.reportGraphRecordTypeEntity",
  event: "knowledgeNetwork.reportGraphRecordTypeEvent",
};

const REPORT_GRAPH_RECORD_TYPE_FILE_SUFFIX: Record<ReportGraphRecordType, string> = {
  assertion: "assertions",
  entity: "entities",
  event: "events",
};

export class EmptyReportGraphSampleError extends Error {
  readonly collectionName: string;
  readonly recordType: ReportGraphRecordType;

  constructor(collectionName: string, recordType: ReportGraphRecordType) {
    super("empty report graph sample");
    this.name = "EmptyReportGraphSampleError";
    this.collectionName = collectionName;
    this.recordType = recordType;
  }
}

export async function listReportGraphSources(spaceId: string) {
  const collections = await reportGraphService.listGraphCollectionsForSpace(spaceId);
  return collections
    .filter(
      (item) =>
        !item.deleted_at &&
        item.lifecycle_status !== "deleted" &&
        item.lifecycle_status !== "purging",
    )
    .sort((left, right) => {
      const leftTime = Date.parse(left.updated_at || left.created_at || "");
      const rightTime = Date.parse(right.updated_at || right.created_at || "");
      return (
        (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0)
      );
    });
}

function compactJson(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "[unserializable]";
  }
}

function entityRecord(graphId: string, item: EntityView): ReportGraphSourceRecord {
  const attributes = item.attributes ?? {};
  const preview = [item.entity_type, compactJson(attributes)].filter(Boolean).join(" · ");
  return {
    createdAt: item.updated_at || "",
    graphId,
    id: item.id,
    payload: {
      attributes_json: compactJson(attributes),
      canonical_key: item.canonical_key,
      confidence: item.confidence,
      entity_id: item.id,
      entity_type: item.entity_type,
      name: item.canonical_name,
      record_type: "entity",
      relation_count: item.relation_count,
      review_status: item.review_status,
      source_report_count: item.source_report_count,
      status: item.status,
    },
    preview,
    recordType: "entity",
    runId: "",
    title: item.canonical_name,
  };
}

function assertionRecord(graphId: string, item: AssertionView): ReportGraphSourceRecord {
  const target = item.object_name || item.event_title || item.event_id || item.predicate;
  const title = `${item.subject_name || item.subject_entity_id} ${item.predicate} ${target}`;
  return {
    createdAt: item.changed_at || item.asserted_at || "",
    graphId,
    id: item.id,
    payload: {
      assertion_id: item.id,
      confidence: item.confidence,
      evidence_count: item.evidence_count,
      event_id: item.event_id || "",
      event_title: item.event_title || "",
      evidence_quotes: (item.evidence ?? [])
        .map((evidence) => evidence?.quote ?? "")
        .filter(Boolean)
        .join(" | "),
      object_entity_id: item.object_entity_id || "",
      object_name: item.object_name || "",
      occurred_at: item.occurred_at || "",
      predicate: item.predicate,
      record_type: "assertion",
      roles_json: compactJson(item.roles ?? []),
      status: item.status,
      subject_entity_id: item.subject_entity_id,
      subject_name: item.subject_name || "",
      valid_from: item.valid_from || "",
      valid_to: item.valid_to || "",
      validity_state: item.validity_state || "",
    },
    preview: [item.occurred_at, item.evidence?.[0]?.quote].filter(Boolean).join(" · "),
    recordType: "assertion",
    runId: item.extraction_run_id ?? "",
    title,
  };
}

function eventRecord(graphId: string, item: EventView): ReportGraphSourceRecord {
  const participants = item.participants ?? [];
  return {
    createdAt: item.asserted_at || "",
    graphId,
    id: item.id,
    payload: {
      attributes_json: compactJson(item.attributes ?? {}),
      confidence: item.confidence,
      event_id: item.id,
      event_type: item.event_type,
      location_entity_id: item.location_entity_id || "",
      location_name: item.location_name || "",
      participants_json: compactJson(participants),
      record_type: "event",
      review_status: item.review_status,
      status: item.status,
      time_end: item.time_end || "",
      time_start: item.time_start || "",
      title: item.title,
    },
    preview: [item.time_start, item.location_name, item.event_type].filter(Boolean).join(" · "),
    recordType: "event",
    runId: item.extraction_run_id ?? "",
    title: item.title,
  };
}

export async function listReportGraphSourceRecords(
  spaceId: string,
  graphId: string,
  recordType: ReportGraphRecordType,
  params: {
    page?: number;
    pageSize?: number;
    query?: string;
  } = {},
): Promise<ReportGraphSourceRecordPage> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const query = params.query?.trim() || undefined;
  if (recordType === "entity") {
    const response = await reportGraphService.listEntitiesForGraph(spaceId, graphId, {
      page,
      pageSize,
      q: query,
      status: "all",
    });
    return {
      items: response.entries.map((item) => entityRecord(graphId, item)),
      page: response.page,
      pageSize: response.page_size,
      total: response.total,
    };
  }
  if (recordType === "assertion") {
    const response = await reportGraphService.listAssertionsForGraph(spaceId, graphId, {
      page,
      pageSize,
      q: query,
      status: "all",
    });
    return {
      items: response.entries.map((item) => assertionRecord(graphId, item)),
      page: response.page,
      pageSize: response.page_size,
      total: response.total,
    };
  }
  const response = await reportGraphService.listEventsForGraph(spaceId, graphId, {
    page,
    pageSize,
    q: query,
    status: "all",
  });
  return {
    items: response.entries.map((item) => eventRecord(graphId, item)),
    page: response.page,
    pageSize: response.page_size,
    total: response.total,
  };
}

function csvCell(value: unknown) {
  if (value === null || value === undefined) {
    return "";
  }
  const text = typeof value === "string" ? value : compactJson(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function safeFileName(value: string) {
  return value.replace(/[\\/:*?"<>|]+/g, "_").trim() || "report-graph";
}

export async function buildReportGraphCopilotSamples(
  spaceId: string,
  collection: ReportGraphCollection,
  recordTypes: ReportGraphRecordType[],
): Promise<ReportGraphCopilotSample[]> {
  const selectedTypes = REPORT_GRAPH_RECORD_TYPES.filter((type) => recordTypes.includes(type));
  const samples = await Promise.all(
    selectedTypes.map(async (recordType) => {
      const result = await listReportGraphSourceRecords(spaceId, collection.id, recordType, {
        page: 1,
        pageSize: 200,
      });
      if (result.items.length > 0) {
        const columns: string[] = [];
        const seen = new Set<string>();
        for (const item of result.items) {
          for (const key of Object.keys(item.payload)) {
            if (!seen.has(key)) {
              seen.add(key);
              columns.push(key);
            }
          }
        }
        const lines = [columns.map(csvCell).join(",")];
        for (const item of result.items) {
          lines.push(columns.map((column) => csvCell(item.payload[column])).join(","));
        }
        const fileName = `${safeFileName(collection.name)}_${REPORT_GRAPH_RECORD_TYPE_FILE_SUFFIX[recordType]}.csv`;
        return {
          columns,
          file: new File([`\uFEFF${lines.join("\n")}`], fileName, {
            type: "text/csv",
          }),
          fileName,
          recordType,
          rows: result.items.length,
        };
      }
      return null;
    }),
  );
  const available = samples.filter((sample): sample is ReportGraphCopilotSample => sample !== null);
  if (available.length === 0 && selectedTypes.length > 0) {
    throw new EmptyReportGraphSampleError(collection.name, selectedTypes[0]);
  }
  return available;
}
