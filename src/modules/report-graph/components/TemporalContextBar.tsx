/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Button, DatePicker, Segmented, Slider, Space, Switch, Tag, Typography } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  createDefaultTemporalContext,
  type SharedTemporalContext,
  type TemporalBounds,
} from "@/modules/report-graph/scenes/temporal";

import styles from "./TemporalContextBar.module.css";

type TemporalContextBarProps = {
  bounds?: TemporalBounds;
  onChange: (context: SharedTemporalContext) => void;
  value: SharedTemporalContext;
};

function asDayjs(value: string | null | undefined) {
  if (!value) {
    return null;
  }
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed : null;
}

function progressForTime(
  value: SharedTemporalContext,
  bounds: TemporalBounds | undefined,
  progress: number,
) {
  const start = asDayjs(value.startAt) ?? (bounds?.start ? dayjs(bounds.start) : null);
  const end = asDayjs(value.endAt) ?? (bounds?.end ? dayjs(bounds.end) : null);
  if (!start || !end || end.valueOf() <= start.valueOf()) {
    return null;
  }
  const target = new Date(start.valueOf() + (end.valueOf() - start.valueOf()) * (progress / 100));
  return new Date(Math.min(target.valueOf(), end.valueOf() - 1)).toISOString();
}

export function TemporalContextBar({ bounds, onChange, value }: TemporalContextBarProps) {
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const atValue = useMemo(() => asDayjs(value.at), [value.at]);
  const rangeValue = useMemo<[Dayjs | null, Dayjs | null]>(
    () => [asDayjs(value.startAt), asDayjs(value.endAt)],
    [value.endAt, value.startAt],
  );
  const systemTimeValue = useMemo(() => asDayjs(value.asOfSystemTime), [value.asOfSystemTime]);
  const playbackRange = useMemo(() => {
    const start = asDayjs(value.startAt) ?? (bounds?.start ? dayjs(bounds.start) : null);
    const end = asDayjs(value.endAt) ?? (bounds?.end ? dayjs(bounds.end) : null);
    if (!start || !end || end.valueOf() <= start.valueOf()) {
      return null;
    }
    return { start, end };
  }, [bounds?.end, bounds?.start, value.endAt, value.startAt]);

  useEffect(() => {
    if (!playing || !playbackRange) {
      return;
    }
    const timer = window.setInterval(() => {
      setProgress((current) => {
        const next = Math.min(100, current + 5);
        const playheadAt = progressForTime(value, bounds, next);
        if (playheadAt) {
          onChange({
            ...value,
            mode: "range",
            at: null,
            playheadAt,
          });
        }
        if (next >= 100) {
          setPlaying(false);
        }
        return next;
      });
    }, 550);
    return () => window.clearInterval(timer);
  }, [bounds, onChange, playbackRange, playing, value]);

  const reset = () => {
    setPlaying(false);
    setProgress(0);
    onChange(createDefaultTemporalContext());
  };

  return (
    <section className={styles.temporalBar} aria-label={t("reportGraph.temporal.title")}>
      <div className={styles.temporalHeader}>
        <Space wrap>
          <Typography.Text strong>{t("reportGraph.temporal.title")}</Typography.Text>
          <Tag color="geekblue">
            {value.startAt || value.endAt
              ? t("reportGraph.temporal.customRange")
              : t("reportGraph.temporal.allTime")}
          </Tag>
          <Segmented
            aria-label={t("reportGraph.temporal.cognition")}
            options={[
              { label: t("reportGraph.temporal.current"), value: "current" },
              { label: t("reportGraph.temporal.history"), value: "history" },
            ]}
            value={value.cognition}
            onChange={(next) => {
              const cognition = next as SharedTemporalContext["cognition"];
              setPlaying(false);
              onChange({
                ...value,
                cognition,
                includeHistory: cognition === "history",
                includeSuperseded: cognition === "history",
              });
            }}
          />
          <Segmented
            aria-label={t("reportGraph.temporal.selectionMode")}
            options={[
              { label: t("reportGraph.temporal.point"), value: "point" },
              { label: t("reportGraph.temporal.range"), value: "range" },
            ]}
            value={value.mode}
            onChange={(next) => {
              setPlaying(false);
              const mode = next as SharedTemporalContext["mode"];
              const pointAt =
                value.at ||
                value.playheadAt ||
                value.endAt ||
                (bounds?.end ? bounds.end.toISOString() : null) ||
                value.startAt;
              onChange({
                ...value,
                mode,
                at: mode === "point" ? pointAt : null,
                playheadAt: null,
              });
            }}
          />
          <Segmented
            aria-label={t("reportGraph.temporal.timeBasis")}
            options={[
              { label: t("reportGraph.temporal.basis.occurred"), value: "occurred" },
              { label: t("reportGraph.temporal.basis.observed"), value: "observed" },
              { label: t("reportGraph.temporal.basis.reported"), value: "reported" },
              { label: t("reportGraph.temporal.basis.processed"), value: "processed" },
            ]}
            value={value.timeBasis}
            onChange={(next) =>
              onChange({
                ...value,
                timeBasis: next as SharedTemporalContext["timeBasis"],
              })
            }
          />
          {value.mode === "point" ? (
            <DatePicker
              aria-label={t("reportGraph.temporal.pointTime")}
              allowClear={false}
              placeholder={t("reportGraph.temporal.pointPlaceholder")}
              showTime
              value={atValue}
              onChange={(date) =>
                onChange({
                  ...value,
                  at: date?.toISOString() ?? null,
                  playheadAt: null,
                })
              }
            />
          ) : (
            <DatePicker.RangePicker
              aria-label={t("reportGraph.temporal.rangeTime")}
              allowClear={false}
              placeholder={[
                t("reportGraph.temporal.startPlaceholder"),
                t("reportGraph.temporal.endPlaceholder"),
              ]}
              showTime
              value={rangeValue}
              onChange={(dates) =>
                onChange({
                  ...value,
                  mode: "range",
                  startAt: dates?.[0]?.toISOString() ?? null,
                  endAt: dates?.[1]?.toISOString() ?? null,
                  at: null,
                  playheadAt: null,
                })
              }
            />
          )}
          <Button onClick={reset}>{t("reportGraph.temporal.reset")}</Button>
        </Space>
        <Space wrap>
          <Space>
            <Switch
              checked={value.includeHistory}
              onChange={(includeHistory) => onChange({ ...value, includeHistory })}
            />
            <span>{t("reportGraph.temporal.includeHistory")}</span>
          </Space>
          <Space>
            <Switch
              checked={value.includeSuperseded}
              disabled={value.cognition !== "history"}
              onChange={(includeSuperseded) => onChange({ ...value, includeSuperseded })}
            />
            <span>{t("reportGraph.temporal.includeSuperseded")}</span>
          </Space>
          {value.cognition === "history" ? (
            <Space>
              <span>{t("reportGraph.temporal.asOf")}</span>
              <DatePicker
                aria-label={t("reportGraph.temporal.asOf")}
                showTime
                value={systemTimeValue}
                onChange={(date) =>
                  onChange({
                    ...value,
                    asOfSystemTime: date?.toISOString() ?? null,
                  })
                }
              />
            </Space>
          ) : null}
        </Space>
      </div>
      <div className={styles.temporalPlayback}>
        <Button
          disabled={!playbackRange}
          type={playing ? "default" : "primary"}
          onClick={() => {
            if (progress >= 100) {
              setProgress(0);
            }
            setPlaying((current) => !current);
          }}
        >
          {playing ? t("reportGraph.temporal.pause") : t("reportGraph.temporal.play")}
        </Button>
        <Slider
          aria-label={t("reportGraph.temporal.playhead")}
          disabled={!playbackRange}
          max={100}
          min={0}
          tooltip={{
            formatter: (next) => {
              const at = progressForTime(value, bounds, next ?? 0);
              return at ? dayjs(at).format("YYYY-MM-DD HH:mm") : "—";
            },
          }}
          value={progress}
          onChange={(next) => {
            setPlaying(false);
            setProgress(next);
            const playheadAt = progressForTime(value, bounds, next);
            onChange({
              ...value,
              mode: playbackRange ? "range" : value.mode,
              playheadAt,
            });
          }}
        />
        <Tag color={value.cognition === "history" ? "purple" : "blue"}>
          {value.cognition === "history"
            ? t("reportGraph.temporal.historyLabel")
            : t("reportGraph.temporal.currentLabel")}
        </Tag>
        {value.playheadAt ? (
          <Typography.Text type="secondary">
            {dayjs(value.playheadAt).format("YYYY-MM-DD HH:mm")}
          </Typography.Text>
        ) : null}
      </div>
    </section>
  );
}
