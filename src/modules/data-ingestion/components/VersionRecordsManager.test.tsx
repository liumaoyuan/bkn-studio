/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateTableRecordsForSpace: vi.fn(),
  deleteTableRecordsForSpace: vi.fn(),
  replaceTableRecordFileForSpace: vi.fn(),
  replaceDatasetTableFileForSpace: vi.fn(),
  message: {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: mocks.message }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    updateTableRecordsForSpace: mocks.updateTableRecordsForSpace,
    deleteTableRecordsForSpace: mocks.deleteTableRecordsForSpace,
    replaceTableRecordFileForSpace: mocks.replaceTableRecordFileForSpace,
    replaceDatasetTableFileForSpace: mocks.replaceDatasetTableFileForSpace,
  },
}));

import { VersionRecordsManager } from "./VersionRecordsManager";

const record = {
  id: "record-1",
  dataset_id: "dataset-1",
  table_id: "table-1",
  run_id: "run-1",
  data_type: "row",
  payload: { id: "1", name: "alpha" },
  asset_path: "",
  source_id: null,
  source_object: "orders.csv",
  stable_record_id: "stable-1",
  created_at: "2026-12-21T00:00:00Z",
};

describe("VersionRecordsManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateTableRecordsForSpace.mockResolvedValue({});
    mocks.deleteTableRecordsForSpace.mockResolvedValue({});
  });

  it("updates selected records with a reason and expected version", async () => {
    const onChanged = vi.fn();
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        loading={false}
        onChanged={onChanged}
        records={[record]}
        spaceId="default"
        tableId="table-1"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.edit$/,
      }),
    );
    const editor = screen.getByDisplayValue(/"name": "alpha"/);
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify([
          {
            record_id: "record-1",
            stable_record_id: "stable-1",
            payload: { id: "1", name: "updated" },
          },
        ]),
      },
    });
    fireEvent.change(
      screen.getByPlaceholderText(
        "dataIngestion.versions.recordsManager.editReason",
      ),
      { target: { value: "修正名称" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "dataIngestion.actions.save" }),
    );

    await waitFor(() =>
      expect(mocks.updateTableRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "dataset-1",
        "table-1",
        expect.objectContaining({
          expected_current_run_id: "run-1",
          reason: "修正名称",
          updates: [
            expect.objectContaining({
              record_id: "record-1",
              payload: { id: "1", name: "updated" },
            }),
          ],
        }),
      ),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("supports permanent delete for selected records", async () => {
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        loading={false}
        onChanged={vi.fn()}
        records={[record]}
        spaceId="default"
        tableId="table-1"
      />,
    );

    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[checkboxes.length - 1]);
    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.deleteSelected$/,
      }),
    );
    fireEvent.click(
      screen.getByText(
        "dataIngestion.versions.recordsManager.deletePermanentOption",
      ),
    );
    fireEvent.change(
      screen.getByPlaceholderText(
        "dataIngestion.versions.recordsManager.deleteReason",
      ),
      { target: { value: "彻底清理" } },
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "dataIngestion.catalog.permanentDelete",
      }),
    );

    await waitFor(() =>
      expect(mocks.deleteTableRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "dataset-1",
        "table-1",
        {
          record_ids: ["record-1"],
          expected_current_run_id: "run-1",
          reason: "彻底清理",
          confirm: true,
          permanent: true,
        },
      ),
    );
  });
});
