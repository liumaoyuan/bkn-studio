/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { RuleListPanel } from "./RuleListPanel";

const getObjectType = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getKnowledgeNetworkObjectType: getObjectType,
}));
vi.mock("@/modules/knowledge-network/services/rule.service", () => ({
  deleteKnowledgeNetworkRules: vi.fn(),
  listKnowledgeNetworkRules: () =>
    Promise.resolve({
      totalCount: 1,
      entries: [
        {
          id: "logistics",
          name: "物流异常自动创建履约异常",
          branches: [
            {
              objectTypeId: "shipment",
              condition: {
                object_type_id: "shipment",
                field: "status",
                operation: "==",
                value: "异常",
              },
              action: {
                kind: "execute_operation",
                targetType: "action_type",
                actionTypeId: "builtin:create_instance:fulfillment_exception",
                parameters: [],
              },
            },
          ],
        },
      ],
    }),
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: vi.fn() },
  useTranslation: () => ({
    t: (key: string) =>
      key === "knowledgeNetwork.fixedAction_create_instance" ? "创建对象实例" : key,
  }),
}));
vi.mock("@/framework/context/use-app-services", () => {
  const services = { message: { error: vi.fn() }, modal: { confirm: vi.fn() } };
  return { useAppServices: () => services };
});
vi.mock("./RuleFormDrawer", () => ({ RuleFormDrawer: () => null }));
vi.mock("./RuleDetailModal", () => ({ RuleDetailModal: () => null }));
vi.mock("./RuleRunModal", () => ({ RuleRunModal: () => null }));
vi.mock("@/framework/ui/common/TablePaginationBar", () => ({ TablePaginationBar: () => null }));
vi.mock("@/framework/ui/common/AppButton", () => ({ AppButton: () => null }));

it("shows a late action target name in both rule columns", async () => {
  let resolveTarget!: (record: { name: string }) => void;
  const target = new Promise<{ name: string }>((resolve) => {
    resolveTarget = resolve;
  });
  getObjectType.mockImplementation((_network: string, id: string) =>
    id === "shipment" ? Promise.resolve({ name: "物流运单" }) : target,
  );

  render(<RuleListPanel networkId="demo" />);
  await waitFor(() => expect(getObjectType).toHaveBeenCalledWith("demo", "fulfillment_exception"));
  await act(async () => {
    resolveTarget({ name: "履约异常" });
    await target;
  });

  expect(await screen.findByText("履约异常 · 创建对象实例")).toBeTruthy();
  expect(screen.getByText("物流运单")).toBeTruthy();
  expect(screen.getByText("履约异常")).toBeTruthy();
  expect(screen.queryByText(/fulfillment_exception/)).toBeNull();
  expect(getObjectType).toHaveBeenCalledTimes(2);
});
