/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TemporalContextBar } from "@/modules/report-graph/components/TemporalContextBar";
import {
  DEFAULT_TEMPORAL_CONTEXT,
  type SharedTemporalContext,
} from "@/modules/report-graph/scenes/temporal";

describe("TemporalContextBar", () => {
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
});
