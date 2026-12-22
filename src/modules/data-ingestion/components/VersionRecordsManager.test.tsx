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
  previewTableRecordFileReplacementForSpace: vi.fn(),
  previewDatasetTableFileReplacementForSpace: vi.fn(),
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
    previewTableRecordFileReplacementForSpace: mocks.previewTableRecordFileReplacementForSpace,
    previewDatasetTableFileReplacementForSpace: mocks.previewDatasetTableFileReplacementForSpace,
  },
}));

import { VersionRecordsManager } from "./VersionRecordsManager";

const record = {
  id: "record-1",
  dataset_id: "dataset-1",
  table_id: "table-1",
  run_id: "run-1",
  data_type: "row",
  payload: {
    id: "1",
    name: "alpha",
    __sheet_name: "Orders",
    __sheet_index: 0,
  },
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
    mocks.replaceTableRecordFileForSpace.mockResolvedValue({});
    mocks.replaceDatasetTableFileForSpace.mockResolvedValue({});
    mocks.previewTableRecordFileReplacementForSpace.mockResolvedValue({
      ok: true,
      file_type: "image",
      filename: "replacement.png",
      warnings: [],
      total_records: 1,
      passed_records: 1,
      changed_fields: 0,
      duplicate_rows: 0,
      rejected_count: 0,
      rejected_preview: [],
      field_diff: { added: [], removed: [], type_changed: [], changed: false },
    });
    mocks.previewDatasetTableFileReplacementForSpace.mockResolvedValue({
      ok: true,
      file_type: "csv",
      filename: "replacement.csv",
      warnings: [],
      total_records: 2,
      passed_records: 2,
      changed_fields: 1,
      duplicate_rows: 0,
      rejected_count: 0,
      rejected_preview: [],
      field_diff: { added: [], removed: [], type_changed: [], changed: false },
    });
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
        templateCode="tabular_standard"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.edit$/,
      }),
    );
    const editor = screen.getByDisplayValue("alpha");
    expect(screen.queryByDisplayValue(/__sheet_name/)).toBeNull();
    expect(screen.queryByDisplayValue(/__sheet_index/)).toBeNull();
    fireEvent.change(editor, { target: { value: "updated" } });
    fireEvent.change(
      screen.getByPlaceholderText("dataIngestion.versions.recordsManager.editReason"),
      { target: { value: "修正名称" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "dataIngestion.actions.save" }));

    await waitFor(() =>
      expect(mocks.updateTableRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "dataset-1",
        "table-1",
        expect.objectContaining({
          expected_current_run_id: "run-1",
          reason: "修正名称",
          replace_editable_payload: true,
          updates: [
            expect.objectContaining({
              record_id: "record-1",
              payload: expect.objectContaining({ id: "1", name: "updated" }),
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
        templateCode="tabular_standard"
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
      screen.getByText("dataIngestion.versions.recordsManager.deletePermanentOption"),
    );
    fireEvent.change(
      screen.getByPlaceholderText("dataIngestion.versions.recordsManager.deleteReason"),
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

  it("deletes every chunk when deleting a long document", async () => {
    const documentRecords = [
      {
        ...record,
        id: "doc-chunk-1",
        stable_record_id: "stable-doc-1",
        data_type: "document",
        payload: {
          content: "First chunk",
          recognized_text: "First chunk",
          documentId: "doc-1",
          chunkIndex: 0,
        },
      },
      {
        ...record,
        id: "doc-chunk-2",
        stable_record_id: "stable-doc-2",
        data_type: "document",
        payload: {
          content: "Second chunk",
          recognized_text: "Second chunk",
          documentId: "doc-1",
          chunkIndex: 1,
        },
      },
    ];
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        loading={false}
        onChanged={vi.fn()}
        records={documentRecords}
        spaceId="default"
        tableId="table-1"
        templateCode="document_standard"
      />,
    );

    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[1]);
    expect(
      screen.getByRole("button", {
        name: /recordsManager\.deleteSelected$/,
      }),
    ).toBeDisabled();
    expect(
      screen.getByText("dataIngestion.versions.recordsManager.deletePartialDocumentHint"),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getAllByRole("button", {
        name: /recordsManager\.deleteWholeDocument$/,
      })[0],
    );
    fireEvent.change(
      screen.getByPlaceholderText("dataIngestion.versions.recordsManager.deleteReason"),
      { target: { value: "删除整篇长文档" } },
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "dataIngestion.actions.delete",
      }),
    );

    await waitFor(() =>
      expect(mocks.deleteTableRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "dataset-1",
        "table-1",
        expect.objectContaining({
          record_ids: ["doc-chunk-1", "doc-chunk-2"],
          reason: "删除整篇长文档",
        }),
      ),
    );
  });

  it("deletes every page when deleting a multi-page OCR document", async () => {
    const ocrRecords = [
      {
        ...record,
        id: "ocr-page-1",
        stable_record_id: "stable-ocr-1",
        data_type: "ocr_page",
        payload: {
          recognized_text: "Page one",
          documentId: "scan-1",
          page_number: 1,
          ocr_engine: "rapidocr",
        },
      },
      {
        ...record,
        id: "ocr-page-2",
        stable_record_id: "stable-ocr-2",
        data_type: "ocr_page",
        payload: {
          recognized_text: "Page two",
          documentId: "scan-1",
          page_number: 2,
          ocr_engine: "rapidocr",
        },
      },
    ];
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        loading={false}
        onChanged={vi.fn()}
        records={ocrRecords}
        spaceId="default"
        tableId="table-1"
        templateCode="ocr_standard"
      />,
    );

    fireEvent.click(
      screen.getAllByRole("button", {
        name: /recordsManager\.deleteWholeOcrDocument$/,
      })[1],
    );
    fireEvent.change(
      screen.getByPlaceholderText("dataIngestion.versions.recordsManager.deleteReason"),
      { target: { value: "删除整份 OCR" } },
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "dataIngestion.actions.delete",
      }),
    );

    await waitFor(() =>
      expect(mocks.deleteTableRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "dataset-1",
        "table-1",
        expect.objectContaining({
          record_ids: ["ocr-page-1", "ocr-page-2"],
          reason: "删除整份 OCR",
        }),
      ),
    );
  });

  it("does not expose field editing for media records and uses re-upload", () => {
    const mediaRecord = {
      ...record,
      data_type: "image",
      payload: {
        filename: "photo.png",
        mediaId: "media-1",
        sha256: "abc123",
      },
    };
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        loading={false}
        onChanged={vi.fn()}
        records={[mediaRecord]}
        spaceId="default"
        tableId="table-1"
        templateCode="media_standard"
      />,
    );

    expect(
      screen.getByRole("button", {
        name: /recordsManager\.editSelected$/,
      }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", {
        name: /recordsManager\.edit$/,
      }),
    ).toBeNull();
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[checkboxes.length - 1]);
    expect(
      screen.getByRole("button", {
        name: /recordsManager\.reuploadMediaSelected$/,
      }),
    ).toBeEnabled();
    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.reuploadMedia$/,
      }),
    );
    expect(
      screen.getByText("dataIngestion.versions.recordsManager.replaceMediaTitle"),
    ).toBeInTheDocument();
  });

  it("only sends recognized content when editing document records", async () => {
    const documentRecord = {
      ...record,
      data_type: "document",
      payload: {
        content: "Original recognized text",
        recognized_text: "Original recognized text",
        documentId: "doc-1",
        fileSha256: "abc123",
        chunkIndex: 0,
      },
    };
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        loading={false}
        onChanged={vi.fn()}
        records={[documentRecord]}
        spaceId="default"
        tableId="table-1"
        templateCode="document_standard"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.edit$/,
      }),
    );
    const editor = screen.getByDisplayValue("Original recognized text");
    expect(screen.queryByDisplayValue(/documentId/)).toBeNull();
    expect(screen.queryByDisplayValue(/fileSha256/)).toBeNull();
    fireEvent.change(editor, { target: { value: "Corrected recognized text" } });
    fireEvent.change(
      screen.getByPlaceholderText("dataIngestion.versions.recordsManager.editReason"),
      { target: { value: "修正文档识别文字" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "dataIngestion.actions.save" }));

    await waitFor(() =>
      expect(mocks.updateTableRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "dataset-1",
        "table-1",
        expect.objectContaining({
          expected_current_run_id: "run-1",
          reason: "修正文档识别文字",
          replace_editable_payload: false,
          updates: [
            expect.objectContaining({
              record_id: "record-1",
              payload: { content: "Corrected recognized text" },
            }),
          ],
        }),
      ),
    );
  });

  it("only sends recognized text when editing OCR records", async () => {
    const ocrRecord = {
      ...record,
      data_type: "ocr_page",
      payload: {
        recognized_text: "Original OCR text",
        text: "Original OCR text",
        documentId: "scan-1",
        page_number: 1,
        ocr_confidence: 0.91,
        ocr_engine: "rapidocr",
      },
    };
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        loading={false}
        onChanged={vi.fn()}
        records={[ocrRecord]}
        spaceId="default"
        tableId="table-1"
        templateCode="ocr_standard"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.edit$/,
      }),
    );
    const editor = screen.getByDisplayValue("Original OCR text");
    expect(screen.queryByDisplayValue(/page_number/)).toBeNull();
    expect(screen.queryByDisplayValue(/ocr_confidence/)).toBeNull();
    fireEvent.change(editor, { target: { value: "Corrected OCR text" } });
    fireEvent.change(
      screen.getByPlaceholderText("dataIngestion.versions.recordsManager.editReason"),
      { target: { value: "修正 OCR 识别文字" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "dataIngestion.actions.save" }));

    await waitFor(() =>
      expect(mocks.updateTableRecordsForSpace).toHaveBeenCalledWith(
        "default",
        "dataset-1",
        "table-1",
        expect.objectContaining({
          expected_current_run_id: "run-1",
          reason: "修正 OCR 识别文字",
          replace_editable_payload: false,
          updates: [
            expect.objectContaining({
              record_id: "record-1",
              payload: { recognized_text: "Corrected OCR text" },
            }),
          ],
        }),
      ),
    );
  });

  it("rejects an invalid datetime value before submitting", async () => {
    const typedRecord = {
      ...record,
      payload: {
        id: "1",
        created_at: "2026-12-18T10:30:00",
      },
    };
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        fieldSchema={[
          {
            name: "id",
            data_type: "string",
            nullable: false,
            primary_key: true,
          },
          {
            name: "created_at",
            data_type: "datetime",
            nullable: false,
            primary_key: false,
          },
        ]}
        loading={false}
        onChanged={vi.fn()}
        records={[typedRecord]}
        spaceId="default"
        tableId="table-1"
        templateCode="tabular_standard"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.edit$/,
      }),
    );
    fireEvent.change(screen.getByDisplayValue("2026-12-18T10:30:00"), {
      target: { value: "张三" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("dataIngestion.versions.recordsManager.editReason"),
      { target: { value: "错误日期" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "dataIngestion.actions.save" }));

    await waitFor(() =>
      expect(mocks.message.error).toHaveBeenCalledWith(expect.stringContaining("日期时间格式")),
    );
    expect(mocks.updateTableRecordsForSpace).not.toHaveBeenCalled();
  });

  it("previews cleaning results before whole-table replacement", async () => {
    render(
      <VersionRecordsManager
        currentRunId="run-1"
        datasetId="dataset-1"
        error=""
        fieldSchema={[
          {
            name: "id",
            data_type: "string",
            nullable: false,
            primary_key: true,
          },
          { name: "name", data_type: "string", nullable: true },
        ]}
        loading={false}
        onChanged={vi.fn()}
        records={[record]}
        spaceId="default"
        tableId="table-1"
        templateCode="tabular_standard"
        upsertKeys={["id"]}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.replaceWholeTable$/,
      }),
    );
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["id,name\n1,new"], "replacement.csv", { type: "text/csv" })] },
    });
    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.preview\.run$/,
      }),
    );
    await waitFor(() =>
      expect(mocks.previewDatasetTableFileReplacementForSpace).toHaveBeenCalled(),
    );
    expect(
      await screen.findByText("dataIngestion.versions.recordsManager.preview.total"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("dataIngestion.versions.recordsManager.preview.confirmHint"));
    fireEvent.change(
      screen.getByPlaceholderText("dataIngestion.versions.recordsManager.replaceTableReason"),
      { target: { value: "清洗后覆盖" } },
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: /recordsManager\.preview\.confirmReplace$/,
      }),
    );
    await waitFor(() =>
      expect(mocks.replaceDatasetTableFileForSpace).toHaveBeenCalledWith(
        "default",
        "dataset-1",
        "table-1",
        expect.objectContaining({
          reason: "清洗后覆盖",
          confirm: true,
        }),
      ),
    );
  });
});
