/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  EllipsisCodeCell,
  RecordPayloadCell,
} from "@/modules/data-ingestion/components/RecordDisplayCells";

describe("record display cells", () => {
  it("keeps stable record IDs on one line instead of wrapping character by character", () => {
    const value = "70974af6951797ae3c30654e145cc6bd";
    render(<EllipsisCodeCell value={value} />);

    const cell = screen.getByText(value);
    const wrapper = cell.closest(".ant-typography") ?? cell.parentElement;
    expect(wrapper).toHaveStyle({ whiteSpace: "nowrap" });
  });

  it("renders a compact payload preview instead of an unbounded JSON line", () => {
    render(
      <RecordPayloadCell
        value={{
          status: "出库中",
          note: "x".repeat(80),
        }}
      />,
    );

    const preview = screen.getByText(/出库中/);
    expect(preview.textContent).toContain("…");
    expect(preview.textContent?.length).toBeLessThan(100);
  });
});
