/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { analyzeCopilotStream } from "@/modules/knowledge-network/services/ontology-copilot.service";

function ndjsonResponse(events: unknown[]) {
  return new Response(
    `${events.map((event) => JSON.stringify(event)).join("\n")}\n`,
    {
      headers: { "content-type": "application/x-ndjson" },
      status: 200,
    },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("analyzeCopilotStream", () => {
  it("surfaces the singular backend error used by older stream responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        ndjsonResponse([
          { type: "result", ok: false, error: "reach files limit" },
        ]),
      ),
    );

    await expect(analyzeCopilotStream({ text: "分析数据" })).resolves.toEqual({
      ok: false,
      errors: ["单次分析选择的文件或数据表过多，请减少后重试"],
    });
  });

  it("keeps detailed errors returned by the current backend", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        ndjsonResponse([
          {
            type: "result",
            ok: false,
            errors: ["模型连接失败", "请稍后重试"],
          },
        ]),
      ),
    );

    await expect(analyzeCopilotStream({ text: "分析数据" })).resolves.toEqual({
      ok: false,
      errors: ["模型连接失败", "请稍后重试"],
    });
  });
});
