/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export const REPORT_EXTRACTION_ACCEPTED_FILE_TYPES = [
  ".txt",
  ".md",
  ".docx",
  ".pdf",
  ".csv",
  ".xlsx",
  ".xlsm",
  ".zip",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
].join(",");

export const DATA_INGESTION_AGENT_ACCEPTED_FILE_TYPES = [
  REPORT_EXTRACTION_ACCEPTED_FILE_TYPES,
  ".gif",
  ".mp4",
  ".mov",
  ".avi",
  ".mkv",
  ".webm",
].join(",");
