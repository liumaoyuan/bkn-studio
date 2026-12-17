/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  ObjectTypeDataProperty,
  ObjectTypeDataSource,
  ObjectTypeDetail,
  ObjectTypeResourceField,
} from "@/modules/knowledge-network/types/knowledge-network";
import { matchObjectResourceFields } from "./object-type-data-attribute-editor.utils";

export function canSyncObjectResource(
  original: ObjectTypeDetail | undefined,
  source: ObjectTypeDataSource,
  networkId: string,
) {
  return Boolean(
    original &&
    original.dataSource?.id === source.id &&
    original.resourceShared === false &&
    original.revision &&
    source.revision &&
    source.ownerNetwork === networkId &&
    source.ownerObject === original.id,
  );
}

type Change = {
  kind: "add" | "map" | "retain" | "rename" | "field" | "comment" | "title" | "description";
  name: string;
  before?: string;
  after?: string;
};

function keyNames(properties: ObjectTypeDataProperty[]) {
  return properties
    .filter((p) => p.primaryKey)
    .map((p) => p.mappedField?.name ?? p.name)
    .sort();
}

// A retained mapping identifies a column even when the property itself is renamed.
export function planObjectEdit(
  original: ObjectTypeDetail,
  next: { name: string; description: string },
  properties: ObjectTypeDataProperty[],
  fields: ObjectTypeResourceField[],
  managed: boolean,
) {
  const changes: Change[] = [];
  const previousByField = new Map(
    original.dataProperties.map((p) => [p.mappedField?.name ?? p.name, p]),
  );
  const fieldsByName = new Map(fields.map((field) => [field.name, field]));
  const originalTypes = new Map(original.dataProperties.map((p) => [p.name, p.type]));
  const additions: string[] = [];
  const mapped = matchObjectResourceFields(properties, fields);
  const used = new Set(mapped.map((p) => p.mappedField?.name));
  let blocked = false;
  if (managed && original.name !== next.name)
    changes.push({ kind: "title", name: original.name, before: original.name, after: next.name });
  if (managed && original.description !== next.description)
    changes.push({
      kind: "description",
      name: original.name,
      before: original.description,
      after: next.description,
    });
  for (const [index, p] of mapped.entries()) {
    const originalMapping = properties[index].mappedField;
    if (originalMapping && p.mappedField?.name !== originalMapping.name) {
      // A missing physical field must not silently rebind a renamed property.
      p.mappedField = undefined;
    }
    const fieldName = p.mappedField?.name ?? p.name;
    const old = previousByField.get(fieldName);
    if (
      (originalTypes.has(p.name) && originalTypes.get(p.name) !== p.type) ||
      (old && old.type !== p.type)
    ) {
      blocked = true;
      continue;
    }
    if (!p.mappedField) {
      if (managed && !originalMapping && !old && !fieldsByName.has(p.name) && !used.has(p.name)) {
        p.mappedField = { name: p.name, displayName: p.displayName, type: p.type };
        additions.push(p.name);
        used.add(p.name);
        changes.push({ kind: "add", name: p.name, after: p.type });
      }
      continue;
    }
    if (!old) {
      changes.push({ kind: "map", name: p.name, after: fieldName });
      continue;
    }
    if (old.name !== p.name)
      changes.push({ kind: "rename", name: fieldName, before: old.name, after: p.name });
    if (managed && old.displayName !== p.displayName)
      changes.push({
        kind: "field",
        name: fieldName,
        before: old.displayName,
        after: p.displayName,
      });
    if (managed && (old.comment ?? "") !== (p.comment ?? ""))
      changes.push({
        kind: "comment",
        name: fieldName,
        before: old.comment ?? "",
        after: p.comment ?? "",
      });
  }
  for (const [name, old] of previousByField) {
    if (!used.has(name) && old.mappedField) changes.push({ kind: "retain", name });
  }
  if (JSON.stringify(keyNames(original.dataProperties)) !== JSON.stringify(keyNames(mapped)))
    blocked = true;
  return { mapped, additions, changes, blocked };
}
