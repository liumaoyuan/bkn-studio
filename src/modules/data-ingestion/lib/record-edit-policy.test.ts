/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  documentGroupRecordKeys,
  editableRecordPayload,
  forbiddenRecordFields,
  hasPartialDocumentSelection,
  isDocumentGroupMode,
  resolveRecordEditMode,
  resolveRecordsEditMode,
  supportsSingleRecordFileReplacement,
} from "@/modules/data-ingestion/lib/record-edit-policy";

describe("record edit policy", () => {
  it("keeps table business fields editable and protects system fields", () => {
    const mode = resolveRecordEditMode("tabular_standard", {
      data_type: "row",
      payload: {
        id: "1",
        name: "alpha",
        __sheet_name: "Orders",
        __sheet_index: 0,
      },
    });

    expect(mode).toBe("table");
    expect(
      editableRecordPayload(mode, {
        id: "1",
        name: "alpha",
        __sheet_name: "Orders",
        __sheet_index: 0,
      }),
    ).toEqual({ id: "1", name: "alpha" });
    expect(
      forbiddenRecordFields(mode, {
        name: "alpha",
        __sheet_name: "Orders",
      }),
    ).toEqual(["__sheet_name"]);
    expect(supportsSingleRecordFileReplacement(mode)).toBe(false);
  });

  it("limits document records to recognized content", () => {
    const mode = resolveRecordEditMode("document_standard", {
      data_type: "document",
      payload: {
        content: "Original text",
        recognized_text: "Original text",
        documentId: "doc-1",
        fileSha256: "sha",
        chunkIndex: 0,
      },
    });

    expect(mode).toBe("document");
    expect(
      editableRecordPayload(mode, {
        content: "Original text",
        documentId: "doc-1",
      }),
    ).toEqual({ content: "Original text" });
    expect(forbiddenRecordFields(mode, { documentId: "doc-1" })).toEqual(["documentId"]);
    expect(supportsSingleRecordFileReplacement(mode)).toBe(true);
  });

  it("uses the table template instead of the first record for batch edit mode", () => {
    const mixed = [
      {
        data_type: "image",
        payload: { mediaId: "media-1" },
      },
      {
        data_type: "row",
        payload: { id: "1" },
      },
    ];
    expect(resolveRecordsEditMode("tabular_standard", mixed)).toBe("table");
    expect(resolveRecordsEditMode("", mixed)).toBe("table");
    expect(
      resolveRecordsEditMode("", [
        { data_type: "document", payload: { documentId: "doc", chunkIndex: 0 } },
        { data_type: "document", payload: { documentId: "doc", chunkIndex: 1 } },
      ]),
    ).toBe("document");
  });

  it("limits OCR records to recognized text", () => {
    const mode = resolveRecordEditMode("ocr_standard", {
      data_type: "ocr_page",
      payload: {
        recognized_text: "Hello OCR",
        text: "Hello OCR",
        page_number: 1,
        documentId: "doc-1",
      },
    });

    expect(mode).toBe("ocr");
    expect(
      editableRecordPayload(mode, {
        recognized_text: "Hello OCR",
        page_number: 1,
      }),
    ).toEqual({ recognized_text: "Hello OCR" });
    expect(forbiddenRecordFields(mode, { page_number: 1 })).toEqual(["page_number"]);
    expect(supportsSingleRecordFileReplacement(mode)).toBe(true);
  });

  it("does not allow direct field editing for media records", () => {
    const mode = resolveRecordEditMode("media_standard", {
      data_type: "image",
      payload: {
        filename: "photo.png",
        mediaId: "media-1",
        sha256: "sha",
      },
    });

    expect(mode).toBe("media");
    expect(forbiddenRecordFields(mode, { filename: "photo.png" })).toEqual(["filename"]);
    expect(supportsSingleRecordFileReplacement(mode)).toBe(true);
  });

  it("groups document chunks and blocks partial document deletion", () => {
    const chunks = [
      {
        id: "chunk-1",
        stable_record_id: "stable-1",
        data_type: "document",
        payload: { documentId: "doc-1", chunkIndex: 0, content: "first" },
      },
      {
        id: "chunk-2",
        stable_record_id: "stable-2",
        data_type: "document",
        payload: { documentId: "doc-1", chunkIndex: 1, content: "second" },
      },
      {
        id: "chunk-3",
        stable_record_id: "stable-3",
        data_type: "document",
        payload: { documentId: "doc-2", chunkIndex: 0, content: "other" },
      },
    ];

    expect(isDocumentGroupMode("document")).toBe(true);
    expect(documentGroupRecordKeys("document", chunks, chunks[0])).toEqual(["chunk-1", "chunk-2"]);
    expect(hasPartialDocumentSelection("document", chunks, [chunks[0]])).toBe(true);
    expect(hasPartialDocumentSelection("document", chunks, chunks.slice(0, 2))).toBe(false);
    expect(hasPartialDocumentSelection("document", chunks, chunks)).toBe(false);
    expect(hasPartialDocumentSelection("document", chunks, [chunks[0], chunks[2]])).toBe(true);
  });

  it("allows deleting a one-record document or OCR document", () => {
    const shortDocument = [
      {
        id: "doc-record",
        stable_record_id: "stable-doc",
        data_type: "document",
        payload: { documentId: "short-doc", chunkIndex: 0, content: "short" },
      },
    ];
    const shortOcr = [
      {
        id: "ocr-page",
        stable_record_id: "stable-ocr",
        data_type: "ocr_page",
        payload: { documentId: "short-scan", page_number: 1, recognized_text: "text" },
      },
    ];

    expect(documentGroupRecordKeys("document", shortDocument, shortDocument[0])).toEqual([
      "doc-record",
    ]);
    expect(hasPartialDocumentSelection("document", shortDocument, shortDocument)).toBe(false);
    expect(documentGroupRecordKeys("ocr", shortOcr, shortOcr[0])).toEqual(["ocr-page"]);
    expect(hasPartialDocumentSelection("ocr", shortOcr, shortOcr)).toBe(false);
  });

  it("groups OCR pages and leaves table or media deletion independent", () => {
    const pages = [
      {
        id: "page-1",
        stable_record_id: "stable-page-1",
        data_type: "ocr_page",
        payload: { documentId: "scan-1", page_number: 1 },
      },
      {
        id: "page-2",
        stable_record_id: "stable-page-2",
        data_type: "ocr_page",
        payload: { documentId: "scan-1", page_number: 2 },
      },
    ];
    const tableRows = [
      {
        id: "row-1",
        stable_record_id: "stable-row-1",
        data_type: "row",
        payload: { id: "1" },
      },
      {
        id: "row-2",
        stable_record_id: "stable-row-2",
        data_type: "row",
        payload: { id: "2" },
      },
    ];

    expect(documentGroupRecordKeys("ocr", pages, pages[1])).toEqual(["page-1", "page-2"]);
    expect(hasPartialDocumentSelection("ocr", pages, [pages[1]])).toBe(true);
    expect(hasPartialDocumentSelection("table", tableRows, [tableRows[0]])).toBe(false);
    expect(documentGroupRecordKeys("table", tableRows, tableRows[0])).toEqual(["row-1"]);
  });
});
