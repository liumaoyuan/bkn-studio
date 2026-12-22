/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  editableRecordPayload,
  forbiddenRecordFields,
  resolveRecordEditMode,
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
});
