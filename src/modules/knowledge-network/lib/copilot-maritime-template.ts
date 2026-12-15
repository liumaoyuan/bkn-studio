/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  CopilotIr,
  CopilotIrObjectType,
  CopilotIrProperty,
  CopilotIrRelation,
} from "@/modules/knowledge-network/services/ontology-copilot.service";

export const MARITIME_TIMELINE_TEMPLATE_ID = "navy_port_timeline";

function property(
  name: string,
  displayName: string,
  type: CopilotIrProperty["type"],
  description: string,
): CopilotIrProperty {
  return {
    description,
    displayName,
    mappedField: name,
    name,
    type,
  };
}

const objectTypes: CopilotIrObjectType[] = [
  {
    description: "跨帧保持稳定的舰艇实体，舰型作为普通属性保存。",
    displayKey: "name",
    id: "navy_port_ship",
    name: "舰艇",
    primaryKey: "instance_id",
    properties: [
      property("instance_id", "舰艇实例ID", "string", "舰艇业务主键"),
      property("name", "名称", "string", "默认显示名称，优先使用舷号"),
      property("hull_number", "舷号", "string", "舰艇舷号"),
      property("ship_type", "舰型", "string", "舰艇型号名称"),
      property("synthetic", "模拟数据", "boolean", "是否为模拟数据"),
    ],
    sourceTable: "ships",
  },
  {
    description: "固定军港设施。",
    displayKey: "facility_name",
    id: "navy_port_naval_port",
    name: "军港",
    primaryKey: "facility_id",
    properties: [
      property("facility_id", "军港ID", "string", "军港主键"),
      property("facility_name", "军港名称", "string", "军港显示名称"),
      property("synthetic", "模拟数据", "boolean", "是否为模拟数据"),
    ],
    sourceTable: "ports",
  },
  {
    description: "泊位、码头、航道等港区区域。",
    displayKey: "location_name",
    id: "navy_port_harbor_area",
    name: "港区区域",
    primaryKey: "location_id",
    properties: [
      property("location_id", "区域ID", "string", "港区区域主键"),
      property("location_name", "区域名称", "string", "港区区域显示名称"),
      property("facility_id", "所属军港", "string", "指向军港ID"),
      property("synthetic", "模拟数据", "boolean", "是否为模拟数据"),
    ],
    sourceTable: "locations",
  },
  {
    description: "舰艇在某一观测时刻的位置和活动状态，通过有效期驱动时间轴播放。",
    displayKey: "activity",
    id: "navy_port_activity_snapshot",
    name: "活动快照",
    primaryKey: "activity_snapshot_id",
    properties: [
      property("activity_snapshot_id", "活动快照ID", "string", "活动快照主键"),
      property("ship_id", "舰艇ID", "string", "指向舰艇实例"),
      property("location_id", "区域ID", "string", "指向港区区域"),
      property("observed_at", "观测时间", "datetime", "该帧的观测时间"),
      property("valid_from", "有效期开始", "datetime", "状态开始时间"),
      property("valid_to", "有效期结束", "datetime", "状态结束时间"),
      property("frame_id", "帧编号", "string", "来源帧编号"),
      property("activity", "活动", "string", "当前活动"),
      property("movement_state", "运动状态", "string", "靠泊、航行、维修等"),
      property("sub_location", "具体位置", "string", "更细粒度位置"),
      property("image_file", "证据图片", "string", "证据图片路径或资产地址"),
      property("image_width", "图片宽度", "integer", "原始图片像素宽度"),
      property("image_height", "图片高度", "integer", "原始图片像素高度"),
      property("annotation_width", "标注画布宽度", "integer", "bbox 对应画布宽度"),
      property("annotation_height", "标注画布高度", "integer", "bbox 对应画布高度"),
      property("evidence_bbox_json", "证据框", "string", "JSON 格式 [x,y,w,h]"),
      property("confidence", "置信度", "number", "抽取置信度"),
    ],
    sourceTable: "activities",
  },
];

const relations: CopilotIrRelation[] = [
  {
    cardinality: "N:1",
    description: "港区区域隶属于某个军港。",
    id: "navy_port_area_part_of",
    mapping: [{ sourceProperty: "facility_id", targetProperty: "facility_id" }],
    name: "属于军港",
    source: "navy_port_harbor_area",
    target: "navy_port_naval_port",
  },
  {
    cardinality: "N:1",
    description: "活动快照观测一艘舰艇，有效期使用 valid_from / valid_to。",
    id: "navy_port_activity_observes",
    mapping: [{ sourceProperty: "ship_id", targetProperty: "instance_id" }],
    name: "观测舰艇",
    source: "navy_port_activity_snapshot",
    target: "navy_port_ship",
  },
  {
    cardinality: "N:1",
    description: "活动快照发生于某个港区区域，有效期使用 valid_from / valid_to。",
    id: "navy_port_activity_occurred_at",
    mapping: [{ sourceProperty: "location_id", targetProperty: "location_id" }],
    name: "发生于",
    source: "navy_port_activity_snapshot",
    target: "navy_port_harbor_area",
  },
];

export function buildMaritimeTimelineTemplate(): CopilotIr {
  return {
    actionTypes: [],
    conceptGroups: [],
    description:
      "军港态势时间轴模板：舰艇、军港、港区区域和活动快照，适用于逐帧位置与活动演化演示。",
    networkId: MARITIME_TIMELINE_TEMPLATE_ID,
    networkName: "军港态势时间轴演示",
    objectTypes: structuredClone(objectTypes),
    relations: structuredClone(relations),
    riskTypes: [],
  };
}

export function isMaritimeTimelineTemplate(ir: CopilotIr): boolean {
  return (
    ir.networkId === MARITIME_TIMELINE_TEMPLATE_ID ||
    ir.networkId.startsWith(`${MARITIME_TIMELINE_TEMPLATE_ID}_`)
  );
}
