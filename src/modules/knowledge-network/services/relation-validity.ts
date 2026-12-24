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

const DAY_MS = 24 * 3600 * 1000;
const DATE_TOKEN = /(?:\d{4})(?:\s*[年./-]\s*\d{1,2})?(?:\s*[月./-]\s*\d{1,2}\s*日?)?/g;
const EXACT_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const OPEN_END =
  /(?:至今|迄今|现在|今|仍在任|仍在职|在任|在泊|驻泊中|靠泊中|进行中|尚未结束|present|current|ongoing)/i;
const START_NAME =
  /(?:^|[_\s-])(?:start|from|begin|since|valid_from)(?:$|[_\s-])|开始|起始|生效|任职起|到任|起任|上任|履新|任期开始|驻泊起|驻泊开始|靠泊开始|入港时间|进港时间|进驻时间|启航时间|出发时间|到任时间|就任时间|服役开始/i;
const END_NAME =
  /(?:^|[_\s-])(?:end|to|until|expire|valid_to)(?:$|[_\s-])|结束|终止|失效|离任|卸任|期满|任职止|任期结束|离泊时间|离港时间|出港时间|返航时间|撤离时间|调离时间|免职时间|退役时间|服役结束/i;
const PERIOD_NAME = /期间|任期|任职|驻扎|驻泊|靠泊|服役期|部署期|履历|经历|period|range|interval/i;
const NON_PERIOD_END_NAME = /页面截止|统计截止|数据截止/i;
const GENERIC_DATE_NAME =
  /日期|时间|时刻|date|time|(?:^|_)(?:recorded|observed|occurred|reported|event)_at$/i;
const AUDIT_TIME_NAME =
  /(?:created|updated|deleted|processed|ingested|imported|exported)_?(?:at|time)|创建时间|更新时间|处理时间|导入时间|导出时间|删除时间/i;
// 日表/观测表中的单个日期列表示一份“当日快照”，不是永久有效的起点。
const SNAPSHOT_DATE_NAME = /(?:^|[_\s-])(?:date|day)(?:$|[_\s-])|观测日期|数据日期|天气日期|日期/i;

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

function parseExactDateTime(value: unknown): string | null {
  const text = textOf(value);
  if (!EXACT_DATE_TIME.test(text)) return null;
  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function firstDate(value: unknown, boundary: DateBoundary): string | null {
  const exact = parseExactDateTime(value);
  if (exact) return exact;
  const token = dateTokens(value)[0];
  return token ? parseDateToken(token, boundary) : null;
}

function rangeDates(
  value: unknown,
  singleDateIsDayWindow = false,
): { from: string | null; to: string | null } {
  const exact = parseExactDateTime(value);
  if (exact) {
    if (singleDateIsDayWindow) {
      return {
        from: exact,
        to: new Date(Date.parse(exact) + DAY_MS).toISOString(),
      };
    }
    return { from: exact, to: null };
  }
  const tokens = dateTokens(value);
  const from = tokens[0] ? parseDateToken(tokens[0], "start") : null;
  const to = tokens[1]
    ? parseDateToken(tokens[1], "end")
    : OPEN_END.test(textOf(value))
      ? null
      : null;
  if (singleDateIsDayWindow && from && !to) {
    return {
      from,
      to: new Date(Date.parse(from) + DAY_MS).toISOString(),
    };
  }
  return { from, to };
}

function valueFromPair(
  sourceRow: Record<string, unknown>,
  targetRow: Record<string, unknown>,
  property: string,
): unknown {
  if (!property) return undefined;
  if (textOf(sourceRow[property]) !== "") return sourceRow[property];
  if (textOf(targetRow[property]) !== "") return targetRow[property];
  return undefined;
}

export function resolveRelationValidityForPair(
  sourceRow: Record<string, unknown>,
  targetRow: Record<string, unknown>,
  config: RelationValidityConfig,
): RelationValidity {
  const fromProperty = config.validFromProperty?.trim() ?? "";
  const toProperty = config.validToProperty?.trim() ?? "";
  if (!fromProperty && !toProperty) return { validFrom: null, validTo: null };

  if (fromProperty && fromProperty === toProperty) {
    const range = rangeDates(
      valueFromPair(sourceRow, targetRow, fromProperty),
      SNAPSHOT_DATE_NAME.test(fromProperty),
    );
    return { validFrom: range.from, validTo: range.to };
  }

  return {
    validFrom: fromProperty
      ? firstDate(valueFromPair(sourceRow, targetRow, fromProperty), "start")
      : null,
    validTo: toProperty ? firstDate(valueFromPair(sourceRow, targetRow, toProperty), "end") : null,
  };
}

export function resolveRelationValidity(
  row: Record<string, unknown>,
  config: RelationValidityConfig,
): RelationValidity {
  return resolveRelationValidityForPair(row, {}, config);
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

function suggestRelationValidityFromRows(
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
  if (!validFromProperty && !validToProperty) {
    const genericDateFields = fields.filter(
      (name) =>
        GENERIC_DATE_NAME.test(name) && !AUDIT_TIME_NAME.test(name) && dateScore(sample, name) > 0,
    );
    if (genericDateFields.length === 1) {
      return {
        validFromProperty: genericDateFields[0],
        validToProperty: genericDateFields[0],
      };
    }
  }

  return {
    validFromProperty,
    validToProperty,
  };
}

/**
 * 关系有效期可以在源端实例或目标端实例上。优先采用源端字段；源端没有
 * 日期信息时再使用目标端字段。实例图 join 后会同时检查两端行。
 */
export function suggestRelationValidity(
  rows: readonly Record<string, unknown>[],
  fallbackRows: readonly Record<string, unknown>[] = [],
): RelationValidityConfig {
  const fromSource = suggestRelationValidityFromRows(rows);
  if (fromSource.validFromProperty || fromSource.validToProperty) {
    return fromSource;
  }
  return fallbackRows.length > 0 ? suggestRelationValidityFromRows(fallbackRows) : fromSource;
}
