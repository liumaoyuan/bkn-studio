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
    t: (key: string, values?: Record<string, unknown>) => {
      const labels: Record<string, string> = {
        "reportGraph.timeline.axisView": "轨道列表",
        "reportGraph.timeline.ridgeView": "鱼骨图",
        "reportGraph.timeline.title": "事件与关系时间轴",
        "reportGraph.timeline.itemCount": "{{count}} 项",
        "reportGraph.timeline.event": "事件",
        "reportGraph.timeline.relation": "关系",
        "reportGraph.timeline.stateInterval": "状态区间",
        "reportGraph.timeline.ridgeAria": "事件脉络鱼骨图",
        "reportGraph.timeline.groupFilter": "鱼骨分类筛选",
        "reportGraph.timeline.groupBy": "事件分组",
        "reportGraph.timeline.allGroups": "全部",
        "reportGraph.timeline.dateItemCount": "{{count}} 项",
        "reportGraph.timeline.unknownDate": "时间未知",
        "reportGraph.timeline.participants": "参与",
        "reportGraph.timeline.location": "地点",
        "reportGraph.timeline.filteredEmpty": "当前分类下没有可展示事件",
        "reportGraph.timeline.grouping.eventType": "按事件类型",
        "reportGraph.timeline.grouping.participant": "按参与实体",
        "reportGraph.timeline.grouping.location": "按地点",
        "reportGraph.temporal.currentHint": "当前认知",
        "reportGraph.temporal.historyHint": "历史认知",
        "reportGraph.temporal.states.active": "有效",
        "reportGraph.temporal.states.open": "持续有效",
        "reportGraph.temporal.states.upcoming": "尚未开始",
        "reportGraph.temporal.states.expired": "已结束",
        "reportGraph.temporal.states.unknown": "时间未知",
        "reportGraph.temporal.states.withdrawn": "已撤回",
        "reportGraph.temporal.states.superseded": "已被替代",
      };
      const count = values?.count;
      return (labels[key] ?? key).replace(
        "{{count}}",
        typeof count === "number" || typeof count === "string" ? String(count) : "",
      );
    },
  }),
}));

import { TemporalTimeline } from "@/modules/report-graph/components/TemporalTimeline";
import { DEFAULT_TEMPORAL_CONTEXT } from "@/modules/report-graph/scenes/temporal";
import type { TimelineItem } from "@/modules/report-graph/types/report-graph";

const temporalContext = {
  ...DEFAULT_TEMPORAL_CONTEXT,
  startAt: "2026-10-01T00:00:00.000Z",
  endAt: "2026-12-31T23:59:59.000Z",
};

const items: TimelineItem[] = [
  {
    kind: "assertion",
    id: "assertion-1",
    title: "军舰A停靠港口X",
    start: "2026-11-01T00:00:00.000Z",
    end: "2026-11-03T00:00:00.000Z",
    granularity: "hour",
    confidence: 0.92,
    status: "published",
    validity_state: "closed",
    time_precision: "range",
    evidence_ids: [],
    revision_id: "",
    revision_no: 1,
    change_type: "",
    changed_fields: [],
    asserted_at: null,
    superseded_at: null,
  },
  {
    kind: "event",
    id: "event-1",
    title: "军舰A离港",
    start: "2026-11-03T10:00:00.000Z",
    end: "2026-11-03T10:00:00.000Z",
    granularity: "hour",
    confidence: 0.96,
    status: "approved",
    validity_state: "closed",
    time_precision: "exact",
    evidence_ids: [],
    revision_id: "",
    revision_no: 1,
    change_type: "",
    changed_fields: [],
    asserted_at: null,
    superseded_at: null,
    event_type: "离港事件",
    location_name: "港口X",
    participants: ["军舰A"],
  },
];

describe("TemporalTimeline", () => {
  it("renders a readable vertical fishbone by default and still exposes track rows", () => {
    const onFocusItem = vi.fn();
    const { container } = render(
      <TemporalTimeline context={temporalContext} items={items} onFocusItem={onFocusItem} />,
    );

    expect(screen.getByTestId("timeline-ridge")).toBeInTheDocument();
    expect(screen.getByLabelText(/军舰A离港/)).toBeInTheDocument();
    expect(screen.getAllByText("离港事件").length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[role="listitem"]').length).toBe(2);
    expect(container.querySelectorAll('[data-side="left"]').length).toBe(1);
    expect(container.querySelectorAll('[data-side="right"]').length).toBe(1);

    fireEvent.click(screen.getByLabelText(/军舰A离港/));
    expect(onFocusItem).toHaveBeenCalledWith(expect.objectContaining({ id: "event-1" }));

    fireEvent.click(screen.getByText("轨道列表"));
    expect(screen.getByTestId("timeline-axis")).toBeInTheDocument();
    expect(screen.getByText("军舰A停靠港口X")).toBeInTheDocument();
    const axis = screen.getByTestId("timeline-axis");
    fireEvent.click(axis.querySelector("button")!);
    expect(onFocusItem).toHaveBeenCalledWith(expect.objectContaining({ id: "assertion-1" }));
  });

  it("stacks dense facts vertically and keeps every item selectable", () => {
    const denseItems = Array.from({ length: 8 }, (_, index): TimelineItem => ({
      ...items[1],
      id: `dense-${index}`,
      title: `同一时刻事件 ${index + 1}`,
    }));
    const { container } = render(
      <TemporalTimeline
        context={temporalContext}
        items={denseItems}
        onFocusItem={() => undefined}
      />,
    );

    expect(container.querySelectorAll('[role="listitem"]').length).toBe(8);
    expect(container.querySelectorAll('[class*="ridgeDateGroup"]').length).toBe(1);
    expect(screen.getByText("同一时刻事件 8")).toBeInTheDocument();
  });

  it("filters the vertical fishbone by category and can return to all items", () => {
    render(
      <TemporalTimeline context={temporalContext} items={items} onFocusItem={() => undefined} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /状态区间/ }));
    expect(screen.getByLabelText(/军舰A停靠港口X/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/军舰A离港/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /全部/ }));
    expect(screen.getByLabelText(/军舰A离港/)).toBeInTheDocument();
  });

  it("filters withdrawn facts out of the current cognition view", () => {
    render(
      <TemporalTimeline
        context={temporalContext}
        items={[
          ...items,
          {
            kind: "event",
            id: "withdrawn-event",
            title: "已撤回事件",
            start: "2026-11-04T10:00:00.000Z",
            end: "2026-11-04T10:00:00.000Z",
            granularity: "hour",
            confidence: 0.5,
            status: "withdrawn",
            validity_state: "withdrawn",
            time_precision: "exact",
            evidence_ids: [],
            revision_id: "",
            revision_no: 1,
            change_type: "",
            changed_fields: [],
            asserted_at: null,
            superseded_at: null,
          },
        ]}
        onFocusItem={() => undefined}
      />,
    );

    expect(screen.queryByText("已撤回事件")).not.toBeInTheDocument();
  });
});
