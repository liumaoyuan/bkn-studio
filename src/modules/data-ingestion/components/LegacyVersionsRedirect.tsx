/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Navigate, useLocation } from "react-router-dom";

export function LegacyVersionsRedirect() {
  const location = useLocation();
  const source = new URLSearchParams(location.search).get("source");
  const type = source === "report_graph" ? "report_graph" : "dataset";
  return <Navigate replace to={`/version-management?type=${type}`} />;
}
