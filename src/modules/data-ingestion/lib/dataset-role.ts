/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { DataIngestionDataset } from "@/modules/data-ingestion/types/data-ingestion";

export function isTemplateDataset(
  dataset: Pick<DataIngestionDataset, "source_metadata"> | null | undefined,
): boolean {
  return dataset?.source_metadata?.dataset_role === "template";
}
