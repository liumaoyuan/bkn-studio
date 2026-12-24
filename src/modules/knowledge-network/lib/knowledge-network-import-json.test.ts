/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import { validateKnowledgeNetworkImportJson } from "./knowledge-network-import-json";

describe("validateKnowledgeNetworkImportJson", () => {
  it("accepts a knowledge network model payload", () => {
    expect(
      validateKnowledgeNetworkImportJson({
        id: "orders",
        name: "订单网络",
        object_types: [],
        relation_types: [],
      }),
    ).toEqual({ ok: true });
    expect(validateKnowledgeNetworkImportJson({ id: "orders", name: "订单网络" })).toEqual({
      ok: true,
    });
  });

  it("accepts an entries wrapper of network models", () => {
    expect(
      validateKnowledgeNetworkImportJson({
        entries: [
          { id: "a", name: "A", object_types: [] },
          { id: "b", name: "B", object_types: [] },
        ],
      }),
    ).toEqual({ ok: true });
  });

  it("rejects the Copilot evidence.json attachment with a specific reason", () => {
    expect(
      validateKnowledgeNetworkImportJson({
        networkId: "tw_navy_kg",
        networkName: "台湾海军知识图谱",
        objects: [],
        relations: [],
        actions: [],
        risks: [],
      }),
    ).toEqual({ ok: false, reason: "evidence" });
  });

  it("rejects unrelated JSON that is not a network model", () => {
    expect(validateKnowledgeNetworkImportJson([])).toEqual({
      ok: false,
      reason: "invalid_model",
    });
    expect(validateKnowledgeNetworkImportJson({ hello: "world" })).toEqual({
      ok: false,
      reason: "invalid_model",
    });
  });
});
