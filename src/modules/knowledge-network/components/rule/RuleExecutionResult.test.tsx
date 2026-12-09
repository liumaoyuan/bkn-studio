/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RuleExecutionResult } from "@/modules/knowledge-network/components/rule/RuleExecutionResult";
import type { RuleExecuteResult } from "@/modules/knowledge-network/types/rule";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      addEventListener: () => undefined,
      addListener: () => undefined,
      dispatchEvent: () => false,
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: () => undefined,
      removeListener: () => undefined,
    }),
    writable: true,
  });
});

const UPDATE_RESULT: RuleExecuteResult = {
  accepted: 0,
  failed: 0,
  indexName: "idx",
  matched: 1,
  mode: "single",
  objectTypeId: "ot1",
  partial: 0,
  results: [
    {
      action: {
        kind: "update_property",
        status: "succeeded",
        updateTotal: 1,
        updates: [
          {
            instanceDisplay: "o-1",
            instanceId: "o-1",
            objectTypeId: "ot1",
            properties: [{ previous: 1500, property: "amount", value: 2000, warning: undefined }],
            status: "succeeded",
            targetKind: "subject",
          },
        ],
      },
      branchIndex: 0,
      instanceDisplay: "o-1",
      instanceId: "o-1",
      matched: true,
      objectTypeId: "ot1",
    },
  ],
  ruleId: "rule-1",
  ruleVersion: 1,
  scanned: 1,
  skipped: 0,
  succeeded: 1,
  unmatched: 0,
};

const MIXED_RESULT: RuleExecuteResult = {
  accepted: 1,
  failed: 0,
  indexName: "idx",
  matched: 2,
  mode: "list",
  objectTypeId: "ot1",
  partial: 0,
  results: [
    UPDATE_RESULT.results[0],
    {
      action: {
        executionId: "exec-1",
        kind: "execute_operation",
        status: "accepted",
      },
      branchIndex: 0,
      instanceDisplay: "o-2",
      instanceId: "o-2",
      matched: true,
      objectTypeId: "ot1",
    },
    {
      branchIndex: -1,
      instanceDisplay: "o-3",
      instanceId: "o-3",
      matched: false,
      objectTypeId: "ot1",
    },
  ],
  ruleId: "rule-1",
  ruleVersion: 1,
  scanned: 3,
  skipped: 0,
  succeeded: 1,
  unmatched: 1,
};

describe("RuleExecutionResult", () => {
  it("reports every status count and marks asynchronous executions as accepted", () => {
    render(<RuleExecutionResult result={MIXED_RESULT} />);

    expect(screen.getByText("knowledgeNetwork.ruleExecuteScannedHint")).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.ruleExecuteAcceptedHint")).toBeTruthy();
    expect(
      screen.getAllByText("knowledgeNetwork.ruleExecuteStatusSucceeded").length,
    ).toBeGreaterThan(1);
    expect(
      screen.getAllByText("knowledgeNetwork.ruleExecuteStatusAccepted").length,
    ).toBeGreaterThan(1);
    expect(screen.getByText("o-3")).toBeTruthy();
  });

  it("shows the old and new value of an applied update", () => {
    render(<RuleExecutionResult result={UPDATE_RESULT} />);

    fireEvent.click(screen.getByRole("button", { name: /expand/i }));

    expect(screen.getByText("amount")).toBeTruthy();
    expect(screen.getByText("1500")).toBeTruthy();
    expect(screen.getByText("2000")).toBeTruthy();
  });
});
