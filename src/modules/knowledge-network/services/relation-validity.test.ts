/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  assessRelationValidity,
  resolveRelationValidity,
  resolveRelationValidityForPair,
  suggestRelationValidity,
} from "./relation-validity";

describe("relation validity", () => {
  it("suggests explicit start and end date columns", () => {
    expect(
      suggestRelationValidity([
        {
          姓名: "邱俊荣",
          任职开始: "2018年5月",
          任职结束: "2020年8月",
        },
        {
          姓名: "许金腾",
          任职开始: "2021-03-01",
          任职结束: "至今",
        },
      ]),
    ).toEqual({
      validFromProperty: "任职开始",
      validToProperty: "任职结束",
    });
  });

  it("suggests one period column that contains a complete range", () => {
    expect(
      suggestRelationValidity([{ 姓名: "邱俊荣", 任职期间: "自2018年5月至2020年8月" }]),
    ).toEqual({
      validFromProperty: "任职期间",
      validToProperty: "任职期间",
    });
  });

  it("recognizes deployment and berthing validity columns", () => {
    expect(
      suggestRelationValidity([
        {
          舰艇: "海锋一号",
          驻泊开始: "2024-01-03",
          离泊时间: "2024-02-08",
        },
      ]),
    ).toEqual({
      validFromProperty: "驻泊开始",
      validToProperty: "离泊时间",
    });
  });

  it("recognizes recorded_at as an observed time when there is no explicit period", () => {
    expect(
      suggestRelationValidity([
        {
          order_id: "SO-1",
          recorded_at: "2026-12-11T10:00:00.000Z",
        },
      ]),
    ).toEqual({
      validFromProperty: "recorded_at",
      validToProperty: "recorded_at",
    });
  });

  it("falls back to a single non-audit date column", () => {
    expect(
      suggestRelationValidity([
        {
          舰艇: "海锋一号",
          发生时间: "2024-06-03",
          创建时间: "2026-12-14 10:00:00",
        },
      ]),
    ).toEqual({
      validFromProperty: "发生时间",
      validToProperty: "发生时间",
    });
  });

  it("uses target-side date fields when the source instance has no timeline field", () => {
    const config = suggestRelationValidity(
      [{ id: "harbor-1", name: "左营军港" }],
      [
        { id: "weather-1", date: "2025-08-31T00:00:00.000Z", cloud_cover: 80 },
        { id: "weather-2", date: "2025-09-01T00:00:00.000Z", cloud_cover: 20 },
      ],
    );

    expect(config).toEqual({
      validFromProperty: "date",
      validToProperty: "date",
    });
  });

  it("treats a calendar-day snapshot as valid for that full day", () => {
    expect(
      resolveRelationValidityForPair(
        { id: "harbor-1", name: "左营军港" },
        { id: "weather-1", date: "2025-08-31T00:00:00.000Z" },
        { validFromProperty: "date", validToProperty: "date" },
      ),
    ).toEqual({
      validFrom: "2025-08-31T00:00:00.000Z",
      validTo: "2025-09-01T00:00:00.000Z",
    });
  });

  it("uses explicit start and end fields and treats 至今 as open ended", () => {
    expect(
      resolveRelationValidity(
        { start_date: "2018-05-03", end_date: "至今" },
        { validFromProperty: "start_date", validToProperty: "end_date" },
      ),
    ).toEqual({
      validFrom: "2018-05-03T00:00:00.000Z",
      validTo: null,
    });
  });

  it("treats 仍在任 as an open-ended relation", () => {
    expect(
      resolveRelationValidity(
        { 任职开始: "2022-04-01", 任职结束: "仍在任" },
        { validFromProperty: "任职开始", validToProperty: "任职结束" },
      ),
    ).toEqual({
      validFrom: "2022-04-01T00:00:00.000Z",
      validTo: null,
    });
  });

  it("preserves exact timestamps from ISO date-time fields", () => {
    expect(
      resolveRelationValidity(
        {
          valid_from: "2026-06-01T02:00:00.000Z",
          valid_to: "2026-06-02T01:20:00.000Z",
        },
        { validFromProperty: "valid_from", validToProperty: "valid_to" },
      ),
    ).toEqual({
      validFrom: "2026-06-01T02:00:00.000Z",
      validTo: "2026-06-02T01:20:00.000Z",
    });
  });

  it("normalizes year and month-only end dates to inclusive boundaries", () => {
    expect(
      resolveRelationValidity(
        { start: "2018", end: "2020年8月" },
        { validFromProperty: "start", validToProperty: "end" },
      ),
    ).toEqual({
      validFrom: "2018-01-01T00:00:00.000Z",
      validTo: "2020-08-31T23:59:59.999Z",
    });
  });

  it("leaves unrecognized values empty instead of guessing", () => {
    expect(
      resolveRelationValidity(
        { start: "海军官校79年班", end: "--" },
        { validFromProperty: "start", validToProperty: "end" },
      ),
    ).toEqual({ validFrom: null, validTo: null });
  });

  it("reports unparsed and reversed date ranges", () => {
    expect(
      assessRelationValidity(
        [
          { start: "2020-01-01", end: "2022-01-01" },
          { start: "日期待确认", end: "2021-01-01" },
          { start: "2023-01-01", end: "2022-01-01" },
        ],
        { validFromProperty: "start", validToProperty: "end" },
      ),
    ).toEqual({
      parsedRows: 2,
      reversedRows: 1,
      unparsedRows: 1,
    });
  });
});
