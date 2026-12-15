/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";

import { InstanceSituationView } from "./InstanceSituationView";

describe("InstanceSituationView", () => {
  it("renders ship markers at evidence positions and selects their node", () => {
    const onSelectNode = vi.fn();
    render(
      <InstanceSituationView
        backgroundImageUrl="/studio/_demo_data/annotated/port.jpg"
        frameLabel="第 1/12 帧 · 2026-06-01 10:00"
        markers={[
          {
            activity: "补给检修",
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
});
