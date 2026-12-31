/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import dayjs from "dayjs";
import { describe, expect, it, vi } from "vitest";

import { TemporalContextBar } from "@/modules/report-graph/components/TemporalContextBar";
import {
  createDefaultTemporalContext,
  DEFAULT_TEMPORAL_CONTEXT,
  type SharedTemporalContext,
} from "@/modules/report-graph/scenes/temporal";

describe("TemporalContextBar", () => {
  it("starts playback from the first relationship change moment", () => {
    const onChange = vi.fn<(value: SharedTemporalContext) => void>();
    render(
      <TemporalContextBar
        bounds={{
          start: new Date("2026-12-01T00:00:00.000Z"),
          end: new Date("2026-12-10T00:00:00.000Z"),
        }}
        compact
        onChange={onChange}
        playbackMoments={[
          "2026-12-01T03:00:00.000Z",
          "2026-12-03T04:00:00.000Z",
          "2026-12-08T05:00:00.000Z",
        ]}
        value={createDefaultTemporalContext()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "reportGraph.temporal.play" }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "range",
        playheadAt: "2026-12-01T03:00:00.000Z",
      }),
    );
  });

  it("steps playback without rebuilding the surrounding graph state", () => {
    const onChange = vi.fn<(value: SharedTemporalContext) => void>();
    render(
      <TemporalContextBar
        compact
        onChange={onChange}
        value={{
          ...DEFAULT_TEMPORAL_CONTEXT,
          mode: "range",
          startAt: "2026-12-01T00:00:00.000Z",
          endAt: "2026-12-10T00:00:00.000Z",
        }}
      />,
    );

    fireEvent.click(screen.getByLabelText("reportGraph.temporal.nextFrame"));
    expect(onChange).toHaveBeenCalledTimes(1);
    const changed = onChange.mock.calls[0][0];
    expect(changed.mode).toBe("range");
    expect(changed.at).toBeNull();
    expect(changed.playheadAt).toEqual(expect.any(String));
    expect(screen.queryByText("reportGraph.temporal.advancedSettings")).not.toBeInTheDocument();
    expect(screen.getByText("reportGraph.temporal.current")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.temporal.history")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.temporal.point")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.temporal.range")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.temporal.includeHistory")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.temporal.includeSuperseded")).toBeInTheDocument();
    expect(screen.getByText("reportGraph.temporal.play")).toBeInTheDocument();
    expect(screen.getAllByLabelText("reportGraph.temporal.playbackSpeed").length).toBeGreaterThan(
      0,
    );
  });

  it("keeps playback available from data bounds after resetting to latest", () => {
    const onChange = vi.fn<(value: SharedTemporalContext) => void>();
    const bounds = {
      start: new Date("2026-12-01T00:00:00.000Z"),
      end: new Date("2026-12-10T00:00:00.000Z"),
    };
    const { rerender } = render(
      <TemporalContextBar
        bounds={bounds}
        compact
        onChange={onChange}
        value={createDefaultTemporalContext()}
      />,
    );

    const play = screen.getByRole("button", {
      name: "reportGraph.temporal.play",
    });
    expect(play).toBeEnabled();
    expect(screen.getByText("reportGraph.temporal.latest")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("reportGraph.temporal.latestPlaceholder"),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "reportGraph.temporal.reset",
      }),
    );
    expect(onChange).toHaveBeenCalledWith(createDefaultTemporalContext());

    rerender(
      <TemporalContextBar
        bounds={bounds}
        compact
        onChange={onChange}
        value={createDefaultTemporalContext()}
      />,
    );
    expect(
      screen.getByRole("button", {
        name: "reportGraph.temporal.play",
      }),
    ).toBeEnabled();

    fireEvent.click(screen.getByLabelText("reportGraph.temporal.previousFrame"));
    const stepped = onChange.mock.calls.at(-1)?.[0];
    expect(stepped?.playheadAt).toEqual(expect.any(String));
  });

  it("applies both history switches independently", () => {
    const onChange = vi.fn<(value: SharedTemporalContext) => void>();
    render(
      <TemporalContextBar compact onChange={onChange} value={createDefaultTemporalContext()} />,
    );

    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(2);
    expect(switches[1]).toBeEnabled();
    fireEvent.click(switches[0]);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ includeHistory: true }));
    fireEvent.click(switches[1]);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ includeSuperseded: true }));
  });

  it("moves the slider when a change moment selects an external playhead", () => {
    const moments = [
      "2026-12-01T03:00:00.000Z",
      "2026-12-03T04:00:00.000Z",
      "2026-12-08T05:00:00.000Z",
    ];
    const { rerender } = render(
      <TemporalContextBar
        compact
        onChange={vi.fn()}
        playbackMoments={moments}
        value={createDefaultTemporalContext()}
      />,
    );

    rerender(
      <TemporalContextBar
        compact
        onChange={vi.fn()}
        playbackMoments={moments}
        value={{
          ...createDefaultTemporalContext(),
          mode: "range",
          playheadAt: moments[1],
        }}
      />,
    );

    expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe("50");
  });

  it("shows an explicit end-boundary playhead with second precision", () => {
    const playheadAt = "2026-12-08T08:00:00.000Z";
    render(
      <TemporalContextBar
        compact
        onChange={vi.fn()}
        value={{
          ...createDefaultTemporalContext(),
          mode: "range",
          startAt: "2026-12-01T00:00:00.000Z",
          endAt: "2026-12-10T00:00:00.000Z",
          playheadAt,
        }}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      dayjs(playheadAt).format("YYYY-MM-DD HH:mm:ss"),
    );
  });
});
