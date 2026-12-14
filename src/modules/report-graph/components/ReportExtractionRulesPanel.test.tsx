/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReportGraphRuleCatalog } from "@/modules/report-graph/types/report-graph";

const mocks = vi.hoisted(() => ({
  getRules: vi.fn(),
  messageError: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => {
  const message = {
    error: mocks.messageError,
  };
  return {
    useAppServices: () => ({ message }),
  };
});

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: {
    getRules: mocks.getRules,
  },
}));

import { ReportExtractionRulesPanel } from "@/modules/report-graph/components/ReportExtractionRulesPanel";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function catalog(name: string): ReportGraphRuleCatalog {
  return {
    precedence: ["explicit_user", "default", "builtin_fallback"],
    effective: {
      source: "default",
      rule_profile_id: "",
      version: `version-${name}`,
      checksum: `checksum-${name}`,
      name,
      content: `content-${name}`,
    },
    default: {
      source: "default",
      rule_profile_id: "",
      version: `version-${name}`,
      checksum: `checksum-${name}`,
      name,
      content: `content-${name}`,
    },
    user_profiles: [],
  };
}

describe("ReportExtractionRulesPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ignores a stale response after the data space changes", async () => {
    const first = deferred<ReportGraphRuleCatalog>();
    const second = deferred<ReportGraphRuleCatalog>();
    mocks.getRules.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const { rerender } = render(<ReportExtractionRulesPanel spaceId="space-a" />);
    rerender(<ReportExtractionRulesPanel spaceId="space-b" />);
    await waitFor(() => expect(mocks.getRules).toHaveBeenCalledTimes(2));

    await act(async () => {
      second.resolve(catalog("space-b rules"));
      await second.promise;
    });
    expect(await screen.findByText("space-b rules")).toBeInTheDocument();

    await act(async () => {
      first.resolve(catalog("space-a rules"));
      await first.promise;
    });
    await waitFor(() => {
      expect(screen.queryByText("space-a rules")).not.toBeInTheDocument();
    });
    expect(screen.getByText("space-b rules")).toBeInTheDocument();
    expect(screen.queryByText("content-space-b rules")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("reportGraph.rules.effectiveRules"));
    expect(await screen.findByText("content-space-b rules")).toBeInTheDocument();
  });
});
