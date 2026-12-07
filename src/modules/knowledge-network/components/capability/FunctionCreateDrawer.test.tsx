/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  definitionFieldsProps: undefined as undefined | Record<string, unknown>,
}));

const translate = (key: string, options?: Record<string, string | number>) =>
  options ? `${key}|${JSON.stringify(options)}` : key;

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
  useTranslation: () => ({ t: translate }),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: { error: vi.fn(), success: vi.fn() } }),
}));

vi.mock("@/modules/knowledge-network/services/function-creation.service", () => ({
  createKnowledgeNetworkFunction: vi.fn(),
  mountKnowledgeNetworkFunction: vi.fn(),
}));

vi.mock("@/modules/execution-factory/components/FunctionDefinitionFields", () => ({
  FunctionDefinitionFields: (props: Record<string, unknown>) => {
    mocks.definitionFieldsProps = props;
    return null;
  },
}));

import { FunctionCreateDrawer } from "./FunctionCreateDrawer";

function renderDrawer(networkId: string, networkName: string) {
  return render(
    <FunctionCreateDrawer
      networkId={networkId}
      networkName={networkName}
      onClose={vi.fn()}
      onCreated={vi.fn()}
      open
    />,
  );
}

describe("FunctionCreateDrawer AI context", () => {
  afterEach(() => {
    cleanup();
    mocks.definitionFieldsProps = undefined;
  });

  it("passes the current network id and name to AI generation", async () => {
    renderDrawer("kn-1", "Demo Network");

    await waitFor(() => expect(mocks.definitionFieldsProps).toBeDefined());

    const context = String(mocks.definitionFieldsProps?.aiGenerateContext);
    expect(context).toContain("knowledgeNetwork.capabilityFunctionAiKnContext");
    expect(context).toContain('"id":"kn-1"');
    expect(context).toContain('"name":"Demo Network"');
    // Metadata auto-fill is scoped to the knowledge network create drawer.
    expect(mocks.definitionFieldsProps?.autoFillMetadata).toBe(true);
  });

  it("falls back to the network id when the name is empty", async () => {
    renderDrawer("kn-2", "");

    await waitFor(() => expect(mocks.definitionFieldsProps).toBeDefined());

    const context = String(mocks.definitionFieldsProps?.aiGenerateContext);
    expect(context).toContain('"id":"kn-2"');
    expect(context).toContain('"name":"kn-2"');
  });
});
