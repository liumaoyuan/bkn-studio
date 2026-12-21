/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { extractRequestErrorDetails } from "@/framework/request/error-message";

export function editorError(cause: unknown) {
  const { description, details } = extractRequestErrorDetails(cause);
  return details && details !== description ? description + " · " + details : description;
}
