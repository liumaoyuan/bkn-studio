/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listTablesMock = vi.hoisted(() => vi.fn());

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/modules/data-catalog/services/ingestion-catalog.service", () => ({
  listIngestionDatasetTableSummaries: listTablesMock,
}));

import { IngestionDatasetTablesPanel } from "./IngestionDatasetTablesPanel";

describe("IngestionDatasetTablesPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    listTablesMock.mockResolvedValue([
      {
        displayName: "order",
        fieldCount: 6,
        id: "table-order",
        isDefault: true,
        recordCount: 30,
        resourceId: "data-ingestion:table:space:dataset:table-order",
      },
      {
        displayName: "warehouse",
        fieldCount: 4,
        id: "table-warehouse",
        isDefault: false,
        recordCount: 3,
        resourceId: "data-ingestion:table:space:dataset:table-warehouse",
      },
    ]);
  });

  it("lists child tables and opens the requested workflow for a table", async () => {
    const onOpenTable = vi.fn();
    render(
      <IngestionDatasetTablesPanel
        onOpenTable={onOpenTable}
        resourceId="data-ingestion:dataset:space:dataset"
      />,
    );

    expect(await screen.findByText("order")).toBeTruthy();
    expect(screen.getByText("warehouse")).toBeTruthy();
    expect(screen.getByText("dataCatalog.resourceWorkspace.multiTableTitle")).toBeTruthy();

    const orderRow = screen.getByText("order").closest("tr");
    expect(orderRow).not.toBeNull();
    fireEvent.click(
      within(orderRow as HTMLTableRowElement).getByRole("button", {
        name: "dataCatalog.actions.preview",
      }),
    );
    expect(onOpenTable).toHaveBeenCalledWith(
      "data-ingestion:table:space:dataset:table-order",
      "preview",
    );
  });

  it("shows the load error and allows retrying", async () => {
    listTablesMock.mockRejectedValueOnce(new Error("load failed")).mockResolvedValueOnce([
      {
        displayName: "order",
        fieldCount: 6,
        id: "table-order",
        isDefault: true,
        recordCount: 30,
        resourceId: "data-ingestion:table:space:dataset:table-order",
      },
    ]);
    render(
      <IngestionDatasetTablesPanel
        onOpenTable={vi.fn()}
        resourceId="data-ingestion:dataset:space:dataset"
      />,
    );

    const retry = await screen.findByRole("button", { name: "common.retry" });
    expect(screen.getByText("dataCatalog.resourceWorkspace.multiTableTitle")).toBeTruthy();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByText("order")).toBeTruthy());
    expect(listTablesMock).toHaveBeenCalledTimes(2);
  });
});
