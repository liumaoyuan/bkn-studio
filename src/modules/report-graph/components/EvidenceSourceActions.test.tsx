/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { EvidenceSourceActions } from "@/modules/report-graph/components/EvidenceSourceActions";

describe("EvidenceSourceActions", () => {
  it("opens OCR/source text and the original report through real callbacks", () => {
    const onOpenText = vi.fn();
    const onOpenFile = vi.fn();
    render(
      <EvidenceSourceActions reportId="report-1" onOpenFile={onOpenFile} onOpenText={onOpenText} />,
    );

    fireEvent.click(screen.getByTestId("evidence-open-text"));
    fireEvent.click(screen.getByTestId("evidence-open-file"));

    expect(onOpenText).toHaveBeenCalledWith("report-1");
    expect(onOpenFile).toHaveBeenCalledWith("report-1");
  });
});
