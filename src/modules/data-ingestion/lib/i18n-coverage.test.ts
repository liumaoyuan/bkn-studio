/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { dataIngestionEnUS } from "@/modules/data-ingestion/locales/en-US";
import { dataIngestionZhCN } from "@/modules/data-ingestion/locales/zh-CN";
import { reportGraphEnUS } from "@/modules/report-graph/locales/en-US";
import { reportGraphZhCN } from "@/modules/report-graph/locales/zh-CN";

function flatten(value: unknown, prefix = "", output = new Set<string>()) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => flatten(item, `${prefix}.${index}`, output));
    return output;
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      flatten(nested, prefix ? `${prefix}.${key}` : key, output);
    }
    return output;
  }
  output.add(prefix);
  return output;
}

function walk(directory: string, files: string[] = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(target, files);
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      files.push(target);
    }
  }
  return files;
}

describe("data ingestion and report extraction i18n coverage", () => {
  it("defines every literal translation key in Chinese and English", () => {
    const root = path.resolve(__dirname, "../../..");
    const zh = flatten({ ...dataIngestionZhCN, ...reportGraphZhCN });
    const en = flatten({ ...dataIngestionEnUS, ...reportGraphEnUS });
    const used = new Map<string, string[]>();
    for (const dir of ["modules/data-ingestion", "modules/report-graph", "modules/data-catalog"]) {
      for (const file of walk(path.join(root, dir))) {
        const content = fs.readFileSync(file, "utf8");
        for (const match of content.matchAll(/\bt\(\s*["'`]([^"'`${}]+)["'`]/g)) {
          const key = match[1];
          if (!key.startsWith("dataIngestion.") && !key.startsWith("reportGraph.")) {
            continue;
          }
          const where = path.relative(root, file);
          used.set(key, [...(used.get(key) || []), where]);
        }
      }
    }
    const isPluralKey = (key: string, catalog: Set<string>) =>
      catalog.has(`${key}_one`) && catalog.has(`${key}_other`);
    const missingZh = [...used.entries()]
      .filter(([key]) => !zh.has(key) && !isPluralKey(key, zh))
      .map(([key, files]) => `${key} <- ${files[0]}`);
    const missingEn = [...used.entries()]
      .filter(([key]) => !en.has(key) && !isPluralKey(key, en))
      .map(([key, files]) => `${key} <- ${files[0]}`);
    expect({ missingZh, missingEn }).toEqual({ missingZh: [], missingEn: [] });
  });
});
