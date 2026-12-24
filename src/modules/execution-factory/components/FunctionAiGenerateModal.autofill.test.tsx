/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateFunction: vi.fn(),
  generateFunctionStream: vi.fn(),
  messageWarning: vi.fn(),
}));

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    addEventListener: vi.fn(),
    addListener: vi.fn(),
    dispatchEvent: vi.fn(),
    matches: false,
    media: query,
    onchange: null,
    removeEventListener: vi.fn(),
    removeListener: vi.fn(),
  })),
});

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: { success: vi.fn(), warning: mocks.messageWarning },
  }),
}));

vi.mock("@/modules/execution-factory/services/function.service", () => ({
  generateFunction: mocks.generateFunction,
  generateFunctionStream: mocks.generateFunctionStream,
}));

vi.mock("@/modules/execution-factory/components/CodeEditor", () => ({
  CodeEditor: ({ value }: { value?: string }) => <textarea readOnly value={value ?? ""} />,
}));

import { FunctionAiGenerateModal } from "./FunctionAiGenerateModal";

const CODE = "from sandbox_sdk import tool\n";
const METADATA = JSON.stringify({
  description: "AI description",
  inputs: [{ name: "ship", type: "string" }],
  name: "kn_tool",
  outputs: [{ name: "result", type: "object" }],
  use_rule: "AI use rule",
});

async function generateAndApply() {
  fireEvent.change(
    await screen.findByPlaceholderText("executionFactory.functionAiGenerateQueryPlaceholder"),
    { target: { value: "query ships" } },
  );
  fireEvent.click(screen.getByText("executionFactory.functionAiGenerate"));
  fireEvent.click(await screen.findByText("executionFactory.functionAiGenerateApply"));
}

describe("FunctionAiGenerateModal metadata auto-fill", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("does not apply code when the inferred contract fails review", async () => {
    mocks.generateFunctionStream.mockResolvedValue({ content: CODE });
    mocks.generateFunction.mockResolvedValue({ content: METADATA });
    const onApply = vi.fn();
    render(
      <FunctionAiGenerateModal
        autoFillMetadata
        onApply={onApply}
        onClose={vi.fn()}
        open
        reviewMetadata={() => ({ error: "Input is outside the selected fields" })}
      />,
    );
    await generateAndApply();
    expect(await screen.findByText("Input is outside the selected fields")).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });

  it("applies the code first, then fills metadata from it", async () => {
    mocks.generateFunctionStream.mockResolvedValue({ content: CODE });
    mocks.generateFunction.mockResolvedValue({ content: METADATA });
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(<FunctionAiGenerateModal autoFillMetadata onApply={onApply} onClose={onClose} open />);

    await generateAndApply();

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(2));
    expect(onApply).toHaveBeenNthCalledWith(1, { code: CODE, type: "code" });
    expect(onApply).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        description: "AI description",
        fillMode: "empty-only",
        name: "kn_tool",
        type: "metadata",
        useRule: "AI use rule",
      }),
    );
    expect(mocks.generateFunction).toHaveBeenCalledWith({
      code: CODE,
      type: "metadata_param_generator",
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("applies only the code when auto-fill is off", async () => {
    mocks.generateFunctionStream.mockResolvedValue({ content: CODE });
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(
      <FunctionAiGenerateModal initialCode="template" onApply={onApply} onClose={onClose} open />,
    );

    await generateAndApply();

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(mocks.generateFunctionStream).toHaveBeenCalledWith(
      expect.objectContaining({ editCode: undefined, query: "query ships" }),
      expect.any(Object),
      expect.any(AbortSignal),
    );
    expect(onApply).toHaveBeenCalledWith({ code: CODE, type: "code" });
    expect(mocks.generateFunction).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("disables edits when the editor contains only whitespace", async () => {
    render(<FunctionAiGenerateModal initialCode="   " mode="edit" onClose={vi.fn()} open />);
    expect(await screen.findByText("executionFactory.functionAiEditMissingCode")).toBeTruthy();
    expect(screen.getByRole("button", { name: "executionFactory.functionAiEdit" })).toBeDisabled();
  });

  it("keeps the applied code when metadata generation fails", async () => {
    mocks.generateFunctionStream.mockResolvedValue({ content: CODE });
    mocks.generateFunction.mockRejectedValue(new Error("metadata failed"));
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(<FunctionAiGenerateModal autoFillMetadata onApply={onApply} onClose={onClose} open />);

    await generateAndApply();

    await waitFor(() => expect(mocks.messageWarning).toHaveBeenCalled());
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({ code: CODE, type: "code" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
