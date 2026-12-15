/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@/app/locales/i18n";
import type {
  InstanceGraphData,
  InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";

import { InstanceGraphSection } from "./InstanceGraphSection";

const loadInstanceGraphMock = vi.hoisted(() => vi.fn());
const expandInstanceNeighborsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/instance-graph.service", () => ({
  expandInstanceNeighbors: expandInstanceNeighborsMock,
  filterInstanceNodes: (
    nodes: InstanceGraphNode[],
    options: { objectTypeIds?: string[]; query?: string },
  ) => {
    const query = (options.query ?? "").trim().toLowerCase();
    return nodes.filter((node) => {
      if (options.objectTypeIds?.length && !options.objectTypeIds.includes(node.objectTypeId)) {
        return false;
      }
      if (!query) return true;
      return [node.label, node.id, node.objectTypeName].join(" ").toLowerCase().includes(query);
    });
  },
  loadInstanceGraph: loadInstanceGraphMock,
}));

vi.mock("@/modules/knowledge-network/services/instance-relations.service", () => ({
  deleteInstanceRelation: vi.fn(),
}));

const nodes: InstanceGraphNode[] = [
  {
    id: "ship-1",
    label: "左营舰",
    objectTypeId: "ship",
    objectTypeName: "舰艇",
    row: {},
  },
  {
    id: "base-1",
    label: "左营军港",
    objectTypeId: "naval_base",
    objectTypeName: "军港",
    row: {},
  },
  {
    id: "base-2",
    label: "马公军港",
    objectTypeId: "naval_base",
    objectTypeName: "军港",
    row: {},
  },
];

const graphData: InstanceGraphData = {
  nodes,
  edges: [
    {
      id: "dock-1",
      name: "驻泊于",
      relationTypeId: "dock",
      source: "ship-1",
      target: "base-1",
    },
  ],
  objectTypes: [
    {
      bound: true,
      id: "ship",
      instanceCount: 1,
      loaded: true,
      name: "舰艇",
    },
    {
      bound: true,
      id: "naval_base",
      instanceCount: 2,
      loaded: true,
      name: "军港",
    },
  ],
  relations: [
    {
      droppedKeys: 0,
      edges: 1,
      id: "dock",
      loaded: true,
      name: "驻泊于",
      sourceObjectTypeId: "ship",
      sourceObjectTypeName: "舰艇",
      targetObjectTypeId: "naval_base",
      targetObjectTypeName: "军港",
    },
  ],
  stats: {
    boundObjectTypes: 2,
    connectableRelations: 1,
    droppedKeys: 0,
    edges: 1,
    emptyRelations: 0,
    instances: 3,
    objectTypes: 2,
    relations: 1,
    truncated: false,
    truncatedEdges: false,
    truncatedInstances: false,
  },
};

describe("InstanceGraphSection search", () => {
  beforeEach(() => {
    loadInstanceGraphMock.mockReset();
    loadInstanceGraphMock.mockResolvedValue(graphData);
    expandInstanceNeighborsMock.mockReset();
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: class {
        disconnect() {}
        observe() {}
        unobserve() {}
      },
    });
  });

  it("focuses and exposes the graph around a clicked search result", async () => {
    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="navy" networkName="海军组织与舰艇本体" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("navy"));
    const search = screen.getByPlaceholderText("搜索实例名称 / ID / 字段值");
    fireEvent.change(search, { target: { value: "左营军港" } });

    const result = await screen.findByRole("option", { name: /左营军港/ });
    fireEvent.click(result);

    await waitFor(() => {
      expect(search).toHaveValue("");
      expect(screen.getByRole("img", { name: "实例关系图" })).toHaveAttribute(
        "data-focus-node",
        "base-1",
      );
    });
    expect(screen.getByLabelText("节点：左营军港")).toHaveAttribute("data-selected", "true");
    expect(screen.getByLabelText("节点：左营舰")).toBeInTheDocument();
  });

  it("keeps all graph relations visible after selecting an instance", async () => {
    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="navy" networkName="海军组织与舰艇本体" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("navy"));
    fireEvent.click(screen.getByLabelText("节点：左营舰"));

    expect(screen.getByLabelText("节点：左营军港")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /只看相关/ })).toBeInTheDocument();
  });

  it("collapses temporal snapshots and enables frame-by-frame playback by default", async () => {
    loadInstanceGraphMock.mockResolvedValue({
      nodes: [
        nodes[0],
        nodes[1],
        {
          id: "snapshot-1",
          label: "待命",
          objectTypeId: "activity_snapshot",
          objectTypeName: "活动快照",
          row: { activity: "待命", frame_id: "frame-01" },
        },
        {
          id: "snapshot-2",
          label: "出航",
          objectTypeId: "activity_snapshot",
          objectTypeName: "活动快照",
          row: { activity: "出航", frame_id: "frame-02" },
        },
      ],
      edges: [
        {
          id: "observe-1",
          name: "观测舰艇",
          relationTypeId: "observes",
          source: "snapshot-1",
          target: "ship-1",
          validFrom: "2026-06-01T02:00:00.000Z",
          validTo: "2026-06-02T02:00:00.000Z",
        },
        {
          id: "located-1",
          name: "发生于",
          relationTypeId: "located",
          source: "snapshot-1",
          target: "base-1",
          validFrom: "2026-06-01T02:00:00.000Z",
          validTo: "2026-06-02T02:00:00.000Z",
        },
        {
          id: "observe-2",
          name: "观测舰艇",
          relationTypeId: "observes",
          source: "snapshot-2",
          target: "ship-1",
          validFrom: "2026-06-02T02:00:00.000Z",
          validTo: "2026-06-03T02:00:00.000Z",
        },
        {
          id: "located-2",
          name: "发生于",
          relationTypeId: "located",
          source: "snapshot-2",
          target: "base-1",
          validFrom: "2026-06-02T02:00:00.000Z",
          validTo: "2026-06-03T02:00:00.000Z",
        },
      ],
      objectTypes: [
        graphData.objectTypes[0],
        graphData.objectTypes[1],
        {
          bound: true,
          id: "activity_snapshot",
          instanceCount: 2,
          loaded: true,
          name: "活动快照",
        },
      ],
      relations: graphData.relations,
      stats: { ...graphData.stats, edges: 4, instances: 4 },
    });
    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="navy" networkName="军港态势时间演化演示" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("navy"));
    expect(screen.getByRole("checkbox", { name: "按时间过滤关系" })).toBeChecked();
    expect(screen.queryByLabelText("节点：待命")).not.toBeInTheDocument();
    expect(screen.getAllByText(/第 1\/2 帧/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "下一帧" }));
    await waitFor(() => {
      expect(screen.getAllByText(/第 2\/2 帧/).length).toBeGreaterThan(0);
    });
  });
});
