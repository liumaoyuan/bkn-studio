/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import i18n from "@/app/locales/i18n";
import type { InstanceSchema } from "../contracts/object-instance";
import type { ObjectTypeDetail } from "../types/object-type";
import { getKnowledgeNetworkRelationTypeDetail } from "./relation-type.service";
import {
  getKnowledgeNetworkObjectTypeDetail,
  listObjectTypeInstancesForMount,
  originalJoinValue,
} from "./object-type.service";
import { getInstanceSchema } from "./object-instance.service";
import { writeEditor } from "./object-instance-editor.service";
import { instanceLabelOf, normalizeJoinKey, type InstanceGraphNode } from "./instance-graph.service";
import { projectKeys, readLinks, tuple, writeLink, type LinkRow } from "./relation-bridge.service";

export type RelationLinkTarget = {
  networkId: string;
  relationTypeId: string;
  relationName: string;
  currentNodeIsSource: boolean;
  localFields: string[];
  remoteFields: string[];
  target: ObjectTypeDetail;
  local: ObjectTypeDetail;
  write: "local" | "remote" | "bridge";
  schema?: InstanceSchema;
  linked: Set<string>;
  checkPage?: boolean;
  unique: boolean;
  required: boolean;
};

export type RelationCandidate = {
  id: string;
  row: LinkRow;
  label: string;
  code: string;
  previous: string;
  linked: boolean;
  unavailable: boolean;
};

export const pageSize = 8;

function fail(key: string): never {
  throw new Error(i18n.t(`knowledgeNetwork.${key}`));
}

function fieldsFor(model: ObjectTypeDetail, fields: string[]) {
  if (!fields.length || new Set(fields).size !== fields.length) fail("instanceEditorLinkUnmapped");
  return fields.map((key) => {
    const field = model.dataProperties.find((p) => p.name === key);
    if (!field) fail("linkMissingField");
    if (field.maskRule || ["__proto__", "constructor", "prototype"].includes(key)) fail("linkReadOnly");
    return field;
  });
}

export async function linkInstanceRelation(
  networkId: string,
  relationTypeId: string,
  node: InstanceGraphNode,
  reverse = false,
): Promise<RelationLinkTarget> {
  const detail = await getKnowledgeNetworkRelationTypeDetail(networkId, relationTypeId);
  if (!detail) fail("instanceEditorLinkUnmapped");
  if (detail.type === "filtered_cross_join") fail("linkConditional");
  const currentNodeIsSource = detail.sourceObjectTypeId === node.objectTypeId && !reverse;
  const localId = currentNodeIsSource ? detail.sourceObjectTypeId : detail.targetObjectTypeId;
  const targetId = currentNodeIsSource ? detail.targetObjectTypeId : detail.sourceObjectTypeId;
  if (localId !== node.objectTypeId) fail("linkMissingField");
  const bridge = detail.mappingMode === "resource";
  const source = bridge
    ? detail.resourceMappings.map((m) => m.sourceObjectPropertyName).filter(Boolean)
    : detail.propertyMappings.map((m) => m.sourcePropertyName);
  const destination = bridge
    ? detail.resourceMappings.map((m) => m.targetObjectPropertyName).filter(Boolean)
    : detail.propertyMappings.map((m) => m.targetPropertyName);
  if (!source.length || !destination.length || ![...source, ...destination].every(Boolean) ||
      (bridge && !detail.backingDataSourceId)) fail("instanceEditorLinkUnmapped");
  const localFields = currentNodeIsSource ? source : destination;
  const remoteFields = currentNodeIsSource ? destination : source;
  const [local, target] = await Promise.all([localId, targetId].map((id) =>
    getKnowledgeNetworkObjectTypeDetail(networkId, id, false, { skipErrorToast: true }),
  ));
  if (!local || !target || !target.primaryKeys.length) fail("instanceEditorMissingIdentity");
  const localProps = fieldsFor(local, localFields);
  const remoteProps = fieldsFor(target, remoteFields);
  const base = {
    networkId, relationTypeId, relationName: detail.name, currentNodeIsSource,
    localFields, remoteFields, local, target, unique: false, required: false, linked: new Set<string>(),
  };
  if (bridge) {
    if (!localFields.every((key) => normalizeJoinKey(node.row[key]))) fail("linkEmptyKey");
    const pairs = await readLinks(networkId, relationTypeId, {
      [currentNodeIsSource ? "source" : "target"]: projectKeys(node.row, localFields),
    }, 500);
    for (const pair of pairs) {
      base.linked.add(tuple(currentNodeIsSource ? pair.target : pair.source, remoteFields));
    }
    return { ...base, write: "bridge", checkPage: pairs.length === 500 };
  }
  const localProtected = localProps.some((p) => p.primaryKey || local.primaryKeys.includes(p.name));
  const remoteProtected = remoteProps.some((p) => p.primaryKey || target.primaryKeys.includes(p.name));
  if (localProtected && remoteProtected) fail("instanceEditorLinkProtected");
  // For two mutable keys retain the initiating side unless it is a declared unique reference.
  const remote = localProtected || (!remoteProtected && localProps.some((p) => p.unique) &&
    !remoteProps.some((p) => p.unique));
  if (remote && !localFields.every((field) => normalizeJoinKey(node.row[field]))) fail("linkEmptyKey");
  const objectTypeId = remote ? targetId : localId;
  const props = remote ? remoteProps : localProps;
  const schema = await getInstanceSchema({ networkId, objectTypeId }, { skipErrorToast: true });
  if (!schema.canUpdate || !props.every((p) => schema.fields.some((f) =>
    f.name === p.name && !f.primaryKey && f.editable))) fail("linkReadOnly");
  return {
    ...base, schema, write: remote ? "remote" : "local",
    unique: props.some((p) => p.unique),
    required: props.some((p) => p.required || schema.fields.some((f) => f.name === p.name && f.required)),
  };
}

export function describeCandidate(plan: RelationLinkTarget, node: InstanceGraphNode, row: LinkRow): RelationCandidate {
  const { target, remoteFields, localFields, write } = plan;
  const codes = write === "remote" ? target.primaryKeys : [...target.primaryKeys, ...remoteFields];
  const code = [...new Set(codes.map((key) => String(row[key] ?? "")).filter(Boolean))].join(" / ");
  const id = tuple(row, target.primaryKeys);
  const key = tuple(row, remoteFields);
  const linked = write === "bridge" ? plan.linked.has(key)
    : !!key && key === tuple(node.row, localFields);
  const previous = write === "bridge" ? "" : (write === "remote" ? remoteFields : localFields)
    .map((field) => normalizeJoinKey((write === "remote" ? row : node.row)[field]))
    .filter(Boolean).join(" / ");
  const label = instanceLabelOf(row, target.id, 0, code, target.displayKey);
  return {
    id, row, code, label, linked, previous,
    unavailable: !id || (write !== "remote" && !remoteFields.every((f) => normalizeJoinKey(row[f]))) ||
      (node.objectTypeId === target.id && tuple(node.row, target.primaryKeys) === id),
  };
}

export async function loadRelationTargets(
  plan: RelationLinkTarget, node: InstanceGraphNode, keyword: string, page: number,
) {
  const { target } = plan;
  const searchable = target.dataProperties.filter((p) => !p.maskRule && (
    /string|text|keyword|char/i.test(p.type) ||
    ((p.primaryKey || p.displayKey) && Number.isFinite(Number(keyword)) && /int|long|number|decimal/i.test(p.type))
  ));
  const searchProperties = [...new Set([
    target.displayKey, ...target.primaryKeys,
    ...searchable.filter((p) => /name$|名称|姓名/i.test(p.name)).map((p) => p.name),
    ...searchable.map((p) => p.name),
  ])].filter((name) => searchable.some((p) => p.name === name));
  if (keyword && !searchProperties.length) return { rows: [], more: false };
  const result = await listObjectTypeInstancesForMount(plan.networkId, target.id, {
    offset: (page - 1) * pageSize, limit: pageSize + 1, keyword,
    searchProperties, searchFieldTypes: Object.fromEntries(searchable.map((p) => [p.name, p.type])),
  });
  const rows = result.rows.slice(0, pageSize).map((row) => describeCandidate(plan, node, row));
  // For high-degree nodes, resolve only the visible pairs missing from the first page.
  if (plan.checkPage) {
    await Promise.all(rows.map(async (item) => {
      if (item.linked || item.unavailable) return;
      const pair = bridgePair(plan, node, item);
      const found = await readLinks(plan.networkId, plan.relationTypeId, pair, 1);
      item.linked = found.length > 0;
    }));
  }
  return { rows, more: result.rows.length > pageSize || result.total > page * pageSize };
}

function bridgePair(plan: RelationLinkTarget, node: InstanceGraphNode, candidate: RelationCandidate) {
  const local = projectKeys(node.row, plan.localFields);
  const remote = projectKeys(candidate.row, plan.remoteFields);
  return plan.currentNodeIsSource ? { source: local, target: remote } : { source: remote, target: local };
}

export async function saveRelation(
  plan: RelationLinkTarget, node: InstanceGraphNode, candidate: RelationCandidate, unlink: boolean,
) {
  if (candidate.unavailable || unlink !== candidate.linked) fail("linkStale");
  const { networkId, relationTypeId, schema, localFields, remoteFields, write } = plan;
  if (write === "bridge") {
    await writeLink(networkId, relationTypeId, bridgePair(plan, node, candidate), unlink);
    return;
  }
  if (!schema || (unlink && plan.required)) fail("linkReadOnly");
  const row = write === "local" ? node.row : candidate.row;
  const ref = write === "local" ? candidate.row : node.row;
  const fields = write === "local" ? localFields : remoteFields;
  const keys = write === "local" ? remoteFields : localFields;
  const original: Record<string, unknown> = { ...row };
  const changes: Record<string, string> = {};
  for (const [i, field] of fields.entries()) {
    if (!unlink && !normalizeJoinKey(ref[keys[i]])) fail("linkEmptyKey");
    original[field] = originalJoinValue(row, field) ?? null;
    changes[field] = unlink ? "" : String(ref[keys[i]]);
  }
  // A non-key reference can otherwise silently link several rows at once.
  const reference = write === "local" ? plan.target : plan.local;
  if (!unlink && !reference.primaryKeys.every((name) => keys.includes(name))) {
    const page = await listObjectTypeInstancesForMount(networkId, reference.id, {
      limit: 2, equals: projectKeys(ref, keys),
    });
    if (page.rows.length !== 1 || tuple(page.rows[0], reference.primaryKeys) !== tuple(ref, reference.primaryKeys)) {
      fail("linkAmbiguous");
    }
  }
  if (plan.unique && !unlink) {
    const props = write === "local" ? plan.local.dataProperties : plan.target.dataProperties;
    for (const field of fields.filter((name) => props.some((p) => p.name === name && p.unique))) {
      const page = await listObjectTypeInstancesForMount(networkId, schema.objectTypeId, {
        limit: 2, equals: { [field]: changes[field] },
      });
      if (page.rows.some((other) => tuple(other, schema.primaryKeys) !== tuple(row, schema.primaryKeys))) {
        fail("linkUnique");
      }
    }
  }
  return writeEditor(schema, {
    mode: "edit", objectTypeId: schema.objectTypeId, original,
    label: write === "local" ? node.label : candidate.label, allowDelete: false,
  }, "update", changes);
}
