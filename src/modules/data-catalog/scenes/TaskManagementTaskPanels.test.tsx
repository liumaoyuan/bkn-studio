/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  modalConfirmMock,
  listCatalogsMock,
  listDataConnectDiscoverSchedulesMock,
  listDataConnectDiscoverTasksMock,
} = vi.hoisted(() => ({
  modalConfirmMock: vi.fn(),
  listCatalogsMock: vi.fn(),
  listDataConnectDiscoverSchedulesMock: vi.fn(),
  listDataConnectDiscoverTasksMock: vi.fn(),
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: { error: vi.fn(), success: vi.fn() },
    modal: { confirm: modalConfirmMock },
    runtimeConfig: {
      currentUser: { permissions: ["catalog:task_manage", "catalog:view_detail"] },
    },
  }),
}));

vi.mock("@/framework/permission/PermissionGate", () => ({
  PermissionGate: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/modules/data-connect/services/discover.service", () => ({
  deleteDataConnectDiscoverTask: vi.fn(),
  listDataConnectDiscoverSchedules: listDataConnectDiscoverSchedulesMock,
  listDataConnectDiscoverTasks: listDataConnectDiscoverTasksMock,
}));

vi.mock("@/shared/catalog", () => ({
  listCatalogs: listCatalogsMock,
}));

import { deleteDataConnectDiscoverTask } from "@/modules/data-connect/services/discover.service";

import { DiscoverTaskListPanel } from "./TaskManagementTaskPanels";

function runningDiscoverTask() {
  return {
    catalogId: "catalog-1",
    createTime: 1,
    creatorName: "User",
    id: "running-task",
    progress: 10,
    queuePriority: 20,
    status: "running",
    strategy: "full",
    triggerType: "manual",
  };
}

describe("TaskManagementTaskPanels", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    listCatalogsMock.mockResolvedValue({ items: [], total: 0 });
    listDataConnectDiscoverSchedulesMock.mockResolvedValue({ items: [], total: 0 });
    listDataConnectDiscoverTasksMock.mockResolvedValue({ items: [], total: 0 });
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

  it("confirms the selected discover task type without deleting before confirmation", async () => {
    listDataConnectDiscoverTasksMock.mockResolvedValue({
      items: [
        { ...runningDiscoverTask(), id: "finished-task", status: "completed" },
        runningDiscoverTask(),
      ],
      total: 2,
    });
    render(
      <MemoryRouter>
        <DiscoverTaskListPanel />
      </MemoryRouter>,
    );
    await screen.findByText("finished-task");
    const row = screen.getByText("finished-task").closest("tr")!;
    fireEvent.click(row.querySelector("input[type=checkbox]")!);
    expect(
      screen.getByText("running-task").closest("tr")!.querySelector("input[type=checkbox]"),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /dataCatalog.task.batchDelete \(1\)/ }));
    expect(modalConfirmMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "dataCatalog.task.batchDeleteDiscoveryConfirmTitle",
        content: "dataCatalog.task.deleteConfirmContent",
      }),
    );
    expect(deleteDataConnectDiscoverTask).not.toHaveBeenCalled();
    const confirmation = modalConfirmMock.mock.calls[0][0] as { onOk: () => Promise<void> };
    await act(async () => {
      await confirmation.onOk();
    });
    expect(deleteDataConnectDiscoverTask).toHaveBeenCalledExactlyOnceWith("finished-task");
  });

  it("shows the discover-task empty-state title only once", async () => {
    render(
      <MemoryRouter>
        <DiscoverTaskListPanel />
      </MemoryRouter>,
    );

    await waitFor(() => expect(listDataConnectDiscoverTasksMock).toHaveBeenCalled());
    expect(screen.getAllByText("dataCatalog.taskManagement.discover.empty")).toHaveLength(1);
  });

  it("shows a manual refresh hint without a retry button for discover task errors", async () => {
    listDataConnectDiscoverTasksMock.mockRejectedValue(new Error("tasks unavailable"));
    render(
      <MemoryRouter>
        <DiscoverTaskListPanel />
      </MemoryRouter>,
    );

    expect(await screen.findByText("tasks unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "common.retry" })).toBeNull();
    expect(screen.getByText("dataCatalog.loadErrorRefreshHint")).toBeInTheDocument();
  });

  it("ignores an outdated discover task failure after refresh", async () => {
    let rejectOlder!: (reason: Error) => void;
    const older = new Promise((_, reject) => {
      rejectOlder = reject;
    });
    listDataConnectDiscoverTasksMock
      .mockReturnValueOnce(older)
      .mockResolvedValueOnce({ items: [], total: 0 });
    render(
      <MemoryRouter>
        <DiscoverTaskListPanel />
      </MemoryRouter>,
    );

    await waitFor(() => expect(listDataConnectDiscoverTasksMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: /common\.refresh/ }));
    await waitFor(() => expect(listDataConnectDiscoverTasksMock).toHaveBeenCalledTimes(2));
    await act(async () => {
      rejectOlder(new Error("outdated failure"));
      await older.catch(() => {});
    });

    await waitFor(() => expect(screen.queryByText("outdated failure")).toBeNull());
  });

  it("does not schedule automatic refresh for a running discover task", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_USE_MOCK", "false");
    const setIntervalSpy = vi.spyOn(window, "setInterval");
    const { DiscoverTaskListPanel: LiveDiscover } = await import("./TaskManagementTaskPanels");
    listDataConnectDiscoverTasksMock.mockResolvedValue({ items: [runningDiscoverTask()], total: 1 });
    render(
      <MemoryRouter>
        <LiveDiscover />
      </MemoryRouter>,
    );

    expect(await screen.findByText("running-task")).toBeInTheDocument();
    expect(setIntervalSpy).not.toHaveBeenCalledWith(expect.any(Function), 10_000);
    expect(listDataConnectDiscoverTasksMock).toHaveBeenCalledTimes(1);
  });
});
