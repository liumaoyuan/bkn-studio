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
      relationTypeId: "device_at_site",
      relationName: "Located at",
      targetObjectTypeId: "site",
      targetObjectTypeName: "Site",
      currentNodeIsSource: true,
      localField: "site_id",
      remoteField: "site_id",
    });
    mocks.targets.mockResolvedValue([{ id: "S-2", label: "Site B", value: "S-2" }]);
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
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText("Site B"));
    fireEvent.click(saveButton());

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
