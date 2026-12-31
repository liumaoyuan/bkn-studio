/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { InstanceGraphNode } from "@/modules/knowledge-network/services/instance-graph.service";

const readLinksMock = vi.hoisted(() => vi.fn());
vi.mock("./relation-bridge.service", async (original) => ({
  ...await original<typeof import("./relation-bridge.service")>(),
  readLinks: readLinksMock,
}));

const listObjectTypesMock = vi.hoisted(() => vi.fn());
const listInstancesMock = vi.hoisted(() => vi.fn());
const listRelationsMock = vi.hoisted(() => vi.fn());
const getRelationDetailMock = vi.hoisted(() => vi.fn());
const listInstanceRelationsMock = vi.hoisted(() => vi.fn());
const listRelationMappingsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getKnowledgeNetworkObjectTypeDetail: vi.fn(() => Promise.resolve(null)),
  listKnowledgeNetworkObjectTypes: listObjectTypesMock,
  listObjectTypeInstancesForMount: listInstancesMock,
}));

vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  listKnowledgeNetworkRelationTypes: listRelationsMock,
  getKnowledgeNetworkRelationTypeDetail: getRelationDetailMock,
}));

vi.mock("@/modules/knowledge-network/services/instance-relations.service", () => ({
  listInstanceRelations: listInstanceRelationsMock,
}));

vi.mock("@/modules/knowledge-network/services/data-import.service", () => ({
  listDataImportRelationMappings: listRelationMappingsMock,
}));

describe("instance-graph.service - loadInstanceGraph", () => {
  beforeEach(() => {
    listObjectTypesMock.mockReset();
    listInstancesMock.mockReset();
    listRelationsMock.mockReset();
    getRelationDetailMock.mockReset();
    listInstanceRelationsMock.mockReset();
    listInstanceRelationsMock.mockResolvedValue([]);
    listRelationMappingsMock.mockReset();
    listRelationMappingsMock.mockResolvedValue([]);
  });

  it("只拉取已绑定对象类，并按属性映射 join 出实例边", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "fleet", name: "舰队", dataSource: { id: "res-1", name: "fleet", type: "resource" } },
      { id: "port", name: "军港", dataSource: { id: "res-2", name: "port", type: "resource" } },
      { id: "council", name: "议会", dataSource: null },
    ]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) => {
      if (objectTypeId === "fleet") {
        return Promise.resolve({
          rows: [
            { _instance_id: "fleet_1", _display: "第一舰队", home_port: "P1" },
            { _instance_id: "fleet_2", _display: "第二舰队", home_port: "P2" },
            { _instance_id: "fleet_3", _display: "第三舰队", home_port: "P9" },
          ],
          total: 3,
        });
      }
      return Promise.resolve({
        rows: [
          { _instance_id: "port_1", _display: "旅顺港", port_code: "P1" },
          { _instance_id: "port_2", _display: "青岛港", port_code: "P2" },
        ],
        total: 2,
      });
    });
    listRelationsMock.mockResolvedValue([
      {
        id: "dock",
        name: "停靠",
        sourceObjectTypeId: "fleet",
        targetObjectTypeId: "port",
        sourceObjectTypeName: "舰队",
        targetObjectTypeName: "军港",
      },
      {
        id: "meet",
        name: "会晤",
        sourceObjectTypeId: "council",
        targetObjectTypeId: "fleet",
      },
    ]);
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "home_port", targetPropertyName: "port_code" }],
    });

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(listInstancesMock).toHaveBeenCalledTimes(2);
    expect(data.nodes.map((node) => node.id).sort()).toEqual([
      "fleet_1",
      "fleet_2",
      "fleet_3",
      "port_1",
      "port_2",
    ]);
    expect(data.edges.map((edge) => `${edge.source}->${edge.target}`).sort()).toEqual([
      "fleet_1->port_1",
      "fleet_2->port_2",
    ]);
    expect(data.stats).toMatchObject({
      boundObjectTypes: 2,
      connectableRelations: 1,
      edges: 2,
      instances: 5,
      objectTypes: 3,
      relations: 2,
    });
    // 「会晤」一端对象类未绑定，不应计入空边。
    expect(data.relations.find((item) => item.id === "meet")?.loaded).toBe(false);
  });

  it("把来源行的任职日期写到映射关系边上", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "officer", name: "军官", dataSource: { id: "res-officer", type: "resource" } },
      { id: "organization", name: "组织单位", dataSource: { id: "res-org", type: "resource" } },
    ]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) => {
      if (objectTypeId === "officer") {
        return Promise.resolve({
          rows: [
            {
              _instance_id: "officer_1",
              _display: "邱俊荣",
              org_ref: "O1",
              start_date: "2018-05-03",
              end_date: "2020-08-31",
            },
          ],
          total: 1,
        });
      }
      return Promise.resolve({
        rows: [{ _instance_id: "org_1", _display: "海军司令部", org_id: "O1" }],
        total: 1,
      });
    });
    listRelationsMock.mockResolvedValue([
      {
        id: "serves",
        name: "任职于",
        sourceObjectTypeId: "officer",
        targetObjectTypeId: "organization",
      },
    ]);
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "org_ref", targetPropertyName: "org_id" }],
    });
    listRelationMappingsMock.mockResolvedValue([
      {
        id: "serves",
        name: "任职于",
        sourceObjectTypeId: "officer",
        targetObjectTypeId: "organization",
        sourceProperty: "org_ref",
        targetProperty: "org_id",
        validFromProperty: "start_date",
        validToProperty: "end_date",
      },
    ]);

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.edges[0]).toMatchObject({
      source: "officer_1",
      target: "org_1",
      validFrom: "2018-05-03T00:00:00.000Z",
      validTo: "2020-08-31T23:59:59.999Z",
    });
  });

  it("目标端是逐日快照时按分页加载完整实例，并生成当日有效的天气关系", async () => {
    const weatherRows = Array.from({ length: 274 }, (_, index) => ({
      _instance_id: `weather_${index + 1}`,
      _display: `2025-${String(index + 1).padStart(3, "0")}`,
      date: new Date(Date.UTC(2025, 0, 1 + index)).toISOString(),
      military_harbor_ref: "harbor_1",
    }));
    listObjectTypesMock.mockResolvedValue([
      {
        id: "military_harbor",
        name: "军港",
        dataSource: { id: "res-harbor", type: "resource" },
      },
      {
        id: "weather_data",
        name: "气象数据",
        dataSource: { id: "res-weather", type: "resource" },
      },
    ]);
    listInstancesMock.mockImplementation(
      (_networkId: string, objectTypeId: string, options?: { limit?: number; offset?: number }) => {
        if (objectTypeId === "military_harbor") {
          return Promise.resolve({
            rows: [{ _instance_id: "harbor_1", _display: "左营军港", id: "harbor_1" }],
            total: 1,
          });
        }
        const offset = options?.offset ?? 0;
        const limit = options?.limit ?? 100;
        return Promise.resolve({
          rows: weatherRows.slice(offset, offset + limit),
          total: weatherRows.length,
        });
      },
    );
    listRelationsMock.mockResolvedValue([
      {
        id: "has_weather_data",
        name: "拥有",
        sourceObjectTypeId: "military_harbor",
        targetObjectTypeId: "weather_data",
      },
    ]);
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "id", targetPropertyName: "military_harbor_ref" }],
    });

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(listInstancesMock).toHaveBeenCalledWith("kn-1", "weather_data", {
      limit: 100,
      offset: 0,
    });
    expect(listInstancesMock).toHaveBeenCalledWith("kn-1", "weather_data", {
      limit: 100,
      offset: 100,
    });
    expect(listInstancesMock).toHaveBeenCalledWith("kn-1", "weather_data", {
      limit: 100,
      offset: 200,
    });
    expect(data.nodes.filter((node) => node.objectTypeId === "weather_data")).toHaveLength(274);
    expect(data.edges).toHaveLength(274);
    expect(data.edges[0]).toMatchObject({
      source: "harbor_1",
      target: "weather_1",
      validFrom: "2025-01-01T00:00:00.000Z",
      validTo: "2025-01-02T00:00:00.000Z",
    });
    expect(data.stats.truncatedInstances).toBe(false);
    expect(data.stats.truncatedEdges).toBe(false);
  });

  it("关系未配置有效期时，从记录时间推断实例边时间", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "order", name: "订单", dataSource: { id: "res-order", type: "resource" } },
      { id: "line", name: "订单行", dataSource: { id: "res-line", type: "resource" } },
    ]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) => {
      if (objectTypeId === "order") {
        return Promise.resolve({
          rows: [
            {
              _instance_id: "order-1",
              _display: "SO-1",
              order_id: "SO-1",
              recorded_at: "2026-12-11T10:00:00.000Z",
            },
          ],
          total: 1,
        });
      }
      return Promise.resolve({
        rows: [
          {
            _instance_id: "line-1",
            _display: "OL-1",
            order_id: "SO-1",
            recorded_at: "2026-12-11T10:00:00.000Z",
          },
        ],
        total: 1,
      });
    });
    listRelationsMock.mockResolvedValue([
      {
        id: "contains",
        name: "包含订单行",
        sourceObjectTypeId: "order",
        targetObjectTypeId: "line",
      },
    ]);
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "order_id", targetPropertyName: "order_id" }],
    });

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("orders");

    expect(data.edges[0]).toMatchObject({
      validFrom: "2026-12-11T10:00:00.000Z",
      validTo: null,
    });
  });

  it("显式关系映射已有匹配时，不让值重叠兜底覆盖正确连接列", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "event", name: "事件", dataSource: { id: "res-event", type: "resource" } },
      { id: "area", name: "港区区域", dataSource: { id: "res-area", type: "resource" } },
    ]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) => {
      if (objectTypeId === "event") {
        return Promise.resolve({
          rows: [
            {
              _instance_id: "event-1",
              sub_location: "Beta",
              location_id: "L1",
            },
            {
              _instance_id: "event-2",
              sub_location: "Alpha",
              location_id: "L2",
            },
          ],
          total: 2,
        });
      }
      return Promise.resolve({
        rows: [
          { _instance_id: "area-1", location_name: "Alpha", location_id: "L1" },
          { _instance_id: "area-2", location_name: "Beta", location_id: "L2" },
        ],
        total: 2,
      });
    });
    listRelationsMock.mockResolvedValue([
      {
        id: "occurred",
        name: "发生于",
        sourceObjectTypeId: "event",
        targetObjectTypeId: "area",
      },
    ]);
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "location_id", targetPropertyName: "location_id" }],
    });

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual([
      "event-1->area-1",
      "event-2->area-2",
    ]);
    expect(data.relations[0]?.joinColumns).toEqual(["location_id → location_id"]);
  });

  it("业务名称优先于显示编码作为实例标签", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "ship", name: "舰艇", dataSource: { id: "res-ship", type: "resource" } },
    ]);
    listInstancesMock.mockResolvedValue({
      rows: [
        {
          _instance_id: "ship-S01",
          _display: "S01",
          舰艇ID: "S01",
          ship_class: "中和级战车登陆舰",
        },
      ],
      total: 1,
    });
    listRelationsMock.mockResolvedValue([]);

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.nodes[0].label).toBe("中和级战车登陆舰");
  });

  it("逐日观测实例没有业务名称时显示本地日期而不是原始时间戳", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "weather", name: "气象数据", dataSource: { id: "res-weather", type: "resource" } },
    ]);
    listInstancesMock.mockResolvedValue({
      rows: [
        {
          _instance_id: "weather-1",
          _display: "auto_1234567890abcdef",
          date: "2025-09-01T04:00:00.000Z",
        },
      ],
      total: 1,
    });
    listRelationsMock.mockResolvedValue([]);

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.nodes[0]?.label).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.nodes[0]?.label).not.toContain("T");
  });

  it("连接字段为空或占位值（-、无、N/A）时跳过 join，并计入 droppedKeys", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "fleet", name: "舰队", dataSource: { id: "res-1", type: "resource" } },
      { id: "port", name: "军港", dataSource: { id: "res-2", type: "resource" } },
    ]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) => {
      if (objectTypeId === "fleet") {
        return Promise.resolve({
          rows: [
            { _instance_id: "fleet_1", _display: "第一舰队", home_port: "-" },
            { _instance_id: "fleet_2", _display: "第二舰队", home_port: "无" },
            { _instance_id: "fleet_3", _display: "第三舰队", home_port: "" },
            { _instance_id: "fleet_4", _display: "第四舰队", home_port: "P1" },
          ],
          total: 4,
        });
      }
      return Promise.resolve({
        rows: [
          { _instance_id: "port_1", _display: "旅顺港", port_code: "-" },
          { _instance_id: "port_2", _display: "青岛港", port_code: "N/A" },
          { _instance_id: "port_3", _display: "榆林港", port_code: "P1" },
        ],
        total: 3,
      });
    });
    listRelationsMock.mockResolvedValue([
      {
        id: "dock",
        name: "停靠",
        sourceObjectTypeId: "fleet",
        targetObjectTypeId: "port",
      },
    ]);
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "home_port", targetPropertyName: "port_code" }],
    });

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    // 只剩 fleet_4 -> port_3 一条真实边，"−/无/空" 与 "−/N/A" 都不参与匹配。
    expect(data.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual(["fleet_4->port_3"]);
    expect(data.stats.droppedKeys).toBeGreaterThanOrEqual(4);
    expect(data.relations[0].droppedKeys).toBeGreaterThanOrEqual(4);
  });

  it("does not infer a bridge from matching columns and uses only persisted pairs", async () => {
    listObjectTypesMock.mockResolvedValue(["order", "product"].map((id) =>
      ({ id, name: id, dataSource: { id, type: "resource" } })));
    listInstancesMock.mockImplementation((_network: string, id: string) => Promise.resolve({
      rows: [{ _instance_id: id + "1", code: "A" }, { _instance_id: id + "2", code: "B" }], total: 2,
    }));
    listRelationsMock.mockResolvedValue([{
      id: "items", name: "items", sourceObjectTypeId: "order", targetObjectTypeId: "product",
    }]);
    getRelationDetailMock.mockResolvedValue({
      mappingMode: "resource", type: "indirect", backingDataSourceId: "table",
      resourceMappings: [{ sourceObjectPropertyName: "code", targetObjectPropertyName: "code" }],
    });
    readLinksMock.mockResolvedValue([{ source: { code: "A" }, target: { code: "B" } }]);
    const { loadInstanceGraph } = await import("./instance-graph.service");
    const data = await loadInstanceGraph("kn");
    expect(data.edges.map(({ source, target }) => [source, target])).toEqual([["order1", "product2"]]);
  });

  it("无匹配值时保留关系但计为空边", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "equipment", name: "设备", dataSource: { id: "res-e", type: "resource" } },
      { id: "fault", name: "故障", dataSource: { id: "res-f", type: "resource" } },
    ]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) =>
      Promise.resolve({
        rows: [
          {
            _instance_id: `${objectTypeId}_1`,
            _display: objectTypeId,
            code: objectTypeId === "equipment" ? "E1" : "F2",
            unrelated: "E1",
          },
        ],
        total: 1,
      }),
    );
    listRelationsMock.mockResolvedValue([
      {
        id: "has-fault",
        name: "发生故障",
        sourceObjectTypeId: "equipment",
        targetObjectTypeId: "fault",
      },
    ]);
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "code", targetPropertyName: "code" }],
    });

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.edges).toHaveLength(0);
    expect(data.stats.emptyRelations).toBe(1);
    expect(data.stats.connectableRelations).toBe(0);
  });
});

describe("instance-graph.service - expandInstanceNeighbors", () => {
  beforeEach(() => {
    listInstancesMock.mockReset();
    getRelationDetailMock.mockReset();
  });

  const node = {
    id: "fleet_1",
    label: "第一舰队",
    objectTypeId: "fleet",
    objectTypeName: "舰队",
    row: { _instance_id: "fleet_1", _display: "第一舰队", home_port: "P1" },
  };

  it("按映射值精确查询对端实例，生成出边", async () => {
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "home_port", targetPropertyName: "port_code" }],
    });
    listInstancesMock.mockResolvedValue({
      rows: [{ _instance_id: "port_1", _display: "旅顺港", port_code: "P1" }],
      total: 1,
    });

    const { expandInstanceNeighbors } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const result = await expandInstanceNeighbors(
      "kn-1",
      node,
      [
        {
          id: "dock",
          name: "停靠",
          sourceObjectTypeId: "fleet",
          targetObjectTypeId: "port",
          sourceObjectTypeName: "舰队",
          targetObjectTypeName: "军港",
        },
      ],
      ["fleet_1"],
      [],
    );

    expect(listInstancesMock).toHaveBeenCalledWith("kn-1", "port", {
      limit: 20,
      equals: { port_code: "P1" },
    });
    expect(result.nodes.map((item) => item.id)).toEqual(["port_1"]);
    expect(result.nodes[0].objectTypeName).toBe("军港");
    expect(result.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual([
      "fleet_1->port_1",
    ]);
    expect(result.perRelation).toEqual([
      { added: 1, matched: 1, relationId: "dock", relationName: "停靠" },
    ]);
  });

  it("节点在关系目标端时生成入边，并跳过已存在的节点与边", async () => {
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "home_port", targetPropertyName: "port_code" }],
    });
    listInstancesMock.mockResolvedValue({
      rows: [
        { _instance_id: "fleet_1", _display: "第一舰队", home_port: "P1" },
        { _instance_id: "fleet_2", _display: "第二舰队", home_port: "P1" },
      ],
      total: 2,
    });

    const { expandInstanceNeighbors } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const result = await expandInstanceNeighbors(
      "kn-1",
      {
        id: "port_1",
        label: "旅顺港",
        objectTypeId: "port",
        objectTypeName: "军港",
        row: { _instance_id: "port_1", _display: "旅顺港", port_code: "P1" },
      },
      [
        {
          id: "dock",
          name: "停靠",
          sourceObjectTypeId: "fleet",
          targetObjectTypeId: "port",
        },
      ],
      ["port_1", "fleet_1"],
      ["dock:fleet_1->port_1"],
    );

    expect(listInstancesMock).toHaveBeenCalledWith("kn-1", "fleet", {
      limit: 20,
      equals: { home_port: "P1" },
    });
    expect(result.nodes.map((item) => item.id)).toEqual(["fleet_2"]);
    expect(result.edges.map((edge) => edge.id)).toEqual(["dock:fleet_2->port_1"]);
  });
});

describe("instance-graph.service - 截断标记", () => {
  it("默认加载完整的九个对象类，不遗漏客户等后置对象", async () => {
    const objectTypes = Array.from({ length: 9 }, (_, index) => ({
      id: `object_${index + 1}`,
      name: `对象${index + 1}`,
      dataSource: { id: `res-${index + 1}`, type: "resource" },
    }));
    listObjectTypesMock.mockResolvedValue(objectTypes);
    listRelationsMock.mockResolvedValue([]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) =>
      Promise.resolve({
        rows: [{ _instance_id: `${objectTypeId}_1`, _display: objectTypeId }],
        total: 1,
      }),
    );

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.stats.objectTypes).toBe(9);
    expect(data.stats.boundObjectTypes).toBe(9);
    expect(data.stats.instances).toBe(9);
    expect(data.stats.truncated).toBe(false);
    expect(data.nodes.map((node) => node.objectTypeId).sort()).toEqual(
      objectTypes.map((item) => item.id).sort(),
    );
  });

  it("单类实例总数超过返回行数时标记 truncatedInstances", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "fleet", name: "舰队", dataSource: { id: "res-1", type: "resource" } },
    ]);
    listInstancesMock.mockResolvedValue({
      rows: [{ _instance_id: "fleet_1", _display: "第一舰队" }],
      total: 120,
    });
    listRelationsMock.mockResolvedValue([]);

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.stats.truncatedInstances).toBe(true);
    expect(data.stats.truncatedEdges).toBe(false);
  });
});

describe("instance-graph.service - 两跳展开", () => {
  beforeEach(() => {
    listObjectTypesMock.mockReset();
    listInstancesMock.mockReset();
    listRelationsMock.mockReset();
    getRelationDetailMock.mockReset();
  });

  it("depth=2 会从第一跳新增实例继续展开一跳", async () => {
    listInstancesMock.mockImplementation(
      (_networkId: string, objectTypeId: string, options?: { equals?: Record<string, string> }) => {
        const equals = options?.equals ?? {};
        if (objectTypeId === "port" && equals.port_code === "P1") {
          return Promise.resolve({
            rows: [{ _instance_id: "port_1", _display: "旅顺港", port_code: "P1" }],
            total: 1,
          });
        }
        if (objectTypeId === "port" && equals.port_code === "P2") {
          return Promise.resolve({
            rows: [{ _instance_id: "port_2", _display: "青岛港", port_code: "P2" }],
            total: 1,
          });
        }
        if (objectTypeId === "fleet" && equals.home_port === "P1") {
          return Promise.resolve({
            rows: [
              { _instance_id: "fleet_1", _display: "第一舰队", home_port: "P1" },
              { _instance_id: "fleet_2", _display: "第二舰队", home_port: "P2" },
            ],
            total: 2,
          });
        }
        return Promise.resolve({ rows: [], total: 0 });
      },
    );
    getRelationDetailMock.mockResolvedValue({
      propertyMappings: [{ sourcePropertyName: "home_port", targetPropertyName: "port_code" }],
    });

    const { expandInstanceNeighbors } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const result = await expandInstanceNeighbors(
      "kn-1",
      {
        id: "port_1",
        label: "旅顺港",
        objectTypeId: "port",
        objectTypeName: "军港",
        row: { _instance_id: "port_1", _display: "旅顺港", port_code: "P1" },
      },
      [
        {
          id: "dock",
          name: "停靠",
          sourceObjectTypeId: "fleet",
          targetObjectTypeId: "port",
        },
      ],
      ["port_1"],
      [],
      { depth: 2 },
    );

    expect(result.depth).toBe(2);
    expect(result.nodes.map((node) => node.id).sort()).toEqual(["fleet_1", "fleet_2", "port_2"]);
    expect(result.edges.map((edge) => edge.id).sort()).toEqual([
      "dock:fleet_1->port_1",
      "dock:fleet_2->port_1",
      "dock:fleet_2->port_2",
    ]);
  });
});

describe("instance-graph.service - filterInstanceNodes", () => {
  const nodes: InstanceGraphNode[] = [
    {
      id: "fleet_1",
      label: "第一舰队",
      objectTypeId: "fleet",
      objectTypeName: "舰队",
      row: { _instance_id: "fleet_1", _display: "第一舰队", home_port: "P1" },
    },
    {
      id: "fleet_2",
      label: "第二舰队",
      objectTypeId: "fleet",
      objectTypeName: "舰队",
      row: { _instance_id: "fleet_2", _display: "第二舰队", home_port: "P2" },
    },
    {
      id: "port_1",
      label: "旅顺港",
      objectTypeId: "port",
      objectTypeName: "军港",
      row: { _instance_id: "port_1", _display: "旅顺港", port_code: "P1" },
    },
  ];

  it("空查询与空类型筛选返回全部实例", async () => {
    const { filterInstanceNodes } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    expect(filterInstanceNodes(nodes, {})).toHaveLength(3);
    expect(filterInstanceNodes(nodes, { objectTypeIds: [], query: "" })).toHaveLength(3);
  });

  it("按对象类筛选", async () => {
    const { filterInstanceNodes } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    expect(filterInstanceNodes(nodes, { objectTypeIds: ["port"] }).map((node) => node.id)).toEqual([
      "port_1",
    ]);
  });

  it("搜索名称、ID 或行内字段值", async () => {
    const { filterInstanceNodes } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    expect(filterInstanceNodes(nodes, { query: "第二" }).map((node) => node.id)).toEqual([
      "fleet_2",
    ]);
    expect(filterInstanceNodes(nodes, { query: "fleet_1" }).map((node) => node.id)).toEqual([
      "fleet_1",
    ]);
    expect(filterInstanceNodes(nodes, { query: "p2" }).map((node) => node.id)).toEqual(["fleet_2"]);
    expect(filterInstanceNodes(nodes, { query: "不存在" })).toHaveLength(0);
  });

  it("类型筛选与搜索同时生效", async () => {
    const { filterInstanceNodes } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    expect(filterInstanceNodes(nodes, { objectTypeIds: ["fleet"], query: "港" })).toHaveLength(0);
  });
});

describe("instance-graph.service - manual relation properties", () => {
  beforeEach(() => {
    listObjectTypesMock.mockReset();
    listInstancesMock.mockReset();
    listRelationsMock.mockReset();
    getRelationDetailMock.mockReset();
    listInstanceRelationsMock.mockReset();
    listInstanceRelationsMock.mockResolvedValue([]);
    listRelationMappingsMock.mockReset();
    listRelationMappingsMock.mockResolvedValue([]);
  });

  it("keeps persisted properties on the manual graph edge", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "fleet", name: "舰队", dataSource: { id: "res-1", type: "resource" } },
      { id: "port", name: "军港", dataSource: { id: "res-2", type: "resource" } },
    ]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) =>
      Promise.resolve({
        rows: [
          {
            _instance_id: objectTypeId === "fleet" ? "fleet_1" : "port_1",
            _display: objectTypeId === "fleet" ? "第一舰队" : "左营军港",
          },
        ],
        total: 1,
      }),
    );
    listRelationsMock.mockResolvedValue([]);
    listInstanceRelationsMock.mockResolvedValue([
      {
        id: "rel-1",
        networkId: "kn-1",
        relationTypeId: "dock",
        sourceTypeId: "fleet",
        sourceInstanceId: "fleet_1",
        targetTypeId: "port",
        targetInstanceId: "port_1",
        properties: { note: "保持原值", vesselCount: 2 },
      },
    ]);

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.edges.find((edge) => edge.id === "manual:rel-1")).toMatchObject({
      manual: true,
      properties: { note: "保持原值", vesselCount: 2 },
    });
  });

  it("keeps manual edit provenance on the graph edge", async () => {
    listObjectTypesMock.mockResolvedValue([
      { id: "fleet", name: "舰队", dataSource: { id: "res-1", type: "resource" } },
      { id: "port", name: "军港", dataSource: { id: "res-2", type: "resource" } },
    ]);
    listInstancesMock.mockImplementation((_networkId: string, objectTypeId: string) =>
      Promise.resolve({
        rows: [
          {
            _instance_id: objectTypeId === "fleet" ? "fleet_1" : "port_1",
            _display: objectTypeId === "fleet" ? "第一舰队" : "左营军港",
          },
        ],
        total: 1,
      }),
    );
    listRelationsMock.mockResolvedValue([]);
    listInstanceRelationsMock.mockResolvedValue([
      {
        id: "rel-2",
        networkId: "kn-1",
        relationTypeId: "dock",
        sourceTypeId: "fleet",
        sourceInstanceId: "fleet_1",
        targetTypeId: "port",
        targetInstanceId: "port_1",
        manualEdited: true,
        sourceValues: {
          relationTypeId: "dock",
          sourceTypeId: "fleet",
          sourceInstanceId: "fleet_1",
          targetTypeId: "port",
          targetInstanceId: "port_2",
          properties: { note: "识别原值" },
          validFrom: "2020-01-01",
          validTo: null,
        },
      },
    ]);

    const { loadInstanceGraph } =
      await import("@/modules/knowledge-network/services/instance-graph.service");
    const data = await loadInstanceGraph("kn-1");

    expect(data.edges.find((edge) => edge.id === "manual:rel-2")).toMatchObject({
      manualEdited: true,
      sourceValues: {
        targetInstanceId: "port_2",
        properties: { note: "识别原值" },
      },
    });
  });
});
