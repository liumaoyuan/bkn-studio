/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

type LabelEntry = {
  zh: string;
  en: string;
};

const ENTITY_TYPES: Record<string, LabelEntry> = {
  Person: { zh: "人员", en: "Person" },
  Organization: { zh: "组织", en: "Organization" },
  Country: { zh: "国家", en: "Country" },
  Location: { zh: "地点", en: "Location" },
  Facility: { zh: "设施", en: "Facility" },
  Equipment: { zh: "装备", en: "Equipment" },
  Event: { zh: "事件", en: "Event" },
  Report: { zh: "报文", en: "Report" },
  Role: { zh: "角色", en: "Role" },
  Other: { zh: "其他", en: "Other" },
};

const MODALITIES: Record<string, LabelEntry> = {
  actual: { zh: "实际情况", en: "Actual" },
  asserted: { zh: "明确表述", en: "Asserted" },
  planned: { zh: "计划", en: "Planned" },
  possible: { zh: "可能", en: "Possible" },
  reported: { zh: "报道", en: "Reported" },
  denied: { zh: "否认", en: "Denied" },
  negated: { zh: "否定", en: "Negated" },
  inferred: { zh: "推断", en: "Inferred" },
  unknown: { zh: "未知", en: "Unknown" },
};

const SOURCE_STANCES: Record<string, LabelEntry> = {
  own_assessment: { zh: "本方研判", en: "Own assessment" },
  reported_by_other: { zh: "他方报道", en: "Reported by other" },
  claimed_by_opponent: { zh: "对手声称", en: "Claimed by opponent" },
  historical_reference: { zh: "历史引用", en: "Historical reference" },
  unconfirmed: { zh: "未确认", en: "Unconfirmed" },
  denied: { zh: "否认", en: "Denied" },
  asserted: { zh: "明确表述", en: "Asserted" },
};

const ATTRIBUTE_NAMES: Record<string, LabelEntry> = {
  source: { zh: "数据来源", en: "Source" },
  deterministic: { zh: "规则确定性结果", en: "Deterministic result" },
  deterministic_source: { zh: "抽取方式", en: "Extraction mode" },
  crs: { zh: "坐标系统", en: "Coordinate system" },
  wkt: { zh: "范围边界（WKT）", en: "Area boundary (WKT)" },
  bbox: { zh: "经纬度范围", en: "Bounding box" },
  centroid: { zh: "中心点", en: "Centroid" },
  coordinates: { zh: "坐标", en: "Coordinates" },
  geometry_hash: { zh: "几何摘要", en: "Geometry hash" },
  geometry_type: { zh: "几何类型", en: "Geometry type" },
  location_identity: { zh: "位置标识", en: "Location identity" },
  geometry_tolerance: { zh: "几何容差", en: "Geometry tolerance" },
  mmsi: { zh: "MMSI 船舶识别码", en: "MMSI" },
  imo: { zh: "IMO 船舶识别码", en: "IMO number" },
  call_sign: { zh: "呼号", en: "Call sign" },
  ship_type: { zh: "舰船类型", en: "Ship type" },
  hull_number: { zh: "舷号", en: "Hull number" },
  unit_id: { zh: "单位编号", en: "Unit ID" },
  unit_name: { zh: "单位名称", en: "Unit name" },
  location_id: { zh: "地点编号", en: "Location ID" },
  event_type: { zh: "事件类型", en: "Event type" },
  event_name: { zh: "事件名称", en: "Event name" },
  event_status: { zh: "事件状态", en: "Event status" },
  occurred_at: { zh: "发生时间", en: "Occurred at" },
  confidence: { zh: "置信度", en: "Confidence" },
  synthetic: { zh: "模拟数据", en: "Synthetic" },
  fictional: { zh: "虚构数据", en: "Fictional" },
  note: { zh: "备注", en: "Note" },
  code: { zh: "编码", en: "Code" },
  source_file: { zh: "来源文件", en: "Source file" },
  source_record_id: { zh: "来源记录编号", en: "Source record ID" },
  notice_code: { zh: "公告编号", en: "Notice code" },
  notice_title: { zh: "公告标题", en: "Notice title" },
  restricted_area: { zh: "限制区域", en: "Restricted area" },
  height_ft: { zh: "高度（英尺）", en: "Height (ft)" },
  risk_level: { zh: "风险等级", en: "Risk level" },
  speed: { zh: "航速", en: "Speed" },
  course: { zh: "航向", en: "Course" },
  heading: { zh: "船首向", en: "Heading" },
  time_reference: { zh: "时间引用", en: "Time reference" },
};

const TECHNICAL_ENTITY_ATTRIBUTES = new Set([
  "source",
  "deterministic",
  "deterministic_source",
  "geometry_hash",
  "location_identity",
  "geometry_tolerance",
]);

function localizedLabel(labels: Record<string, LabelEntry>, value: string, locale: string) {
  const entry = labels[value];
  if (!entry) {
    return value;
  }
  return locale.toLowerCase().startsWith("zh") ? entry.zh : entry.en;
}

export function isInternalAttributeKey(key: string) {
  return key.startsWith("_");
}

export function shouldHideTechnicalAttribute(
  key: string,
  attributes: Record<string, unknown>,
  locale: string,
) {
  if (!locale.toLowerCase().startsWith("zh")) {
    return false;
  }
  if (
    attributes.deterministic === true ||
    String(attributes.deterministic).toLowerCase() === "true"
  ) {
    return TECHNICAL_ENTITY_ATTRIBUTES.has(key);
  }
  return ["geometry_hash", "location_identity", "geometry_tolerance"].includes(key);
}

export function entityTypeLabel(value: string, locale: string) {
  return localizedLabel(ENTITY_TYPES, value, locale);
}

export function entityTypeValueFromInput(
  value: string | undefined,
  availableTypes: string[] | undefined,
  locale: string,
) {
  const input = (value ?? "").trim();
  if (!input) {
    return "";
  }
  const candidates = availableTypes?.length ? availableTypes : Object.keys(ENTITY_TYPES);
  const matched = candidates.find(
    (type) => type === input || entityTypeLabel(type, locale) === input,
  );
  return matched ?? input;
}

export function modalityLabel(value: string, locale: string) {
  return localizedLabel(MODALITIES, value, locale);
}

export function sourceStanceLabel(value: string, locale: string) {
  return localizedLabel(SOURCE_STANCES, value, locale);
}

export function attributeNameLabel(value: string, locale: string) {
  return localizedLabel(ATTRIBUTE_NAMES, value, locale);
}
