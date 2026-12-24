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
  initReactI18next: { type: "3rdParty", init: vi.fn() },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("../../services/object-type.service", () => ({
  listKnowledgeNetworkObjectTypes: vi.fn(() =>
    Promise.resolve([
      { id: "other", name: "Orders", icon: "team", color: "#cc3300" },
      { id: "orders", name: "Orders", icon: "shop", color: "#008577" },
    ]),
  ),
}));

vi.mock("../shared/ResourceIconSelect", () => ({
  renderResourceIcon: (icon?: string) => <span data-testid={`resource-icon-${icon}`} />,
}));

vi.mock("../../services/action-type.service", () => ({
  listFixedActionTypes: vi.fn(() =>
    Promise.resolve([
      { id: "builtin:create_object_type", parameters: [] },
      {
        id: "builtin:create_instance:orders",
        object_type_id: "orders",
        object_type_name: "Orders",
        parameters: ["amount", "status", "customer", "address", "owner", "notes"].map((name) => ({
          name,
          required: name === "owner",
          type: "string",
        })),
      },
      {
        id: "builtin:delete_instance:orders",
        object_type_id: "orders",
        object_type_name: "Orders",
        parameters: [{ name: "order_id", required: true, primary_key: true, type: "string" }],
      },
    ]),
  ),
}));

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
});

it("uses the object's icon and background color by ID even with duplicate names", async () => {
  render(<ActionTypeListPanel networkId="network-1" />);
  const sidebar = within(screen.getByRole("complementary"));
  const icon = await sidebar.findByTestId("resource-icon-shop");
  expect(icon.parentElement).toHaveStyle({ backgroundColor: "#008577" });
  expect(sidebar.queryByTestId("resource-icon-team")).toBeNull();
});

it("pins global actions and switches the table to one object type at a time", async () => {
  render(<ActionTypeListPanel networkId="network-1" />);
  const sidebar = within(screen.getByRole("complementary"));
  const orders = await sidebar.findByRole("button", { name: /Orders/ });
  const global = sidebar.getByRole("button", { name: /knowledgeNetwork.fixedGlobal/ });
  expect(global.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("knowledgeNetwork.fixedAction_create_object_type")).toBeTruthy();
  expect(screen.queryByText("order_id *")).toBeNull();
  expect(screen.queryByText("knowledgeNetwork.actionTypeCreateTitle")).toBeNull();

  fireEvent.click(orders);
  expect(orders.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("order_id *")).toBeTruthy();
  expect(screen.queryByText("knowledgeNetwork.fixedAction_create_object_type")).toBeNull();
  fireEvent.change(screen.getByPlaceholderText("knowledgeNetwork.fixedSearch"), {
    target: { value: "delete" },
  });
  expect(screen.queryByText("knowledgeNetwork.fixedAction_create_instance")).toBeNull();
  expect(screen.getByText("order_id *")).toBeTruthy();
  fireEvent.change(sidebar.getByRole("textbox"), { target: { value: "missing" } });
  expect(sidebar.queryByRole("button", { name: /Orders/ })).toBeNull();
  fireEvent.click(global);
  expect(screen.getByText("knowledgeNetwork.fixedAction_create_object_type")).toBeTruthy();
});

it("shows every input and required marker without opening the drawer", async () => {
  render(<ActionTypeListPanel networkId="network-1" />);
  fireEvent.click(await screen.findByRole("button", { name: /Orders/ }));
  const row = within(
    screen.getByText("knowledgeNetwork.fixedAction_create_instance").closest("tr")!,
  );
  for (const label of ["amount", "status", "customer", "address", "owner *", "notes"]) {
    expect(row.getByText(label)).toBeTruthy();
  }
  expect(row.queryByText("+2")).toBeNull();
});

it("opens parameter details only through the row's details button", async () => {
  render(<ActionTypeListPanel networkId="network-1" />);
  fireEvent.click(await screen.findByRole("button", { name: /Orders/ }));
  const cell = screen.getByText("knowledgeNetwork.fixedAction_delete_instance");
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
