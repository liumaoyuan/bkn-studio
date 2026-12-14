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
