/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "antd";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/app/locales/i18n";
import { InstanceEditorModal } from "./InstanceEditorModal";

if (typeof window.matchMedia !== "function") {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  link: vi.fn(),
  targets: vi.fn(),
}));
vi.mock("@/framework/request/http", () => ({
  http: {
    get: mocks.get,
    post: mocks.post,
    patch: mocks.patch,
    delete: mocks.delete,
  },
}));
vi.mock("@/modules/knowledge-network/services/instance-edit.service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/modules/knowledge-network/services/instance-edit.service")
    >();
  return {
    ...actual,
    linkInstanceRelation: mocks.link,
    loadRelationTargets: mocks.targets,
  };
});

const path = "/bkn-backend/v1/knowledge-networks/kn/object-types/device/instances";
const node = {
  id: "D-1",
  label: "Pump",
  objectTypeId: "device",
  objectTypeName: "Device",
  row: {
    device_id: "D-1",
    name: "Pump",
    site_id: "S-1",
  },
};
const field = (name: string, type: string, primaryKey = false, editable = true) => ({
  name,
  display_name: name,
  type,
  primary_key: primaryKey,
  required: primaryKey,
  editable: editable && !primaryKey,
});

function saveButton() {
  return screen.getByRole("button", {
    name: (name) => name.replace(/\s/g, "") === i18n.t("common.save").replace(/\s/g, ""),
  });
}

describe("workspace InstanceEditorModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.get.mockResolvedValue({
      data: {
        object_type_id: "device",
        object_type_name: "Device",
        primary_keys: ["device_id"],
        fields: [
          field("device_id", "string", true),
          field("name", "string"),
          field("site_id", "string"),
        ],
        can_create: true,
        can_update: true,
        can_delete: true,
      },
    });
  });

  it("creates through the unified instance API", async () => {
    mocks.post.mockResolvedValue({
      data: {
        primary_key_values: { device_id: "D-2" },
        properties: { device_id: "D-2", name: "Motor" },
      },
    });
    const onSaved = vi.fn();
    render(
      <App>
        <InstanceEditorModal
          networkId="kn"
          relation={null}
          state={{ mode: "create", objectTypeId: "device", objectTypeName: "Device" }}
          onClose={() => undefined}
          onSaved={onSaved}
        />
      </App>,
    );

    fireEvent.change(await screen.findByLabelText(/device_id/), {
      target: { value: "D-2" },
    });
    fireEvent.change(screen.getByLabelText(/^name/), {
      target: { value: "Motor" },
    });
    fireEvent.click(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(mocks.get).toHaveBeenCalledWith(path + "/schema", expect.anything());
    expect(mocks.post).toHaveBeenCalledWith(
      path,
      {
        branch: "main",
        properties: { device_id: "D-2", name: "Motor" },
      },
      expect.anything(),
    );
    expect(mocks.get.mock.calls.some(([url]) => String(url).includes("/vega-backend/"))).toBe(
      false,
    );
  });

  it("updates with the original primary key and expected current values", async () => {
    mocks.patch.mockResolvedValue({
      data: {
        primary_key_values: { device_id: "D-1" },
        previous_values: { name: "Pump" },
        updated_properties: { name: "Motor" },
      },
    });
    const onSaved = vi.fn();
    render(
      <App>
        <InstanceEditorModal
          networkId="kn"
          relation={null}
          state={{ mode: "edit", node }}
          onClose={() => undefined}
          onSaved={onSaved}
        />
      </App>,
    );

    const input = await screen.findByDisplayValue("Pump");
    expect(screen.getByDisplayValue("D-1")).toBeDisabled();
    fireEvent.change(input, { target: { value: "Motor" } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(mocks.patch).toHaveBeenCalledWith(
      path,
      {
        branch: "main",
        primary_key_values: { device_id: "D-1" },
        properties: { name: "Motor" },
        expected_current_values: { name: "Pump" },
      },
      expect.anything(),
    );
    expect(mocks.patch.mock.calls.some(([url]) => String(url).includes("/vega-backend/"))).toBe(
      false,
    );
  });

  it("links a relation through the unified update API", async () => {
    mocks.link.mockResolvedValue({
      networkId: "kn", relationTypeId: "device_at_site", relationName: "Located at",
      currentNodeIsSource: true, localFields: ["site_id"], remoteFields: ["site_id"],
      write: "local", local: { primaryKeys: ["device_id"] },
      target: { id: "site", name: "Site", primaryKeys: ["site_id"] },
      schema: {
        networkId: "kn", branch: "main", objectTypeId: "device", canUpdate: true,
        primaryKeys: ["device_id"],
        fields: [
          { name: "device_id", type: "string", primaryKey: true, editable: false },
          { name: "site_id", type: "string", primaryKey: false, editable: true },
        ],
      },
    });
    mocks.targets.mockResolvedValue({
      rows: [{ id: "S-2", label: "Site B", code: "S-2", previous: "S-1",
        row: { site_id: "S-2" }, linked: false, unavailable: false }],
      more: false,
    });
    mocks.patch.mockResolvedValue({
      data: {
        primary_key_values: { device_id: "D-1" },
        previous_values: { site_id: "S-1" },
        updated_properties: { site_id: "S-2" },
      },
    });
    const onSaved = vi.fn();
    render(
      <App>
        <InstanceEditorModal
          networkId="kn"
          relation={{ relationTypeId: "device_at_site", node }}
          state={null}
          onClose={() => undefined}
          onSaved={onSaved}
        />
      </App>,
    );

    await screen.findByText(/Located at/);
    fireEvent.click(await screen.findByText("Site B"));
    const action = i18n.t("knowledgeNetwork.instanceEditorLinkAdd");
    const clickAction = (label: string) => fireEvent.click(screen.getByRole("button", {
      name: (name) => name.replace(/\s/g, "") === label.replace(/\s/g, ""),
    }));
    clickAction(action);
    expect(mocks.patch).not.toHaveBeenCalled();
    clickAction(i18n.t("knowledgeNetwork.linkConfirm", { action }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(mocks.patch).toHaveBeenCalledWith(
      path,
      {
        branch: "main",
        primary_key_values: { device_id: "D-1" },
        properties: { site_id: "S-2" },
        expected_current_values: { site_id: "S-1" },
      },
      expect.anything(),
    );
  });

  describe("customer-side confirmation", () => {
    const customer = {
      id: "customer-CUST002", label: "李四", objectTypeId: "customer", objectTypeName: "客户",
      row: { customer_id: "CUST002" },
    };
    function order(id: string, previous: string, linked = false) {
      return { id, label: id, code: id, previous, linked, unavailable: false,
        row: { order_id: id, customer_id: previous } };
    }
    function open(bridge = false) {
      mocks.link.mockResolvedValue({
        networkId: "kn", relationTypeId: "r", relationName: "属于客户",
        currentNodeIsSource: false, localFields: ["customer_id"],
        remoteFields: [bridge ? "order_id" : "customer_id"],
        write: bridge ? "bridge" : "remote",
        local: { id: "customer", primaryKeys: ["customer_id"] },
        target: { id: "order", name: "订单", primaryKeys: ["order_id"] },
        schema: bridge ? undefined : {
          networkId: "kn", branch: "main", objectTypeId: "order", canUpdate: true,
          primaryKeys: ["order_id"],
          fields: [
            { name: "order_id", type: "string", primaryKey: true, editable: false },
            { name: "customer_id", type: "string", primaryKey: false, editable: true },
          ],
        },
      });
      const saved = vi.fn();
      render(<App><InstanceEditorModal networkId="kn" state={null}
        relation={{ relationTypeId: "r", node: customer }} onClose={vi.fn()} onSaved={saved} /></App>);
      return saved;
    }
    function clickButton(label: string) {
      fireEvent.click(screen.getByRole("button", {
        name: (name) => name.replace(/\s/g, "") === label.replace(/\s/g, ""),
      }));
    }

    it("submits both pages only after review and preserves each order's own guard", async () => {
      mocks.targets.mockResolvedValueOnce({ rows: [order("ORD001", "CUST001")], more: true })
        .mockResolvedValueOnce({ rows: [order("ORD029", "CUST004")], more: false });
      mocks.patch.mockResolvedValue({ data: {} });
      const saved = open();
      fireEvent.click(await screen.findByText("ORD001"));
      clickButton(i18n.t("knowledgeNetwork.linkNext"));
      fireEvent.click(await screen.findByText("ORD029"));
      const action = i18n.t("knowledgeNetwork.instanceEditorLinkAdd");
      clickButton(action);
      expect(mocks.patch).not.toHaveBeenCalled();
      clickButton(i18n.t("knowledgeNetwork.linkConfirm", { action }));
      await waitFor(() => expect(saved).toHaveBeenCalledOnce());
      expect(mocks.patch).toHaveBeenCalledTimes(2);
      for (const [orderId, previous] of [["ORD001", "CUST001"], ["ORD029", "CUST004"]]) {
        expect(mocks.patch).toHaveBeenCalledWith(
          "/bkn-backend/v1/knowledge-networks/kn/object-types/order/instances",
          { branch: "main", primary_key_values: { order_id: orderId },
            properties: { customer_id: "CUST002" }, expected_current_values: { customer_id: previous } },
          expect.anything(),
        );
      }
    });

    it.each([false, true])("changes only the bridge in the original direction (unlink=%s)", async (unlink) => {
      mocks.targets.mockResolvedValueOnce({ rows: [order("ORD029", "", unlink)], more: false });
      mocks.post.mockResolvedValue({ data: {} });
      const saved = open(true);
      fireEvent.click(await screen.findByText("ORD029"));
      const action = i18n.t(unlink ? "knowledgeNetwork.linkUnlink" : "knowledgeNetwork.instanceEditorLinkAdd");
      clickButton(action);
      if (unlink) {
        expect(mocks.post).not.toHaveBeenCalled();
        clickButton(i18n.t("knowledgeNetwork.linkConfirm", { action }));
      }
      await waitFor(() => expect(saved).toHaveBeenCalledOnce());
      expect(mocks.patch).not.toHaveBeenCalled();
      expect(mocks.post).toHaveBeenCalledExactlyOnceWith(
        "/bkn-backend/v1/knowledge-networks/kn/relation-instances/r/" + (unlink ? "unlink" : "link"),
        { source: { order_id: "ORD029" }, target: { customer_id: "CUST002" } },
        expect.anything(),
      );
    });
  });

  it("only reports the actual initialization error", async () => {
    mocks.link.mockRejectedValueOnce(new Error("Protected field"));
    render(
      <App>
        <InstanceEditorModal networkId="kn" relation={{ relationTypeId: "r", node }}
          state={null} onClose={vi.fn()} onSaved={vi.fn()} />
      </App>,
    );
    await screen.findByText(/Protected field/);
    expect(screen.queryByText(i18n.t("knowledgeNetwork.instanceEditorLinkUnmapped"))).toBeNull();
  });

  it("deletes by the complete original key through the unified API", async () => {
    mocks.delete.mockResolvedValue({
      data: { primary_key_values: { device_id: "D-1" } },
    });
    const onSaved = vi.fn();
    render(
      <App>
        <InstanceEditorModal
          networkId="kn"
          relation={null}
          state={{ mode: "edit", node }}
          onClose={() => undefined}
          onSaved={onSaved}
        />
      </App>,
    );

    await screen.findByDisplayValue("Pump");
    const deleteButtons = () =>
      screen.getAllByRole("button", {
        name: (name) => name.replace(/\s/g, "") === i18n.t("common.delete").replace(/\s/g, ""),
      });
    fireEvent.click(deleteButtons()[0]);
    await waitFor(() => expect(deleteButtons().length).toBeGreaterThan(1));
    fireEvent.click(deleteButtons().at(-1)!);
    await waitFor(() =>
      expect(mocks.delete).toHaveBeenCalledWith(
        path,
        expect.objectContaining({
          data: {
            branch: "main",
            primary_key_values: { device_id: "D-1" },
          },
        }),
      ),
    );
    expect(onSaved).toHaveBeenCalledOnce();
  });
});
