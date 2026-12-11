/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  editableRowEditorColumns,
  normalizeRowEditorFieldNames,
  rowEditorRowsForSheet,
  rowEditorRowsWithData,
  rowEditorScrollWidth,
  rowEditorSheetNames,
  rowEditorSourceSheet,
  rowEditorSourceIndex,
} from "./data-import-row-editor";

describe("data-import row editor", () => {
  it("keeps valid single-character column names intact", () => {
    expect(normalizeRowEditorFieldNames(["舰", "名", "港", "位"])).toEqual([
      "舰",
      "名",
      "港",
      "位",
    ]);
  });

  it("rebuilds a header that the workbook parser split into character keys", () => {
    expect(normalizeRowEditorFieldNames(["舰", "艇", ",", "港", "口"])).toEqual(["舰艇", "港口"]);
  });

  it("keeps internal metadata out of editable columns", () => {
    expect(
      editableRowEditorColumns([
        { __row_index: 0, __stable_record_id: "stable-1", 主体: "舰艇" },
        { __row_index: 1, __stable_record_id: "stable-2", 客体: "军港" },
      ]),
    ).toEqual(["主体", "客体"]);
  });

  it("expands horizontal scrolling for wide datasets", () => {
    const columns = Array.from({ length: 45 }, (_, index) => `字段${index + 1}`);

    expect(rowEditorScrollWidth(["主体", "关系", "客体"])).toBe(900);
    expect(rowEditorScrollWidth(columns)).toBe(7200);
  });

  it("limits a mixed dataset to the columns used by the current mapping", () => {
    const rows = [
      { 军官ID: "OFF_1", 姓名: "甲", 组织ID: "" },
      { 军官ID: "", 姓名: "", 组织ID: "ORG_1" },
    ];

    expect(editableRowEditorColumns(rows, ["军官ID", "姓名"])).toEqual(["军官ID", "姓名"]);
  });

  it("hides rows with no value in the mapped columns", () => {
    const rows = [
      { __row_index: 0, 军官ID: "", 姓名: "" },
      { __row_index: 7, 军官ID: "OFF_7", 姓名: "乙" },
    ];

    expect(rowEditorRowsWithData(rows, ["军官ID", "姓名"])).toEqual([rows[1]]);
    expect(rowEditorSourceIndex(rows[1], 1)).toBe(7);
    expect(rowEditorSourceSheet({ __sheet_name: " 军官履历 " })).toBe("军官履历");
  });

  it("filters mixed rows by their source sheet", () => {
    const rows = [
      { __sheet_name: "军官履历", 军官ID: "OFF_1" },
      { __sheet_name: "组织架构", 组织ID: "ORG_1" },
      { __sheet_name: "军官履历", 军官ID: "OFF_2" },
    ];

    expect(rowEditorSheetNames(rows)).toEqual(["军官履历", "组织架构"]);
    expect(rowEditorRowsForSheet(rows, "军官履历")).toEqual([rows[0], rows[2]]);
  });
});
