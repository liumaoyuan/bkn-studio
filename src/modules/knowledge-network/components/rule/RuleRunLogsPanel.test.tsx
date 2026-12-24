/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RuleRunLogsPanel } from "@/modules/knowledge-network/components/rule/RuleRunLogsPanel";
import type { RuleRunLog } from "@/modules/knowledge-network/types/rule";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/framework/request/error-message", () => ({
  extractRequestErrorMessage: () => "request failed",
}));

const listRunLogsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/rule.service", () => ({
  listKnowledgeNetworkRuleRunLogs: listRunLogsMock,
}));

const LOGS: RuleRunLog[] = [
  {
    accountId: "user-1",
    accountType: "user",
    actionKind: "update_property",
    branch: "main",
    branchIndex: 0,
    createTime: 1_700_000_000_000,
    id: "log-1",
    instanceDisplay: "ORDER-1024",
    instanceId: "ORDER-1024",
    knId: "kn-1",
    matched: true,
    objectTypeId: "ot-1",
    ruleId: "rule-1",
    ruleName: "High value",
    ruleVersion: 3,
    status: "succeeded",
    triggerEvent: "update",
    triggerId: "trigger-1",
    triggerSource: "instance_crud",
    updateTime: 1_700_000_000_000,
  },
  {
    branch: "main",
    branchIndex: -1,
    createTime: 1_700_000_060_000,
    id: "log-2",
    instanceDisplay: "ORDER-1025",
    instanceId: "ORDER-1025",
    knId: "kn-1",
    matched: false,
    objectTypeId: "ot-1",
    ruleId: "rule-1",
    ruleName: "High value",
    ruleVersion: 3,
    status: "unmatched",
    triggerEvent: "create",
    triggerId: "trigger-2",
    triggerSource: "instance_crud",
    updateTime: 1_700_000_060_000,
  },
];

describe("RuleRunLogsPanel", () => {
  beforeEach(() => {
    listRunLogsMock.mockReset();
    // antd's responsive table probe needs matchMedia, which jsdom does not implement.
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }));
  });

  it("renders the runs of the rule", async () => {
    listRunLogsMock.mockResolvedValue({ entries: LOGS, totalCount: LOGS.length });

    render(<RuleRunLogsPanel networkId="kn-1" ruleId="rule-1" />);

    expect(await screen.findByText("ORDER-1024")).toBeTruthy();
    expect(screen.getByText("ORDER-1025")).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.ruleRunLogStatusSucceeded")).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.ruleRunLogStatusUnmatched")).toBeTruthy();
    expect(listRunLogsMock).toHaveBeenCalledWith(
      "kn-1",
      "rule-1",
      { page: 1, pageSize: 10, status: undefined },
      { skipErrorToast: true },
    );
  });

  it("switches to a whole chain and explains a suppressed repeat", async () => {
    const root = { ...LOGS[0], chainId: "root", depth: 1 };
    const child = {
      ...root,
      id: "log-3",
      ruleId: "rule-2",
      ruleName: "Related rule",
      depth: 2,
      parentRunId: root.id,
      status: "skipped",
      skipReason: "duplicate_rule_instance",
    };
    listRunLogsMock
      .mockResolvedValueOnce({ entries: [root], totalCount: 1 })
      .mockResolvedValue({ entries: [root, child], totalCount: 2 });
    render(<RuleRunLogsPanel networkId="kn-1" ruleId="rule-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /knowledgeNetwork.chainView/ }));
    expect(await screen.findByText(/Related rule/)).toBeTruthy();
    expect(screen.getByText("knowledgeNetwork.chainSkip_duplicate_rule_instance")).toBeTruthy();
    expect(listRunLogsMock).toHaveBeenLastCalledWith(
      "kn-1",
      "rule-1",
      expect.objectContaining({ chainId: "root", page: 1 }),
      { skipErrorToast: true },
    );
  });

  it("shows the request error instead of an empty table", async () => {
    listRunLogsMock.mockRejectedValue(new Error("boom"));

    render(<RuleRunLogsPanel networkId="kn-1" ruleId="rule-1" />);

    expect(await screen.findByText("request failed")).toBeTruthy();
  });
});
