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
import { transformPrecisionSafeJSONRequest } from "@/framework/request/precision-safe-json";
import type { ObjectInstanceEditorTarget } from "../contracts/instance-editor";
import { ObjectInstanceEditorModal } from "./ObjectInstanceEditorModal";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("@/framework/request/http", () => ({ http }));

const path = "/bkn-backend/v1/knowledge-networks/kn/object-types/device/instances";
const original = { site: "A", serial: "9007199254740993", name: "Pump", enabled: false };
const result = { data: { primary_key_values: { site: "A", serial: original.serial } } };
const anyValue: unknown = expect.anything();
const field = (name: string, type: string, primaryKey = false) => ({
  name,
  display_name: name,
  type,
  primary_key: primaryKey,
  required: primaryKey,
  editable: !primaryKey,
});

function openEditor(target: ObjectInstanceEditorTarget) {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(
    <App>
      <ObjectInstanceEditorModal
        networkId="kn"
        branch="draft"
        target={target}
        onSaved={onSaved}
        onClose={onClose}
      />
    </App>,
  );
  return { onSaved, onClose };
}

// Ant Design may insert a space between two Chinese characters.
function buttonName(key: "common.save" | "common.delete") {
  return (name: string) => name.replace(/\s/g, "") === i18n.t(key).replace(/\s/g, "");
}

function save() {
  fireEvent.click(screen.getByRole("button", { name: buttonName("common.save") }));
}

describe("ObjectInstanceEditorModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    http.get.mockResolvedValue({
      data: {
        object_type_id: "device",
        object_type_name: "Device",
        primary_keys: ["site", "serial"],
        fields: [
          field("site", "string", true),
          field("serial", "integer", true),
          field("name", "string"),
          field("enabled", "boolean"),
        ],
        can_create: true,
        can_update: true,
        can_delete: true,
      },
    });
  });

  it("creates from model properties, preserving large numeric keys and false", async () => {
    http.post.mockResolvedValue(result);
    const { onSaved } = openEditor({ mode: "create", objectTypeId: "device", defaults: original });
    await screen.findByDisplayValue("Pump");
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(http.get).toHaveBeenCalledWith(
      path + "/schema",
      expect.objectContaining({
        params: { branch: "draft" },
      }),
    );
    expect(http.post).toHaveBeenCalledWith(path, expect.anything(), expect.anything());
    const body = transformPrecisionSafeJSONRequest(http.post.mock.calls[0][1]);
    expect(body).toContain('"serial":9007199254740993');
    expect(body).toContain('"enabled":false');
  });

  it("locks the original keys, submits one guarded patch and reports enqueue warnings", async () => {
    let finish!: () => void;
    http.patch.mockReturnValue(
      new Promise((resolve) => {
        finish = () =>
          resolve({
            data: { ...result.data, event_warning: "instance_event_not_queued" },
          });
      }),
    );
    const { onSaved, onClose } = openEditor({ mode: "edit", objectTypeId: "device", original });
    const input = await screen.findByDisplayValue("Pump");
    expect(screen.getByDisplayValue<HTMLInputElement>("A").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: buttonName("common.delete") })).toBeNull();
    fireEvent.change(input, { target: { value: "Motor" } });
    save();
    save();
    await waitFor(() => expect(http.patch).toHaveBeenCalledOnce());
    expect(http.patch).toHaveBeenCalledWith(
      path,
      {
        branch: "draft",
        primary_key_values: { site: "A", serial: anyValue },
        properties: { name: "Motor" },
        expected_current_values: { name: "Pump" },
      },
      expect.anything(),
    );
    finish();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "update",
        eventWarning: "instance_event_not_queued",
      }),
    );
    expect(http.patch).toHaveBeenCalledOnce();
  });

  it("keeps the user's changes after a conflict", async () => {
    http.patch.mockRejectedValue(new Error("Conflict 409"));
    const { onSaved, onClose } = openEditor({ mode: "edit", objectTypeId: "device", original });
    fireEvent.change(await screen.findByDisplayValue("Pump"), { target: { value: "Motor" } });
    save();
    await screen.findByText("Conflict 409");
    expect(screen.getByDisplayValue("Motor")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("refuses a delete with an incomplete identity", async () => {
    openEditor({ mode: "delete", objectTypeId: "device", original: { site: "A" } });
    await screen.findByText(i18n.t("knowledgeNetwork.instanceEditorMissingIdentity"));
    expect(screen.queryByRole("button", { name: buttonName("common.delete") })).toBeNull();
    expect(http.delete).not.toHaveBeenCalled();
  });

  it("waits for confirmation before deleting by the complete original key", async () => {
    http.delete.mockResolvedValue(result);
    const { onSaved } = openEditor({ mode: "delete", objectTypeId: "device", original });
    const button = await screen.findByRole("button", { name: buttonName("common.delete") });
    expect(http.delete).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(http.delete).toHaveBeenCalledWith(
      path,
      expect.objectContaining({
        data: { branch: "draft", primary_key_values: { site: "A", serial: anyValue } },
      }),
    );
  });
});
