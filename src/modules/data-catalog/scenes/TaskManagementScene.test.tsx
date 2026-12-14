/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("antd", () => ({
  Segmented: ({
    options,
    value,
    onChange,
  }: {
    options: Array<{ label: ReactNode; value: string }>;
    value: string;
    onChange: (value: string) => void;
  }) => (
    <div>
      <output data-testid="active-task-kind">{value}</output>
      {options.map((option) => (
        <button key={option.value} onClick={() => onChange(option.value)} type="button">
          {option.label}
        </button>
      ))}
    </div>
  ),
  Tabs: ({
    activeKey,
    items,
    onChange,
  }: {
    activeKey: string;
    items: Array<{ children: ReactNode; key: string; label: ReactNode }>;
    onChange: (key: string) => void;
  }) => (
    <div>
      <output data-testid="active-tab">{activeKey}</output>
      {items.map((item) => (
        <button key={item.key} onClick={() => onChange(item.key)} type="button">
          {item.label}
        </button>
      ))}
      {items.find((item) => item.key === activeKey)?.children}
    </div>
  ),
}));

vi.mock("@/modules/data-catalog/scenes/IndexBuildListScene", () => ({
  IndexBuildListScene: () => <div>index build panel</div>,
}));

vi.mock("../components/IngestionRunTaskPanel", () => ({
  IngestionRunTaskPanel: () => <div>ingestion run panel</div>,
}));

vi.mock("../components/ReportExtractionTaskPanel", () => ({
  ReportExtractionTaskPanel: () => <div>report extraction panel</div>,
}));

vi.mock("./TaskManagementTaskPanels", () => ({
  DiscoverTaskListPanel: () => <div>discover panel</div>,
  SemanticUnderstandingTaskListPanel: () => <div>semantic panel</div>,
}));

import { TaskManagementScene } from "./TaskManagementScene";

function LocationState() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

describe("TaskManagementScene", () => {
  it("includes ingestion runs in unified task management", () => {
    render(
      <MemoryRouter initialEntries={["/task-management?tab=data-ingestion"]}>
        <TaskManagementScene />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("active-tab").textContent).toBe("data-ingestion");
    expect(screen.getByTestId("active-task-kind").textContent).toBe("ingestion");
    expect(screen.getByText("ingestion run panel")).toBeTruthy();
    expect(screen.queryByText("report extraction panel")).toBeNull();
  });

  it("switches between ingestion and report extraction tasks independently", () => {
    render(
      <MemoryRouter initialEntries={["/task-management?tab=data-ingestion&kind=report_extraction"]}>
        <TaskManagementScene />
        <LocationState />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("active-task-kind").textContent).toBe("report_extraction");
    expect(screen.getByText("report extraction panel")).toBeTruthy();
    expect(screen.queryByText("ingestion run panel")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", {
        name: "dataCatalog.taskManagement.taskKinds.ingestion",
      }),
    );
    expect(screen.getByTestId("location").textContent).toBe(
      "/task-management?tab=data-ingestion&kind=ingestion",
    );
    expect(screen.getByText("ingestion run panel")).toBeTruthy();
  });

  it("restores the active tab from the URL and updates it when switching tabs", () => {
    render(
      <MemoryRouter initialEntries={["/task-management?tab=semantic-understanding"]}>
        <TaskManagementScene />
        <LocationState />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("active-tab").textContent).toBe("semantic-understanding");
    expect(screen.getByText("semantic panel")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "dataCatalog.taskManagement.tabs.indexBuild" }),
    );
    expect(screen.getByTestId("location").textContent).toBe("/task-management?tab=index-build");
    expect(screen.getByTestId("active-tab").textContent).toBe("index-build");

    fireEvent.click(
      screen.getByRole("button", { name: "dataCatalog.taskManagement.tabs.discover" }),
    );
    expect(screen.getByTestId("location").textContent).toBe("/task-management?tab=discover");
    expect(screen.getByTestId("active-tab").textContent).toBe("discover");
  });

  it("normalizes a missing tab parameter to discover", async () => {
    render(
      <MemoryRouter initialEntries={["/task-management"]}>
        <TaskManagementScene />
        <LocationState />
      </MemoryRouter>,
    );

    expect(await screen.findByText("/task-management?tab=discover")).toBeTruthy();
    expect(screen.getByTestId("active-tab").textContent).toBe("discover");
  });
});
