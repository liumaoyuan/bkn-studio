/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { mergeSourceText } from "@/modules/report-graph/scenes/source-text";

describe("source text pagination", () => {
  it("appends contiguous chunks without losing boundary characters", () => {
    expect(mergeSourceText("第一段。", "第一段。第二段。")).toBe(
      "第一段。第二段。",
    );
    expect(mergeSourceText("第一段。第二段。", "第二段。第三段。")).toBe(
      "第一段。第二段。第三段。",
    );
    expect(mergeSourceText("第一段。", "第二段。")).toBe("第一段。第二段。");
  });

  it("does not duplicate text when a char-limited retry starts from the same cursor", () => {
    expect(mergeSourceText("同一段文字的截断前缀", "同一段文字的截断前缀和后续内容")).toBe(
      "同一段文字的截断前缀和后续内容",
    );
  });
});
