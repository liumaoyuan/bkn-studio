/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyNetworkChangeStream,
  planNetworkChange,
} from "@/modules/knowledge-network/services/network-edit.service";

describe("network edit service error messages", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses a readable fallback when a JSON error is an object", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { code: "invalid_plan" } }), {
          status: 500,
        }),
      ),
    );

    await expect(planNetworkChange("network-1", "新增属性")).rejects.toThrow(
      "请求失败（HTTP 500）",
    );
  });

  it("extracts a message from structured JSON errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "模型服务不可用" } }), {
          status: 503,
        }),
      ),
    );

    await expect(planNetworkChange("network-1", "新增属性")).rejects.toThrow("模型服务不可用");
  });

  it("uses a readable fallback when a streamed result contains an object error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response('{"type":"result","ok":false,"error":{"code":"failed"}}\n', {
          status: 200,
        }),
      ),
    );

    await expect(applyNetworkChangeStream("network-1", [])).rejects.toThrow("变更失败");
  });
});
