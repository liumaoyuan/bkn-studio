/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  dataIngestionService,
  setDataIngestionSpace,
} from "@/modules/data-ingestion/services/data-ingestion.service";
import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";

import {
  normalizeMaritimeTimelineDataset,
  type MaritimeTimelineNormalizationResult,
  type MissingFrameMode,
  type TimelineRow,
} from "./maritime-timeline-dataset";
import {
  runDataFileImport,
  type DataImportFieldMapping,
  type DataImportFieldType,
  type DataImportMapping,
} from "./data-import.service";

const PAGE_SIZE = 500;

type GroupedTimelineTables = {
  events: TimelineRow[];
  frames: TimelineRow[];
  locations: TimelineRow[];
  ports: TimelineRow[];
  ships: TimelineRow[];
};

const TABLE_ALIASES: Record<string, keyof GroupedTimelineTables> = {
  activity: "events",
  activities: "events",
  activity_snapshot: "events",
  event: "events",
  events: "events",
  事件: "events",
  活动快照: "events",
  frame: "frames",
  frames: "frames",
  manifest: "frames",
  帧: "frames",
  location: "locations",
  locations: "locations",
  harbor_area: "locations",
  港区区域: "locations",
  naval_port: "ports",
  port: "ports",
  ports: "ports",
  军港: "ports",
  ship: "ships",
  ships: "ships",
  舰艇: "ships",
};

function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function tableNameOf(payload: Record<string, unknown>): string {
  return (
    textOf(payload.record_type) ||
    textOf(payload.table_name) ||
    textOf(payload.entity_type) ||
    textOf(payload._table)
  ).toLowerCase();
}

export function groupMaritimeTimelineRecords(
  records: ReadonlyArray<Pick<DataIngestionDatasetRecord, "payload">>,
): {
  manifest: Record<string, unknown> | null;
  tables: GroupedTimelineTables;
} {
  const tables: GroupedTimelineTables = {
    events: [],
    frames: [],
    locations: [],
    ports: [],
    ships: [],
  };
  let manifest: Record<string, unknown> | null = null;

  for (const record of records) {
    const payload = record.payload as Record<string, unknown>;
    const rawTable = tableNameOf(payload);
    const table = TABLE_ALIASES[rawTable];
    if (!table) {
      throw new Error(`态势数据集记录缺少可识别的 record_type/table_name：${rawTable || "(空)"}`);
    }
    if (rawTable === "manifest") {
      manifest = payload;
      if (Array.isArray(payload.frames)) {
        for (const frame of payload.frames) {
          if (frame && typeof frame === "object") {
            tables.frames.push(frame as TimelineRow);
          }
        }
      }
      continue;
    }
    tables[table].push({ ...payload });
  }
  return { manifest, tables };
}

async function activateReadyDataSpace(): Promise<string> {
  const spaces = await dataIngestionService.listDataSpaces();
  const space =
    spaces.find((item) => item.is_default) ?? spaces.find((item) => item.status === "ready");
  if (!space) {
    throw new Error("数据入库还没有可用的数据空间");
  }
  setDataIngestionSpace(space.id);
  return space.id;
}

async function listAllDatasetRecords(
  spaceId: string,
  datasetId: string,
  tableId = "",
): Promise<DataIngestionDatasetRecord[]> {
  const records: DataIngestionDatasetRecord[] = [];
  let page = 1;
  while (page <= 200) {
    const result = tableId
      ? await dataIngestionService.listTableRecordsForSpace(spaceId, datasetId, tableId, {
          page,
          pageSize: PAGE_SIZE,
        })
      : await dataIngestionService.listRecords(datasetId, {
          page,
          pageSize: PAGE_SIZE,
        });
    records.push(...result.items);
    if (result.items.length < PAGE_SIZE || records.length >= result.total) {
      break;
    }
    page += 1;
  }
  return records;
}

export async function loadPlatformMaritimeTimelineDataset(
  datasetId: string,
  tableId = "",
): Promise<MaritimeTimelineNormalizationResult> {
  const spaceId = await activateReadyDataSpace();
  const records = await listAllDatasetRecords(spaceId, datasetId, tableId);
  if (records.length === 0) {
    throw new Error("所选态势数据集还没有记录");
  }
  const grouped = groupMaritimeTimelineRecords(records);
  const missingFrameValue = textOf(grouped.manifest?.missing_frame_mode);
  const missingFrameMode: MissingFrameMode | undefined =
    missingFrameValue === "carry-forward" || missingFrameValue === "unknown"
      ? missingFrameValue
      : undefined;
  return normalizeMaritimeTimelineDataset({
    ...grouped.tables,
    missingFrameMode,
    schemaVersion: textOf(grouped.manifest?.schema_version) || undefined,
  });
}

type CsvTableDefinition = {
  fields: Array<[sourceColumn: string, propertyName: string, type: DataImportFieldType]>;
  filename: string;
  objectTypeId: string;
  objectTypeName: string;
  primaryKey: string;
  rows: TimelineRow[];
};

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : JSON.stringify(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function rowsToCsvFile(
  filename: string,
  rows: readonly TimelineRow[],
  fields: ReadonlyArray<[string, string, DataImportFieldType]>,
): File {
  const headers = fields.map(([column]) => column);
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(headers.map((column) => csvCell(row[column])).join(","));
  }
  return new File([`\uFEFF${lines.join("\n")}`], filename, {
    type: "text/csv",
  });
}

function mappingFields(
  fields: ReadonlyArray<[string, string, DataImportFieldType]>,
): DataImportFieldMapping[] {
  return fields.map(([sourceColumn, propertyName, type]) => ({
    propertyName,
    sourceColumn,
    type,
  }));
}

export type MaritimeTimelineImportTableReport = {
  failed: number;
  filename: string;
  objectTypeName: string;
  written: number;
};

export type MaritimeTimelineImportResult = {
  normalized: MaritimeTimelineNormalizationResult;
  tables: MaritimeTimelineImportTableReport[];
};

export async function importNormalizedMaritimeTimelineDataset(
  networkId: string,
  normalized: MaritimeTimelineNormalizationResult,
): Promise<MaritimeTimelineImportResult> {
  if (!normalized.ok) {
    throw new Error(
      `态势数据集校验未通过：${normalized.errors
        .slice(0, 5)
        .map((item) => item.message)
        .join("；")}`,
    );
  }
  const definitions: CsvTableDefinition[] = [
    {
      fields: [
        ["instance_id", "instance_id", "string"],
        ["name", "name", "string"],
        ["hull_number", "hull_number", "string"],
        ["ship_type", "ship_type", "string"],
        ["synthetic", "synthetic", "boolean"],
      ],
      filename: "ships.csv",
      objectTypeId: "navy_port_ship",
      objectTypeName: "舰艇",
      primaryKey: "instance_id",
      rows: normalized.tables.ships,
    },
    {
      fields: [
        ["facility_id", "facility_id", "string"],
        ["facility_name", "facility_name", "string"],
        ["synthetic", "synthetic", "boolean"],
      ],
      filename: "ports.csv",
      objectTypeId: "navy_port_naval_port",
      objectTypeName: "军港",
      primaryKey: "facility_id",
      rows: normalized.tables.ports,
    },
    {
      fields: [
        ["location_id", "location_id", "string"],
        ["location_name", "location_name", "string"],
        ["facility_id", "facility_id", "string"],
        ["synthetic", "synthetic", "boolean"],
      ],
      filename: "locations.csv",
      objectTypeId: "navy_port_harbor_area",
      objectTypeName: "港区区域",
      primaryKey: "location_id",
      rows: normalized.tables.locations,
    },
    {
      fields: [
        ["event_id", "event_id", "string"],
        ["event_type", "event_type", "string"],
        ["event_name", "event_name", "string"],
        ["ship_id", "ship_id", "string"],
        ["location_id", "location_id", "string"],
        ["from_location_id", "from_location_id", "string"],
        ["occurred_at", "occurred_at", "datetime"],
        ["valid_from", "valid_from", "datetime"],
        ["valid_to", "valid_to", "datetime"],
        ["frame_id", "frame_id", "string"],
        ["activity", "activity", "string"],
        ["movement_state", "movement_state", "string"],
        ["sub_location", "sub_location", "string"],
        ["description", "description", "string"],
        ["image_file", "image_file", "string"],
        ["image_width", "image_width", "number"],
        ["image_height", "image_height", "number"],
        ["annotation_width", "annotation_width", "number"],
        ["annotation_height", "annotation_height", "number"],
        ["evidence_bbox_json", "evidence_bbox_json", "string"],
        ["confidence", "confidence", "number"],
      ],
      filename: "events.csv",
      objectTypeId: "navy_port_event",
      objectTypeName: "事件",
      primaryKey: "event_id",
      rows: normalized.tables.events,
    },
  ];

  const reports: MaritimeTimelineImportTableReport[] = [];
  for (const definition of definitions) {
    const publishedFields = definition.fields.filter(([column]) =>
      definition.rows.some((row) => column in row),
    );
    const file = rowsToCsvFile(definition.filename, definition.rows, definition.fields);
    const mapping: DataImportMapping = {
      identityMode: "business",
      objects: [
        {
          fields: mappingFields(publishedFields),
          objectTypeId: definition.objectTypeId,
          objectTypeName: definition.objectTypeName,
          primaryKeyColumn: definition.primaryKey,
        },
      ],
    };
    const report = await runDataFileImport({
      file,
      mapping,
      networkId,
      options: { writeMode: "replace" },
    });
    if (!report.ok) {
      throw new Error(
        `${definition.objectTypeName}导入失败：${report.issues?.[0]?.message || "请检查数据格式"}`,
      );
    }
    const objectReport = report.objects[0];
    reports.push({
      failed: objectReport?.failed ?? 0,
      filename: definition.filename,
      objectTypeName: definition.objectTypeName,
      written: objectReport?.written ?? 0,
    });
  }
  return { normalized, tables: reports };
}
