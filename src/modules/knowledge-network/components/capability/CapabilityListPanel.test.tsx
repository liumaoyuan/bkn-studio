/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type {
  CapabilityBindingListResult,
  CapabilityBindingRecord,
} from "@/modules/knowledge-network/types/knowledge-network";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn<(options: { onOk: () => Promise<void> }) => void>(),
  deleteFunction:
    vi.fn<(record: CapabilityBindingRecord) => Promise<"deleted" | "cleanup_failed">>(),
  detach: vi.fn(),
  refresh: vi.fn(),
  navigate: vi.fn(),
  openFunction: vi.fn(),
  permissions: { current: [] as string[] },
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useLocation: () => ({ pathname: "/knowledge-network/kn-1/capabilities", search: "?kind=all" }),
  useNavigate: () => mocks.navigate,
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: { info: vi.fn(), success: vi.fn(), warning: vi.fn() },
    modal: { confirm: mocks.confirm },
    runtimeConfig: { currentUser: { permissions: mocks.permissions.current } },
  }),
}));

vi.mock("@/modules/knowledge-network/components/shared/usePersistentPageSize", () => ({
  usePersistentPageSize: () => [10, vi.fn()],
}));

vi.mock("@/modules/knowledge-network/components/capability/CapabilityMountModal", () => ({
  CapabilityMountModal: () => null,
}));

import { CapabilityListPanel, type CapabilitySectionKind } from "./CapabilityListPanel";

const emptyData: CapabilityBindingListResult = {
  boxes: [],
  entries: [],
  metadataAvailable: true,
  totalCount: 0,
};

const originalMatchMedia = window.matchMedia;

beforeAll(() => {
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

afterAll(() => {
  window.matchMedia = originalMatchMedia;
});

afterEach(() => {
  cleanup();
  mocks.confirm.mockReset();
  mocks.deleteFunction.mockReset();
  mocks.detach.mockReset();
  mocks.refresh.mockReset();
  mocks.navigate.mockReset();
  mocks.openFunction.mockReset();
  mocks.permissions.current = [];
});

function renderPanel(
  kind: CapabilitySectionKind,
  canModify = false,
  data: CapabilityBindingListResult = emptyData,
  onCreateFunction = vi.fn(),
  canDelete = false,
  canExecute = false,
) {
  return render(
    <CapabilityListPanel
      canDelete={canDelete}
      canExecute={canExecute}
      networkId="kn-1"
      canModify={canModify}
      data={data}
      kind={kind}
      onCreateFunction={onCreateFunction}
      onDeleteFunction={mocks.deleteFunction}
      onDetach={mocks.detach}
      onMount={vi.fn()}
      onOpenFunction={mocks.openFunction}
      onRefresh={mocks.refresh}
    />,
  );
}

function dataFor(kind: CapabilitySectionKind): CapabilityBindingListResult {
  return {
    ...emptyData,
    entries: [
      {
        boundAsBox: false,
        boxId: kind === "skill" ? "" : "box-1",
        boxName: kind === "skill" ? "" : "Demo box",
        branch: "main",
        capabilityId: "capability-1",
        capabilityType: kind === "skill" ? "skill" : kind === "mcp" ? "mcp_tool" : "function",
        comment: "",
        createTime: "2026-09-11",
        creatorName: "Tester",
        description: "",
        id: "binding-1",
        inputParameters: [],
        metadataType: kind === "api" ? "openapi" : kind === "function" ? "function" : "",
        name: "Visible capability",
        outputParameters: [],
        sources: [],
        status: "enabled",
        updateTime: "2026-09-11",
        updaterName: "Tester",
      },
    ],
    totalCount: 1,
  };
}

describe("Function signatures and test run", () => {
  it("separates input and output descriptions with commas and skips blank descriptions", () => {
    const data = dataFor("function");
    Object.assign(data.entries[0], {
      inputParameterDetails: [
        { name: "sku", description: "Product code " },
        { name: "hidden", description: "  " },
        { name: "location", description: "Warehouse" },
      ],
      outputParameterDetails: [
        { name: "total", description: "Stock" },
        { name: "reserved", description: "Reserved quantity" },
      ],
    });
    renderPanel("function", false, data);
    expect(screen.getByText("Product code, Warehouse")).toBeTruthy();
    expect(screen.getByText("Stock, Reserved quantity")).toBeTruthy();
  });

  it("shows descriptions only and never falls back to parameter names", () => {
    const data = dataFor("function");
    Object.assign(data.entries[0], {
      inputParameters: ["sku"],
      inputParameterDetails: [{ name: "sku", description: "Product code" }, { name: "secret" }],
      outputParameters: ["total"],
      outputParameterDetails: [{ name: "total", description: "Stock" }],
    });
    renderPanel("function", false, data);
    expect(screen.getByTitle("Product code")).toBeTruthy();
    expect(screen.getByTitle("Stock")).toBeTruthy();
    expect(screen.queryByText(/^(sku|total|secret)$/)).toBeNull();
    cleanup();
    delete data.entries[0].inputParameterDetails;
    data.entries[0].inputParameters.push("location");
    renderPanel("function", false, data);
    expect(screen.queryByText(/sku, location/)).toBeNull();
    expect(screen.getAllByTitle("-").length).toBeGreaterThan(0);
  });

  it.each([
    [true, "enabled", "binding", false],
    [false, "enabled", "binding", true],
    [true, "disabled", "binding", true],
    [true, "enabled", "", true],
  ] as const)("execute=%s status=%s binding=%s", (execute, status, id, disabled) => {
    const data = dataFor("function");
    Object.assign(data.entries[0], { id, status });
    renderPanel("function", false, data, vi.fn(), false, execute);
    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: "knowledgeNetwork.functionTest",
    });
    expect(button.disabled).toBe(disabled);
  });
});

describe("CapabilityListPanel restricted empty state", () => {
  it("describes a non-modifiable empty section without mount instructions", () => {
    renderPanel("function");

    expect(screen.getByText("knowledgeNetwork.capabilityNoVisibleFunctions")).not.toBeNull();
    expect(screen.queryByText("knowledgeNetwork.capabilityEmptyFunctions")).toBeNull();
    expect(screen.queryByText("knowledgeNetwork.capabilityMountFunctions")).toBeNull();
  });

  it("hides the mount action for the function section", () => {
    renderPanel("function", true);

    expect(screen.getByText("knowledgeNetwork.capabilityEmptyFunctions")).not.toBeNull();
    expect(screen.queryByText("knowledgeNetwork.capabilityMountFunctions")).toBeNull();
  });

  it.each(["function", "api"] as const)("shows tool counts only for APIs in %s", (kind) => {
    const data = dataFor(kind);
    data.boxes.push({
      boxId: "box-1",
      boxMissing: false,
      boxName: "kn_fn_demo",
      mountedTools: 1,
      totalTools: 3,
      unmountedTools: 2,
    });
    renderPanel(kind, true, data, vi.fn(), true);

    const banner = screen.queryByText("knowledgeNetwork.capabilityBoxTopUpTitle");
    const action = screen.queryByText("knowledgeNetwork.capabilityBoxTopUpAction");
    expect(Boolean(banner)).toBe(kind === "api");
    expect(Boolean(action)).toBe(kind === "api");
    if (kind === "function") {
      expect(screen.queryByRole("checkbox")).toBeNull();
    }
  });

  it("keeps the mount action for the other capability sections", () => {
    renderPanel("api", true);

    expect(screen.getByText("knowledgeNetwork.capabilityMountApis")).not.toBeNull();
  });

  it("hides detach-selected for the function section", () => {
    renderPanel("function", true, emptyData, vi.fn(), true);

    expect(screen.queryByText("knowledgeNetwork.capabilityDetachSelected")).toBeNull();
  });

  it("keeps detach-selected for the other capability sections", () => {
    renderPanel("api", true, emptyData, vi.fn(), true);

    expect(screen.getByText("knowledgeNetwork.capabilityDetachSelected")).not.toBeNull();
  });

  it("labels the function row action as delete", () => {
    renderPanel("function", false, dataFor("function"), vi.fn(), true);

    expect(screen.getByText("knowledgeNetwork.capabilityDeleteFunction")).not.toBeNull();
    expect(screen.queryByText("knowledgeNetwork.capabilityDetach")).toBeNull();
  });

  it("deletes the selected function only after confirmation and refreshes the list", async () => {
    mocks.permissions.current = ["execution-factory:function:edit"];
    mocks.deleteFunction.mockResolvedValue("deleted");
    const data = dataFor("function");
    renderPanel("function", true, data, vi.fn(), true);
    fireEvent.click(screen.getByText("knowledgeNetwork.capabilityDeleteFunction"));
    expect(mocks.deleteFunction).not.toHaveBeenCalled();
    expect(mocks.confirm).toHaveBeenCalledOnce();
    await act(async () => {
      await mocks.confirm.mock.calls[0][0].onOk();
    });
    expect(mocks.deleteFunction).toHaveBeenCalledWith(data.entries[0]);
    expect(mocks.detach).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it("keeps the detach label on other capability rows", () => {
    renderPanel("api", false, dataFor("api"), vi.fn(), true);

    expect(screen.getByText("knowledgeNetwork.capabilityDetach")).not.toBeNull();
  });

  it("uses a search-specific empty state when existing rows do not match", () => {
    renderPanel("function", false, dataFor("function"));

    fireEvent.change(screen.getByPlaceholderText("knowledgeNetwork.capabilitySearchPlaceholder"), {
      target: { value: "not-present" },
    });

    expect(screen.getByText("knowledgeNetwork.capabilitySearchNoResult")).not.toBeNull();
    expect(screen.queryByText("knowledgeNetwork.capabilityNoVisibleFunctions")).toBeNull();
  });

  it("never shows the factory management link for the function section", () => {
    mocks.permissions.current = ["execution-factory:function:view"];
    renderPanel("function");

    expect(screen.queryByText("knowledgeNetwork.capabilityManageInFactory")).toBeNull();
  });

  it.each([
    ["api", "execution-factory:toolbox:view"],
    ["mcp", "execution-factory:mcp:view"],
    ["skill", "execution-factory:skill:view"],
  ] as const)("shows the %s management link only with %s", (kind, permission) => {
    renderPanel(kind);
    expect(screen.queryByText("knowledgeNetwork.capabilityManageInFactory")).toBeNull();
    cleanup();

    mocks.permissions.current = [permission];
    renderPanel(kind);
    expect(screen.getByText("knowledgeNetwork.capabilityManageInFactory")).not.toBeNull();
  });

  it("keeps function names plain and edits from the row action", () => {
    renderPanel("function", false, dataFor("function"));
    expect(screen.queryByRole("button", { name: "Visible capability" })).toBeNull();
    expect(screen.getByText("Visible capability").tagName).toBe("SPAN");
    cleanup();

    // Viewing a function no longer turns its name into a link.
    mocks.permissions.current = ["execution-factory:function:view"];
    renderPanel("function", false, dataFor("function"));
    expect(screen.queryByRole("button", { name: "Visible capability" })).toBeNull();
    cleanup();

    mocks.permissions.current = ["execution-factory:function:edit"];
    renderPanel("function", false, dataFor("function"));
    fireEvent.click(
      screen.getByRole("button", { name: "knowledgeNetwork.capabilityEditFunctionAction" }),
    );

    expect(mocks.openFunction).toHaveBeenCalledWith(
      expect.objectContaining({ boxId: "box-1", capabilityId: "capability-1" }),
    );
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("disables the function edit action without the edit grant", () => {
    renderPanel("function", false, dataFor("function"));

    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: "knowledgeNetwork.capabilityEditFunctionAction",
    });

    expect(button.disabled).toBe(true);
  });

  it.each([
    [
      "api",
      "execution-factory:toolbox:view",
      "/execution-factory/toolboxes/box-1/tools/capability-1/edit",
    ],
    ["mcp", "execution-factory:mcp:view", "/execution-factory/mcp/box-1"],
    ["skill", "execution-factory:skill:view", "/execution-factory/skills/capability-1"],
  ] as const)("links a %s row only with %s", (kind, permission, expectedPath) => {
    renderPanel(kind, false, dataFor(kind));
    expect(screen.queryByRole("button", { name: "Visible capability" })).toBeNull();
    expect(screen.getByText("Visible capability").tagName).toBe("SPAN");
    cleanup();

    mocks.permissions.current = [permission];
    renderPanel(kind, false, dataFor(kind));
    fireEvent.click(screen.getByRole("button", { name: "Visible capability" }));

    // The detail scene's back button must return to this list, not to its own list page (#386).
    expect(mocks.navigate).toHaveBeenCalledWith(expectedPath, {
      state: { returnTo: "/knowledge-network/kn-1/capabilities?kind=all" },
    });
  });

  it("does not expose an API detail link to a Function-only viewer", () => {
    // `tool:view` is derived for Function sets too, but this row points at an API toolbox.
    mocks.permissions.current = ["execution-factory:function:view", "execution-factory:tool:view"];

    renderPanel("api", false, dataFor("api"));

    expect(screen.queryByRole("button", { name: "Visible capability" })).toBeNull();
    expect(screen.getByText("Visible capability").tagName).toBe("SPAN");
  });

  it("offers Create function only to a modifiable function section with the create grant", () => {
    const onCreateFunction = vi.fn();
    mocks.permissions.current = ["execution-factory:function:create"];

    renderPanel("function", true, emptyData, onCreateFunction);
    fireEvent.click(
      screen.getByRole("button", { name: /knowledgeNetwork\.capabilityCreateFunction/ }),
    );

    expect(onCreateFunction).toHaveBeenCalledTimes(1);
  });

  it("disables Create function when the create grant is missing", () => {
    renderPanel("function", true);

    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: /knowledgeNetwork\.capabilityCreateFunction/,
    });

    expect(button.disabled).toBe(true);
  });

  it("never offers Create function on a non-function section", () => {
    mocks.permissions.current = ["execution-factory:function:create"];

    renderPanel("api", true);

    expect(screen.queryByText("knowledgeNetwork.capabilityCreateFunction")).toBeNull();
  });
});
