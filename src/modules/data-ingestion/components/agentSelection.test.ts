/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it } from "vitest";

import {
  persistSelectedSessionId,
  readSelectedSessionId,
  selectedSessionStorageKey,
} from "./agentSelection";

describe("agent session selection", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("keeps agent-only storage compatible when no scope is provided", () => {
    expect(selectedSessionStorageKey("report-agent")).toBe(
      "bkn-studio:data-ingestion-agent-session:report-agent",
    );
  });

  it("isolates the selected session by data space and graph collection", () => {
    persistSelectedSessionId("report-agent", "session-graph-1", "space-1:graph-1");
    persistSelectedSessionId("report-agent", "session-graph-2", "space-1:graph-2");

    expect(readSelectedSessionId("report-agent", "space-1:graph-1")).toBe("session-graph-1");
    expect(readSelectedSessionId("report-agent", "space-1:graph-2")).toBe("session-graph-2");
  });
});
