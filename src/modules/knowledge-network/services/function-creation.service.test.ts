/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const listToolboxesMock = vi.hoisted(() => vi.fn());
const createToolboxMock = vi.hoisted(() => vi.fn());
const updateToolboxStatusMock = vi.hoisted(() => vi.fn());
const createToolMock = vi.hoisted(() => vi.fn());
const updateToolStatusMock = vi.hoisted(() => vi.fn());
const deleteToolsMock = vi.hoisted(() => vi.fn());
const detachMock = vi.hoisted(() => vi.fn());
const attachMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/execution-factory/services/toolbox.service", () => ({
  createToolbox: createToolboxMock,
  listToolboxes: listToolboxesMock,
  updateToolboxStatus: updateToolboxStatusMock,
}));

vi.mock("@/modules/execution-factory/services/tool.service", () => ({
  createTool: createToolMock,
  deleteTools: deleteToolsMock,
  updateToolStatus: updateToolStatusMock,
}));

vi.mock("@/modules/knowledge-network/services/capability-binding.service", () => ({
  attachKnowledgeNetworkCapabilities: attachMock,
  detachKnowledgeNetworkCapabilities: detachMock,
}));

import {
  bindKnowledgeNetworkFunction,
  createKnowledgeNetworkFunction,
  deleteKnowledgeNetworkFunction,
  ensureKnowledgeNetworkFunctionToolbox,
  knowledgeNetworkFunctionToolboxName,
} from "@/modules/knowledge-network/services/function-creation.service";
import type { ToolboxRecord } from "@/modules/execution-factory/types/toolbox";

const NETWORK_ID = "kn-1";

function toolbox(overrides: Partial<ToolboxRecord> = {}): ToolboxRecord {
  return {
    boxId: "box-1",
    createTime: 1,
    metadataType: "function",
    name: knowledgeNetworkFunctionToolboxName(NETWORK_ID),
    status: "unpublish",
    ...overrides,
  };
}

function toolboxList(items: ToolboxRecord[]) {
  return { items, page: 1, pageSize: 100, total: items.length };
}

beforeEach(() => {
  listToolboxesMock.mockReset();
  createToolboxMock.mockReset();
  updateToolboxStatusMock.mockReset();
  createToolMock.mockReset();
  updateToolStatusMock.mockReset();
  attachMock.mockReset();
  deleteToolsMock.mockReset();
  detachMock.mockReset();
});

describe("knowledgeNetworkFunctionToolboxName", () => {
  it("uses the network id when it fits the 50-character limit", () => {
    expect(knowledgeNetworkFunctionToolboxName("short")).toBe("kn_fn_short");
  });

  it("produces a name the execution factory's name rule accepts", () => {
    // Network ids may contain hyphens, but toolbox names cannot.
    const name = knowledgeNetworkFunctionToolboxName("combat-sandbox-event-network");

    expect(name).toMatch(/^[A-Za-z0-9_一-龥]+$/);
    expect(name.startsWith("kn_fn_")).toBe(true);
    expect(name.length).toBeLessThanOrEqual(50);
  });

  it("keeps hyphenated and underscored ids on separate toolboxes", () => {
    expect(knowledgeNetworkFunctionToolboxName("a-b")).not.toBe(
      knowledgeNetworkFunctionToolboxName("a_b"),
    );
  });

  it("truncates long ids with a stable suffix instead of growing the name", () => {
    const networkId = "knowledge-network-".repeat(6);
    const name = knowledgeNetworkFunctionToolboxName(networkId);

    expect(name.length).toBeLessThanOrEqual(50);
    expect(name).toBe(knowledgeNetworkFunctionToolboxName(networkId));
    expect(name.startsWith("kn_fn_")).toBe(true);
    expect(name).toMatch(/^[A-Za-z0-9_一-龥]+$/);
  });
});

describe("ensureKnowledgeNetworkFunctionToolbox", () => {
  it("reuses the exact-name toolbox instead of a keyword match", async () => {
    const exact = toolbox({ boxId: "box-exact" });
    listToolboxesMock.mockResolvedValue(
      toolboxList([toolbox({ boxId: "box-prefix", name: `${exact.name}-copy` }), exact]),
    );

    await expect(ensureKnowledgeNetworkFunctionToolbox(NETWORK_ID)).resolves.toMatchObject({
      boxId: "box-exact",
    });
    expect(createToolboxMock).not.toHaveBeenCalled();
  });

  it("creates an internal function toolbox when the network has none", async () => {
    listToolboxesMock.mockResolvedValue(toolboxList([]));
    createToolboxMock.mockResolvedValue(toolbox());

    await expect(ensureKnowledgeNetworkFunctionToolbox(NETWORK_ID)).resolves.toMatchObject({
      boxId: "box-1",
    });
    expect(createToolboxMock).toHaveBeenCalledWith({
      description: `managed-by=openbkn-kn;kn=${NETWORK_ID}`,
      metadataType: "function",
      name: knowledgeNetworkFunctionToolboxName(NETWORK_ID),
      source: "internal",
    });
  });

  it("returns the toolbox another editor created when the create call fails", async () => {
    listToolboxesMock
      .mockResolvedValueOnce(toolboxList([]))
      .mockResolvedValueOnce(toolboxList([toolbox({ boxId: "box-concurrent" })]));
    createToolboxMock.mockRejectedValue(new Error("duplicate name"));

    await expect(ensureKnowledgeNetworkFunctionToolbox(NETWORK_ID)).resolves.toMatchObject({
      boxId: "box-concurrent",
    });
  });

  it("shares one in-flight lookup and create between concurrent callers", async () => {
    listToolboxesMock.mockResolvedValue(toolboxList([]));
    createToolboxMock.mockResolvedValue(toolbox());

    const [first, second] = await Promise.all([
      ensureKnowledgeNetworkFunctionToolbox(NETWORK_ID),
      ensureKnowledgeNetworkFunctionToolbox(NETWORK_ID),
    ]);

    expect(first.boxId).toBe(second.boxId);
    expect(listToolboxesMock).toHaveBeenCalledTimes(1);
    expect(createToolboxMock).toHaveBeenCalledTimes(1);
  });
});

describe("createKnowledgeNetworkFunction", () => {
  it("creates the tool with its definition and binds it to the network", async () => {
    listToolboxesMock.mockResolvedValue(toolboxList([toolbox()]));
    createToolMock.mockResolvedValue({ successIds: ["tool-1"] });
    updateToolboxStatusMock.mockResolvedValue(undefined);
    updateToolStatusMock.mockResolvedValue(undefined);
    attachMock.mockResolvedValue([]);

    const result = await createKnowledgeNetworkFunction(NETWORK_ID, {
      code: "def handler(event):\n    return event\n",
      description: "Echo",
      inputs: [{ name: "event", type: "object" }],
      name: "Echo",
    });

    expect(result).toEqual({ boxId: "box-1", status: "bound", toolId: "tool-1" });
    expect(createToolMock).toHaveBeenCalledWith("box-1", {
      description: "Echo",
      functionInput: {
        code: "def handler(event):\n    return event\n",
        description: "Echo",
        inputs: [{ name: "event", type: "object" }],
        name: "Echo",
        outputs: undefined,
        script_type: "python",
      },
      metadataType: "function",
      name: "Echo",
      useRule: undefined,
    });
    expect(updateToolboxStatusMock).toHaveBeenCalledWith("box-1", "published");
    expect(updateToolStatusMock).toHaveBeenCalledWith("box-1", ["tool-1"], "enabled");
    expect(attachMock).toHaveBeenCalledWith(NETWORK_ID, [
      { boxId: "box-1", capabilityId: "tool-1", capabilityType: "function" },
    ]);
  });

  it("keeps the created tool and reports a binding failure without throwing", async () => {
    listToolboxesMock.mockResolvedValue(toolboxList([toolbox()]));
    createToolMock.mockResolvedValue({ successIds: ["tool-1"] });
    updateToolboxStatusMock.mockResolvedValue(undefined);
    updateToolStatusMock.mockResolvedValue(undefined);
    attachMock.mockRejectedValue(new Error("binding rejected"));

    const result = await createKnowledgeNetworkFunction(NETWORK_ID, { name: "Echo" });

    expect(result).toEqual({
      boxId: "box-1",
      message: "binding rejected",
      status: "bind_failed",
      toolId: "tool-1",
    });
    expect(createToolMock).toHaveBeenCalledTimes(1);
  });

  it("throws when the execution factory creates no tool", async () => {
    listToolboxesMock.mockResolvedValue(toolboxList([toolbox()]));
    createToolMock.mockResolvedValue({
      failures: [{ error: "invalid code", toolName: "Echo" }],
      successIds: [],
    });

    await expect(createKnowledgeNetworkFunction(NETWORK_ID, { name: "Echo" })).rejects.toThrow(
      "invalid code",
    );
    expect(attachMock).not.toHaveBeenCalled();
  });
});

describe("bindKnowledgeNetworkFunction", () => {
  it("retries binding an existing tool without creating another one", async () => {
    updateToolboxStatusMock.mockResolvedValue(undefined);
    updateToolStatusMock.mockResolvedValue(undefined);
    attachMock.mockResolvedValue([]);

    await expect(bindKnowledgeNetworkFunction(NETWORK_ID, "box-1", "tool-1")).resolves.toEqual({
      boxId: "box-1",
      status: "bound",
      toolId: "tool-1",
    });
    expect(updateToolboxStatusMock).toHaveBeenCalledWith("box-1", "published");
    expect(updateToolStatusMock).toHaveBeenCalledWith("box-1", ["tool-1"], "enabled");
    expect(updateToolboxStatusMock.mock.invocationCallOrder[0]).toBeLessThan(
      updateToolStatusMock.mock.invocationCallOrder[0],
    );
    expect(updateToolStatusMock.mock.invocationCallOrder[0]).toBeLessThan(
      attachMock.mock.invocationCallOrder[0],
    );
    expect(attachMock).toHaveBeenCalledTimes(1);
    expect(createToolMock).not.toHaveBeenCalled();
  });

  it("reports a binding failure and skips binding when the tool cannot be enabled", async () => {
    updateToolboxStatusMock.mockResolvedValue(undefined);
    updateToolStatusMock.mockRejectedValue(new Error("tool is locked"));

    await expect(bindKnowledgeNetworkFunction(NETWORK_ID, "box-1", "tool-1")).resolves.toEqual({
      boxId: "box-1",
      message: "tool is locked",
      status: "bind_failed",
      toolId: "tool-1",
    });
    expect(attachMock).not.toHaveBeenCalled();
  });
});

describe("deleteKnowledgeNetworkFunction", () => {
  const target = {
    boxId: "box-1",
    capabilityId: "tool-1",
    capabilityType: "function" as const,
    id: "binding-1",
    metadataType: "function" as const,
    sources: [],
    status: "enabled",
  };

  it("deletes only the selected tool and then clears its binding", async () => {
    await expect(deleteKnowledgeNetworkFunction(NETWORK_ID, target)).resolves.toBe("deleted");
    expect(deleteToolsMock).toHaveBeenCalledExactlyOnceWith("box-1", ["tool-1"]);
    expect(detachMock).toHaveBeenCalledExactlyOnceWith(NETWORK_ID, ["binding-1"]);
    expect(deleteToolsMock).toHaveBeenCalledBefore(detachMock);
  });

  it("preserves the binding when the factory rejects deletion", async () => {
    deleteToolsMock.mockRejectedValueOnce(new Error("denied"));
    await expect(deleteKnowledgeNetworkFunction(NETWORK_ID, target)).rejects.toThrow("denied");
    expect(detachMock).not.toHaveBeenCalled();
  });

  it("only retries binding cleanup once the deleted target is missing", async () => {
    detachMock.mockRejectedValueOnce(new Error("unavailable"));
    await expect(deleteKnowledgeNetworkFunction(NETWORK_ID, target)).resolves.toBe(
      "cleanup_failed",
    );
    await expect(
      deleteKnowledgeNetworkFunction(NETWORK_ID, {
        ...target,
        metadataType: "",
        status: "missing",
      }),
    ).resolves.toBe("deleted");
    expect(deleteToolsMock).toHaveBeenCalledTimes(1);
    expect(detachMock).toHaveBeenCalledTimes(2);
  });

  it("rejects API tools, unknown targets and functions referenced by an action", async () => {
    for (const record of [
      { ...target, metadataType: "openapi" as const },
      { ...target, metadataType: "" as const },
      { ...target, sources: [{ kind: "action_type" as const, refs: [] }] },
    ]) {
      await expect(deleteKnowledgeNetworkFunction(NETWORK_ID, record)).rejects.toThrow();
    }
    expect(deleteToolsMock).not.toHaveBeenCalled();
    expect(detachMock).not.toHaveBeenCalled();
  });
});
