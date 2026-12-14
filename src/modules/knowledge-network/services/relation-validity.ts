/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type RelationValidityConfig = {
  validFromProperty?: string;
  validToProperty?: string;
};

export type RelationValidity = {
  validFrom: string | null;
  validTo: string | null;
};

export type RelationValidityAssessment = {
  parsedRows: number;
  reversedRows: number;
  unparsedRows: number;
};

type DateBoundary = "start" | "end";

const DATE_TOKEN = /(?:\d{4})(?:\s*[年./-]\s*\d{1,2})?(?:\s*[月./-]\s*\d{1,2}\s*日?)?/g;
const OPEN_END = /(?:至今|迄今|现在|今|present|current|ongoing)/i;
const START_NAME =
  /(?:^|[_\s-])(?:start|from|begin|since|valid_from)(?:$|[_\s-])|开始|起始|生效|任职起|到任|起任|任期开始/i;
const END_NAME =
  /(?:^|[_\s-])(?:end|to|until|expire|valid_to)(?:$|[_\s-])|结束|终止|离任|卸任|期满|任职止|任期结束/i;
const PERIOD_NAME = /期间|任期|任职|驻扎|履历|经历|period|range|interval/i;
const NON_PERIOD_END_NAME = /页面截止|统计截止|数据截止/i;

function textOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  return "";
}

function dateTokens(value: unknown): string[] {
  const text = textOf(value);
  if (!text) return [];
  return text.match(DATE_TOKEN) ?? [];
}

function parseDateToken(token: string, boundary: DateBoundary): string | null {
  const parts = token.match(/\d+/g)?.map(Number) ?? [];
  if (parts.length === 0) return null;
  const [year, month = 1, day = 1] = parts;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const roundedMonth = parts.length === 1 ? (boundary === "end" ? 12 : 1) : month;
  const roundedDay =
    parts.length <= 2 && boundary === "end"
      ? new Date(Date.UTC(year, roundedMonth, 0)).getUTCDate()
      : day;
  const date = new Date(
    boundary === "end"
      ? Date.UTC(year, roundedMonth - 1, roundedDay, 23, 59, 59, 999)
      : Date.UTC(year, roundedMonth - 1, roundedDay),
  );
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== roundedMonth - 1 ||
    date.getUTCDate() !== roundedDay
  ) {
    return null;
  }
  return date.toISOString();
}

function firstDate(value: unknown, boundary: DateBoundary): string | null {
  const token = dateTokens(value)[0];
  return token ? parseDateToken(token, boundary) : null;
}

function rangeDates(value: unknown): { from: string | null; to: string | null } {
  const tokens = dateTokens(value);
  const from = tokens[0] ? parseDateToken(tokens[0], "start") : null;
  const to = tokens[1]
    ? parseDateToken(tokens[1], "end")
    : OPEN_END.test(textOf(value))
      ? null
      : null;
  return { from, to };
}

export function resolveRelationValidity(
  row: Record<string, unknown>,
  config: RelationValidityConfig,
): RelationValidity {
  const fromProperty = config.validFromProperty?.trim() ?? "";
  const toProperty = config.validToProperty?.trim() ?? "";
  if (!fromProperty && !toProperty) return { validFrom: null, validTo: null };

  if (fromProperty && fromProperty === toProperty) {
    const range = rangeDates(row[fromProperty]);
    return { validFrom: range.from, validTo: range.to };
  }

  return {
    validFrom: fromProperty ? firstDate(row[fromProperty], "start") : null,
    validTo: toProperty ? firstDate(row[toProperty], "end") : null,
  };
}

export function assessRelationValidity(
  rows: readonly Record<string, unknown>[],
  config: RelationValidityConfig,
): RelationValidityAssessment {
  const fromProperty = config.validFromProperty?.trim() ?? "";
  const toProperty = config.validToProperty?.trim() ?? "";
  const assessment: RelationValidityAssessment = {
    parsedRows: 0,
    reversedRows: 0,
    unparsedRows: 0,
  };
  if (!fromProperty && !toProperty) return assessment;

  for (const row of rows) {
    const value = resolveRelationValidity(row, config);
    const fromUnparsed =
      Boolean(fromProperty) && textOf(row[fromProperty]) !== "" && value.validFrom === null;
    const toUnparsed =
      Boolean(toProperty) &&
      toProperty !== fromProperty &&
      textOf(row[toProperty]) !== "" &&
      !OPEN_END.test(textOf(row[toProperty])) &&
      value.validTo === null;
    if (fromUnparsed || toUnparsed) {
      assessment.unparsedRows += 1;
      continue;
    }
    assessment.parsedRows += 1;
    if (
      value.validFrom &&
      value.validTo &&
      new Date(value.validFrom).getTime() > new Date(value.validTo).getTime()
    ) {
      assessment.reversedRows += 1;
    }
  }
  return assessment;
}

function dateScore(rows: readonly Record<string, unknown>[], property: string): number {
  return rows.reduce((score, row) => score + (dateTokens(row[property]).length > 0 ? 1 : 0), 0);
}

function bestField(
  fields: readonly string[],
  rows: readonly Record<string, unknown>[],
  accepts: (name: string) => boolean,
  allowWithoutDate = false,
): string {
  return (
    fields
      .filter((name) => accepts(name) && !NON_PERIOD_END_NAME.test(name))
      .map((name) => ({ name, score: dateScore(rows, name) }))
      .filter((item) => item.score > 0 || allowWithoutDate)
      .sort((left, right) => right.score - left.score)[0]?.name ?? ""
  );
}

export function suggestRelationValidity(
  rows: readonly Record<string, unknown>[],
): RelationValidityConfig {
  const sample = rows.slice(0, 30);
  const fields = Array.from(new Set(sample.flatMap((row) => Object.keys(row)))).filter(
    (name) => !name.startsWith("_"),
  );

  const fullRange = bestField(fields, sample, (name) => PERIOD_NAME.test(name));
  if (fullRange && sample.some((row) => dateTokens(row[fullRange]).length >= 2)) {
    return { validFromProperty: fullRange, validToProperty: fullRange };
  }

  const validFromProperty = bestField(fields, sample, (name) => START_NAME.test(name));
  const validToProperty = bestField(
    fields,
    sample,
    (name) => END_NAME.test(name),
    Boolean(validFromProperty),
  );

  return {
    validFromProperty,
    validToProperty,
  };
}
