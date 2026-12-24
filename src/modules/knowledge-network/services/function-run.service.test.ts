/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  functionRunTemplate,
  functionToolCall,
  parseFunctionArguments,
} from "./function-run.service";
import { mapCapabilityBinding } from "./mappers/capability.mapper";

const record = mapCapabilityBinding({
  box_id: "box",
  capability_id: "fn",
  input_parameter_details: [
    { name: "kn_id", required: true },
    { name: "value", required: true },
    { name: "optional", required: false },
  ],
});

describe("function test run", () => {
  it("uses the network and mounted ids without manufacturing optional values", () => {
    expect(functionRunTemplate(record, "kn")).toEqual({ kn_id: "kn", value: null });
    expect(functionToolCall(record, "kn", { value: 0 })).toEqual({
      name: "execute_function",
      arguments: { kn_id: "kn", toolbox_id: "box", tool_id: "fn", arguments: { value: 0 } },
    });
  });

  it.each(["null", "[]", "{", "42"])("rejects non-object input %s", (text) => {
    expect(parseFunctionArguments(text, record).error).toBe("invalid");
  });

  it("requires declared inputs and keeps false, zero and empty argument objects", () => {
    expect(parseFunctionArguments('{"kn_id":"kn","value":null}', record)).toEqual({
      error: "missing",
      names: "value",
    });
    for (const value of [0, false]) {
      const args = { kn_id: "kn", value };
      expect(parseFunctionArguments(JSON.stringify(args), record)).toEqual({ args });
    }
    expect(parseFunctionArguments("{}", mapCapabilityBinding({}))).toEqual({ args: {} });
  });
});

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/framework/request/http", () => ({ http }));

describe("sandbox execution", () => {
  const code = "def handler(event): return event";
  const dependencies = [{ name: "example", version: "1.0" }];

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_USE_MOCK", "false");
    http.get.mockReset().mockResolvedValue({
      data: {
        tool_id: "fn",
        metadata_type: "function",
        status: "enabled",
        metadata: { function_content: { code, dependencies } },
      },
    });
    http.post.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends saved code, dependencies and input only to the sandbox", async () => {
    const { runFunctionInSandbox } = await import("./function-run.service");
    http.post.mockResolvedValue({ data: { exit_code: 0, result: 0, stdout: "ok" } });
    const event = { value: 0 };
    const result = await runFunctionInSandbox(record, event);
    expect(http.get).toHaveBeenCalledWith(
      expect.stringContaining("/tool-box/box/tool/fn"),
      expect.anything(),
    );
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith(
      "/agent-operator-integration/v1/function/sandbox",
      { code, dependencies, event, timeout: undefined },
      expect.anything(),
    );
    expect(result?.ok).toBe(true);
    expect(result?.output).toContain('"output": 0');
  });

  it("shows sandbox errors even when the request succeeded", async () => {
    const { runFunctionInSandbox } = await import("./function-run.service");
    http.post.mockResolvedValue({ data: { exit_code: 1, stderr: "invalid input" } });
    const result = await runFunctionInSandbox(record, {});
    expect(result?.ok).toBe(false);
    expect(result?.output).toContain("invalid input");
  });

  it("does not execute when the definition is unavailable", async () => {
    const { runFunctionInSandbox } = await import("./function-run.service");
    http.get.mockResolvedValue({ data: { tool_id: "fn" } });
    expect(await runFunctionInSandbox(record, {})).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
  });

  it("never falls back to a credentialed route when the sandbox is unavailable", async () => {
    const { runFunctionInSandbox } = await import("./function-run.service");
    http.post.mockRejectedValue(new Error("sandbox unavailable"));
    await expect(runFunctionInSandbox(record, {})).rejects.toThrow("sandbox unavailable");
    expect(http.post).toHaveBeenCalledTimes(1);
  });
});
