/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { FunctionEditDrawer } from "./FunctionEditDrawer";
import { matchFunctionObjects } from "./NetworkFunctionAiModal";

const mocks = vi.hoisted(() => ({
  generateFunctionStream: vi.fn(),
  updateTool: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  listKnowledgeNetworkObjectTypes: vi.fn().mockResolvedValue([]),
  getKnowledgeNetworkObjectTypeDetail: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  listKnowledgeNetworkRelationTypes: vi.fn().mockResolvedValue([]),
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string, options?: { id?: string }) => options?.id ?? key }),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: { success: vi.fn(), warning: vi.fn() },
    runtimeConfig: {
      currentUser: {
        permissions: ["execution-factory:function:create", "execution-factory:function:edit"],
      },
    },
  }),
}));

vi.mock("@/modules/execution-factory/services/tool.service", () => ({
  getToolDetail: vi.fn().mockResolvedValue({
    name: "double",
    functionInput: { code: "def double(n): return n * 2" },
  }),
  updateTool: mocks.updateTool,
}));

vi.mock("@/modules/execution-factory/services/function.service", () => ({
  generateFunctionStream: mocks.generateFunctionStream,
  generateFunction: vi.fn().mockResolvedValue({
    content: {
      name: "double",
      inputs: [{ name: "n", type: "number", description: "Input value" }],
      outputs: [{ name: "result", type: "number" }],
    },
  }),
}));

vi.mock("@/modules/execution-factory/components/CodeEditor", () => ({
  CodeEditor: ({
    value,
    onChange,
    readOnly,
  }: {
    value?: string;
    onChange?: (code: string) => void;
    readOnly?: boolean;
  }) => (
    <textarea
      value={value ?? ""}
      readOnly={readOnly}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("selects a specific object name and keeps ambiguous logical properties unassigned", () => {
  const objects = [
    { value: "order", name: "订单", label: "订单 (order)" },
    { value: "order_item", name: "订单行", label: "订单行 (order_item)" },
    { value: "shipment", name: "物流运单", label: "物流运单 (shipment)" },
  ];
  expect(matchFunctionObjects("计算订单行金额", objects, true)).toEqual(["order_item"]);
  expect(matchFunctionObjects("计算 SHIPMENT 运输时长", objects, true)).toEqual(["shipment"]);
  expect(matchFunctionObjects("检查订单和物流运单的差异", objects, true)).toEqual([]);
  expect(matchFunctionObjects("检查订单和物流运单的差异", objects, false).sort()).toEqual([
    "order", "shipment",
  ]);
});

it("edits the unsaved function in the current network and waits for Apply before changing the editor", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  const draft = "def double(n: int): return n * 2";
  const updated = "from sandbox_sdk import tool\n@tool\ndef double(n: int): return max(0, n) * 2";
  mocks.generateFunctionStream.mockResolvedValue({ content: updated });
  render(
    <FunctionEditDrawer
      boxId="box"
      networkId="kn-1"
      networkName="Demo"
      onClose={vi.fn()}
      onSaved={vi.fn()}
      open
      toolId="fn"
    />,
  );

  const editor = await screen.findByDisplayValue("def double(n): return n * 2");
  fireEvent.change(editor, { target: { value: draft } });
  expect(screen.queryByText("executionFactory.functionAiGenerate")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "executionFactory.functionAiEdit" }));
  const title = await screen.findByText("executionFactory.functionAiEditTitle");
  const modal = within(title.closest<HTMLElement>('[role="dialog"]')!);
  fireEvent.change(
    await modal.findByPlaceholderText("executionFactory.functionAiEditQueryPlaceholder"),
    {
      target: { value: "Clamp negative inputs to zero" },
    },
  );
  fireEvent.click(modal.getByRole("button", { name: "executionFactory.functionAiEdit" }));

  const apply = await modal.findByText("executionFactory.functionAiGenerateApply");
  expect(mocks.generateFunctionStream).toHaveBeenCalledWith(
    expect.objectContaining({
      aiGenerateContext: "kn-1",
      editCode: draft,
      query: "Clamp negative inputs to zero",
      type: "python_function_generator",
    }),
    expect.any(Object),
    expect.any(AbortSignal),
  );
  expect(editor).toHaveValue(draft);
  fireEvent.click(apply);
  await waitFor(() => expect(editor).toHaveValue(updated));
  expect(mocks.updateTool).not.toHaveBeenCalled();
});
