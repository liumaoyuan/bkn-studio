/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAssertionRevisions: vi.fn(),
  getEventRevisions: vi.fn(),
}));

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: mocks,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => {
      const labels: Record<string, string> = {
        "reportGraph.revisions.title": "Fact revisions: {{name}}",
        "reportGraph.revisions.description": "Revision history",
        "reportGraph.revisions.version": "Version {{number}}",
        "reportGraph.revisions.before": "Before",
        "reportGraph.revisions.after": "After",
        "reportGraph.temporal.changeReason": "Reason",
        "reportGraph.actions.evidence": "Evidence",
      };
      return Object.entries(values ?? {}).reduce(
        (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
        labels[key] ?? (typeof values?.defaultValue === "string" ? values.defaultValue : key),
      );
    },
  }),
}));

import { RevisionHistoryDrawer } from "@/modules/report-graph/components/RevisionHistoryDrawer";

describe("RevisionHistoryDrawer", () => {
  it("loads and renders a server-paginated revision chain", async () => {
    mocks.getAssertionRevisions.mockResolvedValue({
      target_type: "assertion",
      target_id: "assertion-1",
      total: 2,
      page: 1,
      page_size: 50,
      next_cursor: null,
      revisions: [
        {
          id: "revision-1",
          space_id: "space-1",
          graph_id: "graph-1",
          target_type: "assertion",
          target_id: "assertion-1",
          revision_no: 1,
          supersedes_revision_id: "",
          replacement_target_id: "",
          status: "published",
          change_type: "initial",
          changed_fields: [],
          valid_from: "2026-11-01T00:00:00.000Z",
          valid_to: null,
          occurred_at: null,
          event_id: null,
          asserted_at: "2026-11-01T00:00:00.000Z",
          superseded_at: "2026-11-02T00:00:00.000Z",
          changed_at: "2026-11-01T00:00:00.000Z",
          changed_by: "analyst",
          change_reason: "initial",
          evidence_ids: ["evidence-1"],
          report_version_id: "version-1",
          before_snapshot: {},
          after_snapshot: { status: "published" },
        },
        {
          id: "revision-2",
          space_id: "space-1",
          graph_id: "graph-1",
          target_type: "assertion",
          target_id: "assertion-1",
          revision_no: 2,
          supersedes_revision_id: "revision-1",
          replacement_target_id: "",
          status: "published",
          change_type: "correct_time",
          changed_fields: ["occurred_at"],
          valid_from: "2026-11-01T00:00:00.000Z",
          valid_to: null,
          occurred_at: "2026-11-02T00:00:00.000Z",
          event_id: null,
          asserted_at: "2026-11-03T00:00:00.000Z",
          superseded_at: null,
          changed_at: "2026-11-03T00:00:00.000Z",
          changed_by: "analyst",
          change_reason: "time corrected",
          evidence_ids: [],
          report_version_id: "version-1",
          before_snapshot: { occurred_at: "2026-11-01T00:00:00.000Z" },
          after_snapshot: { occurred_at: "2026-11-02T00:00:00.000Z" },
        },
      ],
    });

    render(
      <RevisionHistoryDrawer
        open
        targetId="assertion-1"
        targetType="assertion"
        title="军舰A 停靠 港口X"
        onClose={() => undefined}
        onEvidence={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Version 2")).toBeInTheDocument();
    });
    expect(screen.getByText("correct_time")).toBeInTheDocument();
    expect(await screen.findByText(/time corrected/)).toBeInTheDocument();
  });
});
