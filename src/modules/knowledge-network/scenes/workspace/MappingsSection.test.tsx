/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MappingsSection } from "./MappingsSection";

// jsdom lacks matchMedia; antd Table's responsive hook reads it.
if (typeof window.matchMedia !== "function") {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/modules/knowledge-network/components/data-import/DataImportWizard", () => ({
  DataImportWizard: ({ open }: { open: boolean }) => (open ? <div>import-wizard</div> : null),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: { error: vi.fn(), success: vi.fn() } }),
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  listKnowledgeNetworkObjectTypes: vi.fn(() =>
    Promise.resolve([
      { id: "ship", name: "舰艇" },
      { id: "port", name: "军港" },
    ]),
  ),
  getKnowledgeNetworkObjectTypeDetail: vi.fn((_networkId: string, id: string) =>
    Promise.resolve(
      id === "ship"
        ? {
            dataSource: { id: "res-1", name: "navy_ship", type: "resource" },
            dataProperties: [
              { mappedField: { name: "ship_id" } },
              { mappedField: { name: "name" } },
              { mappedField: undefined },
            ],
          }
        : { dataSource: undefined, dataProperties: [] },
    ),
  ),
}));

vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  listKnowledgeNetworkRelationTypes: vi.fn(() =>
    Promise.resolve([
      { id: "dock", name: "驻泊于", sourceObjectTypeId: "ship", targetObjectTypeId: "port" },
      { id: "belong", name: "隶属", sourceObjectTypeId: "ship", targetObjectTypeId: "ship" },
    ]),
  ),
  getKnowledgeNetworkRelationTypeDetail: vi.fn((_networkId: string, id: string) =>
    Promise.resolve({ propertyMappings: id === "dock" ? [{ sourcePropertyName: "port_id" }] : [] }),
  ),
}));

describe("MappingsSection", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows mapping coverage and data source names", async () => {
    render(
      <MemoryRouter>
        <MappingsSection networkId="network-1" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("舰艇")).toBeTruthy());
    expect(screen.getByText("navy_ship")).toBeTruthy();
    expect(screen.getByText("2/3")).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.mappingsBound")).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.mappingsUnbound")).toBeTruthy();
  });

  it("lists relations with their mapped rule count", async () => {
    render(
      <MemoryRouter>
        <MappingsSection networkId="network-1" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("驻泊于")).toBeTruthy());
    expect(screen.getByText("舰艇 → 军港")).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.mappingsNoRule")).toBeTruthy();
  });
});
