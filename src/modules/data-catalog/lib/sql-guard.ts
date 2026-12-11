/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

/**
 * The console only sends single read-only SELECT statements. The backend runs
 * the same policy on the compiled SQL, so this guard is a fast, explanatory
 * front line rather than the security boundary.
 */
export type SqlGuardFailure =
  | "empty"
  | "multiple-statements"
  | "not-a-select"
  | "write-keyword"
  | "missing-resource";

export type SqlGuardResult = { ok: true; sql: string } | { ok: false; reason: SqlGuardFailure };

const WRITE_KEYWORDS =
  /\b(insert|update|delete|drop|alter|create|truncate|replace|merge|grant|revoke|call|exec|execute|copy|vacuum|analyze|refresh|load|lock)\b/i;

const RESOURCE_PLACEHOLDER = /\{\{\s*([^{}\s]+?)\s*\}\}/g;

/** Extracts `{{resourceId}}` placeholders in first-appearance order. */
export function extractSqlResourceIds(sql: string) {
  const ids: string[] = [];
  for (const match of sql.matchAll(RESOURCE_PLACEHOLDER)) {
    if (!ids.includes(match[1])) {
      ids.push(match[1]);
    }
  }
  return ids;
}

/**
 * Replaces string literals and comments with blank space so keyword and
 * statement checks cannot be fooled by their content.
 */
function maskLiteralsAndComments(sql: string) {
  let output = "";
  let index = 0;
  while (index < sql.length) {
    const current = sql[index];
    const next = sql[index + 1];

    if (current === "'" || current === '"' || current === "`") {
      const quote = current;
      output += " ";
      index += 1;
      while (index < sql.length) {
        if (sql[index] === "\\") {
          output += "  ";
          index += 2;
          continue;
        }
        const char = sql[index];
        output += " ";
        index += 1;
        if (char === quote) {
          if (sql[index] === quote) {
            output += " ";
            index += 1;
            continue;
          }
          break;
        }
      }
      continue;
    }

    if (current === "-" && next === "-") {
      while (index < sql.length && sql[index] !== "\n") {
        output += " ";
        index += 1;
      }
      continue;
    }

    if (current === "/" && next === "*") {
      output += "  ";
      index += 2;
      while (index < sql.length) {
        if (sql[index] === "*" && sql[index + 1] === "/") {
          output += "  ";
          index += 2;
          break;
        }
        output += " ";
        index += 1;
      }
      continue;
    }

    output += current;
    index += 1;
  }
  return output;
}

/** Validates a console statement before it is sent to Raw Query. */
export function validateConsoleSql(rawSql: string): SqlGuardResult {
  const sql = rawSql.trim();
  if (!sql) {
    return { ok: false, reason: "empty" };
  }

  const masked = maskLiteralsAndComments(sql);
  const statements = masked
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
  if (statements.length > 1) {
    return { ok: false, reason: "multiple-statements" };
  }

  const firstWord = statements[0]?.match(/^[a-z]+/i)?.[0]?.toLowerCase() ?? "";
  // Read-only WITH queries and EXPLAIN plans are valid console statements;
  // everything else must start with SELECT.
  if (firstWord !== "select" && firstWord !== "with" && firstWord !== "explain") {
    return { ok: false, reason: "not-a-select" };
  }
  if (WRITE_KEYWORDS.test(masked)) {
    return { ok: false, reason: "write-keyword" };
  }
  if (extractSqlResourceIds(sql).length === 0) {
    return { ok: false, reason: "missing-resource" };
  }
  return { ok: true, sql };
}
