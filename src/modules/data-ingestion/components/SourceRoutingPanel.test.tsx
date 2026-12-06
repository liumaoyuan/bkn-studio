/*
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

Object.defineProperty(window, "matchMedia", {
  configurable: true,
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
  writable: true,
});

const listSourceRoutesMock = vi.hoisted(() => vi.fn());
const getSourceCatalogMock = vi.hoisted(() => vi.fn());
const planSourceIngestionMock = vi.hoisted(() => vi.fn());
const messageMock = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: messageMock }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    deleteSourceRoute: vi.fn(),
    getSourceCatalog: getSourceCatalogMock,
    listSourceRoutes: listSourceRoutesMock,
    planSourceIngestion: planSourceIngestionMock,
    planSourceRoutes: vi.fn(),
    createSourceRoutes: vi.fn(),
    testSource: vi.fn(),
  },
}));

import { SourceRoutingPanel } from "./SourceRoutingPanel";

describe("SourceRoutingPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listSourceRoutesMock.mockResolvedValue([
      {
        created_at: "2026-12-04T00:00:00Z",
        enabled: true,
        id: "route-1",
        match: { file_type: "csv" },
        source_id: "source-1",
        target_dataset_id: "dataset-1",
        target_dataset_name: "订单资料",
        template_code: "tabular_standard",
        template_name: "结构化表格入库",
        compatibility_status: "compatible",
        dataset_compatibility_status: "compatible",
        updated_at: "2026-12-04T00:00:00Z",
      },
    ]);
    getSourceCatalogMock.mockResolvedValue({
      tables: [{ name: "orders", kind: "table" }],
    });
    planSourceIngestionMock.mockResolvedValue({
      routing_mode: "routes",
      scan_type: "local",
    });
  });

  it("shows catalog and routes and builds a scan plan without creating one", async () => {
    render(
      <SourceRoutingPanel
        canManage
        datasets={[
          {
            created_at: "2026-12-04T00:00:00Z",
            data_type: "tabular",
            description: "",
            id: "dataset-1",
            last_ingested_at: null,
            name: "订单资料",
            record_count: 0,
            slug: "orders",
            target_table: "orders",
          },
        ]}
        sources={[
          {
            config: { path: "/data/orders" },
            created_at: "2026-12-04T00:00:00Z",
            id: "source-1",
            last_checked_at: null,
            name: "订单目录",
            source_type: "local_dir",
            status: "ready",
          },
        ]}
      />,
    );

    expect(await screen.findByText("orders")).toBeInTheDocument();
    expect(await screen.findByText("订单资料")).toBeInTheDocument();
    expect(await screen.findByText("结构化表格入库")).toBeInTheDocument();
    expect(await screen.findByText("兼容")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /生成扫描计划/ }));
    await waitFor(() => expect(planSourceIngestionMock).toHaveBeenCalledWith("source-1"));
  });
});
