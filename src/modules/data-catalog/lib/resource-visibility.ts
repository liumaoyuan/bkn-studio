/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type { CatalogResource } from "@/modules/data-catalog/types/data-catalog";

export function isResourceVisibleByDefault(
  resource: Pick<CatalogResource, "enabled" | "lastDiscoverStatus" | "status">,
): boolean {
  return (
    resource.enabled !== false &&
    resource.status !== "stale" &&
    resource.lastDiscoverStatus !== "missing"
  );
}

export function isInternalResourceName(
  resource: Pick<CatalogResource, "name" | "sourceIdentifier">,
  internalTableNames: ReadonlySet<string>,
): boolean {
  const exactNames = [resource.name, resource.sourceIdentifier]
    .filter((value): value is string => Boolean(value))
    .flatMap((value) => [value, value.split(".").at(-1) ?? value]);
  return exactNames.some((value) => internalTableNames.has(value));
}
