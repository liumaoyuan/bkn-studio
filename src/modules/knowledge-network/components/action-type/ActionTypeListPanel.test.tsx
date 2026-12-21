/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, expect, it, vi } from "vitest";
import { ActionTypeListPanel } from "./ActionTypeListPanel";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("../../services/action-type.service", () => ({
  listFixedActionTypes: vi.fn(async () => [
    { id: "builtin:create_object_type", parameters: [] },
    { id: "builtin:delete_instance:orders", object_type_id: "orders", object_type_name: "Orders",
      parameters: [{ name: "order_id", required: true, primary_key: true, type: "string" }] },
  ]),
}));

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
});

it("lists global and bound actions with no manual creation entry", async () => {
  render(<ActionTypeListPanel networkId="network-1" />);
  expect(await screen.findByText("Orders")).toBeTruthy();
  expect(screen.getByText("knowledgeNetwork.fixedAction_create_object_type")).toBeTruthy();
  expect(screen.getByText("order_id *")).toBeTruthy();
  expect(screen.queryByText("knowledgeNetwork.actionTypeCreateTitle")).toBeNull();
});

it("opens parameter details only through the row's details button", async () => {
  render(<ActionTypeListPanel networkId="network-1" />);
  const cell = await screen.findByText("Orders");
  const row = within(cell.closest("tr")!);
  expect(row.getAllByRole("button")).toHaveLength(1);
  fireEvent.click(cell);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("knowledgeNetwork.fixedKey")).toBeNull();

  fireEvent.click(row.getByRole("button", { name: "common.viewDetails" }));
  const drawer = within(await screen.findByRole("dialog"));
  expect(drawer.getByText("builtin:delete_instance:orders")).toBeTruthy();
  expect(drawer.getByText("knowledgeNetwork.fixedKey")).toBeTruthy();
  expect(drawer.getByText("string")).toBeTruthy();
});
