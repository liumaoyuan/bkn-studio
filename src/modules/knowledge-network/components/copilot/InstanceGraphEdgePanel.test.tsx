/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";
import type {
  InstanceGraphEdge,
  InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";

import { InstanceGraphEdgePanel } from "./InstanceGraphEdgePanel";

const ship: InstanceGraphNode = {
  id: "ship-S01",
  label: "中和级战车登陆舰",
  objectTypeId: "ship",
  objectTypeName: "舰艇",
  row: {},
};
const base: InstanceGraphNode = {
  id: "base-zuoying",
  label: "左营军港",
  objectTypeId: "naval_base",
  objectTypeName: "军港",
  row: {},
};

describe("InstanceGraphEdgePanel", () => {
  it("shows manual relation details and exposes edit and delete actions", () => {
    const onDelete = vi.fn();
    const onEdit = vi.fn();
    const edge: InstanceGraphEdge = {
      id: "manual:rel-1",
      manual: true,
      name: "人工核对停靠",
      relationTypeId: "rel_ship_berths_base",
      source: ship.id,
      target: base.id,
      validFrom: "2026-01-01",
      manualEdited: true,
    };

    render(
      <InstanceGraphEdgePanel
        edge={edge}
        nodes={[ship, base]}
        onClose={() => undefined}
        onDelete={onDelete}
        onEdit={onEdit}
      />,
    );

    expect(screen.getByText("人工核对停靠")).toBeInTheDocument();
    expect(screen.getByText(/中和级战车登陆舰.*左营军港/)).toBeInTheDocument();
    expect(screen.getByText("人工修改")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "编辑关系" }));
    fireEvent.click(screen.getByRole("button", { name: "删除关系" }));
    expect(onEdit).toHaveBeenCalledWith("manual:rel-1");
    expect(onDelete).toHaveBeenCalledWith("manual:rel-1");
  });

  it("does not expose destructive actions for mapped relations", () => {
    render(
      <InstanceGraphEdgePanel
        edge={{
          id: "mapped-1",
          name: "停靠",
          relationTypeId: "rel_ship_berths_base",
          source: ship.id,
          target: base.id,
        }}
        nodes={[ship, base]}
        onClose={() => undefined}
        onDelete={() => undefined}
        onEdit={() => undefined}
      />,
    );

    expect(screen.getByText("映射关系")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "编辑关系属性" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "删除关系" })).not.toBeInTheDocument();
  });
});
