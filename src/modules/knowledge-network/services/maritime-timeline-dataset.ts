/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export const MARITIME_TIMELINE_SCHEMA_VERSION = "maritime-timeline-v1";

export type TimelineRow = Record<string, unknown>;
export type MissingFrameMode = "carry-forward" | "unknown";

export type MaritimeTimelineDatasetInput = {
  activities: TimelineRow[];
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
  table: "activities" | "frames" | "locations" | "ports" | "ships";
};

export type MaritimeTimelineTables = {
  activities: TimelineRow[];
  frames: TimelineRow[];
  locations: TimelineRow[];
  ports: TimelineRow[];
  ships: TimelineRow[];
};

export type MaritimeTimelineNormalizationResult = {
  errors: MaritimeTimelineIssue[];
  ok: boolean;
  summary: {
    activityCount: number;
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
  observedAt: number | null;
};

export function normalizeMaritimeTimelineDataset(
  input: MaritimeTimelineDatasetInput,
): MaritimeTimelineNormalizationResult {
  const issues: MaritimeTimelineIssue[] = [];
  const frames = (input.frames ?? []).map((row) => ({ ...row }));
  const ships = input.ships.map((row) => ({ ...row }));
  const ports = input.ports.map((row) => ({ ...row }));
  const locations = input.locations.map((row) => ({ ...row }));
  const activities = input.activities.map((row) => ({ ...row }));

  if (input.schemaVersion && input.schemaVersion !== MARITIME_TIMELINE_SCHEMA_VERSION) {
    addIssue(
      issues,
      "warning",
      "frames",
      "SCHEMA_VERSION",
      `数据集 schema_version 为 ${input.schemaVersion}，当前按 ${MARITIME_TIMELINE_SCHEMA_VERSION} 解析`,
    );
  }
  if (!input.missingFrameMode) {
    addIssue(
      issues,
      "warning",
      "activities",
      "MISSING_FRAME_MODE",
      "未声明缺失帧语义，默认按“状态未变化、沿用上次观测”计算有效期",
    );
  }

  const shipIds = checkUniqueIds(ships, "ships", "instance_id", issues);
  const portIds = checkUniqueIds(ports, "ports", "facility_id", issues);
  const locationIds = checkUniqueIds(locations, "locations", "location_id", issues);
  const activityIds = checkUniqueIds(activities, "activities", "activity_snapshot_id", issues);
  void activityIds;

  if (ships.length === 0) {
    addIssue(issues, "error", "ships", "EMPTY_TABLE", "舰艇数据不能为空");
  }
  if (ports.length === 0) {
    addIssue(issues, "error", "ports", "EMPTY_TABLE", "军港数据不能为空");
  }
  if (locations.length === 0) {
    addIssue(issues, "error", "locations", "EMPTY_TABLE", "港区区域数据不能为空");
  }
  if (activities.length === 0) {
    addIssue(issues, "error", "activities", "EMPTY_TABLE", "活动快照数据不能为空");
  }
  if (frames.length === 0) {
    addIssue(issues, "warning", "frames", "NO_FRAMES", "未提供帧清单，将仅根据观测时间推导范围");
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
    const annotationWidth = numberOf(frame.annotation_width);
    const annotationHeight = numberOf(frame.annotation_height);
    if (frameId) {
      frameMetaById.set(frameId, {
        annotationHeight,
        annotationWidth,
        imageHeight: numberOf(frame.image_height),
        imageWidth: numberOf(frame.image_width),
        observedAt,
      });
    }
  });
  frameTimes.sort((left, right) => left - right);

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
    const facilityId = textOf(row.facility_id);
    if (!facilityId || !portIds.has(facilityId)) {
      addIssue(
        issues,
        "error",
        "locations",
        "BAD_PORT_REF",
        `港区区域引用了不存在的军港：${facilityId || "(空)"}`,
        index,
        "facility_id",
      );
    }
  });
  ships.forEach((row, index) => {
    if (!textOf(row.name)) {
      addIssue(issues, "error", "ships", "MISSING_NAME", "舰艇名称不能为空", index, "name");
    }
  });

  const shipRows = new Map<string, Array<{ index: number; row: TimelineRow; time: number }>>();
  let maxObservedAt = Number.NEGATIVE_INFINITY;
  activities.forEach((row, index) => {
    const shipId = textOf(row.ship_id);
    const locationId = textOf(row.location_id);
    const observedAt = timestampOf(row.observed_at);
    if (!shipId || !shipIds.has(shipId)) {
      addIssue(
        issues,
        "error",
        "activities",
        "BAD_SHIP_REF",
        `活动快照引用了不存在的舰艇：${shipId || "(空)"}`,
        index,
        "ship_id",
      );
    }
    if (!locationId || !locationIds.has(locationId)) {
      addIssue(
        issues,
        "error",
        "activities",
        "BAD_LOCATION_REF",
        `活动快照引用了不存在的港区区域：${locationId || "(空)"}`,
        index,
        "location_id",
      );
    }
    if (observedAt === null) {
      addIssue(
        issues,
        "error",
        "activities",
        "INVALID_OBSERVED_AT",
        "活动快照 observed_at 无法解析",
        index,
        "observed_at",
      );
    } else {
      maxObservedAt = Math.max(maxObservedAt, observedAt);
      row.observed_at = new Date(observedAt).toISOString();
    }

    const frameId = textOf(row.frame_id);
    const frameMeta = frameId ? frameMetaById.get(frameId) : undefined;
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
          "activities",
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
            "activities",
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
        "activities",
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
        "activities",
        "MISSING_IMAGE",
        "活动快照缺少证据图片路径，无法展示证据卡片",
        index,
        "image_file",
      );
    }
    const confidence = numberOf(row.confidence);
    if (confidence !== null && (confidence < 0 || confidence > 1)) {
      addIssue(
        issues,
        "warning",
        "activities",
        "CONFIDENCE_RANGE",
        "confidence 通常在 0–1 之间",
        index,
        "confidence",
      );
    }
    if (shipId && observedAt !== null) {
      const list = shipRows.get(shipId) ?? [];
      list.push({ index, row, time: observedAt });
      shipRows.set(shipId, list);
    }
  });

  const lastFrameTime =
    frameTimes.at(-1) ?? (Number.isFinite(maxObservedAt) ? maxObservedAt : null);
  const cutoff = lastFrameTime === null ? null : lastFrameTime + DAY_MS;
  const mode = input.missingFrameMode ?? "carry-forward";
  for (const observations of shipRows.values()) {
    observations.sort((left, right) => left.time - right.time);
    let previousValidTo: number | null = null;
    observations.forEach((observation, index) => {
      const next = observations[index + 1];
      const explicitFrom = timestampOf(observation.row.valid_from);
      const explicitTo = timestampOf(observation.row.valid_to);
      const validFrom = explicitFrom ?? observation.time;
      let validTo = explicitTo;
      if (validTo === null) {
        if (mode === "carry-forward") {
          validTo = next?.time ?? cutoff;
        } else {
          const nextFrame = frameTimes.find((time) => time > observation.time);
          validTo = nextFrame ?? cutoff;
        }
      }
      observation.row.valid_from = new Date(validFrom).toISOString();
      if (validTo !== null) {
        observation.row.valid_to = new Date(validTo).toISOString();
        if (validTo <= validFrom) {
          addIssue(
            issues,
            "error",
            "activities",
            "INVALID_VALIDITY_RANGE",
            `valid_to 必须晚于 valid_from`,
            observation.index,
            "valid_to",
          );
        }
      }
      if (previousValidTo !== null && validFrom < previousValidTo) {
        addIssue(
          issues,
          "error",
          "activities",
          "OVERLAPPING_RANGE",
          "同一舰艇的有效期发生重叠",
          observation.index,
          "valid_from",
        );
      }
      previousValidTo = validTo;
    });
  }

  const errors = issues.filter((item) => item.severity === "error");
  const warnings = issues.filter((item) => item.severity === "warning");
  return {
    errors,
    ok: errors.length === 0,
    summary: {
      activityCount: activities.length,
      frameCount: frames.length,
      locationCount: locations.length,
      portCount: ports.length,
      shipCount: ships.length,
    },
    tables: { activities, frames, locations, ports, ships },
    warnings,
  };
}
