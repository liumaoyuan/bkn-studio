/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { unzipSync, strFromU8 } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listKnowledgeNetworkObjectTypes = vi.hoisted(() => vi.fn());
const listObjectTypeInstancesForMount = vi.hoisted(() => vi.fn());

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  listKnowledgeNetworkObjectTypes,
  listObjectTypeInstancesForMount,
}));

import { buildInstanceDataArchive, rowsToCsv } from "./instance-data-export.service";

describe("instance data export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listKnowledgeNetworkObjectTypes.mockResolvedValue([
      {
        id: "order",
        name: "订单",
        dataSource: { id: "res-order", type: "resource" },
      },
    ]);
    listObjectTypeInstancesForMount.mockResolvedValue({
      total: 1,
      rows: [{ order_id: "SO001", amount: 128 }],
    });
  });

  it("escapes CSV values", () => {
    expect(rowsToCsv([{ name: 'A,"B"', note: "line1\nline2" }])).toBe(
      'name,note\r\n"A,""B""","line1\nline2"',
    );
  });

  it("builds a zip with object, relation and manifest files", async () => {
    const archive = await buildInstanceDataArchive("orders", {
      objectTypes: [],
      relations: [
        {
          id: "order_has_line",
          name: "包含订单行",
          sourceObjectTypeId: "order",
          sourceObjectTypeName: "订单",
          targetObjectTypeId: "line",
          targetObjectTypeName: "订单行",
          edges: 1,
          droppedKeys: 0,
          loaded: true,
          joinColumns: ["order_id"],
        },
      ],
      nodes: [
        {
          id: "SO001",
          label: "SO001",
          objectTypeId: "order",
          objectTypeName: "订单",
          row: { order_id: "SO001" },
        },
        {
          id: "SO001-1",
          label: "SO001-1",
          objectTypeId: "line",
          objectTypeName: "订单行",
          row: { order_id: "SO001" },
        },
      ],
      edges: [
        {
          id: "e1",
          name: "包含订单行",
          relationTypeId: "order_has_line",
          source: "SO001",
          target: "SO001-1",
        },
      ],
      stats: {
        boundObjectTypes: 1,
        connectableRelations: 1,
        droppedKeys: 0,
        edges: 1,
        emptyRelations: 0,
        instances: 1,
        objectTypes: 1,
        relations: 1,
        truncated: false,
        truncatedInstances: false,
        truncatedEdges: false,
      },
    });

    const files = unzipSync(archive.bytes);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        "对象数据/订单.csv",
        "关系数据/关系实例.csv",
        "关系数据/关系定义.csv",
        "manifest.json",
      ]),
    );
    expect(strFromU8(files["对象数据/订单.csv"])).toContain("SO001");
    expect(strFromU8(files["关系数据/关系实例.csv"])).toContain("SO001-1");
    expect(JSON.parse(strFromU8(files["manifest.json"]))).toMatchObject({
      networkId: "orders",
      relationshipInstances: 1,
    });
  });
});
