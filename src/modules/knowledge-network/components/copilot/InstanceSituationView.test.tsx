/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";

import { InstanceSituationView } from "./InstanceSituationView";

describe("InstanceSituationView", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: class {
        disconnect() {}
        observe() {}
        unobserve() {}
      },
    });
  });

  it("renders ship markers at evidence positions and selects their node", () => {
    const onSelectNode = vi.fn();
    render(
      <InstanceSituationView
        backgroundImageUrl="/studio/_demo_data/annotated/port.jpg"
        frameLabel="第 1/12 帧 · 2026-06-01 10:00"
        markers={[
          {
            activity: "补给检修",
            annotationHeight: 1760,
            annotationWidth: 1852,
            bbox: { height: 176, width: 185.2, x: 370.4, y: 880 },
            currentFrame: true,
            id: "marker-1",
            label: "D-203",
            nodeId: "ship-D203",
          },
        ]}
        observedShipCount={1}
        onSelectNode={onSelectNode}
        totalShipCount={12}
      />,
    );

    const marker = screen.getByRole("button", { name: "D-203 · 补给检修" });
    expect(marker).toHaveAttribute("data-current-frame", "true");
    expect(marker).toHaveStyle({ left: "25%", top: "55%" });
    fireEvent.click(marker);
    expect(onSelectNode).toHaveBeenCalledWith("ship-D203");
  });

  it("supports button, wheel zoom and large-view mode", () => {
    const onNext = vi.fn();
    const onPlayPause = vi.fn();
    const onPrevious = vi.fn();
    render(
      <InstanceSituationView
        backgroundImageUrl="/studio/_demo_data/annotated/port.jpg"
        canGoNext
        canGoPrevious
        frameLabel="第 1/12 帧"
        markers={[]}
        onNext={onNext}
        onPlayPause={onPlayPause}
        onPrevious={onPrevious}
        observedShipCount={0}
        onSelectNode={vi.fn()}
        playing={false}
        totalShipCount={12}
      />,
    );

    expect(screen.getByText("100%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "放大" }));
    expect(screen.getByText("120%")).toBeInTheDocument();
    fireEvent.wheel(screen.getByTestId("situation-viewport"), { deltaY: -100 });
    expect(screen.getByText("140%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "缩小" }));
    expect(screen.getByText("120%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "大图查看" }));
    expect(screen.getByRole("button", { name: "退出大图" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "播放" }));
    expect(onPlayPause).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: " " });
    expect(onPlayPause).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(onPrevious).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
