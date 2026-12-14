/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Card, Empty, Space, Tag, Typography } from "antd";
import dayjs from "dayjs";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { AssertionView } from "@/modules/report-graph/types/report-graph";
import {
  assertionInterval,
  assertionTemporalState,
  filterAssertions,
  groupAssertionsByPair,
  intervalPosition,
  intervalsOverlap,
  type SharedTemporalContext,
  type TemporalBounds,
  type TemporalValidityState,
} from "@/modules/report-graph/scenes/temporal";

import styles from "./RelationIntervalPanel.module.css";

type RelationIntervalPanelProps = {
  assertions: AssertionView[];
  context: SharedTemporalContext;
  onSelectAssertion: (assertion: AssertionView) => void;
};

function rangeLabel(assertion: AssertionView, timeBasis: SharedTemporalContext["timeBasis"]) {
  const interval = assertionInterval(assertion, timeBasis);
  if (!interval.start) {
    return "—";
  }
  return `${dayjs(interval.start).format("YYYY-MM-DD HH:mm")} → ${
    interval.end ? dayjs(interval.end).format("YYYY-MM-DD HH:mm") : "…"
  }`;
}

function stateColor(state: TemporalValidityState) {
  if (state === "withdrawn") {
    return "red";
  }
  if (state === "superseded") {
    return "purple";
  }
  if (state === "unknown" || state === "upcoming") {
    return "gold";
  }
  if (state === "active" || state === "open") {
    return "green";
  }
  return "default";
}

export function RelationIntervalPanel({
  assertions,
  context,
  onSelectAssertion,
}: RelationIntervalPanelProps) {
  const { t } = useTranslation();
  const groups = useMemo(
    () => groupAssertionsByPair(filterAssertions(assertions, context)),
    [assertions, context],
  );
  const bounds = useMemo<TemporalBounds>(() => {
    const starts: Date[] = [];
    const ends: Date[] = [];
    for (const assertion of assertions) {
      const interval = assertionInterval(assertion, context.timeBasis);
      if (interval.start) {
        starts.push(interval.start);
      }
      if (interval.end) {
        ends.push(interval.end);
      }
    }
    return {
      start:
        context.startAt && dayjs(context.startAt).isValid()
          ? dayjs(context.startAt).toDate()
          : (starts.sort((left, right) => left.valueOf() - right.valueOf())[0] ?? null),
      end:
        context.endAt && dayjs(context.endAt).isValid()
          ? dayjs(context.endAt).toDate()
          : (ends.sort((left, right) => right.valueOf() - left.valueOf())[0] ?? null),
    };
  }, [assertions, context.endAt, context.startAt, context.timeBasis]);

  return (
    <Card
      className={styles.relationCard}
      title={
        <Space wrap>
          <span>{t("reportGraph.timeline.relationIntervals")}</span>
          <Tag>{t("reportGraph.timeline.pairCount", { count: groups.length })}</Tag>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary" className={styles.help}>
        {t("reportGraph.timeline.relationIntervalHint")}
      </Typography.Paragraph>
      {groups.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t("reportGraph.timeline.noIntervals")}
        />
      ) : (
        <div className={styles.groups}>
          {groups.map((group) => {
            const overlapCount = group.assertions.reduce((count, left, leftIndex) => {
              const leftInterval = assertionInterval(left, context.timeBasis);
              return (
                count +
                group.assertions
                  .slice(leftIndex + 1)
                  .filter((right) =>
                    intervalsOverlap(leftInterval, assertionInterval(right, context.timeBasis)),
                  ).length
              );
            }, 0);
            return (
              <section className={styles.group} key={group.key}>
                <div className={styles.groupHeader}>
                  <Typography.Text strong>
                    {group.subject} → {group.object || "—"}
                  </Typography.Text>
                  <Space size={4} wrap>
                    <Tag>
                      {t("reportGraph.timeline.intervalCount", { count: group.assertions.length })}
                    </Tag>
                    {overlapCount ? (
                      <Tag color="volcano">
                        {t("reportGraph.timeline.overlapCount", { count: overlapCount })}
                      </Tag>
                    ) : null}
                  </Space>
                </div>
                <div className={styles.rows}>
                  {group.assertions.map((assertion) => {
                    const interval = assertionInterval(assertion, context.timeBasis);
                    const position = intervalPosition(interval, bounds);
                    const state = assertionTemporalState(assertion, context);
                    return (
                      <button
                        className={styles.intervalRow}
                        key={assertion.id}
                        type="button"
                        onClick={() => onSelectAssertion(assertion)}
                      >
                        <span className={styles.relationLabel}>
                          <Typography.Text>{assertion.predicate}</Typography.Text>
                          <Typography.Text type="secondary">
                            {rangeLabel(assertion, context.timeBasis)}
                          </Typography.Text>
                        </span>
                        <span className={styles.track}>
                          <span
                            className={`${styles.bar} ${position.openEnded ? styles.openBar : ""}`}
                            data-state={state}
                            style={{
                              left: `${position.left}%`,
                              width: `${position.width}%`,
                            }}
                          />
                        </span>
                        <Tag color={stateColor(state)}>
                          {t(`reportGraph.temporal.states.${state}`)}
                        </Tag>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Card>
  );
}
