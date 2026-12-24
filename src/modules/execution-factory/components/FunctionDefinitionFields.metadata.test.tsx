/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Form } from "antd";
import type { FormInstance } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FunctionAiApplyResult } from "@/modules/execution-factory/utils/function-ai-content";

const mocks = vi.hoisted(() => ({
  codeFieldProps: undefined as
    | undefined
    | { autoFillMetadata?: boolean; onMetadataApply?: (result: FunctionAiApplyResult) => void },
  messageSuccess: vi.fn(),
  payload: null as FunctionAiApplyResult | null,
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
  useAppServices: () => ({ message: { success: mocks.messageSuccess } }),
}));

vi.mock("@/modules/execution-factory/components/FunctionParameterEditor", () => ({
  FunctionParameterEditor: () => null,
}));

vi.mock("@/modules/execution-factory/components/FunctionCodeField", () => ({
  FunctionCodeField: (props: {
    autoFillMetadata?: boolean;
    onMetadataApply?: (result: FunctionAiApplyResult) => void;
  }) => {
    mocks.codeFieldProps = props;

    return (
      <button
        onClick={() => {
          if (mocks.payload) {
            props.onMetadataApply?.(mocks.payload);
          }
        }}
        type="button"
      >
        apply-metadata
      </button>
    );
  },
}));

import { FunctionDefinitionFields } from "./FunctionDefinitionFields";

const formHolder: { current: FormInstance | null } = { current: null };

function Harness({ initialValues }: { initialValues: Record<string, unknown> }) {
  const [form] = Form.useForm();

  useEffect(() => {
    formHolder.current = form;
  }, [form]);

  return (
    <Form form={form} initialValues={initialValues}>
      <FunctionDefinitionFields autoFillMetadata />
    </Form>
  );
}

const INPUTS = [{ name: "ship", type: "string" }];
const OUTPUTS = [{ name: "result", type: "object" }];

function metadataResult(
  overrides: Partial<Extract<FunctionAiApplyResult, { type: "metadata" }>> = {},
) {
  return {
    description: "AI description",
    inputs: INPUTS,
    name: "AI name",
    outputs: OUTPUTS,
    type: "metadata",
    useRule: "AI use rule",
    ...overrides,
  } as FunctionAiApplyResult;
}

describe("FunctionDefinitionFields metadata application", () => {
  beforeEach(() => {
    formHolder.current = null;
    mocks.codeFieldProps = undefined;
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("replaces reviewed parameter mappings without overwriting the edited name", async () => {
    mocks.payload = metadataResult({ fillMode: "reviewed-parameters" });
    render(
      <Harness
        initialValues={{
          name: "Manual name",
          description: "Manual description",
          functionInputs: [{ name: "old" }],
          functionOutputs: [{ name: "old" }],
        }}
      />,
    );
    fireEvent.click(await screen.findByText("apply-metadata"));
    await waitFor(() =>
      expect(formHolder.current?.getFieldValue("functionInputs")).toEqual(INPUTS),
    );
    expect(formHolder.current?.getFieldValue("functionOutputs")).toEqual(OUTPUTS);
    expect(formHolder.current?.getFieldValue("name")).toBe("Manual name");
    expect(formHolder.current?.getFieldValue("description")).toBe("Manual description");
  });

  it("fills only blank fields in empty-only mode", async () => {
    mocks.payload = metadataResult({ fillMode: "empty-only" });

    render(
      <Harness
        initialValues={{
          description: "   ",
          functionInputs: [],
          functionOutputs: [],
          name: "Manual name",
          useRule: "Manual rule",
        }}
      />,
    );
    await waitFor(() => expect(formHolder.current).not.toBeNull());
    // The parent forwards auto-fill to the code field, which wires it into the generate modal.
    expect(mocks.codeFieldProps?.autoFillMetadata).toBe(true);

    fireEvent.click(screen.getByText("apply-metadata"));

    await waitFor(() =>
      expect(formHolder.current?.getFieldValue("description")).toBe("AI description"),
    );
    expect(formHolder.current?.getFieldValue("name")).toBe("Manual name");
    expect(formHolder.current?.getFieldValue("useRule")).toBe("Manual rule");
    expect(formHolder.current?.getFieldValue("functionInputs")).toEqual(INPUTS);
    expect(formHolder.current?.getFieldValue("functionOutputs")).toEqual(OUTPUTS);
    expect(mocks.messageSuccess).toHaveBeenCalledTimes(1);
  });

  it("overwrites filled fields when manual metadata generation omits the fill mode", async () => {
    mocks.payload = metadataResult();

    render(
      <Harness
        initialValues={{
          description: "Manual description",
          functionInputs: [{ name: "old", type: "string" }],
          functionOutputs: [],
          name: "Manual name",
          useRule: "Manual rule",
        }}
      />,
    );
    await waitFor(() => expect(formHolder.current).not.toBeNull());

    fireEvent.click(screen.getByText("apply-metadata"));

    await waitFor(() => expect(formHolder.current?.getFieldValue("name")).toBe("AI name"));
    expect(formHolder.current?.getFieldValue("description")).toBe("AI description");
    expect(formHolder.current?.getFieldValue("useRule")).toBe("AI use rule");
    expect(formHolder.current?.getFieldValue("functionInputs")).toEqual(INPUTS);
    expect(mocks.messageSuccess).toHaveBeenCalledTimes(1);
  });

  it("stays silent in empty-only mode when every field is already filled", async () => {
    mocks.payload = metadataResult({ fillMode: "empty-only" });

    render(
      <Harness
        initialValues={{
          description: "Manual description",
          functionInputs: [{ name: "old", type: "string" }],
          functionOutputs: [{ name: "old", type: "string" }],
          name: "Manual name",
          useRule: "Manual rule",
        }}
      />,
    );
    await waitFor(() => expect(formHolder.current).not.toBeNull());

    fireEvent.click(screen.getByText("apply-metadata"));

    await waitFor(() => expect(mocks.messageSuccess).not.toHaveBeenCalled());
    expect(formHolder.current?.getFieldValue("name")).toBe("Manual name");
    expect(formHolder.current?.getFieldValue("functionInputs")).toEqual([
      { name: "old", type: "string" },
    ]);
  });
});
