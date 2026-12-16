/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import "@/app/locales/i18n";

import { InstanceEvidenceCard } from "./InstanceEvidenceCard";

describe("InstanceEvidenceCard", () => {
  it("renders the evidence image and positions its bbox on the annotation canvas", () => {
    render(
      <InstanceEvidenceCard
        evidence={{
          activity: "出航准备",
          annotationHeight: 1760,
          annotationWidth: 1852,
          bbox: { height: 176, width: 185.2, x: 370.4, y: 880 },
          confidence: 0.91,
          eventName: "出航准备",
          eventType: "状态变更",
          frameId: "frame-12",
          fromLocationId: "",
          imageHeight: 1760,
          imageFile: "annotated/port.jpg",
          imageUrl: "/studio/_demo_data/annotated/port.jpg",
          imageWidth: 2572,
          movementState: "靠泊",
          observedAt: "2026-06-12T10:00:00+08:00",
          subLocation: "南部主码头",
          toLocationId: "LOC-SOUTH_QUAY",
        }}
        locationLabel="南部主码头"
        nodeLabel="D-203"
      />,
    );

    expect(screen.getByRole("img", { name: "证据影像" })).toHaveAttribute(
      "src",
      "/studio/_demo_data/annotated/port.jpg",
    );
    expect(screen.getByTestId("instance-evidence-bbox")).toHaveStyle({
      left: "25%",
      top: "55%",
    });
    expect(screen.getByText("状态变更 · 出航准备")).toBeInTheDocument();
    expect(screen.getByText("0.91")).toBeInTheDocument();
  });
});
