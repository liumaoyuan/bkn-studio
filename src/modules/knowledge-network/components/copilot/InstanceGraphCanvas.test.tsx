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

import { InstanceGraphCanvas } from "./InstanceGraphCanvas";

const nodes: InstanceGraphNode[] = [
  {
    id: "ship-S01",
    label: "左营舰",
    objectTypeId: "ship",
    objectTypeName: "舰艇",
    row: {},
  },
  {
    id: "base-zuoying",
    label: "左营军港",
    objectTypeId: "naval_base",
    objectTypeName: "军港",
    row: {},
  },
];

const edges: InstanceGraphEdge[] = [
  {
    id: "dock-S01",
    name: "停靠",
    relationTypeId: "rel_ship_berths_base",
    source: "ship-S01",
    target: "base-zuoying",
  },
];

describe("InstanceGraphCanvas", () => {
  it("keeps the externally selected instance visibly selected", () => {
    render(
      <InstanceGraphCanvas
        edges={edges}
        emptyText="暂无实例"
        nodes={nodes}
        selectedNodeId="ship-S01"
      />,
    );

    const graph = screen.getByRole("img", { name: "实例关系图" });
    expect(graph).toBeInTheDocument();
    expect(screen.getByLabelText("节点：左营舰")).toHaveAttribute("data-selected", "true");
    expect(screen.getByLabelText("节点：左营军港")).not.toHaveAttribute("data-selected");
  });

  it("reports the original instance node and edge when they are selected", () => {
    const onEdgeSelect = vi.fn();
    const onNodeSelect = vi.fn();
    render(
      <InstanceGraphCanvas
        edges={edges}
        emptyText="暂无实例"
        nodes={nodes}
        onEdgeSelect={onEdgeSelect}
        onNodeSelect={onNodeSelect}
      />,
    );

    fireEvent.click(screen.getByLabelText("节点：左营军港"));
    expect(onNodeSelect).toHaveBeenLastCalledWith(nodes[1]);

    fireEvent.click(screen.getByText("停靠"));
    expect(onEdgeSelect).toHaveBeenLastCalledWith(edges[0]);
  });

  it("hides isolated instances until the isolated-node toggle is enabled", () => {
    render(
      <InstanceGraphCanvas
        edges={edges}
        emptyText="暂无实例"
        nodes={[
          ...nodes,
          {
            id: "ship-S99",
            label: "孤立舰",
            objectTypeId: "ship",
            objectTypeName: "舰艇",
            row: {},
          },
        ]}
      />,
    );

    expect(screen.queryByText("孤立舰")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /显示孤立节点/ }));
    expect(screen.getByText("孤立舰")).toBeInTheDocument();
  });

  it("hides dense relation labels until a connected node is focused", () => {
    const denseNodes: InstanceGraphNode[] = Array.from({ length: 21 }, (_, index) => ({
      id: `node-${index}`,
      label: `节点${index}`,
      objectTypeId: "fleet",
      objectTypeName: "舰队",
      row: {},
    }));
    const denseEdges: InstanceGraphEdge[] = Array.from({ length: 20 }, (_, index) => ({
      id: `edge-${index}`,
      name: `关系${index}`,
      relationTypeId: "belongs",
      source: "node-0",
      target: `node-${index + 1}`,
    }));

    render(<InstanceGraphCanvas edges={denseEdges} emptyText="暂无实例" nodes={denseNodes} />);

    expect(screen.queryByText("关系1")).not.toBeInTheDocument();
    fireEvent.pointerEnter(screen.getByLabelText("节点：节点0"));
    expect(screen.getByText("关系1")).toBeInTheDocument();
  });
});
