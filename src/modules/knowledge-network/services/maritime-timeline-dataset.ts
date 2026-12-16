/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export const MARITIME_TIMELINE_SCHEMA_VERSION = "maritime-timeline-v2";

export type TimelineRow = Record<string, unknown>;
export type MissingFrameMode = "carry-forward" | "unknown";

export type MaritimeTimelineDatasetInput = {
  events: TimelineRow[];
  frames?: TimelineRow[];
  locations: TimelineRow[];
  missingFrameMode?: MissingFrameMode;
  ports: TimelineRow[];
  schemaVersion?: string;
  ships: TimelineRow[];
};

export type MaritimeTimelineIssue = {
  code: string;
  field?: string;
  message: string;
  row?: number;
  severity: "error" | "warning";
  table: "events" | "frames" | "locations" | "ports" | "ships";
};

export type MaritimeTimelineTables = {
  events: TimelineRow[];
  frames: TimelineRow[];
  locations: TimelineRow[];
  ports: TimelineRow[];
  ships: TimelineRow[];
};

export type MaritimeTimelineNormalizationResult = {
  errors: MaritimeTimelineIssue[];
  ok: boolean;
  summary: {
    eventCount: number;
    frameCount: number;
    locationCount: number;
    portCount: number;
    shipCount: number;
  };
  tables: MaritimeTimelineTables;
  warnings: MaritimeTimelineIssue[];
};

const DAY_MS = 24 * 3600 * 1000;

function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function numberOf(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function timestampOf(value: unknown): number | null {
  const text = textOf(value);
  if (!text) return null;
  const timestamp = new Date(text).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function parseBbox(value: unknown): number[] | null {
  if (value === null || value === undefined || value === "") return null;
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  if (!Array.isArray(raw) || raw.length < 4) return null;
  const numbers = raw.slice(0, 4).map(numberOf);
  return numbers.every((item): item is number => item !== null) ? numbers : null;
}

function addIssue(
  issues: MaritimeTimelineIssue[],
  severity: MaritimeTimelineIssue["severity"],
  table: MaritimeTimelineIssue["table"],
  code: string,
  message: string,
  row?: number,
  field?: string,
) {
  issues.push({ code, field, message, row, severity, table });
}

function checkUniqueIds(
  rows: readonly TimelineRow[],
  table: MaritimeTimelineIssue["table"],
  field: string,
  issues: MaritimeTimelineIssue[],
): Set<string> {
  const ids = new Set<string>();
  rows.forEach((row, index) => {
    const id = textOf(row[field]);
    if (!id) {
      addIssue(issues, "error", table, "MISSING_ID", `${table}.${field} 不能为空`, index, field);
      return;
    }
    if (ids.has(id)) {
      addIssue(
        issues,
        "error",
        table,
        "DUPLICATE_ID",
        `${table}.${field} 重复：${id}`,
        index,
        field,
      );
      return;
    }
    ids.add(id);
  });
  return ids;
}

type FrameMeta = {
  annotationHeight: number | null;
  annotationWidth: number | null;
  imageHeight: number | null;
  imageWidth: number | null;
};

export function normalizeMaritimeTimelineDataset(
  input: MaritimeTimelineDatasetInput,
): MaritimeTimelineNormalizationResult {
  const issues: MaritimeTimelineIssue[] = [];
  const frames = (input.frames ?? []).map((row) => ({ ...row }));
  const ships = input.ships.map((row) => ({ ...row }));
  const ports = input.ports.map((row) => ({ ...row }));
  const locations = input.locations.map((row) => ({ ...row }));
  const events = input.events.map((row) => ({ ...row }));

  if (input.schemaVersion && input.schemaVersion !== MARITIME_TIMELINE_SCHEMA_VERSION) {
    addIssue(
      issues,
      "warning",
      "frames",
      "SCHEMA_VERSION",
      `数据集 schema_version 为 ${input.schemaVersion}，当前按 ${MARITIME_TIMELINE_SCHEMA_VERSION} 解析`,
    );
  }
  if (events.length === 0) {
    addIssue(issues, "error", "events", "EMPTY_TABLE", "事件数据不能为空");
  }

  const shipIds = checkUniqueIds(ships, "ships", "instance_id", issues);
  const portIds = checkUniqueIds(ports, "ports", "facility_id", issues);
  const locationIds = checkUniqueIds(locations, "locations", "location_id", issues);
  checkUniqueIds(events, "events", "event_id", issues);

  if (ships.length === 0) addIssue(issues, "error", "ships", "EMPTY_TABLE", "舰艇数据不能为空");
  if (ports.length === 0) addIssue(issues, "error", "ports", "EMPTY_TABLE", "军港数据不能为空");
  if (locations.length === 0) {
    addIssue(issues, "error", "locations", "EMPTY_TABLE", "港区区域数据不能为空");
  }
  if (frames.length === 0) {
    addIssue(
      issues,
      "warning",
      "frames",
      "NO_FRAMES",
      "未提供帧清单，将仅根据事件发生时间推导范围",
    );
  }

  const frameMetaById = new Map<string, FrameMeta>();
  const frameTimes: number[] = [];
  frames.forEach((frame, index) => {
    const frameId = textOf(frame.frame_id);
    const observedAt = timestampOf(frame.observed_at);
    if (!frameId) {
      addIssue(
        issues,
        "error",
        "frames",
        "MISSING_FRAME_ID",
        "frame_id 不能为空",
        index,
        "frame_id",
      );
    } else if (frameMetaById.has(frameId)) {
      addIssue(issues, "error", "frames", "DUPLICATE_FRAME_ID", `frame_id 重复：${frameId}`, index);
    }
    if (observedAt === null) {
      addIssue(
        issues,
        "error",
        "frames",
        "INVALID_OBSERVED_AT",
        `帧 ${frameId || index} 的 observed_at 无法解析`,
        index,
        "observed_at",
      );
    } else {
      frameTimes.push(observedAt);
      frame.observed_at = new Date(observedAt).toISOString();
    }
    if (frameId) {
      frameMetaById.set(frameId, {
        annotationHeight: numberOf(frame.annotation_height),
        annotationWidth: numberOf(frame.annotation_width),
        imageHeight: numberOf(frame.image_height),
        imageWidth: numberOf(frame.image_width),
      });
    }
  });
  frameTimes.sort((left, right) => left - right);

  ships.forEach((row, index) => {
    if (!textOf(row.name)) {
      addIssue(issues, "error", "ships", "MISSING_NAME", "舰艇名称不能为空", index, "name");
    }
  });
  ports.forEach((row, index) => {
    if (!textOf(row.facility_name)) {
      addIssue(
        issues,
        "error",
        "ports",
        "MISSING_NAME",
        "军港名称不能为空",
        index,
        "facility_name",
      );
    }
  });
  locations.forEach((row, index) => {
    if (!textOf(row.location_name)) {
      addIssue(
        issues,
        "error",
        "locations",
        "MISSING_NAME",
        "港区区域名称不能为空",
        index,
        "location_name",
      );
    }
    if (!portIds.has(textOf(row.facility_id))) {
      addIssue(
        issues,
        "error",
        "locations",
        "BAD_PORT_REF",
        `港区区域引用了不存在的军港：${textOf(row.facility_id) || "(空)"}`,
        index,
        "facility_id",
      );
    }
  });

  const eventsByShip = new Map<string, Array<{ index: number; row: TimelineRow; time: number }>>();
  let maxOccurredAt = Number.NEGATIVE_INFINITY;
  events.forEach((row, index) => {
    const eventId = textOf(row.event_id);
    const eventType = textOf(row.event_type);
    const eventName = textOf(row.event_name);
    const shipId = textOf(row.ship_id);
    const locationId = textOf(row.location_id) || textOf(row.to_location_id);
    const occurredAt = timestampOf(row.occurred_at);
    if (!eventType) {
      addIssue(
        issues,
        "error",
        "events",
        "MISSING_EVENT_TYPE",
        "event_type 不能为空",
        index,
        "event_type",
      );
    }
    if (!eventName) {
      addIssue(
        issues,
        "error",
        "events",
        "MISSING_EVENT_NAME",
        "event_name 不能为空",
        index,
        "event_name",
      );
    }
    if (!shipId || !shipIds.has(shipId)) {
      addIssue(
        issues,
        "error",
        "events",
        "BAD_SHIP_REF",
        `事件 ${eventId || index} 引用了不存在的舰艇：${shipId || "(空)"}`,
        index,
        "ship_id",
      );
    }
    if (!locationId || !locationIds.has(locationId)) {
      addIssue(
        issues,
        "error",
        "events",
        "BAD_LOCATION_REF",
        `事件 ${eventId || index} 引用了不存在的港区区域：${locationId || "(空)"}`,
        index,
        "location_id",
      );
    }
    const fromLocationId = textOf(row.from_location_id);
    if (fromLocationId && !locationIds.has(fromLocationId)) {
      addIssue(
        issues,
        "error",
        "events",
        "BAD_FROM_LOCATION_REF",
        `事件 ${eventId || index} 的起始区域不存在：${fromLocationId}`,
        index,
        "from_location_id",
      );
    }
    if (occurredAt === null) {
      addIssue(
        issues,
        "error",
        "events",
        "INVALID_OCCURRED_AT",
        "event.occurred_at 无法解析",
        index,
        "occurred_at",
      );
    } else {
      maxOccurredAt = Math.max(maxOccurredAt, occurredAt);
      row.occurred_at = new Date(occurredAt).toISOString();
    }

    const frameMeta = frameMetaById.get(textOf(row.frame_id));
    const dims = [
      ["image_width", frameMeta?.imageWidth],
      ["image_height", frameMeta?.imageHeight],
      ["annotation_width", frameMeta?.annotationWidth],
      ["annotation_height", frameMeta?.annotationHeight],
    ] as const;
    dims.forEach(([field, fallback]) => {
      const value = numberOf(row[field]) ?? fallback;
      if (value !== null) row[field] = value;
    });

    const bbox = parseBbox(row.evidence_bbox_json);
    if (bbox) {
      const annotationWidth = numberOf(row.annotation_width);
      const annotationHeight = numberOf(row.annotation_height);
      if (!annotationWidth || !annotationHeight) {
        addIssue(
          issues,
          "error",
          "events",
          "MISSING_ANNOTATION_SIZE",
          "存在 bbox 但缺少 annotation_width / annotation_height",
          index,
          "evidence_bbox_json",
        );
      } else {
        const [x, y, width, height] = bbox;
        if (
          width <= 0 ||
          height <= 0 ||
          x < 0 ||
          y < 0 ||
          x + width > annotationWidth + 1 ||
          y + height > annotationHeight + 1
        ) {
          addIssue(
            issues,
            "error",
            "events",
            "BBOX_OUT_OF_BOUNDS",
            `bbox 超出标注画布 ${annotationWidth}×${annotationHeight}`,
            index,
            "evidence_bbox_json",
          );
        }
      }
    } else if (row.evidence_bbox_json) {
      addIssue(
        issues,
        "error",
        "events",
        "INVALID_BBOX",
        "evidence_bbox_json 不是合法的 [x,y,w,h]",
        index,
        "evidence_bbox_json",
      );
    }
    if (!textOf(row.image_file)) {
      addIssue(
        issues,
        "warning",
        "events",
        "MISSING_IMAGE",
        "事件缺少证据图片路径，无法展示证据卡片",
        index,
        "image_file",
      );
    }
    if (shipId && occurredAt !== null) {
      const list = eventsByShip.get(shipId) ?? [];
      list.push({ index, row, time: occurredAt });
      eventsByShip.set(shipId, list);
    }
  });

  const lastFrameTime =
    frameTimes.at(-1) ?? (Number.isFinite(maxOccurredAt) ? maxOccurredAt : null);
  const cutoff = lastFrameTime === null ? null : lastFrameTime + DAY_MS;
  const mode = input.missingFrameMode ?? "carry-forward";
  for (const shipEvents of eventsByShip.values()) {
    shipEvents.sort((left, right) => left.time - right.time);
    shipEvents.forEach((event, index) => {
      const next = shipEvents[index + 1];
      const explicitTo = timestampOf(event.row.valid_to);
      const validFrom = timestampOf(event.row.valid_from) ?? event.time;
      let validTo = explicitTo;
      if (validTo === null) {
        if (mode === "carry-forward") {
          validTo = next?.time ?? cutoff;
        } else {
          validTo = frameTimes.find((time) => time > event.time) ?? cutoff;
        }
      }
      event.row.valid_from = new Date(validFrom).toISOString();
      if (validTo !== null) {
        event.row.valid_to = new Date(validTo).toISOString();
        if (validTo <= validFrom) {
          addIssue(
            issues,
            "error",
            "events",
            "INVALID_VALIDITY_RANGE",
            "valid_to 必须晚于 valid_from",
            event.index,
            "valid_to",
          );
        }
      }
    });
  }

  const errors = issues.filter((item) => item.severity === "error");
  const warnings = issues.filter((item) => item.severity === "warning");
  return {
    errors,
    ok: errors.length === 0,
    summary: {
      eventCount: events.length,
      frameCount: frames.length,
      locationCount: locations.length,
      portCount: ports.length,
      shipCount: ships.length,
    },
    tables: { events, frames, locations, ports, ships },
    warnings,
  };
}
