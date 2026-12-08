/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { updateKnowledgeNetworkRelationType } from "@/modules/knowledge-network/services/relation-type.service";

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
              { mappedField: { name: "ship_id" }, name: "ship_id" },
              { mappedField: { name: "name" }, name: "ship_name" },
              { mappedField: undefined, name: "port_id" },
            ],
          }
        : {
            dataSource: undefined,
            dataProperties: [{ mappedField: { name: "port_id" }, name: "port_id" }],
          },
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
    Promise.resolve({
      backingDataSourceId: "",
      backingDataSourceName: "",
      color: "#1677ff",
      description: "",
      id,
      mappingMode: "direct",
      name: id === "dock" ? "驻泊于" : "隶属",
      propertyMappings:
        id === "dock" ? [{ sourcePropertyName: "port_id", targetPropertyName: "port_id" }] : [],
      resourceMappings: [],
      sourceObjectTypeId: "ship",
      sourceObjectTypeName: "舰艇",
      tags: [],
      targetObjectTypeId: id === "dock" ? "port" : "ship",
      targetObjectTypeName: id === "dock" ? "军港" : "舰艇",
    }),
  ),
  updateKnowledgeNetworkRelationType: vi.fn(() => Promise.resolve(null)),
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

  it("edits relation join fields inline and saves them", async () => {
    render(
      <MemoryRouter>
        <MappingsSection networkId="network-1" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("驻泊于")).toBeTruthy());
    fireEvent.click(screen.getAllByText("knowledgeNetwork.mappingsRelationEdit")[0]);

    await waitFor(() =>
      expect(
        screen.getByText((content) =>
          content.includes("knowledgeNetwork.mappingsRelationEditTitle"),
        ),
      ).toBeTruthy(),
    );
    expect(screen.getAllByText("port_id").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText("knowledgeNetwork.mappingsSave"));

    await waitFor(() => expect(vi.mocked(updateKnowledgeNetworkRelationType)).toHaveBeenCalled());
    const calls = vi.mocked(updateKnowledgeNetworkRelationType).mock.calls;
    const payload = calls[0]?.[2] as
      | {
          name?: string;
          mappingRules?: {
            propertyMappings?: { sourcePropertyName: string; targetPropertyName: string }[];
          };
        }
      | undefined;
    expect(payload?.name).toBe("驻泊于");
    expect(payload?.mappingRules?.propertyMappings).toEqual([
      { sourcePropertyName: "port_id", targetPropertyName: "port_id" },
    ]);
  });
});
