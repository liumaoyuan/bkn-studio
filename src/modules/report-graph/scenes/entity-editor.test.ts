/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  buildEntityAttributesFromEditorRows,
  splitEntityAttributesForEditor,
} from "@/modules/report-graph/scenes/entity-editor";

describe("entity editor attributes", () => {
  it("turns editable values into rows while preserving technical attributes", () => {
    const result = splitEntityAttributesForEditor(
      {
        source: "deterministic_adapter",
        deterministic: true,
        deterministic_source: "structured_or_annotation",
        source_file: "shooting.csv",
        event_fingerprint: "fingerprint-1",
        field_evidence: { notice_number: { raw_value: "A-1" } },
        _manual: true,
        extracted_attributes: { speed: [{ value: "18节" }] },
        note: "东海方向",
        count: 3,
        active: true,
        coordinates: ["24N", "120E"],
      },
      "zh-CN",
    );

    expect(result.attributes).toEqual([
      { name: "note", type: "text", value: "东海方向" },
      { name: "count", type: "number", value: 3 },
      { name: "active", type: "boolean", value: true },
      { name: "coordinates", type: "json", value: '[\n  "24N",\n  "120E"\n]' },
    ]);
    expect(result.preserved).toEqual({
      source: "deterministic_adapter",
      deterministic: true,
      deterministic_source: "structured_or_annotation",
      source_file: "shooting.csv",
      event_fingerprint: "fingerprint-1",
      field_evidence: { notice_number: { raw_value: "A-1" } },
      _manual: true,
      extracted_attributes: { speed: [{ value: "18节" }] },
    });
  });

  it("restores typed values and keeps technical attributes when saving", () => {
    expect(
      buildEntityAttributesFromEditorRows(
        { _manual: true, extracted_attributes: { original: "kept" } },
        [
          { name: " ship_type ", type: "text", value: "驱逐舰" },
          { name: "count", type: "number", value: 18 },
          { name: "active", type: "boolean", value: false },
          { name: "coordinates", type: "json", value: '["24N", "120E"]' },
        ],
      ),
    ).toEqual({
      _manual: true,
      extracted_attributes: { original: "kept" },
      ship_type: "驱逐舰",
      count: 18,
      active: false,
      coordinates: ["24N", "120E"],
    });
  });

  it("rejects duplicate, reserved and malformed attribute rows", () => {
    expect(() =>
      buildEntityAttributesFromEditorRows({}, [
        { name: "note", type: "text", value: "a" },
        { name: " note ", type: "text", value: "b" },
      ]),
    ).toThrow(/Duplicate attribute name/);
    expect(() =>
      buildEntityAttributesFromEditorRows({}, [{ name: "_manual", type: "boolean", value: true }]),
    ).toThrow(/Reserved attribute name/);
    expect(() =>
      buildEntityAttributesFromEditorRows({}, [
        { name: "coordinates", type: "json", value: '["missing-bracket"' },
      ]),
    ).toThrow();
  });
});
