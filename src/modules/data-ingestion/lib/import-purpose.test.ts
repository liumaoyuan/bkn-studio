/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { importPurposeFromSearchParams } from "@/modules/data-ingestion/lib/import-purpose";

describe("importPurposeFromSearchParams", () => {
  it("enables report extraction only when explicitly requested", () => {
    expect(importPurposeFromSearchParams(new URLSearchParams("purpose=report_extraction"))).toBe(
      "report_extraction",
    );
  });

  it("falls back to normal ingestion when the purpose parameter is absent or unknown", () => {
    expect(importPurposeFromSearchParams(new URLSearchParams())).toBe("ingestion");
    expect(importPurposeFromSearchParams(new URLSearchParams("purpose=unknown"))).toBe("ingestion");
  });
});
