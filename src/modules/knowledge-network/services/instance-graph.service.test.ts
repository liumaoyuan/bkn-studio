/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const listObjectTypesMock = vi.hoisted(() => vi.fn());
const listInstancesMock = vi.hoisted(() => vi.fn());
const listRelationsMock = vi.hoisted(() => vi.fn());
const getRelationDetailMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  listKnowledgeNetworkObjectTypes: listObjectTypesMock,
  listObjectTypeInstancesForMount: listInstancesMock,
}));

vi.mock("@/modules/knowledge-network/services/relation-type.service", () => ({
  listKnowledgeNetworkRelationTypes: listRelationsMock,
  getKnowledgeNetworkRelationTypeDetail: getRelationDetailMock,
}));

describe("instance-graph.service 路 loadInstanceGraph", () => {
  beforeEach(() => {
    listObjectTypesMock.mockReset();
    listInstancesMock.mockReset();
    listRelationsMock.mockReset();
    getRelationDetailMock.mockReset();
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
