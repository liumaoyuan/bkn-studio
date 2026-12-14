/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { formatRelationProperties, parseRelationProperties } from "./instance-relation-properties";

describe("instance relation properties editor", () => {
  it("formats persisted properties for prefill without dropping values", () => {
    expect(formatRelationProperties({ note: "保持原值", vesselCount: 2 })).toBe(
      '{\n  "note": "保持原值",\n  "vesselCount": 2\n}',
    );
    expect(formatRelationProperties(null)).toBe("{}");
  });

  it("parses an edited JSON object", () => {
    expect(parseRelationProperties('{"note":"新值","active":true}')).toEqual({
      note: "新值",
      active: true,
    });
    expect(parseRelationProperties("  ")).toEqual({});
  });

  it("rejects arrays and non-object JSON", () => {
    expect(() => parseRelationProperties("[]")).toThrow("关系属性必须是 JSON 对象");
    expect(() => parseRelationProperties("null")).toThrow("关系属性必须是 JSON 对象");
  });
});
