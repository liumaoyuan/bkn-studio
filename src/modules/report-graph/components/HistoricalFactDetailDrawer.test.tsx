/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getFactRevision: vi.fn() }));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: mocks,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      Object.entries(values ?? {}).reduce(
        (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
        key,
      ),
  }),
}));

import { HistoricalFactDetailDrawer } from "@/modules/report-graph/components/HistoricalFactDetailDrawer";

describe("HistoricalFactDetailDrawer", () => {
  it("loads the exact revision snapshot by revision id", async () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    mocks.getFactRevision.mockResolvedValue({
      id: "revision-3",
      revision_no: 3,
      change_type: "correct_time",
      status: "superseded",
      report_version_id: "version-1",
      asserted_at: "2026-11-03T00:00:00.000Z",
      superseded_at: "2026-11-04T00:00:00.000Z",
      change_reason: "time corrected",
      changed_fields: ["occurred_at"],
      evidence_ids: [],
      before_snapshot: { occurred_at: "2026-11-01T00:00:00.000Z" },
      after_snapshot: { occurred_at: "2026-11-02T00:00:00.000Z" },
    });

    render(
      <HistoricalFactDetailDrawer
        open
        revisionId="revision-3"
        targetId="assertion-1"
        targetType="assertion"
        title="军舰A 停靠 港口X"
        onClose={() => undefined}
        onEvidence={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(mocks.getFactRevision).toHaveBeenCalledWith("assertion", "assertion-1", "revision-3");
    });
    expect(await screen.findByText("revision-3")).toBeInTheDocument();
  });
});
