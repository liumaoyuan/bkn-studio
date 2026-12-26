/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "zh-CN" },
    t: (key: string, values?: Record<string, unknown>) => {
      const labels: Record<string, string> = {
        "reportGraph.sourceClaims.title": "Source claims",
        "reportGraph.sourceClaims.description": "Claims",
        "reportGraph.sourceClaims.currentFact": "Current fact",
        "reportGraph.sourceClaims.source": "Source",
        "reportGraph.sourceClaims.confidence": "Confidence",
        "reportGraph.sourceClaims.status": "Status",
        "reportGraph.sourceClaims.adoption": "Adoption",
        "reportGraph.sourceClaims.adopted": "Adopted",
        "reportGraph.sourceClaims.notAdopted": "Not adopted",
        "reportGraph.sourceClaims.support": "Support",
        "reportGraph.assertions.supportConflict": "Support {{support}} / conflict {{contradict}}",
      };
      return Object.entries(values ?? {}).reduce(
        (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
        labels[key] ?? key,
      );
    },
  }),
}));

import { SourceClaimsPanel } from "@/modules/report-graph/components/SourceClaimsPanel";
import type { AssertionView } from "@/modules/report-graph/types/report-graph";

function assertion(id: string): AssertionView {
  return {
    id,
    graph_id: "graph-1",
    subject_entity_id: "entity-a",
    subject_name: "军舰A",
    predicate_id: "predicate-1",
    predicate: "停靠",
    object_entity_id: "entity-b",
    object_name: "港口X",
    event_id: null,
    event_title: "",
    valid_from: "2026-11-01T00:00:00.000Z",
    valid_to: null,
    occurred_at: null,
    observed_at: null,
    reported_at: null,
    processed_at: null,
    lower_bound: null,
    upper_bound: null,
    time_granularity: "day",
    time_raw_text: "",
    timezone: "Asia/Shanghai",
    modality: "actual",
    source_stance: "own_assessment",
    reported_source: "来源报文",
    certainty: 1,
    confidence: 0.9,
    credibility: 0.8,
    status: "published",
    evidence_count: 1,
    support_count: 1,
    contradict_count: 0,
    version: 1,
    graph_sync_status: "synced",
    roles: [],
    evidence: [],
  };
}

describe("SourceClaimsPanel", () => {
  it("keeps source claims server-paginated beyond fifty records", () => {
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
    const onPageChange = vi.fn();
    render(
      <SourceClaimsPanel
        claims={[assertion("claim-1")]}
        current={assertion("current")}
        page={1}
        total={75}
        onPageChange={onPageChange}
      />,
    );

    fireEvent.click(screen.getByTitle("2"));
    expect(onPageChange).toHaveBeenCalledWith(2, 50);
  });
});
