/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { strToU8, zipSync } from "fflate";

import {
  sanitizeDownloadFilename,
  triggerBrowserDownload,
} from "@/framework/download/file-download";
import {
  isBoundObjectType,
  type InstanceGraphData,
  type InstanceGraphEdge,
  type InstanceGraphRelationStat,
} from "@/modules/knowledge-network/services/instance-graph.service";
import { listKnowledgeNetworkObjectTypes } from "@/modules/knowledge-network/services/object-type.service";
import { listObjectTypeInstancesForMount } from "@/modules/knowledge-network/services/object-type.service";

const PAGE_SIZE = 100;
const MAX_PAGES_PER_TYPE = 100;

type ExportObject = {
  id: string;
  name: string;
  rows: Array<Record<string, string | number>>;
};

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "boolean" || typeof value === "bigint"
        ? String(value)
        : (JSON.stringify(value) ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function rowsToCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return "";
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  return [
    headers.map(csvCell).join(","),
    ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(",")),
  ].join("\r\n");
}

function relationRows(
  edges: InstanceGraphEdge[],
  graph: InstanceGraphData,
): Array<Record<string, unknown>> {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  return edges.map((edge) => ({
    关系ID: edge.id,
    关系名称: edge.name,
    关系类型ID: edge.relationTypeId,
    源实例ID: edge.source,
    源实例名称: nodes.get(edge.source)?.label ?? "",
    目标实例ID: edge.target,
    目标实例名称: nodes.get(edge.target)?.label ?? "",
    手工维护: edge.manual ? "是" : "否",
    生效开始: edge.validFrom ?? "",
    生效结束: edge.validTo ?? "",
    附加属性:
      edge.properties && Object.keys(edge.properties).length > 0
        ? JSON.stringify(edge.properties)
        : "",
  }));
}

function relationDefinitionRows(
  relations: InstanceGraphRelationStat[],
): Array<Record<string, unknown>> {
  return relations.map((relation) => ({
    关系类型ID: relation.id,
    关系名称: relation.name,
    源对象: relation.sourceObjectTypeName,
    目标对象: relation.targetObjectTypeName,
    已加载实例边数: relation.edges,
    连接字段: (relation.joinColumns ?? []).join("；"),
    因空键忽略: relation.droppedKeys,
  }));
}

async function listAllRows(
  networkId: string,
  objectTypeId: string,
): Promise<Array<Record<string, string | number>>> {
  const rows: Array<Record<string, string | number>> = [];
  for (let page = 0; page < MAX_PAGES_PER_TYPE; page += 1) {
    const result = await listObjectTypeInstancesForMount(networkId, objectTypeId, {
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    });
    rows.push(...result.rows);
    if (result.rows.length < PAGE_SIZE) break;
  }
  return rows;
}

export async function buildInstanceDataArchive(
  networkId: string,
  graph: InstanceGraphData,
): Promise<{
  blob: Blob;
  bytes: Uint8Array;
  filename: string;
  objectCount: number;
  relationshipCount: number;
}> {
  const objectTypes = await listKnowledgeNetworkObjectTypes(networkId, {
    allPages: true,
    skipErrorToast: true,
  });
  const boundTypes = objectTypes.filter((item) => isBoundObjectType(item.dataSource));
  const objects: ExportObject[] = await Promise.all(
    boundTypes.map(async (objectType) => ({
      id: objectType.id,
      name: objectType.name,
      rows: await listAllRows(networkId, objectType.id),
    })),
  );

  const files: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();
  objects.forEach((object, index) => {
    const safeName = sanitizeDownloadFilename(object.name || object.id, `对象类_${index + 1}`);
    const uniqueName = usedNames.has(safeName) ? `${safeName}_${index + 1}` : safeName;
    usedNames.add(uniqueName);
    files[`对象数据/${uniqueName}.csv`] = strToU8(`\uFEFF${rowsToCsv(object.rows)}`);
  });
  files["关系数据/关系实例.csv"] = strToU8(`\uFEFF${rowsToCsv(relationRows(graph.edges, graph))}`);
  files["关系数据/关系定义.csv"] = strToU8(
    `\uFEFF${rowsToCsv(relationDefinitionRows(graph.relations))}`,
  );
  files["manifest.json"] = strToU8(
    JSON.stringify(
      {
        networkId,
        exportedAt: new Date().toISOString(),
        objects: objects.map((object) => ({
          id: object.id,
          name: object.name,
          rows: object.rows.length,
        })),
        relationshipInstances: graph.edges.length,
        relationshipDefinitions: graph.relations.length,
      },
      null,
      2,
    ),
  );

  const bytes = zipSync(files);
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: "application/zip" }),
    bytes,
    filename: `${sanitizeDownloadFilename(networkId, "knowledge-network")}-本体数据.zip`,
    objectCount: objects.reduce((sum, object) => sum + object.rows.length, 0),
    relationshipCount: graph.edges.length,
  };
}

export async function downloadInstanceData(
  networkId: string,
  graph: InstanceGraphData,
): Promise<{ objectCount: number; relationshipCount: number }> {
  const archive = await buildInstanceDataArchive(networkId, graph);
  triggerBrowserDownload(archive.blob, archive.filename);
  return {
    objectCount: archive.objectCount,
    relationshipCount: archive.relationshipCount,
  };
}
