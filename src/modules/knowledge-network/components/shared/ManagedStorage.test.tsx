/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StorageProgress } from "./ManagedStorage";

const mocks = vi.hoisted(() => ({ progress: vi.fn(), retry: vi.fn(), userId: "user-1" }));

vi.mock("../../services/managed-storage", () => ({ useManagedStorage: mocks.progress }));
vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: {}, runtimeConfig: { currentUser: { id: mocks.userId } } }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const ready = { managed: true, ready: 9, total: 9, failed: 0, retry: mocks.retry };

function closeNotice() {
  fireEvent.click(screen.getByRole("button", { name: "knowledgeNetwork.closeStorageProgress" }));
}

describe("StorageProgress", () => {
  beforeEach(() => {
    mocks.userId = "user-1";
    mocks.progress.mockReturnValue(ready);
    mocks.retry.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("remembers dismissal after a browser restart for only the same user and network", () => {
    const view = render(<StorageProgress id="network-1" canRetry />);
    closeNotice();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.retry).not.toHaveBeenCalled();
    view.unmount();
    window.sessionStorage.clear();

    const reopened = render(<StorageProgress id="network-1" canRetry />);
    expect(screen.queryByRole("alert")).toBeNull();
    reopened.rerender(<StorageProgress id="network-2" canRetry />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    mocks.userId = "user-2";
    reopened.rerender(<StorageProgress id="network-1" canRetry />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("keeps progress and failures visible without repeating the all-ready notice", () => {
    const view = render(<StorageProgress id="network-1" canRetry />);
    closeNotice();
    mocks.progress.mockReturnValue({ ...ready, total: 10 });
    view.rerender(<StorageProgress id="network-1" canRetry />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    mocks.progress.mockReturnValue({ ...ready, total: 10, failed: 1 });
    view.rerender(<StorageProgress id="network-1" canRetry />);
    fireEvent.click(screen.getByRole("button", { name: "common.retry" }));
    expect(mocks.retry).toHaveBeenCalledTimes(1);

    mocks.progress.mockReturnValue({ ...ready, ready: 10, total: 10 });
    view.rerender(<StorageProgress id="network-1" canRetry />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
