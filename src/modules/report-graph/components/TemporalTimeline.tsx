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
  const groupLabels = [
    ...new Set(
      items.map((item) => eventGroupLabel(item, grouping, t("reportGraph.timeline.stateInterval"))),
    ),
  ];
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const effectiveGroup = activeGroup && groupLabels.includes(activeGroup) ? activeGroup : null;
  const sortedItems = [...items]
    .filter(
      (item) =>
        !effectiveGroup ||
        eventGroupLabel(item, grouping, t("reportGraph.timeline.stateInterval")) === effectiveGroup,
    )
    .sort((left, right) => {
      const leftInterval = itemInterval(left, context.timeBasis);
      const rightInterval = itemInterval(right, context.timeBasis);
      return (
        (leftInterval.start?.valueOf() ?? Number.MAX_SAFE_INTEGER) -
        (rightInterval.start?.valueOf() ?? Number.MAX_SAFE_INTEGER)
      );
    });
  const dateGroups = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; items: TimelineItem[] }>();
    sortedItems.forEach((item) => {
      const start = itemInterval(item, context.timeBasis).start;
      const key = start ? dayjs(start).format("YYYY-MM-DD") : "unknown";
      const label = start
        ? dayjs(start).format("YYYY-MM-DD")
        : t("reportGraph.timeline.unknownDate");
      const group = groups.get(key) ?? { key, label, items: [] };
      group.items.push(item);
      groups.set(key, group);
    });
    return [...groups.values()];
  }, [context.timeBasis, sortedItems, t]);
  const sideByItem = new Map(
    sortedItems.map((item, index) => [timelineItemIdentity(item), index % 2]),
  );
  const groupCounts = new Map<string, number>();
  items.forEach((item) => {
    const label = eventGroupLabel(item, grouping, t("reportGraph.timeline.stateInterval"));
    groupCounts.set(label, (groupCounts.get(label) ?? 0) + 1);
  });

  return (
    <div className={styles.ridgeScroller} data-testid="timeline-ridge">
      <div
        aria-label={t("reportGraph.timeline.groupFilter")}
        className={styles.ridgeGroups}
        role="group"
      >
        <button
          aria-pressed={effectiveGroup === null}
          className={`${styles.ridgeGroupFilter} ${
            effectiveGroup === null ? styles.ridgeGroupFilterActive : ""
          }`}
          onClick={() => setActiveGroup(null)}
          type="button"
        >
          <span>{t("reportGraph.timeline.allGroups")}</span>
          <span className={styles.ridgeGroupCount}>{items.length}</span>
        </button>
        {groupLabels.map((label) => (
          <button
            aria-pressed={effectiveGroup === label}
            className={`${styles.ridgeGroupFilter} ${
              effectiveGroup === label ? styles.ridgeGroupFilterActive : ""
            }`}
            key={label}
            onClick={() => setActiveGroup((current) => (current === label ? null : label))}
            title={label}
            type="button"
          >
            <span className={styles.ridgeGroupName}>{label}</span>
            <span className={styles.ridgeGroupCount}>{groupCounts.get(label) ?? 0}</span>
          </button>
        ))}
      </div>
      <div
        aria-label={t("reportGraph.timeline.ridgeAria")}
        className={styles.ridgeRail}
        role="list"
      >
        <div aria-hidden className={styles.ridgeSpine} />
        {dateGroups.map((dateGroup) => (
          <section className={styles.ridgeDateGroup} key={dateGroup.key}>
            <div className={styles.ridgeDateMarker}>
              <span>{dateGroup.label}</span>
              <small>
                {t("reportGraph.timeline.dateItemCount", { count: dateGroup.items.length })}
              </small>
            </div>
            {dateGroup.items.map((item) => {
              const interval = itemInterval(item, context.timeBasis);
              const state = temporalStateForItem(item, context);
              const key = timelineItemIdentity(item);
              const side = sideByItem.get(key) === 0 ? "left" : "right";
              const groupLabel = eventGroupLabel(
                item,
                grouping,
                t("reportGraph.timeline.stateInterval"),
              );
              const timeRange =
                interval.start &&
                interval.end &&
                interval.start.valueOf() !== interval.end.valueOf()
                  ? `${timeLabel(interval.start.toISOString())} – ${timeLabel(interval.end.toISOString())}`
                  : timeLabel(interval.start?.toISOString());
              return (
                <div className={styles.ridgeRow} data-side={side} key={key} role="listitem">
                  <button
                    aria-label={`${item.title} ${timeRange}`}
                    className={`${styles.ridgeItem} ${
                      selectedKey === key ? styles.ridgeSelected : ""
                    }`}
                    data-kind={item.kind}
                    data-state={state}
                    onClick={() => onFocusItem(item)}
                    title={item.title}
                    type="button"
                  >
                    <span className={styles.ridgeCardHeader}>
                      <Tag color={item.kind === "event" ? "green" : "blue"}>
                        {t(
                          item.kind === "event"
                            ? "reportGraph.timeline.event"
                            : "reportGraph.timeline.relation",
                        )}
                      </Tag>
                      <span className={styles.ridgeTime}>{timeRange}</span>
                      <Tag color={stateColor(state)}>{stateLabel(t, state)}</Tag>
                    </span>
                    <span className={styles.ridgeLabel}>{item.title}</span>
                    <span className={styles.ridgeMeta}>
                      <span className={styles.ridgeKind}>{groupLabel}</span>
                      {item.participants?.length ? (
                        <span className={styles.ridgeMetaText}>
                          {t("reportGraph.timeline.participants")}：
                          {item.participants.slice(0, 4).join("、")}
                          {item.participants.length > 4 ? "…" : ""}
                        </span>
                      ) : null}
                      {item.location_name ? (
                        <span className={styles.ridgeMetaText}>
                          {t("reportGraph.timeline.location")}：{item.location_name}
                        </span>
                      ) : null}
                    </span>
                  </button>
                  <span aria-hidden className={`${styles.ridgeNode} ${styles[item.kind]}`} />
                </div>
              );
            })}
          </section>
        ))}
        {sortedItems.length === 0 ? (
          <div className={styles.ridgeFilteredEmpty}>{t("reportGraph.timeline.filteredEmpty")}</div>
        ) : null}
      </div>
      <div className={styles.ridgeRange}>
        <span>{bounds.start ? dayjs(bounds.start).format("YYYY-MM-DD HH:mm") : "—"}</span>
        <span>{bounds.end ? dayjs(bounds.end).format("YYYY-MM-DD HH:mm") : "—"}</span>
      </div>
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
  const [view, setView] = useState<TimelineView>("ridge");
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
              onChange={setGrouping}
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
