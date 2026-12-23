/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  aiGenerateModalProps: undefined as undefined | Record<string, unknown>,
  definitionFieldsProps: undefined as undefined | Record<string, unknown>,
  permissions: [] as string[],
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

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  listKnowledgeNetworkObjectTypes: vi.fn().mockResolvedValue([]),
  getKnowledgeNetworkObjectTypeDetail: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  listKnowledgeNetworkRelationTypes: vi.fn().mockResolvedValue([]),
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: translate }),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: { error: vi.fn(), success: vi.fn() },
    runtimeConfig: { currentUser: { permissions: mocks.permissions } },
  }),
}));

vi.mock("@/modules/knowledge-network/services/function-creation.service", () => ({
  createKnowledgeNetworkFunction: vi.fn(),
  bindKnowledgeNetworkFunction: vi.fn(),
}));

vi.mock("@/modules/execution-factory/components/FunctionDefinitionFields", () => ({
  FunctionDefinitionFields: (props: Record<string, unknown>) => {
    mocks.definitionFieldsProps = props;
    return null;
  },
}));

vi.mock("@/modules/execution-factory/components/FunctionAiGenerateModal", () => ({
  FunctionAiGenerateModal: (props: Record<string, unknown>) => {
    mocks.aiGenerateModalProps = props;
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
  beforeEach(() => {
    mocks.permissions.splice(0, mocks.permissions.length, "execution-factory:function:create");
  });

  afterEach(() => {
    cleanup();
    mocks.aiGenerateModalProps = undefined;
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
    expect(mocks.definitionFieldsProps?.sandboxNetworkId).toBe("kn-1");
    // The drawer owns the only AI entry point, so the code field must not render its own.
    expect(mocks.definitionFieldsProps?.showAiGenerate).toBe(false);
  });

  it("falls back to the network id when the name is empty", async () => {
    renderDrawer("kn-2", "");

    await waitFor(() => expect(mocks.definitionFieldsProps).toBeDefined());

    const context = String(mocks.definitionFieldsProps?.aiGenerateContext);
    expect(context).toContain('"id":"kn-2"');
    expect(context).toContain('"name":"kn-2"');
  });

  it("opens the drawer-level AI generator from the footer button with the network context", async () => {
    renderDrawer("kn-3", "Demo Network");

    const trigger = await screen.findByRole("button", {
      name: "executionFactory.functionAiGenerate",
    });
    expect(mocks.aiGenerateModalProps).toBeUndefined();

    fireEvent.click(trigger);

    await waitFor(() => expect(mocks.aiGenerateModalProps?.open).toBe(true));
    expect(mocks.aiGenerateModalProps?.autoFillMetadata).toBe(true);
    expect(String(mocks.aiGenerateModalProps?.aiGenerateContext)).toContain('"id":"kn-3"');
  });

  it("hides the AI generator without the function create permission", async () => {
    mocks.permissions.splice(0, mocks.permissions.length);

    renderDrawer("kn-4", "Demo Network");

    await waitFor(() => expect(mocks.definitionFieldsProps).toBeDefined());
    expect(
      screen.queryByRole("button", { name: "executionFactory.functionAiGenerate" }),
    ).toBeNull();
    expect(mocks.aiGenerateModalProps).toBeUndefined();
  });
});
