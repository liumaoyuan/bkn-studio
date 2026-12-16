/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { InstanceGraphEdge } from "./instance-graph.service";

export const ANNOTATION_CANVAS_WIDTH = 1852;
export const ANNOTATION_CANVAS_HEIGHT = 1760;

export type EvidenceBbox = {
  height: number;
  width: number;
  x: number;
  y: number;
};

export type InstanceEvidence = {
  activity: string;
  annotationHeight: number;
  annotationWidth: number;
  bbox: EvidenceBbox | null;
  confidence: number | null;
  eventName: string;
  eventType: string;
  frameId: string;
  fromLocationId: string;
  imageHeight: number | null;
  imageFile: string;
  imageUrl: string;
  imageWidth: number | null;
  movementState: string;
  observedAt: string;
  subLocation: string;
  toLocationId: string;
};

function textOf(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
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

function positiveIntegerOf(value: unknown): number | null {
  const parsed = numberOf(value);
  return parsed !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseBbox(value: unknown): EvidenceBbox | null {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(raw) || raw.length < 4) return null;
  const [x, y, width, height] = raw.slice(0, 4).map(numberOf);
  if (x === null || y === null || width === null || height === null) return null;
  return { height, width, x, y };
}

export function evidenceImageUrl(imageFile: string): string {
  const trimmed = imageFile.trim();
  if (!trimmed) return "";
  if (/^(?:https?:|data:|blob:|\/)/i.test(trimmed)) return trimmed;
  const normalized = trimmed.replace(/^\.?\//, "");
  return `/studio/_demo_data/${normalized}`;
}

export function extractInstanceEvidence(edge: InstanceGraphEdge): InstanceEvidence | null {
  const properties = edge.properties ?? {};
  const imageFile = textOf(properties.image_file);
  if (!imageFile) return null;
  const eventName = textOf(properties.event_name) || textOf(properties.activity) || edge.name;
  return {
    activity: eventName,
    annotationHeight: positiveIntegerOf(properties.annotation_height) ?? ANNOTATION_CANVAS_HEIGHT,
    annotationWidth: positiveIntegerOf(properties.annotation_width) ?? ANNOTATION_CANVAS_WIDTH,
    bbox: parseBbox(properties.evidence_bbox_json),
    confidence: numberOf(properties.confidence),
    eventName,
    eventType: textOf(properties.event_type),
    frameId: textOf(properties.frame_id),
    fromLocationId: textOf(properties.from_location_id),
    imageHeight: positiveIntegerOf(properties.image_height),
    imageFile,
    imageUrl: evidenceImageUrl(imageFile),
    imageWidth: positiveIntegerOf(properties.image_width),
    movementState: textOf(properties.movement_state),
    observedAt: textOf(properties.observed_at) || edge.validFrom || "",
    subLocation: textOf(properties.sub_location),
    toLocationId: textOf(properties.location_id) || textOf(properties.to_location_id),
  };
}

export type AnnotationCanvasSize = {
  height: number;
  width: number;
};

export function evidenceCenterPercent(
  bbox: EvidenceBbox,
  canvas: AnnotationCanvasSize = {
    height: ANNOTATION_CANVAS_HEIGHT,
    width: ANNOTATION_CANVAS_WIDTH,
  },
): {
  left: string;
  top: string;
} {
  const percent = (value: number, total: number) =>
    `${Number(((value / total) * 100).toFixed(4))}%`;
  return {
    left: percent(bbox.x + bbox.width / 2, canvas.width),
    top: percent(bbox.y + bbox.height / 2, canvas.height),
  };
}

export function evidenceBoxPercent(
  bbox: EvidenceBbox,
  canvas: AnnotationCanvasSize = {
    height: ANNOTATION_CANVAS_HEIGHT,
    width: ANNOTATION_CANVAS_WIDTH,
  },
): {
  height: string;
  left: string;
  top: string;
  width: string;
} {
  const center = evidenceCenterPercent(bbox, canvas);
  const percent = (value: number, total: number) =>
    `${Number(((value / total) * 100).toFixed(4))}%`;
  return {
    ...center,
    height: percent(bbox.height, canvas.height),
    width: percent(bbox.width, canvas.width),
  };
}
