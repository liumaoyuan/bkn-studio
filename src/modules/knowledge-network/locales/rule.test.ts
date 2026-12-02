/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { rulePart as enUS } from "./en-US/rule";
import { rulePart as zhCN } from "./zh-CN/rule";

describe("Rule translations", () => {
  it("has matching keys and interpolation tokens in both languages", () => {
    expect(Object.keys(enUS).sort()).toEqual(Object.keys(zhCN).sort());
    for (const key of Object.keys(zhCN) as Array<keyof typeof zhCN>) {
      expect(enUS[key].trim(), key).not.toBe("");
      expect(enUS[key], key).not.toMatch(/[一-鿿]/);
      const tokens = (value: string) =>
        [...value.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
      expect(tokens(enUS[key]), key).toEqual(tokens(zhCN[key]));
    }
  });

  it("covers every structured operator", () => {
    const operatorKeys = Object.keys(zhCN).filter((key) => key.startsWith("ruleOperator"));
    expect(operatorKeys).toHaveLength(18);
    for (const key of operatorKeys as Array<keyof typeof zhCN>) {
      expect(enUS[key]).not.toBe(zhCN[key]);
    }
  });
});
