/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export type ImportPurpose = "ingestion" | "report_extraction";

export function importPurposeFromValue(purpose: string | null): ImportPurpose {
  return purpose === "report_extraction" ? "report_extraction" : "ingestion";
}

export function importPurposeFromSearchParams(
  searchParams: Pick<URLSearchParams, "get">,
): ImportPurpose {
  return importPurposeFromValue(searchParams.get("purpose"));
}
