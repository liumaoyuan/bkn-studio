/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, expect, it, vi } from "vitest";

import { generateFunctionDraft } from "./function-ai-draft.service";
import { generateFunction, generateFunctionStream } from "./function.service";

vi.mock("./function.service", () => ({
  generateFunction: vi.fn(),
  generateFunctionStream: vi.fn(),
}));

const stream = vi.mocked(generateFunctionStream);
const infer = vi.mocked(generateFunction);
const code = [
  "from sandbox_sdk import tool",
  "@tool",
  "def calculate(amount: float, qty: int = 1):",
  "    return {'total': amount * qty}",
].join("\n");
const meta = {
  name: "calculate",
  inputs: [
    { name: "amount", type: "number", description: "Unit price" },
    { name: "qty", type: "number", description: "Quantity" },
  ],
  outputs: [{ name: "total", type: "number" }],
};
function request(): Parameters<typeof generateFunctionDraft>[0] {
  return {
    input: {
      type: "python_function_generator",
      query: "Compute order amount",
      editCode: "def handler(event): return event",
      aiGenerateContext: "Current network context",
    },
    inferMetadata: true,
    onProgress: vi.fn(),
    stream: {},
    signal: new AbortController().signal,
  };
}

beforeEach(() => {
  stream.mockReset().mockResolvedValue({ content: code });
  infer.mockReset().mockResolvedValue({ content: meta });
});

it("sends a model diagnostic and a Python syntax error back with the edit context", async () => {
  stream
    .mockResolvedValueOnce({ content: '{"error":"Missing required fields"}' })
    .mockResolvedValueOnce({ content: code.replace("qty: int = 1):", "qty: int = 1)") });
  const input = request();
  const result = await generateFunctionDraft(input);
  expect(result).toMatchObject({ code, repairs: 2 });
  expect(stream.mock.calls[1][0].query).toContain("Missing required fields");
  expect(stream.mock.calls[2][0]).toMatchObject({
    editCode: input.input.editCode,
    aiGenerateContext: input.input.aiGenerateContext,
    query: expect.stringContaining("Invalid Python syntax"),
  });
  expect(infer).toHaveBeenCalledTimes(1);
});

it("retries only metadata and derives mandatory inputs from the signature", async () => {
  infer
    .mockResolvedValueOnce({ content: { ...meta, inputs: meta.inputs.slice(1) } })
    .mockResolvedValueOnce({ content: { ...meta, outputs: [{ name: "typo", type: "number" }] } })
    .mockResolvedValueOnce({ content: { ...meta, inputs: [{ name: "qty", type: "number" }] } });
  const result = await generateFunctionDraft(request());
  expect(stream).toHaveBeenCalledTimes(1);
  expect(infer.mock.calls[1][0].code).toContain("Input names");
  expect(infer.mock.calls[2][0].code).toContain("dictionary keys");
  expect(infer.mock.calls[3][0].code).toContain("Describe input qty");
  expect(result).toMatchObject({
    code,
    repairs: 3,
    metadata: { inputs: [{ required: true }, { required: false }] },
  });
});

it("repairs the code and re-infers the parameters after a logical attribute mismatch", async () => {
  const review = vi.fn().mockReturnValueOnce("Unknown property qty");
  const result = await generateFunctionDraft({ ...request(), review });
  expect(stream.mock.calls[1][0].query).toContain("Unknown property qty");
  expect(infer).toHaveBeenCalledTimes(2);
  expect(result).toMatchObject({ code, repairs: 1 });
});

it("bounds repairs and never offers explanatory text as a function", async () => {
  stream.mockResolvedValue({ content: "No such field" });
  await expect(generateFunctionDraft(request())).resolves.toEqual({ problem: "code" });
  expect(stream).toHaveBeenCalledTimes(4);
  expect(infer).not.toHaveBeenCalled();
});

it("does not rewrite manual source when asked only to generate parameters", async () => {
  const input = { type: "metadata_param_generator", code } as const;
  infer.mockResolvedValueOnce({ content: "not json" });
  const result = await generateFunctionDraft({ ...request(), input });
  expect(result).toMatchObject({ code, repairs: 1 });
  expect(stream).not.toHaveBeenCalled();
  expect(infer.mock.calls[1][0].code).toContain("Return parameter metadata");
});

it("stops pending metadata repair if the dialog is closed", async () => {
  const controller = new AbortController();
  infer.mockImplementationOnce(async () => {
    controller.abort();
    return { content: "not json" };
  });
  await expect(generateFunctionDraft({ ...request(), signal: controller.signal }))
    .rejects.toMatchObject({ name: "AbortError" });
  expect(infer).toHaveBeenCalledTimes(1);
});

it("never forwards provider errors to a repair prompt", async () => {
  stream.mockRejectedValueOnce(new Error("HTTP 403"));
  await expect(generateFunctionDraft(request())).rejects.toThrow("HTTP 403");
  expect(stream).toHaveBeenCalledTimes(1);
});
