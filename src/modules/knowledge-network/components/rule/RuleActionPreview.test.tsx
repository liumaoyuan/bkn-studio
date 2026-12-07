/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RuleActionPreview } from "@/modules/knowledge-network/components/rule/RuleActionPreview";
import type { RuleActionPreview as RuleActionPreviewValue } from "@/modules/knowledge-network/types/rule";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("RuleActionPreview", () => {
  it("renders every update target with its previous and new values", () => {
    const action: RuleActionPreviewValue = {
      kind: "update_property",
      updates: [
        {
          instanceDisplay: "Invoice A",
          instanceId: "invoice-a",
          objectTypeId: "ot2",
          properties: [{ previous: "open", property: "status", value: "closed" }],
          relationDirection: "forward",
          relationTypeId: "rel-1",
          targetKind: "related",
        },
        {
          instanceDisplay: "Invoice B",
          instanceId: "invoice-b",
          objectTypeId: "ot2",
          properties: [{ previous: "open", property: "status", value: "closed" }],
          relationDirection: "forward",
          relationTypeId: "rel-1",
          targetKind: "related",
        },
      ],
      updateTotal: 5,
      updatesTruncated: true,
    };

    render(<RuleActionPreview action={action} />);

    expect(screen.getAllByText("knowledgeNetwork.ruleActionPreviewUpdateRelated")).toHaveLength(2);
    expect(screen.getByText("Invoice A")).toBeTruthy();
    expect(screen.getByText("Invoice B")).toBeTruthy();
    expect(screen.getAllByText("open")).toHaveLength(2);
    expect(screen.getAllByText("closed")).toHaveLength(2);
    expect(screen.getByText("knowledgeNetwork.ruleActionPreviewUpdateTruncated")).toBeTruthy();
  });

  it("reports when an update action has no target", () => {
    render(
      <RuleActionPreview
        action={{ kind: "update_property", updateTotal: 0, updates: [], updatesTruncated: false }}
      />,
    );

    expect(screen.getByText("knowledgeNetwork.ruleActionPreviewUpdateNone")).toBeTruthy();
  });
});
