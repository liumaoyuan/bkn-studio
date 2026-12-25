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

const listStructuredProfilesMock = vi.hoisted(() => vi.fn());
const validateStructuredProfileMock = vi.hoisted(() => vi.fn());
const inspectUploadMock = vi.hoisted(() => vi.fn());
const createStructuredProfileMock = vi.hoisted(() => vi.fn());
const messageMock = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: messageMock }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    createStructuredProfile: createStructuredProfileMock,
    getStructuredProfile: vi.fn(),
    inspectUpload: inspectUploadMock,
    listStructuredProfiles: listStructuredProfilesMock,
    validateStructuredProfile: validateStructuredProfileMock,
  },
}));

import {
  StructuredParseProfilePanel,
  type AppliedStructuredProfile,
} from "./StructuredParseProfilePanel";
import type {
  DataIngestionInspection,
  DataIngestionStructuredProfileConfig,
} from "@/modules/data-ingestion/types/data-ingestion";

function inspection(): DataIngestionInspection {
  return {
    columns: ["id", "tags.tag.@code"],
    data_start_row: null,
    file_type: "structured",
    filename: "records.xml",
    header_candidates: [],
    header_confidence: 0,
    header_mode: "auto",
    header_row: null,
    media_type: "application/xml",
    metadata: {
      column_count: 2,
      field_schema: [
        { data_type: "string", name: "id", nullable: false },
        { data_type: "array", name: "tags.tag.@code", nullable: true },
      ],
      format: "xml",
      duplicate_nodes: ["tag"],
      late_variant_fields: ["late_field"],
      record_candidates: [
        {
          confidence: 0.96,
          mode: "repeated",
          record_path: "/root/record",
        },
      ],
      record_path: "/root/record",
      schema_source: "full_scan",
      schema_version: "schema-v1:test",
    },
    parse_plan: {
      header_mode: "auto",
      record_path: "/root/record",
      structured_profile: {
        collection_paths: ["tags/tag"],
        context_fields: {},
        data_start_row: null,
        expand_paths: [],
        field_mappings: {},
        fixed_schema: [],
        format: "xml",
        header_mode: "auto",
        header_row: null,
        identifier_fields: [],
        missing_collection_strategy: "array",
        namespace_strategy: "uri_prefix",
        object_paths: [],
        primary_key: [],
        record_path: "/root/record",
        schema_evolution_strategy: "union",
        table_match_strategy: "schema",
        target_table_id: "",
        type_rules: {},
        encoding: "",
        timezone: "UTC",
        document_indices: [],
        cleaning_rules: {},
        max_records: 500000,
        max_fields: 2000,
        max_depth: 64,
        max_line_chars: 1000000,
        max_staged_bytes: 536870912,
      },
    },
    preamble_text: [],
    preview_type: "table",
    recommended_header_row: null,
    recommended_pipeline: "structured_standard",
    requires_header_confirmation: false,
    rows: [{ id: "1", "tags.tag.@code": ["A"] }],
    sheet_title: "",
    sheets: [],
    size: 100,
    warnings: [],
  };
}

describe("StructuredParseProfilePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listStructuredProfilesMock.mockResolvedValue([]);
    validateStructuredProfileMock.mockImplementation(
      (config: DataIngestionStructuredProfileConfig) =>
        Promise.resolve({
          checksum: "sp-v1:test",
          normalized_config: config,
          valid: true,
        }),
    );
    inspectUploadMock.mockResolvedValue(inspection());
  });

  it("applies an inline structured profile to the preview", async () => {
    const updatedInspection = {
      ...inspection(),
      metadata: {
        ...inspection().metadata,
        column_count: 3,
      },
    };
    inspectUploadMock.mockResolvedValue(updatedInspection);
    const onApplied = vi.fn<(value: AppliedStructuredProfile) => void>();
    render(
      <StructuredParseProfilePanel
        file={
          new File(["<root/>"], "records.xml", {
            type: "application/xml",
          })
        }
        inspection={inspection()}
        onApplied={onApplied}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /应用并重新预览/ }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1));
    expect(validateStructuredProfileMock).toHaveBeenCalled();
    expect(inspectUploadMock).toHaveBeenCalledWith(
      expect.any(File),
      undefined,
      expect.objectContaining({
        record_path: "/root/record",
        collection_paths: ["tags/tag"],
      }),
    );
    expect(onApplied.mock.calls[0][0].inspection).toBe(updatedInspection);
    expect(screen.getByRole("button", { name: /\/root\/record · 96%/ })).toBeVisible();
    expect(screen.getByText(/预览后出现字段：late_field/)).toBeVisible();
  });
});
