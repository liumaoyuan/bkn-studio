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
  compileAdapterRuleDraft: vi.fn(),
  uploadRule: vi.fn(),
  messageError: vi.fn(),
  messageSuccess: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => {
  const message = {
    error: mocks.messageError,
    success: mocks.messageSuccess,
  };
  return {
    useAppServices: () => ({ message }),
  };
});

vi.mock("@/modules/report-graph/services/report-graph.service", () => ({
  reportGraphService: {
    getRules: mocks.getRules,
    compileAdapterRuleDraft: mocks.compileAdapterRuleDraft,
    uploadRule: mocks.uploadRule,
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

  it("compiles a natural-language rule into an adapter draft only after confirmation", async () => {
    mocks.getRules.mockResolvedValue({
      ...catalog("default rules"),
      user_profiles: [
        {
          id: "rule-nl",
          name: "射击公告自然语言规则",
          file_name: "rules.md",
          media_type: "text/markdown",
          checksum: "rule-checksum",
          version: "user-rule-rule-nl-v1",
          active: false,
          priority: 0,
          created_by: "analyst",
          created_at: "2026-12-10T00:00:00Z",
          updated_at: "2026-12-10T00:00:00Z",
          content: "公告编号：MyNo",
          rule_format: "natural_language",
        },
      ],
    });
    mocks.compileAdapterRuleDraft.mockResolvedValue({
      adapter: "shooting_bulletin",
      application_mode: "extend",
      document: { kind: "adapter_rule" },
      content: "schema_version: '1'\nkind: adapter_rule\n",
      checksum: "draft-checksum",
      warnings: ["请人工确认"],
      requires_confirmation: true,
      recognized_items: 1,
      source_rule: {
        profile_id: "rule-nl",
        version: "user-rule-rule-nl-v1",
        checksum: "rule-checksum",
        name: "射击公告自然语言规则",
      },
    });
    mocks.uploadRule.mockResolvedValue({
      id: "uploaded-adapter",
    });

    render(<ReportExtractionRulesPanel spaceId="space-a" />);
    fireEvent.click(await screen.findByText("reportGraph.rules.userProfiles"));
    fireEvent.click(await screen.findByText("reportGraph.rules.compileAdapterDraft"));
    expect(await screen.findByText("reportGraph.rules.adapterDraftTitle")).toBeInTheDocument();
    expect(screen.getByText("请人工确认")).toBeInTheDocument();
    expect(mocks.uploadRule).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("reportGraph.rules.confirmAdapterDraft"));
    await waitFor(() => expect(mocks.uploadRule).toHaveBeenCalledTimes(1));
    const uploaded = mocks.uploadRule.mock.calls[0][0] as File;
    expect(uploaded.name).toContain("adapter-rule.yaml");
  });
});
