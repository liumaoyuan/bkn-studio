/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ReportGraphGraph } from "@/modules/report-graph/components/ReportGraphGraph";

describe("ReportGraphGraph", () => {
  it("renders a bounded neighborhood and reports node selection", () => {
    const onNodeSelect = vi.fn();
    render(
      <ReportGraphGraph
        edges={[
          {
            id: "assertion-1",
            source: "entity-1",
            target: "entity-2",
            label: "指挥",
            predicate_id: "predicate-1",
            assertion_id: "assertion-1",
            event_id: null,
            kind: "direct",
            occurred_at: null,
            valid_from: null,
            valid_to: null,
            modality: "actual",
            confidence: 0.95,
            status: "published",
          },
        ]}
        emptyText="empty"
        nodes={[
          {
            id: "entity-1",
            kind: "entity",
            label: "东海舰队",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
          {
            id: "entity-2",
            kind: "entity",
            label: "第3支队",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
          {
            id: "entity-3",
            kind: "entity",
            label: "第4支队",
            entity_type: "Organization",
            status: "active",
            confidence: 0.95,
          },
        ]}
        onNodeSelect={onNodeSelect}
        rootEntityId="entity-1"
      />,
    );

    expect(screen.getByText("东海舰队")).toBeInTheDocument();
    expect(screen.getByText("指挥")).toBeInTheDocument();
    fireEvent.click(screen.getByText("第3支队"));
    expect(onNodeSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "entity-2" }));
    fireEvent.click(screen.getByLabelText("放大图谱"));
    expect(screen.getByText("120%")).toBeInTheDocument();
    fireEvent.click(screen.getByText("重置布局"));
    expect(screen.getByText("100%")).toBeInTheDocument();
    for (let index = 0; index < 12; index += 1) {
      fireEvent.click(screen.getByLabelText("放大图谱"));
    }
    expect(screen.getByText("250%")).toBeInTheDocument();
    expect(screen.getByText("东海舰队")).toBeInTheDocument();
    expect(screen.getByText("第4支队")).toBeInTheDocument();
  });
});
