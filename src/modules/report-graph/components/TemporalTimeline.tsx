/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Card, Segmented, Select, Space, Tag, Typography } from "antd";
import dayjs from "dayjs";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { TimelineItem } from "@/modules/report-graph/types/report-graph";
import {
  filterTimelineItems,
  intervalPosition,
  itemInterval,
  temporalStateForItem,
  timelineBounds,
  timelineItemIdentity,
  type SharedTemporalContext,
  type TemporalBounds,
  type TemporalValidityState,
} from "@/modules/report-graph/scenes/temporal";

import styles from "./TemporalTimeline.module.css";

type TimelineView = "axis" | "ridge";
type EventGrouping = "event_type" | "participant" | "location";

type TemporalTimelineProps = {
  context: SharedTemporalContext;
  items: TimelineItem[];
  onFocusItem: (item: TimelineItem) => void;
  selectedKey?: string;
};

function timeLabel(value: string | null | undefined) {
  return value ? dayjs(value).format("YYYY-MM-DD HH:mm") : "—";
}

function boundsForItems(
  context: SharedTemporalContext,
  dataBounds: TemporalBounds,
): TemporalBounds {
  const contextStart =
    context.startAt || context.at || context.playheadAt
      ? dayjs(context.startAt || context.at || context.playheadAt)
      : null;
  const contextEnd = context.endAt ? dayjs(context.endAt) : null;
  return {
    start:
      contextStart?.isValid() && context.mode === "range"
        ? contextStart.toDate()
        : dataBounds.start,
    end: contextEnd?.isValid() && context.mode === "range" ? contextEnd.toDate() : dataBounds.end,
  };
}

function stateColor(state: TemporalValidityState) {
  if (state === "withdrawn") {
    return "red";
  }
  if (state === "superseded") {
    return "purple";
  }
  if (state === "unknown") {
    return "gold";
  }
  if (state === "expired") {
    return "default";
  }
  if (state === "open" || state === "active") {
    return "green";
  }
  return "blue";
}

function stateLabel(t: (key: string) => string, state: TemporalValidityState) {
  return t(`reportGraph.temporal.states.${state}`);
}

function eventGroupLabel(item: TimelineItem, grouping: EventGrouping, stateIntervalsLabel: string) {
  if (item.kind === "assertion") {
    return stateIntervalsLabel;
  }
  if (grouping === "event_type") {
    return item.event_type || "—";
  }
  if (grouping === "location") {
    return item.location_name || "—";
  }
  return item.participants?.join("、") || "—";
}

function AxisTimeline({
  bounds,
  context,
  items,
  onFocusItem,
  selectedKey,
}: {
  bounds: TemporalBounds;
  context: SharedTemporalContext;
  items: TimelineItem[];
  onFocusItem: (item: TimelineItem) => void;
  selectedKey?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className={styles.axisTimeline} data-testid="timeline-axis">
      <div className={styles.axisScale}>
        <span>{bounds.start ? dayjs(bounds.start).format("MM-DD HH:mm") : "—"}</span>
        <span>{bounds.end ? dayjs(bounds.end).format("MM-DD HH:mm") : "—"}</span>
      </div>
      {items.map((item) => {
        const interval = itemInterval(item, context.timeBasis);
        const position = intervalPosition(interval, bounds);
        const state = temporalStateForItem(item, context);
        const key = timelineItemIdentity(item);
        return (
          <button
            aria-label={`${item.title} ${timeLabel(interval.start?.toISOString())}`}
            className={`${styles.axisRow} ${selectedKey === key ? styles.selectedRow : ""}`}
            key={key}
            type="button"
            onClick={() => onFocusItem(item)}
          >
            <span className={styles.axisLabel}>
              <Typography.Text ellipsis>{item.title}</Typography.Text>
              <Typography.Text type="secondary">
                {timeLabel(interval.start?.toISOString())}
                {interval.end &&
                interval.start &&
                interval.end.valueOf() !== interval.start.valueOf()
                  ? ` → ${timeLabel(interval.end.toISOString())}`
                  : ""}
              </Typography.Text>
            </span>
            <span className={styles.axisTrack}>
              <span
                className={`${styles.intervalBar} ${
                  item.kind === "event" ? styles.eventBar : styles.assertionBar
                } ${position.openEnded ? styles.openEnded : ""}`}
                data-kind={item.kind}
                data-state={state}
                style={{ left: `${position.left}%`, width: `${position.width}%` }}
              >
                {item.kind === "event" ? <span className={styles.eventDiamond} /> : null}
              </span>
            </span>
            <span className={styles.axisMeta}>
              <Tag color={stateColor(state)}>{stateLabel(t, state)}</Tag>
              <Typography.Text type="secondary">{item.granularity}</Typography.Text>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function EventRidge({
  bounds,
  context,
  grouping,
  items,
  onFocusItem,
  selectedKey,
}: {
  bounds: TemporalBounds;
  context: SharedTemporalContext;
  grouping: EventGrouping;
  items: TimelineItem[];
  onFocusItem: (item: TimelineItem) => void;
  selectedKey?: string;
}) {
  const { t } = useTranslation();
  const chartWidth = 1060;
  const groupLabels = [
    ...new Set(
      items.map((item) => eventGroupLabel(item, grouping, t("reportGraph.timeline.stateInterval"))),
    ),
  ];
  const groupOrder = new Map(groupLabels.map((label, index) => [label, index]));
  const sortedItems = [...items].sort((left, right) => {
    const leftGroup =
      groupOrder.get(eventGroupLabel(left, grouping, t("reportGraph.timeline.stateInterval"))) ?? 0;
    const rightGroup =
      groupOrder.get(eventGroupLabel(right, grouping, t("reportGraph.timeline.stateInterval"))) ??
      0;
    if (leftGroup !== rightGroup) {
      return leftGroup - rightGroup;
    }
    return (
      (itemInterval(left, context.timeBasis).start?.valueOf() ?? 0) -
      (itemInterval(right, context.timeBasis).start?.valueOf() ?? 0)
    );
  });
  const maxLanesPerSide = Math.max(1, Math.ceil(groupLabels.length / 2));
  const chartHeight = Math.max(360, Math.min(920, 180 + maxLanesPerSide * 72));
  const centerY = chartHeight / 2;
  const start = bounds.start?.valueOf() ?? 0;
  const end = bounds.end?.valueOf() ?? start + 1;
  const span = Math.max(1, end - start);
  const xFor = (date: Date | null) => {
    const value = date?.valueOf() ?? start;
    return 48 + Math.max(0, Math.min(1, (value - start) / span)) * (chartWidth - 96);
  };

  return (
    <div className={styles.ridgeScroller} data-testid="timeline-ridge">
      <div className={styles.ridgeGroups}>
        {groupLabels.map((label) => (
          <Tag key={label}>{label}</Tag>
        ))}
      </div>
      <svg
        aria-label={t("reportGraph.timeline.ridgeAria")}
        className={styles.ridge}
        role="img"
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
      >
        <line className={styles.ridgeAxis} x1={36} x2={chartWidth - 36} y1={centerY} y2={centerY} />
        <text className={styles.ridgeTime} x={36} y={centerY + 18}>
          {bounds.start ? dayjs(bounds.start).format("MM-DD HH:mm") : "—"}
        </text>
        <text className={styles.ridgeTime} textAnchor="end" x={chartWidth - 36} y={centerY + 18}>
          {bounds.end ? dayjs(bounds.end).format("MM-DD HH:mm") : "—"}
        </text>
        {groupLabels.map((label, groupIndex) => {
          const above = groupIndex % 2 === 0;
          const lane = Math.floor(groupIndex / 2);
          const y = above ? centerY - 58 - lane * 62 : centerY + 58 + lane * 62;
          return (
            <g className={styles.ridgeLane} key={label}>
              <rect x={20} y={y - 20} width={chartWidth - 40} height={40} rx={8} />
              <text x={28} y={y + 4}>
                {label}
              </text>
            </g>
          );
        })}
        {sortedItems.map((item) => {
          const interval = itemInterval(item, context.timeBasis);
          const x = xFor(interval.start);
          const groupLabel = eventGroupLabel(
            item,
            grouping,
            t("reportGraph.timeline.stateInterval"),
          );
          const groupIndex = groupOrder.get(groupLabel) ?? 0;
          const above = groupIndex % 2 === 0;
          const lane = Math.floor(groupIndex / 2);
          const branchY = above
            ? Math.max(42, centerY - 58 - lane * 62)
            : Math.min(chartHeight - 36, centerY + 58 + lane * 62);
          const state = temporalStateForItem(item, context);
          const key = timelineItemIdentity(item);
          const label = item.title.length > 20 ? `${item.title.slice(0, 20)}…` : item.title;
          const durationEnd = interval.end ? xFor(interval.end) : x;
          return (
            <g
              aria-label={`${item.title} ${timeLabel(interval.start?.toISOString())}`}
              className={`${styles.ridgeItem} ${selectedKey === key ? styles.ridgeSelected : ""}`}
              data-kind={item.kind}
              data-state={state}
              key={key}
              role="button"
              tabIndex={0}
              transform={`translate(${x} 0)`}
              onClick={() => onFocusItem(item)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  onFocusItem(item);
                }
              }}
            >
              <line y1={centerY} y2={branchY} />
              {item.kind === "assertion" ? (
                <rect
                  className={styles.ridgeDuration}
                  height={7}
                  rx={3.5}
                  width={Math.max(3, durationEnd - x)}
                  x={0}
                  y={centerY - 3.5}
                />
              ) : (
                <rect
                  className={styles.ridgeEventNode}
                  height={10}
                  transform={`rotate(45 0 ${centerY})`}
                  width={10}
                  x={-5}
                  y={centerY - 5}
                />
              )}
              <rect
                className={styles.ridgeLabelBackground}
                height={22}
                rx={6}
                width={Math.max(62, Math.min(174, label.length * 12 + 18))}
                x={-Math.max(31, Math.min(87, (label.length * 12 + 18) / 2))}
                y={above ? branchY - 18 : branchY - 4}
              />
              <text
                className={styles.ridgeLabel}
                y={above ? branchY - 3 : branchY + 12}
                textAnchor="middle"
              >
                {label}
              </text>
              <text className={styles.ridgeKind} y={above ? branchY + 12 : branchY + 27}>
                {groupLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function TemporalTimeline({
  context,
  items,
  onFocusItem,
  selectedKey,
}: TemporalTimelineProps) {
  const { t } = useTranslation();
  const [view, setView] = useState<TimelineView>("axis");
  const [grouping, setGrouping] = useState<EventGrouping>("event_type");
  const visibleItems = useMemo(
    () =>
      filterTimelineItems(items, context).sort((left, right) => {
        const leftValue = itemInterval(left, context.timeBasis).start?.valueOf() ?? 0;
        const rightValue = itemInterval(right, context.timeBasis).start?.valueOf() ?? 0;
        return leftValue - rightValue;
      }),
    [context, items],
  );
  const dataBounds = useMemo(
    () => timelineBounds(visibleItems, context.timeBasis),
    [context.timeBasis, visibleItems],
  );
  const bounds = useMemo(() => boundsForItems(context, dataBounds), [context, dataBounds]);

  if (visibleItems.length === 0) {
    return (
      <Card>
        <Typography.Text type="secondary">{t("reportGraph.timeline.empty")}</Typography.Text>
      </Card>
    );
  }

  return (
    <Card
      className={styles.timelineCard}
      extra={
        <Space>
          {view === "ridge" ? (
            <Select
              aria-label={t("reportGraph.timeline.groupBy")}
              options={[
                { label: t("reportGraph.timeline.grouping.eventType"), value: "event_type" },
                { label: t("reportGraph.timeline.grouping.participant"), value: "participant" },
                { label: t("reportGraph.timeline.grouping.location"), value: "location" },
              ]}
              value={grouping}
              onChange={(next) => setGrouping(next as EventGrouping)}
            />
          ) : null}
          <Segmented
            aria-label={t("reportGraph.timeline.view")}
            options={[
              { label: t("reportGraph.timeline.axisView"), value: "axis" },
              { label: t("reportGraph.timeline.ridgeView"), value: "ridge" },
            ]}
            value={view}
            onChange={(next) => setView(next as TimelineView)}
          />
        </Space>
      }
      title={
        <Space wrap>
          <span>{t("reportGraph.timeline.title")}</span>
          <Tag>{t("reportGraph.timeline.itemCount", { count: visibleItems.length })}</Tag>
          <Typography.Text type="secondary">
            {context.cognition === "history"
              ? t("reportGraph.temporal.historyHint")
              : t("reportGraph.temporal.currentHint")}
          </Typography.Text>
        </Space>
      }
    >
      {view === "axis" ? (
        <AxisTimeline
          bounds={bounds}
          context={context}
          items={visibleItems}
          onFocusItem={onFocusItem}
          selectedKey={selectedKey}
        />
      ) : (
        <EventRidge
          bounds={bounds}
          context={context}
          grouping={grouping}
          items={visibleItems}
          onFocusItem={onFocusItem}
          selectedKey={selectedKey}
        />
      )}
    </Card>
  );
}
