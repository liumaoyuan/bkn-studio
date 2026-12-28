/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { beforeEach, expect, it, vi } from "vitest";

import { runAgentChat } from "./agent-chat.service";
import { generateRuleDraft } from "./rule-ai.service";

const { detail, listRules } = vi.hoisted(() => ({ detail: vi.fn(), listRules: vi.fn() }));
vi.mock("./agent-chat.service", () => ({ runAgentChat: vi.fn(), DEFAULT_AGENT_CONFIG: {} }));
vi.mock("./object-type.service", () => ({ getKnowledgeNetworkObjectTypeDetail: detail }));
vi.mock("./rule.service", () => ({ listKnowledgeNetworkRules: listRules }));
vi.mock("@/framework/runtime/config", () => ({
  getRuntimeConfig: () => ({ locale: "zh-CN", auth: { tokenManager: {} } }),
}));

const chat = vi.mocked(runAgentChat);
const target = "builtin:update_instance:shipment";
const plan = { branches: [{ objectTypeId: "shipment", targetIds: [target] }] };
const missing = { error: "calculate_shipping_duration is not available in the catalog" };
const status = { object_type_id: "shipment", field: "status", operation: "!=", value: "已签收" };
const overdue = { object_type_id: "shipment", field: "overdue", operation: "==", value: true };
const action = {
  kind: "execute_operation",
  targetType: "action_type",
  actionTypeId: target,
  parameters: [
    { name: "id", value: { kind: "instance_property", property: "id" } },
    { name: "status", value: { kind: "const", value: "超时" } },
  ],
};

function draft(condition: object = overdue, actions: object[] = [action]) {
  return {
    name: "运单超时",
    comment: "",
    branches: [
      {
        objectTypeId: "shipment",
        condition: { operation: "and", sub_conditions: [status, condition] },
        actions,
      },
    ],
  };
}

function request(): Parameters<typeof generateRuleDraft>[0] {
  return {
    networkId: "delivery",
    networkName: "履约",
    modelName: "model",
    request: "运输时长超过承诺且未签收，更新运单状态为超时",
    mode: "create",
    current: { branches: [], name: "", comment: "" },
    signal: new AbortController().signal,
    onProgress: vi.fn(),
    t: (key) => key,
    catalog: {
      functions: [],
      relations: [],
      objectTypes: [{ value: "shipment", label: "运单" }],
      actionTypes: [
        {
          value: target,
          label: "修改运单",
          objectTypeId: "shipment",
          inputs: [
            { name: "id", type: "string", required: true, primary_key: true },
            { name: "status", type: "string", required: false },
          ],
        },
      ],
    },
  };
}

function respond(...outputs: (object | string)[]) {
  for (const output of outputs) {
    chat.mockImplementationOnce(async ({ onChunk }) => {
      const delta = typeof output === "string" ? output : JSON.stringify(output);
      onChunk({ type: "text", delta });
    });
  }
}

function contextAt(index: number): unknown {
  return JSON.parse(chat.mock.calls[index][0].history[0].content);
}

beforeEach(() => {
  chat.mockReset();
  listRules.mockReset().mockResolvedValue({ entries: [], totalCount: 0 });
  detail.mockReset().mockResolvedValue({
    dataProperties: [
      { name: "id", type: "string", primaryKey: true },
      { name: "status", type: "string", displayName: "状态" },
      { name: "overdue", type: "boolean", displayName: "超过承诺时长" },
    ],
  });
});

it("repairs a field comparison using a stored result, keeping action property mappings", async () => {
  detail.mockResolvedValueOnce({
    dataProperties: [
      { name: "id", type: "string", primaryKey: true },
      { name: "status", type: "string" },
      { name: "duration", type: "integer" },
      { name: "promise", type: "integer" },
      { name: "overdue", type: "boolean" },
    ],
  });
  const comparison = draft({
    object_type_id: "shipment",
    field: "duration",
    operation: ">",
    value_from: "property",
    compare_property: { field: "promise", aggregate: "single" },
  });
  respond(plan, comparison, draft());
  const result = await generateRuleDraft(request());
  expect(contextAt(2)).toMatchObject({ repair: { issue: "knowledgeNetwork.ruleAiConstantRequired" } });
  expect(result.draft?.branches[0]).toMatchObject({
    condition: { sub_conditions: [status, overdue] },
    action,
  });
});

it("rejects a stock aggregate even when the model labels it as a constant", async () => {
  const input = request();
  input.request = "订单行数量大于关联库存的可用数量时，更新订单行状态为缺货";
  input.catalog.objectTypes.push({ value: "line", label: "订单行" });
  const update = "builtin:update_instance:line";
  input.catalog.actionTypes.push({
    value: update,
    label: "修改订单行",
    objectTypeId: "line",
    inputs: input.catalog.actionTypes[0].inputs,
  });
  detail.mockResolvedValue({
    dataProperties: [
      { name: "id", type: "string", primaryKey: true },
      { name: "status", type: "string" },
      { name: "quantity", type: "integer" },
    ],
  });
  const stock = {
    object_type_id: "line",
    field: "quantity",
    operation: ">",
    compare_property: {
      field: "available_quantity",
      aggregate: "sum",
      group_by: ["warehouse_id"],
      latest_by: "snapshot_time",
      path: [
        { object_type_id: "product", relation_type_id: "line-product", relation_direction: "forward" },
        { object_type_id: "stock", relation_type_id: "product-stock", relation_direction: "forward" },
      ],
    },
  };
  const lineAction = {
    ...action,
    actionTypeId: update,
    parameters: [action.parameters[0], { name: "status", value: { kind: "const", value: "缺货" } }],
  };
  const proposal = (condition: object) => ({
    name: "库存不足",
    comment: "",
    branches: [{ objectTypeId: "line", condition, actions: [lineAction] }],
  });
  respond(
    { branches: [{ objectTypeId: "line", targetIds: [update] }] },
    proposal({ ...stock, value_from: "property" }),
    proposal({ ...stock, value_from: "const", value: 0 }),
    proposal({ ...stock, value_from: "property" }),
  );
  const result = await generateRuleDraft(input);
  expect(contextAt(2)).toMatchObject({ repair: { issue: "knowledgeNetwork.ruleAiConstantRequired" } });
  expect(contextAt(3)).toMatchObject({ repair: { issue: "knowledgeNetwork.ruleAiConstantRequired" } });
  expect(result).toMatchObject({ question: "knowledgeNetwork.ruleAiClarifyDraft" });
  expect(result.draft).toBeUndefined();
  expect(listRules).not.toHaveBeenCalled();
});

it("repairs malformed selection, unknown action, model diagnostics and an invalid field in order", async () => {
  const input = request();
  const wrong = draft({ ...overdue, field: "promised_duration" });
  respond(
    "{",
    { branches: [{ objectTypeId: "shipment", targetIds: ["builtin:invalid"] }] },
    plan,
    missing,
    wrong,
    draft(),
  );
  const result = await generateRuleDraft(input);
  expect(chat).toHaveBeenCalledTimes(6);
  expect(contextAt(1)).toMatchObject({ repair: { attempt: 1, previousResponse: "{" } });
  expect(contextAt(2)).toMatchObject({ repair: { issue: "knowledgeNetwork.ruleAiActionMissing" } });
  expect(contextAt(4)).toMatchObject({
    request: input.request,
    repair: { attempt: 1, issue: missing.error },
    actionPlan: plan.branches,
  });
  expect(chat.mock.calls[4][0].system).not.toContain(missing.error);
  expect(contextAt(5)).toMatchObject({
    repair: {
      attempt: 2,
      issue: "knowledgeNetwork.ruleAiUnknown",
      previousResponse: JSON.stringify(wrong),
    },
  });
  expect(input.onProgress).toHaveBeenCalledWith("knowledgeNetwork.ruleAiRepairDraft");
  expect(result.draft?.branches[0].condition.sub_conditions).toMatchObject([status, overdue]);
  expect(detail).toHaveBeenCalledTimes(1);
});

it("looks up missing conditions on direct neighbors once and preserves all planned actions", async () => {
  const input = request();
  input.request += "，再用运单编号创建履约异常";
  input.catalog.objectTypes.push(
    { value: "order", label: "订单" },
    { value: "exception", label: "履约异常" },
  );
  const create = "builtin:create_instance:exception";
  input.catalog.actionTypes.push({
    value: create,
    label: "创建履约异常",
    objectTypeId: "exception",
    inputs: [{ name: "id", type: "string", primary_key: true, required: true }],
  });
  input.catalog.relations.push({
    type: "direct",
    id: "ships",
    sourceObjectTypeId: "order",
    targetObjectTypeId: "shipment",
  });
  const related = {
    ...overdue,
    object_type_id: "order",
    relation_type_id: "ships",
    relation_direction: "backward",
  };
  detail
    .mockResolvedValueOnce({
      dataProperties: [
        { name: "status", type: "string" },
        { name: "id", type: "string", primaryKey: true },
      ],
    })
    .mockResolvedValueOnce({ dataProperties: [{ name: "id", type: "string", primaryKey: true }] });
  const second = { ...action, actionTypeId: create, parameters: [action.parameters[0]] };
  const corrected = draft(related, [action, second]);
  corrected.branches[0].condition.sub_conditions.push({
    object_type_id: "shipment",
    field: "id",
    operation: "exist",
  });
  respond(
    { branches: [{ objectTypeId: "shipment", targetIds: [target, create] }] },
    missing,
    draft(related),
    corrected,
  );
  const result = await generateRuleDraft(input);
  expect(contextAt(2)).toMatchObject({
    catalog: { objectTypes: [{ value: "shipment" }, { value: "exception" }, { value: "order" }] },
  });
  expect(contextAt(3)).toMatchObject({ repair: { issue: "knowledgeNetwork.ruleAiActionMismatch" } });
  expect(detail).toHaveBeenCalledTimes(3);
  expect(result.draft?.branches[0].additionalActions).toEqual([second]);
});

it("repairs wrong constant types and missing keys before returning a draft", async () => {
  const noKey = { ...action, parameters: action.parameters.slice(1) };
  respond(plan, draft({ ...overdue, value: "other_field" }), draft(overdue, [noKey]), draft());
  const result = await generateRuleDraft(request());
  expect(contextAt(2)).toMatchObject({ repair: { issue: "knowledgeNetwork.ruleAiConstantRequired" } });
  expect(contextAt(3)).toMatchObject({ repair: { issue: "knowledgeNetwork.fixedRequired" } });
  expect(result.draft?.branches[0].action).toEqual(action);
});

it("retains the original action and transition when repairing an edit to a condition", async () => {
  const input = request();
  input.mode = "edit";
  input.request = "增加未签收的条件，保持原动作和首次触发设置";
  input.current = {
    name: "运单超时",
    comment: "",
    branches: [
      {
        objectTypeId: "shipment",
        condition: overdue,
        onlyOnEnter: true,
        action: {
          kind: "execute_operation",
          targetType: "action_type",
          actionTypeId: target,
          parameters: [
            { name: "id", value: { kind: "instance_property", property: "id" } },
            { name: "status", value: { kind: "const", value: "待跟进" } },
          ],
        },
      },
    ],
  };
  respond(
    { branches: [{ objectTypeId: "shipment", keepActionFrom: 1 }] },
    draft({ ...status, value_from: "field" }),
    draft(),
  );
  const result = await generateRuleDraft(input);
  expect(chat).toHaveBeenCalledTimes(3);
  expect(result.draft?.branches[0]).toMatchObject({
    action: input.current.branches[0].action,
    onlyOnEnter: true,
    condition: { sub_conditions: [status, overdue] },
  });
});

it("asks for missing information after bounded repairs without exposing raw errors", async () => {
  const question = "哪个字段记录了承诺时长是否已超出？";
  respond(plan, missing, missing, { ...missing, question });
  const result = await generateRuleDraft(request());
  expect(chat).toHaveBeenCalledTimes(4);
  expect(result).toMatchObject({ question, fields: expect.arrayContaining(["运单 · 状态"]) });
  expect(JSON.stringify(result)).not.toContain(missing.error);
  expect(result.draft).toBeUndefined();
  expect(listRules).not.toHaveBeenCalled();
});

it("uses a localized prompt if the model cannot plan and returns only an English error", async () => {
  respond(missing, missing, missing);
  await expect(generateRuleDraft(request())).resolves.toEqual({
    question: "knowledgeNetwork.ruleAiClarifyPlan",
  });
  expect(detail).not.toHaveBeenCalled();
  expect(chat).toHaveBeenCalledTimes(3);
});

it("does not draft from missing subject metadata or expose the failed request", async () => {
  detail.mockRejectedValueOnce(new Error("HTTP 403"));
  respond(plan);
  const input = request();
  await expect(generateRuleDraft(input)).resolves.toEqual({
    question: "knowledgeNetwork.ruleAiCatalogUnavailable",
  });
  expect(chat).toHaveBeenCalledTimes(1);
  expect(detail).toHaveBeenCalledWith(input.networkId, "shipment", false, {
    skipErrorToast: true,
    signal: input.signal,
  });
});

it("still repairs a valid subject rule when optional related properties are unavailable", async () => {
  const input = request();
  input.catalog.objectTypes.push({ value: "order", label: "订单" });
  input.catalog.relations.push({
    type: "direct",
    id: "ships",
    sourceObjectTypeId: "order",
    targetObjectTypeId: "shipment",
  });
  detail
    .mockResolvedValueOnce({
      dataProperties: [
        { name: "id", type: "string", primaryKey: true },
        { name: "status", type: "string" },
        { name: "overdue", type: "boolean" },
      ],
    })
    .mockRejectedValueOnce(new Error("HTTP 403"));
  respond(plan, missing, draft());
  const result = await generateRuleDraft(input);
  expect(detail).toHaveBeenCalledTimes(2);
  expect(contextAt(2)).toMatchObject({ catalog: { relations: [] } });
  expect(JSON.stringify(contextAt(2))).not.toContain("HTTP 403");
  expect(result.draft?.branches[0].action).toEqual(action);
});

it("stops on cancellation without generating another draft", async () => {
  const controller = new AbortController();
  respond(plan, missing);
  const pending = generateRuleDraft({
    ...request(),
    signal: controller.signal,
    onProgress: (message) => {
      if (message === "knowledgeNetwork.ruleAiRepairDraft") controller.abort();
    },
  });
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(chat).toHaveBeenCalledTimes(2);
});

it("keeps provider errors out of repair prompts", async () => {
  chat.mockImplementationOnce(async ({ onChunk }) => {
    onChunk({ type: "error", error: "gateway refused the request" });
  });
  await expect(generateRuleDraft(request())).rejects.toThrow("gateway refused the request");
  expect(chat).toHaveBeenCalledTimes(1);
});
