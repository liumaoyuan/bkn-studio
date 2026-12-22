/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import {
  compactRecordPreview,
  fullRecordPreview,
} from "@/modules/data-ingestion/lib/record-preview";

describe("record preview formatting", () => {
  const payload = {
    size: 43573,
    sha256:
      "d564d4dac31b7cb319d6f58431a42a886d610f3f9dc791b4f67078459565c93f",
    mediaId: "media-1234567890abcdefghijklmnopqrstuvwxyz",
  };

  it("shortens long strings for the compact table preview", () => {
    expect(compactRecordPreview(payload)).toBe(
      '{"size":43573,"sha256":"d564d4dac31b7cb319…9565c93f","mediaId":"media-1234567890ab…stuvwxyz"}',
    );
  });

  it("keeps complete pretty-printed JSON for tooltip display", () => {
    expect(fullRecordPreview(payload)).toBe(JSON.stringify(payload, null, 2));
  });

  it("falls back safely when a payload cannot be serialized", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(compactRecordPreview(circular)).toBe("[object Object]");
    expect(fullRecordPreview(undefined)).toBe("{}");
  });
});
