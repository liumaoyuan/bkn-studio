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

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: {
      error: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
    },
  }),
}));

vi.mock("@/modules/knowledge-network/components/instance-mount/InstanceEvidenceGallery", () => ({
  InstanceEvidenceGallery: () => null,
}));

const loadInstanceGraphMock = vi.hoisted(() => vi.fn());
const expandInstanceNeighborsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/instance-graph.service", () => ({
  expandInstanceNeighbors: expandInstanceNeighborsMock,
  INSTANCE_GRAPH_LIMITS: {
    maxInstancesPerType: 2000,
    maxEdges: 5000,
    maxEdgesPerRelation: 2000,
    maxObjectTypes: 12,
  },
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

  it("shows filtered instances when the selected object type has no visible edges", async () => {
    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="navy" networkName="海军组织与舰艇本体" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("navy"));
    const selector = document.querySelector('[class*="typeFilter"]');
    const control = selector?.querySelector(".ant-select-selector");
    expect(control).not.toBeNull();
    fireEvent.mouseDown(control as Element);
    fireEvent.click(await screen.findByText("军港 (2)"));

    expect(await screen.findByLabelText("节点：左营军港")).toBeInTheDocument();
    expect(await screen.findByLabelText("节点：马公军港")).toBeInTheDocument();
  });

  it("keeps manual creation available when no object type has a data source", async () => {
    loadInstanceGraphMock.mockResolvedValue({
      nodes: [],
      edges: [],
      objectTypes: [
        {
          bound: false,
          id: "battle_group",
          instanceCount: 0,
          loaded: false,
          name: "战队",
        },
      ],
      relations: [],
      stats: {
        boundObjectTypes: 0,
        connectableRelations: 0,
        droppedKeys: 0,
        edges: 0,
        emptyRelations: 0,
        instances: 0,
        objectTypes: 1,
        relations: 0,
        truncated: false,
        truncatedEdges: false,
        truncatedInstances: false,
      },
    });

    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="navy" networkName="海军组织与舰艇本体" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("navy"));
    const create = await screen.findByRole("button", { name: /新增实例/ });
    fireEvent.mouseEnter(create);
    expect(await screen.findByRole("menuitem", { name: "战队" })).toBeInTheDocument();
  });

  it("disables time filtering when no relation carries a validity range", async () => {
    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="navy" networkName="海军组织与舰艇本体" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("navy"));
    expect(screen.getByRole("checkbox", { name: "按时间回放关系" })).toBeDisabled();
  });

  it("derives declared current-position relations from events and enables playback", async () => {
    loadInstanceGraphMock.mockResolvedValue({
      nodes: [
        nodes[0],
        nodes[1],
        {
          id: "event-1",
          label: "待命",
          objectTypeId: "navy_port_event",
          objectTypeName: "事件",
          row: {
            event_id: "EVENT-1",
            event_name: "待命",
            event_type: "初始部署",
            frame_id: "frame-01",
            location_id: "base-1",
            ship_id: "ship-1",
            valid_from: "2026-06-01T02:00:00.000Z",
            valid_to: "2026-06-02T02:00:00.000Z",
          },
        },
        {
          id: "event-2",
          label: "出航",
          objectTypeId: "navy_port_event",
          objectTypeName: "事件",
          row: {
            event_id: "EVENT-2",
            event_name: "出航",
            event_type: "状态变更",
            frame_id: "frame-02",
            location_id: "base-1",
            ship_id: "ship-1",
            valid_from: "2026-06-02T02:00:00.000Z",
            valid_to: "2026-06-03T02:00:00.000Z",
          },
        },
      ],
      edges: [
        {
          id: "involves-1",
          name: "涉及舰艇",
          relationTypeId: "event_involves_ship",
          source: "event-1",
          target: "ship-1",
          validFrom: "2026-06-01T02:00:00.000Z",
          validTo: "2026-06-02T02:00:00.000Z",
        },
        {
          id: "occurred-1",
          name: "发生于",
          relationTypeId: "event_occurred_at",
          source: "event-1",
          target: "base-1",
          validFrom: "2026-06-01T02:00:00.000Z",
          validTo: "2026-06-02T02:00:00.000Z",
        },
        {
          id: "involves-2",
          name: "涉及舰艇",
          relationTypeId: "event_involves_ship",
          source: "event-2",
          target: "ship-1",
          validFrom: "2026-06-02T02:00:00.000Z",
          validTo: "2026-06-03T02:00:00.000Z",
        },
        {
          id: "occurred-2",
          name: "发生于",
          relationTypeId: "event_occurred_at",
          source: "event-2",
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
          id: "navy_port_event",
          instanceCount: 2,
          loaded: true,
          name: "事件",
        },
      ],
      relations: [
        ...graphData.relations,
        {
          droppedKeys: 0,
          edges: 0,
          id: "navy_port_ship_current_at",
          loaded: true,
          name: "当前位于",
          sourceObjectTypeId: "ship",
          sourceObjectTypeName: "舰艇",
          targetObjectTypeId: "naval_base",
          targetObjectTypeName: "军港",
        },
      ],
      stats: { ...graphData.stats, edges: 4, instances: 4 },
    });
    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="navy" networkName="军港态势时间演化演示" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("navy"));
    expect(screen.getByRole("checkbox", { name: "按时间回放关系" })).toBeChecked();
    expect(screen.queryByLabelText("节点：待命")).not.toBeInTheDocument();
    expect(screen.getAllByText(/第 1\/2 帧/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/本帧事件/).length).toBeGreaterThan(0);

    const expandEvents = screen.getByRole("checkbox", { name: "展开本帧事件" });
    expect(expandEvents).not.toBeChecked();
    fireEvent.click(expandEvents);
    expect(
      screen.getByText("已展开本帧事件；涉及舰艇、发生于、起始于均来自本体关系"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("节点：待命")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /初始部署 · 左营舰/ }));
    expect(screen.getByLabelText("节点：待命")).toHaveAttribute("data-selected", "true");

    fireEvent.click(screen.getByRole("button", { name: "下一帧" }));
    await waitFor(() => {
      expect(screen.getAllByText(/第 2\/2 帧/).length).toBeGreaterThan(0);
    });
    expect(screen.queryByLabelText("节点：待命")).not.toBeInTheDocument();
    expect(screen.getByLabelText("节点：出航")).toBeInTheDocument();

    const timeToggle = screen.getByRole("checkbox", { name: "按时间回放关系" });
    fireEvent.click(timeToggle);
    expect(timeToggle).not.toBeChecked();
    expect(expandEvents).not.toBeChecked();
    expect(expandEvents).toBeDisabled();
    expect(
      screen.getByText("由事件推导的“当前位于”关系已隐藏；勾选“按时间过滤关系”后按帧查看"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "态势回放" })).toBeDisabled();
  }, 30000);

  it("reveals nodes progressively during point-in-time replay", async () => {
    loadInstanceGraphMock.mockResolvedValue({
      nodes: [
        {
          id: "customer-1",
          label: "李四",
          objectTypeId: "customer",
          objectTypeName: "客户",
          row: {},
        },
        {
          id: "order-1",
          label: "SO20261211001",
          objectTypeId: "order",
          objectTypeName: "订单",
          row: {},
        },
        {
          id: "product-1",
          label: "星云手机 X1",
          objectTypeId: "product",
          objectTypeName: "商品",
          row: {},
        },
      ],
      edges: [
        {
          id: "order-customer",
          name: "关联",
          relationTypeId: "rel_order_customer",
          source: "order-1",
          target: "customer-1",
          validFrom: "2026-12-11T02:50:00.000Z",
        },
        {
          id: "order-product",
          name: "指向",
          relationTypeId: "rel_order_product",
          source: "order-1",
          target: "product-1",
          validFrom: "2026-12-12T02:50:00.000Z",
        },
      ],
      objectTypes: [
        { bound: true, id: "customer", instanceCount: 1, loaded: true, name: "客户" },
        { bound: true, id: "order", instanceCount: 1, loaded: true, name: "订单" },
        { bound: true, id: "product", instanceCount: 1, loaded: true, name: "商品" },
      ],
      relations: [
        {
          droppedKeys: 0,
          edges: 1,
          id: "rel_order_customer",
          loaded: true,
          name: "关联",
          sourceObjectTypeId: "order",
          sourceObjectTypeName: "订单",
          targetObjectTypeId: "customer",
          targetObjectTypeName: "客户",
        },
        {
          droppedKeys: 0,
          edges: 1,
          id: "rel_order_product",
          loaded: true,
          name: "指向",
          sourceObjectTypeId: "order",
          sourceObjectTypeName: "订单",
          targetObjectTypeId: "product",
          targetObjectTypeName: "商品",
        },
      ],
      stats: {
        boundObjectTypes: 3,
        connectableRelations: 2,
        droppedKeys: 0,
        edges: 2,
        emptyRelations: 0,
        instances: 3,
        objectTypes: 3,
        relations: 2,
        truncated: false,
        truncatedEdges: false,
        truncatedInstances: false,
      },
    });

    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="orders" networkName="订单履约" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("orders"));
    const timeToggle = screen.getByRole("checkbox", { name: "按时间回放关系" });
    expect(timeToggle).toBeChecked();
    expect(await screen.findByLabelText("节点：SO20261211001")).toBeInTheDocument();
    expect(screen.getByLabelText("节点：李四")).toBeInTheDocument();
    expect(screen.getByLabelText("节点：星云手机 X1")).toBeInTheDocument();
    expect(document.querySelectorAll("path[data-kind]")).toHaveLength(2);
    expect(screen.getAllByText(/第 2\/2 帧/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "上一帧" }));
    await waitFor(() => {
      expect(screen.getAllByText(/第 1\/2 帧/).length).toBeGreaterThan(0);
    });
    expect(screen.getByLabelText("节点：李四")).toBeInTheDocument();
    expect(screen.queryByLabelText("节点：星云手机 X1")).not.toBeInTheDocument();
    expect(document.querySelectorAll("path[data-kind]")).toHaveLength(1);
    expect(document.querySelector("path[data-kind]")).toHaveAttribute("data-validity", "open");
  }, 30_000);

  it("defaults daily weather snapshots to the latest day and only shows that day's instance", async () => {
    loadInstanceGraphMock.mockResolvedValue({
      nodes: [
        {
          id: "harbor-1",
          label: "左营军港",
          objectTypeId: "military_harbor",
          objectTypeName: "军港",
          row: { id: "harbor-1", name: "左营军港" },
        },
        {
          id: "weather-1",
          label: "2025-08-31 多云",
          objectTypeId: "weather_data",
          objectTypeName: "气象数据",
          row: { id: "weather-1", date: "2025-08-31T00:00:00.000Z" },
        },
        {
          id: "weather-2",
          label: "2025-09-01 晴",
          objectTypeId: "weather_data",
          objectTypeName: "气象数据",
          row: { id: "weather-2", date: "2025-09-01T00:00:00.000Z" },
        },
      ],
      edges: [
        {
          id: "weather-edge-1",
          name: "拥有",
          relationTypeId: "has_weather_data",
          source: "harbor-1",
          target: "weather-1",
          validFrom: "2025-08-31T00:00:00.000Z",
          validTo: "2025-09-01T00:00:00.000Z",
        },
        {
          id: "weather-edge-2",
          name: "拥有",
          relationTypeId: "has_weather_data",
          source: "harbor-1",
          target: "weather-2",
          validFrom: "2025-09-01T00:00:00.000Z",
          validTo: "2025-09-02T00:00:00.000Z",
        },
      ],
      objectTypes: [
        {
          bound: true,
          id: "military_harbor",
          instanceCount: 1,
          loaded: true,
          name: "军港",
        },
        {
          bound: true,
          id: "weather_data",
          instanceCount: 2,
          loaded: true,
          name: "气象数据",
        },
      ],
      relations: [
        {
          droppedKeys: 0,
          edges: 2,
          id: "has_weather_data",
          loaded: true,
          name: "拥有",
          sourceObjectTypeId: "military_harbor",
          sourceObjectTypeName: "军港",
          targetObjectTypeId: "weather_data",
          targetObjectTypeName: "气象数据",
        },
      ],
      stats: {
        boundObjectTypes: 2,
        connectableRelations: 1,
        droppedKeys: 0,
        edges: 2,
        emptyRelations: 0,
        instances: 3,
        objectTypes: 2,
        relations: 1,
        truncated: false,
        truncatedEdges: false,
        truncatedInstances: false,
      },
    });

    render(
      <MemoryRouter>
        <InstanceGraphSection networkId="weather" networkName="台湾海军知识网络" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(loadInstanceGraphMock).toHaveBeenCalledWith("weather"));
    const timeToggle = screen.getByRole("checkbox", { name: "按时间回放关系" });
    expect(timeToggle).toBeChecked();
    expect(await screen.findByLabelText("节点：左营军港")).toBeInTheDocument();
    expect(screen.getByLabelText("节点：2025-09-01 晴")).toBeInTheDocument();
    expect(screen.queryByLabelText("节点：2025-08-31 多云")).not.toBeInTheDocument();
    expect(screen.getAllByText(/第 2\/2 帧/).length).toBeGreaterThan(0);
    expect(document.querySelectorAll("path[data-kind]")).toHaveLength(1);
    expect(document.querySelector("path[data-kind]")).toHaveAttribute("data-validity", "active");

    const search = screen.getByPlaceholderText("搜索实例名称 / ID / 字段值");
    fireEvent.change(search, { target: { value: "2025-08-31 多云" } });
    fireEvent.click(await screen.findByRole("option", { name: /2025-08-31 多云/ }));
    await waitFor(() => {
      expect(screen.getAllByText(/第 1\/2 帧/).length).toBeGreaterThan(0);
    });
    expect(screen.getByLabelText("节点：2025-08-31 多云")).toBeInTheDocument();
    expect(screen.queryByLabelText("节点：2025-09-01 晴")).not.toBeInTheDocument();
  }, 30_000);
});
