/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  applyEditableFieldSettings,
  buildEditableTableFields,
  buildEditableTableRows,
  normalizeEditableValue,
  replacementRejectedReason,
  validateEditableFieldNames,
  validateEditableTableRows,
} from "./table-record-editor";
import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";

const record: DataIngestionDatasetRecord = {
  id: "record-1",
  dataset_id: "dataset-1",
  table_id: "table-1",
  run_id: "run-1",
  data_type: "row",
  payload: {
    id: "1",
    name: "alpha",
    amount: 12.5,
    active: true,
    created_at: "2026-12-18T10:30:00",
    __sheet_name: "Orders",
  },
  asset_path: "",
  source_id: null,
  source_object: "orders.csv",
  stable_record_id: "stable-1",
  created_at: "2026-12-21T00:00:00Z",
};

describe("table record editor", () => {
  it("formats structured cleaning rejection errors for preview details", () => {
    expect(
      replacementRejectedReason({
        row_number: 37,
        errors: [
          {
            field: "created_at",
            message: "created_at 必须是日期时间格式",
          },
          {
            field: "order_amount",
            code: "type_conversion_failed",
          },
        ],
      }),
    ).toBe(
      "created_at: created_at 必须是日期时间格式；order_amount: type_conversion_failed",
    );
  });

  it("builds business-only fields and rows", () => {
    const fields = buildEditableTableFields(
      [
        { name: "id", data_type: "string", nullable: false, primary_key: true },
        { name: "amount", data_type: "number", nullable: false },
        { name: "active", data_type: "boolean", nullable: false },
        { name: "created_at", data_type: "datetime", nullable: false },
      ],
      [record],
    );
    const rows = buildEditableTableRows([record], fields);
    expect(fields.map((field) => field.name)).toEqual(["id", "amount", "active", "created_at"]);
    expect(rows[0].payload).toEqual({
      id: "1",
      amount: 12.5,
      active: true,
      created_at: "2026-12-18T10:30:00",
    });
    expect(rows[0].payload).not.toHaveProperty("__sheet_name");
  });

  it("rejects invalid names, duplicate names, and reserved names", () => {
    const fields = buildEditableTableFields(
      [
        { name: "Name", data_type: "string", nullable: true },
        { name: "name", data_type: "string", nullable: true },
      ],
      [record],
    );
    expect(
      validateEditableFieldNames([
        ...fields,
        {
          id: "reserved",
          originalName: "__sheet_name",
          name: "__sheet_name",
          dataType: "string",
          nullable: true,
          primaryKey: false,
          position: 3,
        },
      ]),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining("字段名重复"),
        expect.stringContaining("系统保留字段名"),
      ]),
    );
  });

  it("enforces date, number, and required constraints", () => {
    const dateField = {
      id: "date",
      originalName: "created_at",
      name: "created_at",
      dataType: "datetime",
      nullable: false,
      primaryKey: false,
      position: 1,
    };
    expect(normalizeEditableValue(dateField, "张三").error).toContain("日期时间");
    expect(
      normalizeEditableValue({ ...dateField, dataType: "integer", name: "amount" }, "abc").error,
    ).toContain("整数");
    expect(
      normalizeEditableValue(
        { ...dateField, dataType: "string", name: "title", nullable: false, primaryKey: true },
        "",
      ).error,
    ).toContain("不能为空");
  });

  it("applies explicit field renames to all editable rows", () => {
    const current = buildEditableTableFields(
      [
        { name: "id", data_type: "string", nullable: false, primary_key: true },
        { name: "name", data_type: "string", nullable: true },
      ],
      [record],
    );
    const rows = buildEditableTableRows([record], current);
    const next = current.map((field) =>
      field.name === "name" ? { ...field, name: "title" } : field,
    );
    const transformed = applyEditableFieldSettings(rows, current, next);
    expect(transformed[0].payload.title).toBe("alpha");
    expect(transformed[0].payload).not.toHaveProperty("name");

    const removed = applyEditableFieldSettings(
      rows,
      current,
      current.filter((field) => field.name !== "name"),
    );
    expect(removed[0].payload).not.toHaveProperty("name");
  });

  it("detects duplicate business primary keys", () => {
    const fields = buildEditableTableFields(
      [{ name: "id", data_type: "string", nullable: false, primary_key: true }],
      [record],
    );
    const rows = [
      buildEditableTableRows([record], fields)[0],
      {
        ...buildEditableTableRows([record], fields)[0],
        key: "record-2",
        recordId: "record-2",
        stableRecordId: "stable-2",
        payload: { id: "1" },
      },
    ];
    expect(validateEditableTableRows(rows, fields).errors).toEqual(
      expect.arrayContaining([expect.stringContaining("业务主键")]),
    );
  });
});
