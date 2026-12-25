/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { App } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/app/locales/i18n";
import type { CopilotIr } from "@/modules/knowledge-network/services/ontology-copilot.service";

import { OntologyCopilotDrawer } from "./OntologyCopilotDrawer";

vi.setConfig({ testTimeout: 30000 });

const {
  streamCopilotChat,
  analyzeCopilot,
  downloadCopilotBindingKit,
  downloadCopilotPackage,
  compileCopilotKnPayload,
  checkCopilotIr,
  importKnowledgeNetwork,
  getCopilotModelSettings,
  saveCopilotModelSettings,
  clearCopilotModelSettings,
  testCopilotModelSettings,
  listCopilotPlatformModels,
  listCopilotBaseNetworks,
  loadCopilotBaseDraft,
  introspectCopilotDatabaseStream,
  listCopilotDatabaseTables,
  testCopilotDatabaseConnection,
  compileCopilotAttachPlan,
  attachCopilotDataSource,
  createCopilotAlignmentViews,
  compileCopilotIndexPlan,
  applyCopilotIndexPlan,
  listCopilotEmbeddingModels,
  listCopilotIngestionDatasets,
  buildCopilotIngestionSample,
  listReportGraphSources,
  buildReportGraphCopilotSamples,
  findCopilotSynonyms,
  mergeCopilotSynonyms,
  mergeCopilotMaterial,
  reconcileCopilotImportedNetwork,
} = vi.hoisted(() => ({
  streamCopilotChat: vi.fn<
    (options: {
      draft?: unknown;
      messages?: Array<{ role: string; content: string }>;
      onEvent: (event: {
        type: "delta" | "done" | "error";
        text?: string;
        ir?: unknown;
        note?: string;
        clarifications?: Array<{
          id?: string;
          question: string;
          description?: string;
          options: Array<{ label: string; description?: string; recommended?: boolean }>;
        }>;
      }) => void;
    }) => Promise<void>
  >(),
  analyzeCopilot: vi.fn(),
  downloadCopilotBindingKit: vi.fn(),
  downloadCopilotPackage: vi.fn(),
  compileCopilotKnPayload: vi.fn(),
  checkCopilotIr: vi.fn(),
  importKnowledgeNetwork: vi.fn(),
  getCopilotModelSettings: vi.fn(),
  saveCopilotModelSettings: vi.fn(),
  clearCopilotModelSettings: vi.fn(),
  testCopilotModelSettings: vi.fn(),
  listCopilotPlatformModels: vi.fn(),
  listCopilotBaseNetworks: vi.fn(),
  loadCopilotBaseDraft: vi.fn(),
  introspectCopilotDatabaseStream: vi.fn(),
  listCopilotDatabaseTables: vi.fn(),
  testCopilotDatabaseConnection: vi.fn(),
  compileCopilotAttachPlan: vi.fn(),
  attachCopilotDataSource: vi.fn(),
  createCopilotAlignmentViews: vi.fn(),
  compileCopilotIndexPlan: vi.fn(),
  applyCopilotIndexPlan: vi.fn(),
  listCopilotEmbeddingModels: vi.fn(),
  listCopilotIngestionDatasets: vi.fn(),
  buildCopilotIngestionSample: vi.fn(),
  listReportGraphSources: vi.fn(),
  buildReportGraphCopilotSamples: vi.fn(),
  findCopilotSynonyms: vi.fn(),
  mergeCopilotSynonyms: vi.fn(),
  mergeCopilotMaterial: vi.fn(),
  reconcileCopilotImportedNetwork: vi.fn(),
}));

vi.mock("@/modules/knowledge-network/services/ontology-copilot.service", () => ({
  streamCopilotChat,
  analyzeCopilot,
  analyzeCopilotStream: analyzeCopilot,
  downloadCopilotBindingKit,
  downloadCopilotPackage,
  compileCopilotKnPayload,
  checkCopilotIr,
  getCopilotModelSettings,
  saveCopilotModelSettings,
  clearCopilotModelSettings,
  testCopilotModelSettings,
  listCopilotPlatformModels,
  introspectCopilotDatabaseStream,
  listCopilotDatabaseTables,
  testCopilotDatabaseConnection,
  compileCopilotAttachPlan,
  attachCopilotDataSource,
  createCopilotAlignmentViews,
  compileCopilotIndexPlan,
  applyCopilotIndexPlan,
  listCopilotEmbeddingModels,
  findCopilotSynonyms,
  mergeCopilotSynonyms,
  mergeCopilotMaterial,
  createCopilotSessionId: () => "test-session",
}));

vi.mock("@/modules/knowledge-network/services/copilot-ingestion.service", () => ({
  listCopilotIngestionDatasets,
  buildCopilotIngestionSample,
}));

vi.mock("@/modules/knowledge-network/services/report-graph-source.service", () => ({
  REPORT_GRAPH_RECORD_TYPES: ["entity", "assertion", "event"],
  REPORT_GRAPH_RECORD_TYPE_LABEL_KEYS: {
    assertion: "knowledgeNetwork.reportGraphRecordTypeAssertion",
    entity: "knowledgeNetwork.reportGraphRecordTypeEntity",
    event: "knowledgeNetwork.reportGraphRecordTypeEvent",
  },
  EmptyReportGraphSampleError: class extends Error {
    collectionName = "";
    recordType = "entity";
  },
  listReportGraphSources,
  buildReportGraphCopilotSamples,
}));

vi.mock("@/modules/knowledge-network/services/network.service", () => ({
  importKnowledgeNetwork,
}));
vi.mock("@/modules/knowledge-network/services/copilot-network-reconcile.service", () => ({
  reconcileCopilotImportedNetwork,
}));

vi.mock("@/modules/knowledge-network/services/copilot-base.service", () => ({
  listCopilotBaseNetworks,
  loadCopilotBaseDraft,
}));

const ir: CopilotIr = {
  networkId: "kn_demo",
  networkName: "设备运维网络",
  objectTypes: [
    { id: "device", name: "设备", properties: [] },
    { id: "fault", name: "故障", properties: [] },
  ],
  relations: [{ id: "device_has_fault", name: "设备发生故障", source: "device", target: "fault" }],
};

describe("OntologyCopilotDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCopilotModelSettings.mockResolvedValue({
      source: "file",
      mode: "manual",
      platformModel: "",
      platformModelName: "",
      baseUrl: "http://model.test/v1",
      model: "test-model",
      apiKeyMasked: "sk-***",
    });
    testCopilotModelSettings.mockResolvedValue({ ok: true, latencyMs: 15 });
    listCopilotPlatformModels.mockResolvedValue({ ok: true, models: [] });
    listReportGraphSources.mockResolvedValue([]);
    buildReportGraphCopilotSamples.mockResolvedValue([]);
    checkCopilotIr.mockImplementation((value: unknown) =>
      Promise.resolve({
        ok: true,
        ir: value,
        changed: false,
        issues: [],
        summary: { errors: 0, warnings: 0, fixed: 0 },
      }),
    );
    // 草案会自动存到 localStorage；用例之间必须清掉，否则后一个用例会把前一个的草案恢复出来。
    window.localStorage.clear();
  });

  it("streams assistant output into the message list", async () => {
    streamCopilotChat.mockImplementation(({ onEvent }) => {
      onEvent({ type: "delta", text: "候选对象：" });
      onEvent({ type: "delta", text: "设备、故障" });
      onEvent({ type: "done" });
      return Promise.resolve();
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "围绕设备与故障建模" } });
    // antd 会在两个汉字的按钮文案中插入空格（「发 送」），所以按关键字匹配而不是精确文本。
    fireEvent.click(screen.getByRole("button", { name: /发\s*送|Send/ }));

    await waitFor(() => expect(screen.getByText("候选对象：设备、故障")).toBeInTheDocument());
    expect(streamCopilotChat).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "test-session",
        messages: [{ content: "围绕设备与故障建模", role: "user" }],
      }),
    );
  });

  it("collects multiple clarification choices and sends them together", async () => {
    let callCount = 0;
    streamCopilotChat.mockImplementation(({ onEvent }) => {
      callCount += 1;
      if (callCount === 1) {
        onEvent({ type: "delta", text: "我建议新增「物流源」；有两项需要你确认。" });
        onEvent({
          type: "done",
          clarifications: [
            {
              question: "「物流源」按哪种粒度建模？",
              description: "这会决定一个物流源对应多个运单，还是只对应一条线路。",
              options: [
                {
                  label: "承运商主体",
                  description: "一个物流源可关联多个运单",
                  recommended: true,
                },
                {
                  label: "具体发货渠道或线路",
                  description: "按线路表达更细粒度",
                },
              ],
            },
            {
              question: "物流源先保留哪些属性？",
              options: [
                {
                  label: "先保留最小字段",
                  description: "编号、名称、类型、状态",
                  recommended: true,
                },
                {
                  label: "一次补全全部属性",
                  description: "补充覆盖区域、服务时效等",
                },
              ],
            },
          ],
        });
      } else {
        onEvent({ type: "delta", text: "已按你的选择继续。" });
        onEvent({ type: "done" });
      }
      return Promise.resolve();
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "新增物流源对象并补充关系" } });
    fireEvent.click(screen.getByRole("button", { name: /发\s*送|Send/ }));

    expect(
      await screen.findByText(i18n.t("knowledgeNetwork.copilotChatDecisionTitle", { count: 2 })),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(i18n.t("knowledgeNetwork.copilotChatDecisionRecommended")),
    ).toHaveLength(2);

    const continueButton = screen.getByRole("button", {
      name: i18n.t("knowledgeNetwork.copilotChatDecisionSubmit"),
    });
    expect(continueButton).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /承运商主体/ }));
    fireEvent.click(screen.getByRole("button", { name: /先保留最小字段/ }));
    expect(continueButton).not.toBeDisabled();

    expect(
      screen.queryByPlaceholderText(i18n.t("knowledgeNetwork.copilotChatDecisionNotePlaceholder")),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: i18n.t("knowledgeNetwork.copilotChatDecisionNoteToggle"),
      }),
    );
    fireEvent.change(
      screen.getByPlaceholderText(i18n.t("knowledgeNetwork.copilotChatDecisionNotePlaceholder")),
      { target: { value: "同时保留数据来源字段" } },
    );
    fireEvent.click(continueButton);

    await waitFor(() => expect(streamCopilotChat).toHaveBeenCalledTimes(2));
    const reply = streamCopilotChat.mock.calls[1][0].messages?.at(-1);
    expect(reply?.role).toBe("user");
    expect(reply?.content).toContain("「物流源」按哪种粒度建模？");
    expect(reply?.content).toContain("承运商主体");
    expect(reply?.content).toContain("先保留最小字段");
    expect(reply?.content).toContain("同时保留数据来源字段");
  });

  it("把预览选中的对象作为聚焦上下文拼进下一条消息", async () => {
    const onClearFocusedObject = vi.fn();
    streamCopilotChat.mockImplementation(({ onEvent }) => {
      onEvent({ type: "done" });
      return Promise.resolve();
    });

    render(
      <App>
        <OntologyCopilotDrawer
          focusedObject={{ id: "fleet", name: "舰队" }}
          onClearFocusedObject={onClearFocusedObject}
          onClose={() => undefined}
          open
        />
      </App>,
    );

    expect(
      screen.getByText(i18n.t("knowledgeNetwork.copilotFocusChip", { name: "舰队" })),
    ).toBeInTheDocument();

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "它有哪些属性" } });
    fireEvent.click(screen.getByRole("button", { name: /发\s*送|Send/ }));

    await waitFor(() =>
      expect(streamCopilotChat).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: [
            {
              content: `${i18n.t("knowledgeNetwork.copilotFocusPrefix", { name: "舰队" })}\n它有哪些属性`,
              role: "user",
            },
          ],
        }),
      ),
    );

    fireEvent.click(
      screen.getByRole("button", { name: i18n.t("knowledgeNetwork.copilotFocusClear") }),
    );
    expect(onClearFocusedObject).toHaveBeenCalled();
  });

  it("草案被模型改写后回传变化的对象 id", async () => {
    const onChangeApplied = vi.fn();
    analyzeCopilot
      .mockResolvedValueOnce({ ok: true, mode: "heuristic", ir, warnings: [] })
      .mockResolvedValueOnce({
        ok: true,
        mode: "heuristic",
        ir: {
          ...ir,
          objectTypes: [...ir.objectTypes, { id: "spare", name: "备件", properties: [] }],
        },
        warnings: [],
      });

    render(
      <App>
        <OntologyCopilotDrawer onChangeApplied={onChangeApplied} onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));
    await waitFor(() => expect(analyzeCopilot).toHaveBeenCalledTimes(1));
    // 第一次生成只建立草案，不算「改写」，因此不应回传变化。
    expect(onChangeApplied).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));
    await waitFor(() => expect(onChangeApplied).toHaveBeenCalledTimes(1));
    expect(onChangeApplied).toHaveBeenCalledWith(["spare"]);
  });

  it("generates a draft and downloads the package", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByText("设备运维网络")).toBeInTheDocument());
    expect(screen.getByDisplayValue("设备")).toBeInTheDocument();
    expect(analyzeCopilot).toHaveBeenCalledWith(expect.objectContaining({ text: "设备与故障" }));

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotDownload")));
    await waitFor(() => expect(downloadCopilotPackage).toHaveBeenCalled());
  });
  it("shows how many columns and values were masked before the model call", async () => {
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "heuristic",
      ir,
      warnings: [],
      masking: { columns: 3, values: 12 },
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() =>
      expect(
        screen.getByText(i18n.t("knowledgeNetwork.copilotMaskedHint", { columns: 3, values: 12 })),
      ).toBeInTheDocument(),
    );
  });
  it("shows inferred data bindings when the draft carries source tables", async () => {
    const boundIr = {
      ...ir,
      objectTypes: [
        {
          id: "device",
          name: "设备",
          sourceTable: "10-设备台账",
          properties: [
            {
              name: "device_code",
              displayName: "设备编号",
              type: "string",
              mappedField: "设备编号",
            },
          ],
        },
        { id: "fault", name: "故障", properties: [] },
      ],
    };
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir: boundIr, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() =>
      expect(
        screen.getByText(i18n.t("knowledgeNetwork.copilotBindingHint", { bound: 1, total: 2 })),
      ).toBeInTheDocument(),
    );
  });

  it("downloads the data access kit from the binding box", async () => {
    const boundIr = {
      ...ir,
      objectTypes: [
        {
          id: "device",
          name: "设备",
          sourceTable: "10-设备台账",
          properties: [
            {
              name: "device_code",
              displayName: "设备编号",
              type: "string",
              mappedField: "设备编号",
            },
          ],
        },
        { id: "fault", name: "故障", properties: [] },
      ],
    };
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "heuristic",
      ir: boundIr,
      warnings: [],
      binding: {
        tables: 1,
        objects: 2,
        boundObjects: 1,
        properties: 1,
        mappedProperties: 1,
        inferredPrimaryKeys: 1,
        inferredRelations: 0,
      },
      bindingDetails: {
        objects: [
          {
            objectId: "device",
            objectName: "设备",
            table: "10-设备台账",
            primaryKey: { property: "device_code", column: "设备编号" },
            properties: [{ property: "device_code", column: "设备编号", type: "string" }],
          },
        ],
        relations: [],
      },
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    const kitButton = await screen.findByText(i18n.t("knowledgeNetwork.copilotBindingKit"));
    fireEvent.click(kitButton);
    await waitFor(() => expect(downloadCopilotBindingKit).toHaveBeenCalled());
  });

  it("shows action and risk types when the draft carries four elements", async () => {
    const fourElementIr = {
      ...ir,
      actionTypes: [
        {
          id: "act_fault",
          name: "标记故障已处理",
          actionType: "modify" as const,
          boundObject: "fault",
        },
        { id: "act_watch", name: "关闭告警", actionType: "modify" as const, boundObject: "device" },
      ],
      riskTypes: [
        {
          id: "risk_overdue",
          name: "工单超期未关闭",
          policies: ["超过 24 小时升级", "超过 48 小时通报"],
        },
      ],
    };
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "heuristic",
      ir: fourElementIr,
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() =>
      expect(
        screen.getByText(i18n.t("knowledgeNetwork.copilotActionTypes", { count: 2 })),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByText(i18n.t("knowledgeNetwork.copilotRiskTypes", { count: 1 })),
    ).toBeInTheDocument();
    // 行动/风险名称现在是可编辑输入框，用 displayValue 断言。
    expect(screen.getByDisplayValue("标记故障已处理")).toBeInTheDocument();
    expect(screen.getByDisplayValue("工单超期未关闭")).toBeInTheDocument();

    // 改名一个行动
    fireEvent.change(screen.getByDisplayValue("标记故障已处理"), {
      target: { value: "标记故障处理完成" },
    });
    expect(screen.getByDisplayValue("标记故障处理完成")).toBeInTheDocument();

    // 删除最后一个风险（按钮顺序：对象 2、关系 1、行动 2、风险 1）
    const deleteButtons = screen.getAllByRole("button", { name: /^删除/ });
    fireEvent.click(deleteButtons[deleteButtons.length - 1]);
    expect(screen.queryByDisplayValue("工单超期未关闭")).not.toBeInTheDocument();
  });
  it("renames and removes draft entries before downloading", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));

    const deviceInput = await screen.findByDisplayValue("设备");
    fireEvent.change(deviceInput, { target: { value: "设备台账" } });
    expect(screen.getByDisplayValue("设备台账")).toBeInTheDocument();

    // 两个对象各一个删除按钮、一条关系一个删除按钮，删除最后一条关系。
    const deleteButtons = screen.getAllByRole("button", { name: /^删除/ });
    expect(deleteButtons).toHaveLength(3);
    fireEvent.click(deleteButtons[2]);

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotDownload")));
    await waitFor(() => expect(downloadCopilotPackage).toHaveBeenCalled());

    const payload = downloadCopilotPackage.mock.calls[0][0] as unknown as typeof ir;
    expect(payload.objectTypes.map((item) => item.name)).toContain("设备台账");
    expect(payload.relations).toHaveLength(0);
  });
  it("filters draft entries by keyword", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));
    await screen.findByDisplayValue("设备");

    const search = screen.getByPlaceholderText(i18n.t("knowledgeNetwork.copilotDraftSearch"));
    fireEvent.change(search, { target: { value: "故障" } });

    await waitFor(() => expect(screen.queryByDisplayValue("设备")).not.toBeInTheDocument());
    expect(screen.getAllByDisplayValue(/故障/).length).toBeGreaterThan(0);

    fireEvent.change(search, { target: { value: "不存在的东西" } });
    await waitFor(() =>
      expect(screen.getAllByText(i18n.t("knowledgeNetwork.copilotNoMatch")).length).toBeGreaterThan(
        0,
      ),
    );

    fireEvent.change(search, { target: { value: "" } });
    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());
  });

  it("batch selects and deletes draft entries", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));
    await screen.findByDisplayValue("设备");

    const deviceCheckbox = screen.getAllByRole("checkbox").find((box) => {
      const row = box.closest("div");
      return Boolean(row?.querySelector('input[value="设备"]'));
    });
    if (!deviceCheckbox) {
      throw new Error("device checkbox not found");
    }
    // The drawer now pre-selects matched drafts, so clear the selection first.
    const selectAll = screen.getAllByRole("checkbox")[0] as HTMLInputElement | undefined;
    if (selectAll?.checked) {
      fireEvent.click(selectAll);
    }

    fireEvent.click(deviceCheckbox);
    expect(
      screen.getAllByText(i18n.t("knowledgeNetwork.copilotSelected", { count: 1 })).length,
    ).toBeGreaterThan(0);

    const deleteSelected = screen
      .getAllByText(i18n.t("knowledgeNetwork.copilotDeleteSelected"))
      .map((node) => node.closest("button"))
      .find((node): node is HTMLButtonElement => Boolean(node) && !node?.disabled);
    if (!deleteSelected) {
      throw new Error("delete-selected button not found");
    }
    fireEvent.click(deleteSelected);

    await waitFor(() => expect(screen.queryByDisplayValue("设备")).not.toBeInTheDocument());
    expect(screen.queryByDisplayValue("设备发生故障")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("故障")).toBeInTheDocument();

    const faultCheckbox = screen.getAllByRole("checkbox").find((box) => {
      const row = box.closest("div");
      return Boolean(row?.querySelector('input[value="故障"]'));
    });
    if (!faultCheckbox) {
      throw new Error("fault checkbox not found");
    }
    fireEvent.click(faultCheckbox);

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotDownload")));
    await waitFor(() => expect(downloadCopilotPackage).toHaveBeenCalled());
    const payload = downloadCopilotPackage.mock.calls[0][0] as unknown as typeof ir;
    expect(payload.objectTypes.map((item) => item.id)).toEqual(["fault"]);
    expect(payload.relations).toHaveLength(0);
  });

  it("edits object properties and keeps them in the draft", async () => {
    const irWithProperties: CopilotIr = {
      networkId: "kn_demo",
      networkName: "设备运维网络",
      objectTypes: [
        {
          id: "device",
          name: "设备",
          primaryKey: "device_code",
          properties: [
            { name: "device_code", displayName: "设备编号", type: "string" },
            { name: "install_date", displayName: "投运日期", type: "datetime" },
          ],
        },
        { id: "fault", name: "故障", properties: [] },
      ],
      relations: [
        { id: "device_has_fault", name: "设备发生故障", source: "device", target: "fault" },
      ],
    };
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "heuristic",
      ir: irWithProperties,
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));
    await screen.findByDisplayValue("设备");

    fireEvent.click(
      screen.getByRole("button", {
        name: `${i18n.t("knowledgeNetwork.copilotEditProperties")} 设备`,
      }),
    );
    await screen.findByText(i18n.t("knowledgeNetwork.copilotPropertiesTitle", { name: "设备" }));

    const displayNameInputs = screen.getAllByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotPropertyDisplayName"),
    );
    fireEvent.change(displayNameInputs[0], { target: { value: "设备编号（新）" } });

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotAddProperty")));
    const nameInputs = screen.getAllByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotPropertyName"),
    );
    fireEvent.change(nameInputs[nameInputs.length - 1], { target: { value: "remark" } });

    fireEvent.click(screen.getByRole("button", { name: /保\s*存|Save/ }));

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotDownload")));
    await waitFor(() => expect(downloadCopilotPackage).toHaveBeenCalled());
    const payload = downloadCopilotPackage.mock.calls[0][0] as unknown as typeof ir;
    const device = payload.objectTypes.find((item) => item.id === "device");
    expect(device?.primaryKey).toBe("device_code");
    expect(device?.properties.map((item) => item.name)).toEqual([
      "device_code",
      "install_date",
      "remark",
    ]);
    expect(device?.properties[0]?.displayName).toBe("设备编号（新）");
  });

  it("blocks importing when pre-flight reports unfixed errors", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "llm", ir, warnings: [] });
    checkCopilotIr.mockResolvedValue({
      ok: true,
      ir,
      changed: false,
      issues: [
        {
          level: "error",
          code: "relation_endpoint_missing",
          message: "关系「设备发生故障」缺少目标对象",
          fixed: false,
        },
      ],
      summary: { errors: 1, warnings: 0, fixed: 0 },
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));
    await screen.findByDisplayValue("设备");

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotImport")));
    await waitFor(() => expect(checkCopilotIr).toHaveBeenCalled());
    expect(importKnowledgeNetwork).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(/导入前检查发现 1 处问题/)).toBeInTheDocument());
  });

  it("filters objects by property scope", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));
    await screen.findByDisplayValue("设备");

    // 打开「全部对象」下拉，选择「有属性」；mock 数据没有属性 → 空结果
    const scopeSelect = screen.getAllByRole("combobox")[0];
    fireEvent.mouseDown(scopeSelect);
    const option = await screen.findByText(i18n.t("knowledgeNetwork.copilotScopeWithProps"));
    fireEvent.click(option);

    await waitFor(() =>
      expect(screen.getAllByText(i18n.t("knowledgeNetwork.copilotNoMatch")).length).toBeGreaterThan(
        0,
      ),
    );
  });

  it("adds objects/relations and recomputes ids from ascii names", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));
    await screen.findByDisplayValue("设备");

    // 改成 ASCII 名称 → id 应重算，关系端点跟着改
    fireEvent.change(screen.getByDisplayValue("设备"), { target: { value: "device_asset" } });
    await waitFor(() => expect(screen.getByDisplayValue("device_asset")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /新增对象/ }));
    await waitFor(() => expect(screen.getByDisplayValue("新对象 3")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /新增关系/ }));
    await waitFor(() => expect(screen.getByDisplayValue("新关系 2")).toBeInTheDocument());

    expect(screen.getByDisplayValue("device_asset")).toBeInTheDocument();

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotDownload")));
    await waitFor(() => expect(downloadCopilotPackage).toHaveBeenCalled());

    const payload = downloadCopilotPackage.mock.calls[0][0] as unknown as typeof ir;
    expect(payload.objectTypes.map((item) => item.id)).toEqual(["device_asset", "fault", "obj_3"]);
    expect(payload.relations).toHaveLength(2);
    expect(payload.relations[0]).toMatchObject({
      id: "device_asset_fault",
      source: "device_asset",
      target: "fault",
    });
    expect(payload.relations[1]).toMatchObject({ source: "device_asset", target: "fault" });
  }, 30000);

  it("applies a draft returned by the chat stream", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });
    const updatedIr = {
      ...ir,
      objectTypes: [...ir.objectTypes, { id: "spare_part", name: "备件", properties: [] }],
    };
    streamCopilotChat.mockImplementation(({ onEvent }) => {
      onEvent({ type: "delta", text: "已新增备件对象。" });
      onEvent({ type: "done", ir: updatedIr });
      return Promise.resolve();
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));
    await screen.findByDisplayValue("设备");

    fireEvent.change(input, { target: { value: "再加一个备件对象" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 13 });

    await waitFor(() => expect(screen.getByDisplayValue("备件")).toBeInTheDocument());
    // 发送时应把当前草案带给后端
    const chatCall = streamCopilotChat.mock.calls.at(-1)?.[0];
    expect(chatCall?.draft).toMatchObject({ networkId: "kn_demo" });
    // 对话式编辑返回新草案后，原有对象和新增对象都应保持勾选，否则「导入到平台」会被拦截。
    expect(
      await screen.findByText(
        i18n.t("knowledgeNetwork.copilotImportSelectionCount", {
          selected: 3,
          total: 3,
          relations: 1,
          relationTotal: 1,
        }),
      ),
    ).toBeInTheDocument();
  });

  it("submits the requirement with Enter to generate a draft", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "llm", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 13 });

    await waitFor(() => expect(analyzeCopilot).toHaveBeenCalledTimes(1));
    expect(testCopilotModelSettings).toHaveBeenCalledTimes(1);
  });

  it("prompts and opens model settings when the connection check fails", async () => {
    testCopilotModelSettings.mockResolvedValue({ ok: false, error: "connect ECONNREFUSED" });
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "llm", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByRole("button", { name: /生成本体草案/ }));

    await waitFor(() => expect(testCopilotModelSettings).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(
        i18n.t("knowledgeNetwork.copilotModelNotReady", { error: "connect ECONNREFUSED" }),
      ),
    ).toBeInTheDocument();
    expect(analyzeCopilot).not.toHaveBeenCalled();
    expect(
      await screen.findByText(i18n.t("knowledgeNetwork.copilotSettingsTitle")),
    ).toBeInTheDocument();
  });

  it("saves model settings from the drawer header", async () => {
    listCopilotPlatformModels.mockResolvedValue({
      ok: true,
      models: [{ id: "deepseek", name: "deepseek", isDefault: true }],
    });
    getCopilotModelSettings.mockResolvedValue({
      source: "env",
      mode: "manual",
      platformModel: "",
      platformModelName: "",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      apiKeyMasked: "sk-9***5f5e",
    });
    saveCopilotModelSettings.mockResolvedValue({
      ok: true,
      settings: {
        source: "file",
        mode: "manual",
        platformModel: "",
        platformModelName: "",
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
        apiKeyMasked: "sk-9***5f5e",
      },
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: i18n.t("knowledgeNetwork.copilotSettings") }),
    );

    // antd 会在两个汉字的按钮文案中插入空格（「保 存」），用宽松匹配。
    const saveButton = await screen.findByRole("button", { name: /保\s*存|Save/ });
    fireEvent.click(saveButton);

    await waitFor(() => expect(saveCopilotModelSettings).toHaveBeenCalledTimes(1));
    expect(saveCopilotModelSettings).toHaveBeenCalledWith({
      mode: "manual",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      apiKey: undefined,
    });
    await waitFor(() =>
      expect(screen.getByText(i18n.t("knowledgeNetwork.copilotSettingsSaved"))).toBeInTheDocument(),
    );
  });

  it("tests a platform model with both its ID and display name", async () => {
    listCopilotPlatformModels.mockResolvedValue({
      ok: true,
      models: [
        {
          id: "2126950850680197120",
          name: "deepseek",
          isDefault: true,
        },
      ],
    });
    getCopilotModelSettings.mockResolvedValue({
      source: "none",
      mode: "platform",
      platformModel: "",
      platformModelName: "",
      baseUrl: "",
      model: "",
      apiKeyMasked: "",
    });
    testCopilotModelSettings.mockResolvedValue({
      ok: true,
      latencyMs: 25,
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: i18n.t("knowledgeNetwork.copilotSettings") }),
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: i18n.t("knowledgeNetwork.copilotSettingsTest"),
      }),
    );

    await waitFor(() =>
      expect(testCopilotModelSettings).toHaveBeenCalledWith({
        mode: "platform",
        platformModel: "2126950850680197120",
        platformModelName: "deepseek",
      }),
    );
  });

  it("clears the draft and conversation", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    fireEvent.change(
      screen.getByPlaceholderText(i18n.t("knowledgeNetwork.copilotInputPlaceholder")),
      {
        target: { value: "设备故障工单" },
      },
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: new RegExp(i18n.t("knowledgeNetwork.copilotGenerate")),
      }),
    );

    // 草案生成后能看到对象输入框
    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());

    fireEvent.click(await screen.findByRole("button", { name: /清\s*空|Clear/ }));

    await waitFor(() => expect(screen.queryByDisplayValue("设备")).not.toBeInTheDocument());
    expect(screen.queryByText(/个对象类型/)).not.toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(i18n.t("knowledgeNetwork.copilotInputPlaceholder")),
    ).toHaveValue("");
  });

  it("imports the draft into the platform", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "llm", ir, warnings: [] });
    compileCopilotKnPayload.mockResolvedValue({
      ok: true,
      payload: { id: ir.networkId, name: ir.networkName, branch: "main" },
    });
    importKnowledgeNetwork.mockResolvedValue(undefined);
    compileCopilotIndexPlan.mockResolvedValue({
      ok: true,
      plan: {
        suggestions: [
          {
            objectId: "device",
            objectName: "设备",
            resourceName: "t_device",
            primaryKeyField: "device_id",
            fulltextFields: ["device_name"],
            vectorFields: [],
          },
        ],
        summary: { objects: 1, fulltextFields: 1, vectorFields: 0 },
        warnings: [],
      },
    });
    listCopilotEmbeddingModels.mockResolvedValue([]);
    applyCopilotIndexPlan.mockResolvedValue({
      tasks: [
        {
          objectId: "device",
          objectName: "设备",
          resourceName: "t_device",
          status: "completed",
          fulltextFields: ["device_name"],
          vectorFields: [],
        },
      ],
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByText("设备运维网络")).toBeInTheDocument());
    expect(
      screen.getByText(
        i18n.t("knowledgeNetwork.copilotImportSelectionCount", {
          selected: 2,
          total: 2,
          relations: 1,
          relationTotal: 1,
        }),
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotImport")));

    await waitFor(() =>
      expect(importKnowledgeNetwork).toHaveBeenCalledWith(
        expect.objectContaining({ id: ir.networkId }),
        undefined,
        "detach",
      ),
    );
    expect(
      screen.getByText(i18n.t("knowledgeNetwork.copilotImportOk", { name: ir.networkName })),
    ).toBeInTheDocument();
  });

  it("keeps every repaired object selected on the first import", async () => {
    const raw: CopilotIr = {
      networkId: "kn_generated",
      networkName: "设备与故障网络",
      objectTypes: [
        { id: "raw-device", name: "设备", properties: [] },
        { id: "raw-fault", name: "故障", properties: [] },
      ],
      relations: [
        {
          id: "raw-device-fault",
          name: "产生故障",
          source: "raw-device",
          target: "raw-fault",
        },
      ],
    };
    const repaired: CopilotIr = {
      ...raw,
      networkId: "kn_generated_abc12",
      objectTypes: [
        { id: "device", name: "设备", properties: [] },
        { id: "fault", name: "故障", properties: [] },
      ],
      relations: [
        {
          id: "device_fault",
          name: "产生故障",
          source: "device",
          target: "fault",
        },
      ],
    };
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "llm", ir: raw, warnings: [] });
    checkCopilotIr.mockImplementation((value: unknown) =>
      Promise.resolve({
        ok: true,
        ir: { ...repaired, networkId: (value as CopilotIr).networkId },
        changed: true,
        issues: [],
        summary: { errors: 0, warnings: 0, fixed: 2 },
      }),
    );
    compileCopilotKnPayload.mockImplementation((draft: CopilotIr) =>
      Promise.resolve({
        ok: true,
        payload: {
          id: draft.networkId,
          name: draft.networkName,
          object_types: draft.objectTypes,
          relation_types: draft.relations,
        },
      }),
    );
    importKnowledgeNetwork.mockResolvedValue(undefined);
    compileCopilotIndexPlan.mockResolvedValue({ ok: false, errors: ["skip"] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );
    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));
    await waitFor(() => expect(screen.getByText("设备与故障网络")).toBeInTheDocument());

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotImport")));

    await waitFor(() => expect(importKnowledgeNetwork).toHaveBeenCalledTimes(1));
    const compiledDraft = compileCopilotKnPayload.mock.calls[0][0] as CopilotIr;
    expect(compiledDraft.objectTypes.map((item) => item.name)).toEqual(["设备", "故障"]);
    expect(compiledDraft.relations.map((item) => item.name)).toEqual(["产生故障"]);
    expect(compiledDraft.networkId).toMatch(/^kn_generated_[a-z0-9]+$/);
    expect(new Set(compiledDraft.objectTypes.map((item) => item.color)).size).toBe(2);
  });

  it("retries with a unique id when the platform reports an existing network", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "llm", ir, warnings: [] });
    compileCopilotKnPayload.mockResolvedValue({
      ok: true,
      payload: { id: ir.networkId, name: ir.networkName, branch: "main" },
    });
    compileCopilotIndexPlan.mockResolvedValue({ ok: false, errors: ["skip index plan"] });
    importKnowledgeNetwork
      .mockRejectedValueOnce(
        new Error(`The knowledge network with id [${ir.networkId}] already exists!`),
      )
      .mockResolvedValueOnce(undefined);

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByText("设备运维网络")).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotImport")));

    await waitFor(() => expect(importKnowledgeNetwork).toHaveBeenCalledTimes(2));
    const retried = importKnowledgeNetwork.mock.calls[1][0] as { id?: string };
    expect(retried.id).toMatch(new RegExp(`^${ir.networkId}_`));
    expect(
      screen.getByText(i18n.t("knowledgeNetwork.copilotImportOk", { name: ir.networkName })),
    ).toBeInTheDocument();
  });

  it("retries with a unique name when the platform reports an existing network name", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "llm", ir, warnings: [] });
    compileCopilotKnPayload.mockResolvedValue({
      ok: true,
      payload: { id: ir.networkId, name: ir.networkName, branch: "main" },
    });
    compileCopilotIndexPlan.mockResolvedValue({ ok: false, errors: ["skip index plan"] });
    const nameConflict = Object.assign(new Error("network name already exists"), {
      isAxiosError: true,
      response: {
        status: 403,
        data: {
          error_code: "BknBackend.KnowledgeNetwork.KNNameExisted",
          description: "业务知识网络名称已经存在",
        },
      },
    });
    importKnowledgeNetwork.mockRejectedValueOnce(nameConflict).mockResolvedValueOnce(undefined);

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByText("设备运维网络")).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotImport")));

    await waitFor(() => expect(importKnowledgeNetwork).toHaveBeenCalledTimes(2));
    const retried = importKnowledgeNetwork.mock.calls[1][0] as {
      id?: string;
      name?: string;
    };
    expect(retried.id).toMatch(new RegExp(`^${ir.networkId}_`));
    expect(retried.name).not.toBe(ir.networkName);
    expect(retried.name).toContain(ir.networkName);
    expect(
      screen.getByText(i18n.t("knowledgeNetwork.copilotImportOk", { name: retried.name })),
    ).toBeInTheDocument();
  });

  it("opens the imported network from the drawer", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "llm", ir, warnings: [] });
    compileCopilotKnPayload.mockResolvedValue({
      ok: true,
      payload: { id: ir.networkId, name: ir.networkName, branch: "main" },
    });
    importKnowledgeNetwork.mockResolvedValue(undefined);
    compileCopilotIndexPlan.mockResolvedValue({ ok: false, errors: ["skip index plan"] });
    const onOpenNetwork = vi.fn();

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} onOpenNetwork={onOpenNetwork} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByText("设备运维网络")).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotImport")));

    const openButton = await screen.findByRole("button", {
      name: i18n.t("knowledgeNetwork.copilotOpenNetwork"),
    });
    fireEvent.click(openButton);

    expect(onOpenNetwork).toHaveBeenCalledWith(ir.networkId);
  });

  it("loads an existing network and imports with overwrite", async () => {
    const baseIr: CopilotIr = {
      networkId: "kn_domain_risk",
      networkName: "领域风控知识网络",
      objectTypes: [
        { id: "risk_order", name: "风险订单", properties: [{ name: "order_id", type: "string" }] },
      ],
      relations: [],
    };
    listCopilotBaseNetworks.mockResolvedValue([{ id: "kn_domain_risk", name: "领域风控知识网络" }]);
    loadCopilotBaseDraft.mockResolvedValue({
      network: { id: "kn_domain_risk", name: "领域风控知识网络" },
      ir: baseIr,
    });
    compileCopilotKnPayload.mockResolvedValue({
      ok: true,
      payload: { id: baseIr.networkId, name: baseIr.networkName, branch: "main" },
    });
    importKnowledgeNetwork.mockResolvedValue(undefined);
    compileCopilotIndexPlan.mockResolvedValue({
      ok: true,
      plan: {
        suggestions: [
          {
            objectId: "device",
            objectName: "设备",
            resourceName: "t_device",
            primaryKeyField: "device_id",
            fulltextFields: ["device_name"],
            vectorFields: [],
          },
        ],
        summary: { objects: 1, fulltextFields: 1, vectorFields: 0 },
        warnings: [],
      },
    });
    listCopilotEmbeddingModels.mockResolvedValue([]);
    applyCopilotIndexPlan.mockResolvedValue({
      tasks: [
        {
          objectId: "device",
          objectName: "设备",
          resourceName: "t_device",
          status: "completed",
          fulltextFields: ["device_name"],
          vectorFields: [],
        },
      ],
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotBaseButton")));
    await waitFor(() => expect(listCopilotBaseNetworks).toHaveBeenCalled());

    fireEvent.mouseDown(await screen.findByRole("combobox"));
    const options = await screen.findAllByText("领域风控知识网络");
    fireEvent.click(options[options.length - 1]);

    fireEvent.click(screen.getByRole("button", { name: /载\s*入/ }));

    await waitFor(() =>
      expect(
        screen.getByText(i18n.t("knowledgeNetwork.copilotBaseTag", { name: "领域风控知识网络" })),
      ).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotUpdateExisting")));

    await waitFor(() =>
      expect(importKnowledgeNetwork).toHaveBeenCalledWith(
        expect.objectContaining({ id: baseIr.networkId }),
        "overwrite",
        "detach",
      ),
    );
    expect(
      screen.getByText(
        i18n.t("knowledgeNetwork.copilotImportOverwriteOk", { name: baseIr.networkName }),
      ),
    ).toBeInTheDocument();
    expect(reconcileCopilotImportedNetwork).toHaveBeenCalledWith(
      baseIr.networkId,
      ["risk_order"],
      [],
    );
  }, 30000);

  it("saves the incremental draft as a new network", async () => {
    const baseIr: CopilotIr = {
      networkId: "kn_domain_risk",
      networkName: "领域风控知识网络",
      objectTypes: [{ id: "risk_order", name: "风险订单", properties: [] }],
      relations: [],
    };
    listCopilotBaseNetworks.mockResolvedValue([{ id: "kn_domain_risk", name: "领域风控知识网络" }]);
    loadCopilotBaseDraft.mockResolvedValue({
      network: { id: "kn_domain_risk", name: "领域风控知识网络" },
      ir: baseIr,
    });
    compileCopilotKnPayload.mockResolvedValue({
      ok: true,
      payload: { id: baseIr.networkId, name: baseIr.networkName, branch: "main" },
    });
    let capturedPayload: { id?: string; name?: string } | null = null;
    importKnowledgeNetwork.mockImplementation(
      (payload: { id?: string; name?: string }): Promise<void> => {
        capturedPayload = payload;
        return Promise.resolve();
      },
    );

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotBaseButton")));
    await waitFor(() => expect(listCopilotBaseNetworks).toHaveBeenCalled());
    fireEvent.mouseDown(await screen.findByRole("combobox"));
    const options = await screen.findAllByText("领域风控知识网络");
    fireEvent.click(options[options.length - 1]);
    fireEvent.click(screen.getByRole("button", { name: /载\s*入/ }));

    await waitFor(() =>
      expect(
        screen.getByText(i18n.t("knowledgeNetwork.copilotBaseTag", { name: "领域风控知识网络" })),
      ).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotSaveAsNew")));

    await waitFor(() => expect(capturedPayload).not.toBeNull());

    const payload = capturedPayload as unknown as { id?: string; name?: string };
    expect(payload.id).toMatch(/^kn_domain_risk_copy_/);
    expect(payload.name).toBe(
      i18n.t("knowledgeNetwork.copilotCopyName", { name: "领域风控知识网络" }),
    );
    expect(importKnowledgeNetwork).toHaveBeenCalledWith(expect.anything(), undefined, "detach");
  }, 30000);

  it("undoes and redoes draft edits", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));
    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());

    const undoButton = screen.getByRole("button", {
      name: i18n.t("knowledgeNetwork.copilotUndo"),
    });
    const redoButton = screen.getByRole("button", {
      name: i18n.t("knowledgeNetwork.copilotRedo"),
    });
    // 生成草案这一步不算「修改」，没有历史可撤销。
    expect(undoButton).toBeDisabled();
    expect(redoButton).toBeDisabled();

    fireEvent.change(screen.getByDisplayValue("设备"), { target: { value: "装置" } });
    await waitFor(() => expect(screen.getByDisplayValue("装置")).toBeInTheDocument());
    await waitFor(() => expect(undoButton).toBeEnabled());

    fireEvent.click(undoButton);
    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());
    expect(redoButton).toBeEnabled();

    fireEvent.click(redoButton);
    await waitFor(() => expect(screen.getByDisplayValue("装置")).toBeInTheDocument());
  });

  it("restores the last draft when the drawer is reopened", async () => {
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir, warnings: [] });

    const first = render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));
    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());

    first.unmount();

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    await waitFor(() =>
      expect(screen.getByText(i18n.t("knowledgeNetwork.copilotDraftTitle"))).toBeInTheDocument(),
    );
    expect(screen.getByDisplayValue("设备")).toBeInTheDocument();
  });

  it("shows input health warnings after analysis", async () => {
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "heuristic",
      ir,
      warnings: [
        "这个 PDF 没有可提取的文字层（大概率是扫描件）。请上传电子版 PDF，或先做 OCR 再上传。",
      ],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "需要解析 PDF" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());
    expect(screen.getByText(/没有可提取的文字层/)).toBeInTheDocument();
  });

  it("shows evidence coverage after analysis", async () => {
    const evidenceIr = {
      ...ir,
      objectTypes: ir.objectTypes.map((object, index) =>
        index === 0
          ? {
              ...object,
              evidence: [
                {
                  source: "设计报告.md",
                  quote: "设备台账记录所有设备信息。",
                },
              ],
              properties: object.properties.map((property, propertyIndex) =>
                propertyIndex === 0
                  ? {
                      ...property,
                      evidence: [{ source: "设计报告.md", quote: "设备编号是唯一标识。" }],
                    }
                  : property,
              ),
            }
          : object,
      ),
    };
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "heuristic",
      ir: evidenceIr,
      warnings: [],
      evidence: {
        objects: 2,
        objectsWithEvidence: 1,
        properties: 2,
        propertiesWithEvidence: 1,
        relations: 1,
        relationsWithEvidence: 0,
        actions: 0,
        actionsWithEvidence: 0,
        risks: 0,
        risksWithEvidence: 0,
      },
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "根据报告生成" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());
    expect(screen.getByText(/证据引用：对象 1\/2/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotEvidenceShow")));
    expect(screen.getByText(/设计报告\.md/)).toBeInTheDocument();
  });

  it("warns when the model fails and the draft came from rule-based fallback", async () => {
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "heuristic",
      llmError: "connect ETIMEDOUT 1.2.3.4:443",
      ir,
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "根据报告生成" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());
    expect(screen.getByText(i18n.t("knowledgeNetwork.copilotFallbackTitle"))).toBeInTheDocument();
    expect(screen.getByText(/connect ETIMEDOUT/)).toBeInTheDocument();
    // antd 会在两个汉字之间自动插入空格，用正则匹配「重 试 / Retry」。
    expect(screen.getByRole("button", { name: /重\s*试|Retry/i })).toBeInTheDocument();
  });

  it("shows schema stats and open questions for database-only input", async () => {
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "llm",
      ir,
      warnings: [],
      schema: {
        dialect: "mysql",
        tables: 6,
        columns: 39,
        foreignKeys: 5,
        commentedTables: 6,
        commentedColumns: 39,
        hasComments: true,
      },
      openQuestions: ["“维修人员”应该单独作为一个业务对象，还是只作为运单上的信息？"],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "只有数据库结构" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());
    expect(
      screen.getByText(
        i18n.t("knowledgeNetwork.copilotSchemaTitle", { dialect: "mysql", tables: 6, columns: 39 }),
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/带注释：6\/6 张表/)).toBeInTheDocument();
    expect(screen.getByText(/维修人员.*单独作为一个业务对象/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: i18n.t("knowledgeNetwork.copilotQuestionOptionKeep"),
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: i18n.t("knowledgeNetwork.copilotQuestionSkip"),
      }),
    ).toBeInTheDocument();
  });
  it("reads a live database schema into a draft", async () => {
    testCopilotDatabaseConnection.mockResolvedValue({
      ok: true,
      serverVersion: "11.4.2-MariaDB",
      tables: 6,
    });
    introspectCopilotDatabaseStream.mockImplementation(
      (_target: unknown, options: { onStep?: (step: Record<string, unknown>) => void } = {}) => {
        options.onStep?.({
          type: "step",
          id: "connect",
          status: "done",
          label: "连接成功：11.4.2-MariaDB",
          ms: 120,
        });
        return Promise.resolve({
          ok: true,
          mode: "llm",
          ir,
          warnings: [],
          schema: { dialect: "mysql", tables: 6, columns: 39, commentedTables: 6, foreignKeys: 5 },
          openQuestions: ["维修人员是否有独立人员表"],
        });
      },
    );
    listCopilotDatabaseTables.mockResolvedValue({
      ok: true,
      serverVersion: "8.0.27",
      tables: [
        { name: "t_equip", comment: "设备台账", columns: 4 },
        { name: "t_fault", comment: "故障记录", columns: 5 },
      ],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    fireEvent.click(await screen.findByText(i18n.t("knowledgeNetwork.copilotIntrospectOpen")));

    const dialog = await screen.findByText(i18n.t("knowledgeNetwork.copilotIntrospectTitle"));
    expect(dialog).toBeInTheDocument();

    const fields = [
      ["Host", "10.0.0.8"],
      ["Database", "erp"],
      ["User", "reader"],
      ["Password", "secret"],
    ] as const;
    for (const [key, value] of fields) {
      const input = screen.getByPlaceholderText(i18n.t(`knowledgeNetwork.copilotIntrospect${key}`));
      fireEvent.change(input, { target: { value } });
    }

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIntrospectTest")));
    await waitFor(() =>
      expect(
        screen.getByText(
          i18n.t("knowledgeNetwork.copilotIntrospectTestOk", {
            version: "11.4.2-MariaDB",
            tables: 6,
          }),
        ),
      ).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIntrospectRun")));
    fireEvent.click(await screen.findByText(i18n.t("knowledgeNetwork.copilotTableConfirm")));
    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());
    const streamCalls = (
      introspectCopilotDatabaseStream as unknown as {
        mock: { calls: [Record<string, unknown>, { onStep?: unknown }][] };
      }
    ).mock.calls;
    expect(streamCalls[0]?.[0]).toMatchObject({
      dialect: "mysql",
      host: "10.0.0.8",
      database: "erp",
      user: "reader",
    });
    expect(typeof streamCalls[0]?.[1]?.onStep).toBe("function");
    expect(screen.getByText(/共\s*1\s*步/)).toBeInTheDocument();
    expect(screen.getByText("设备运维网络")).toBeInTheDocument();
  });
  it("auto-attaches a data source and imports the draft", async () => {
    testCopilotDatabaseConnection.mockResolvedValue({
      ok: true,
      serverVersion: "8.0.27",
      tables: 2,
    });
    introspectCopilotDatabaseStream.mockResolvedValue({
      ok: true,
      mode: "llm",
      ir,
      warnings: [],
      schema: { dialect: "mysql", tables: 2, columns: 6, commentedTables: 0, foreignKeys: 1 },
      openQuestions: [],
    });
    compileCopilotAttachPlan.mockResolvedValue({
      ok: true,
      plan: {
        dialect: "mysql",
        catalog: {
          name: "设备运维网络 数据源",
          connectorType: "mysql",
          connectorConfig: {},
          description: "",
          tags: [],
        },
        resources: [
          {
            name: "t_device",
            sourceIdentifier: "t_device",
            category: "table",
            description: "",
            schemaDefinition: [],
            indexConfig: { primaryKeyFields: ["device_id"], incrementalFields: [] },
          },
        ],
        bindings: [
          {
            objectId: "device",
            objectName: "设备",
            resourceName: "t_device",
            primaryKey: "device_id",
            properties: [{ property: "device_id", column: "device_id" }],
          },
        ],
        warnings: [],
      },
    });
    createCopilotAlignmentViews.mockResolvedValue({ created: ["v_device"], failed: [] });
    attachCopilotDataSource.mockResolvedValue({
      catalogId: "cat-1",
      catalogName: "设备运维网络 数据源",
      resourceIds: { device: "res-device" },
      createdResources: 1,
      reusedResources: 0,
    });
    compileCopilotKnPayload.mockResolvedValue({ ok: true, payload: { id: "kn_demo" } });
    importKnowledgeNetwork.mockResolvedValue(undefined);
    compileCopilotIndexPlan.mockResolvedValue({
      ok: true,
      plan: {
        suggestions: [
          {
            objectId: "device",
            objectName: "设备",
            resourceName: "t_device",
            primaryKeyField: "device_id",
            fulltextFields: ["device_name"],
            vectorFields: [],
          },
        ],
        summary: { objects: 1, fulltextFields: 1, vectorFields: 0 },
        warnings: [],
      },
    });
    listCopilotEmbeddingModels.mockResolvedValue([]);
    applyCopilotIndexPlan.mockResolvedValue({
      tasks: [
        {
          objectId: "device",
          objectName: "设备",
          resourceName: "t_device",
          status: "completed",
          fulltextFields: ["device_name"],
          vectorFields: [],
        },
      ],
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    fireEvent.click(await screen.findByText(i18n.t("knowledgeNetwork.copilotIntrospectOpen")));
    const fields = [
      ["Host", "192.168.202.100"],
      ["Database", "industrial_ops"],
      ["User", "root"],
      ["Password", "123456"],
    ] as const;
    for (const [key, value] of fields) {
      fireEvent.change(
        screen.getByPlaceholderText(i18n.t(`knowledgeNetwork.copilotIntrospect${key}`)),
        {
          target: { value },
        },
      );
    }

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIntrospectRun")));
    fireEvent.click(await screen.findByText(i18n.t("knowledgeNetwork.copilotTableConfirm")));

    await waitFor(() => expect(introspectCopilotDatabaseStream).toHaveBeenCalledTimes(1), {
      timeout: 5000,
    });
    await waitFor(() => expect(compileCopilotAttachPlan).toHaveBeenCalledTimes(1), {
      timeout: 5000,
    });
    await waitFor(() => expect(attachCopilotDataSource).toHaveBeenCalledTimes(1), {
      timeout: 5000,
    });
    await waitFor(() => expect(screen.getByText(/已创建 1 个对齐视图/)).toBeInTheDocument());
    expect(createCopilotAlignmentViews).toHaveBeenCalledWith(
      expect.objectContaining({ dialect: "mysql" }),
      [
        {
          viewName: "v_device",
          tableName: "t_device",
          columns: [{ property: "device_id", column: "device_id" }],
        },
      ],
    );
    expect(attachCopilotDataSource).toHaveBeenCalledWith(expect.anything(), {
      nameOverrides: { device: "v_device" },
    });
    expect(compileCopilotKnPayload).toHaveBeenCalledWith(ir, {
      resourceBindings: { device: { id: "res-device", name: "v_device" } },
    });
    expect(importKnowledgeNetwork).toHaveBeenCalledTimes(1);

    const indexTitle = await screen.findByText(/检索索引建议/);
    expect(indexTitle).toBeInTheDocument();
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIndexBuild")));
    await waitFor(() => expect(applyCopilotIndexPlan).toHaveBeenCalledTimes(1), {
      timeout: 5000,
    });
    expect(applyCopilotIndexPlan).toHaveBeenCalledWith(
      expect.objectContaining({ summary: { objects: 1, fulltextFields: 1, vectorFields: 0 } }),
      {
        embeddingModel: undefined,
      },
    );
    await waitFor(() => expect(screen.getByText(/索引任务完成/)).toBeInTheDocument());
  });

  it("generates a draft from a data ingestion dataset", async () => {
    listCopilotIngestionDatasets.mockResolvedValue({
      spaceName: "默认数据空间",
      datasets: [
        {
          id: "ds-marine",
          name: "海洋观测",
          description: "",
          dataType: "tabular",
          recordCount: 10,
        },
      ],
    });
    buildCopilotIngestionSample.mockResolvedValue({
      fileName: "海洋观测.csv",
      file: new File(["station_id,water_temp\nS1,24.5"], "海洋观测.csv", { type: "text/csv" }),
      rows: 10,
      columns: ["station_id", "water_temp"],
    });
    analyzeCopilot.mockImplementation(
      (options: { onStep?: (step: Record<string, unknown>) => void } = {}) => {
        options.onStep?.({
          type: "step",
          id: "parse",
          status: "done",
          label: "解析数据入库样例",
          ms: 90,
        });
        return Promise.resolve({ ok: true, ir, mode: "llm", warnings: [] });
      },
    );

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionOpen")));

    await waitFor(() => expect(listCopilotIngestionDatasets).toHaveBeenCalledTimes(1));
    const title = await screen.findByText(i18n.t("knowledgeNetwork.copilotIngestionTitle"));
    const modal = title.closest(".ant-modal") as HTMLElement;
    fireEvent.mouseDown(
      within(modal).getByRole("combobox", {
        name: i18n.t("knowledgeNetwork.copilotIngestionSelect"),
      }),
    );
    fireEvent.click(await screen.findByText("海洋观测（10 条记录）"));
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionRun")));

    await waitFor(() => expect(analyzeCopilot).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/共\s*1\s*步/)).toBeInTheDocument();
    const payload = analyzeCopilot.mock.calls[0][0] as { dataFiles?: File[]; text: string };
    expect(payload.dataFiles?.map((file) => file.name)).toEqual(["海洋观测.csv"]);
    expect(payload.text).toContain("海洋观测");
    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());
  });

  it("generates a draft directly from selected report graph record types", async () => {
    const source = {
      id: "graph-taiwan",
      name: "台海态势",
      report_count: 2,
      updated_at: "2026-12-22T10:00:00Z",
    };
    listCopilotIngestionDatasets.mockResolvedValue({
      spaceId: "default",
      spaceName: "默认数据空间",
      datasets: [],
    });
    listReportGraphSources.mockResolvedValue([source]);
    buildReportGraphCopilotSamples.mockResolvedValue([
      {
        fileName: "台海态势_entities.csv",
        file: new File(["entity_id,name\nentity-1,军舰甲"], "台海态势_entities.csv", {
          type: "text/csv",
        }),
        rows: 1,
        columns: ["entity_id", "name"],
        recordType: "entity",
      },
    ]);
    analyzeCopilot.mockResolvedValue({ ok: true, ir, mode: "llm", warnings: [] });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionOpen")));
    await waitFor(() => expect(listReportGraphSources).toHaveBeenCalledWith("default"));
    const title = await screen.findByText(i18n.t("knowledgeNetwork.copilotIngestionTitle"));
    const modal = title.closest(".ant-modal") as HTMLElement;
    fireEvent.mouseDown(
      within(modal).getByRole("combobox", {
        name: i18n.t("knowledgeNetwork.copilotReportGraphSelect"),
      }),
    );
    fireEvent.click(await screen.findByText("台海态势（2 份报文）"));
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionRun")));

    await waitFor(() => expect(buildReportGraphCopilotSamples).toHaveBeenCalledTimes(1));
    expect(buildReportGraphCopilotSamples).toHaveBeenCalledWith("default", source, [
      "entity",
      "assertion",
      "event",
    ]);
    await waitFor(() => expect(analyzeCopilot).toHaveBeenCalledTimes(1));
    const payload = analyzeCopilot.mock.calls[0][0] as { dataFiles?: File[]; text: string };
    expect(payload.dataFiles?.map((file) => file.name)).toEqual(["台海态势_entities.csv"]);
    expect(payload.text).toContain("台海态势");
  });

  it("generates one draft from multiple selected data ingestion datasets", async () => {
    listCopilotIngestionDatasets.mockResolvedValue({
      spaceName: "默认数据空间",
      datasets: [
        {
          id: "ds-marine",
          name: "海洋观测",
          description: "",
          dataType: "tabular",
          recordCount: 10,
        },
        {
          id: "ds-product",
          name: "商品",
          description: "",
          dataType: "tabular",
          recordCount: 5,
        },
      ],
    });
    buildCopilotIngestionSample.mockImplementation((dataset: { name: string }) =>
      Promise.resolve({
        fileName: `${dataset.name}.csv`,
        file: new File([`name\n${dataset.name}`], `${dataset.name}.csv`, {
          type: "text/csv",
        }),
        rows: 1,
        columns: ["name"],
      }),
    );
    analyzeCopilot.mockResolvedValue({
      ok: true,
      ir,
      mode: "llm",
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionOpen")));

    await waitFor(() => expect(listCopilotIngestionDatasets).toHaveBeenCalledTimes(1));
    const title = await screen.findByText(i18n.t("knowledgeNetwork.copilotIngestionTitle"));
    const modal = title.closest(".ant-modal") as HTMLElement;
    fireEvent.mouseDown(
      within(modal).getByRole("combobox", {
        name: i18n.t("knowledgeNetwork.copilotIngestionSelect"),
      }),
    );
    fireEvent.click(await screen.findByText("海洋观测（10 条记录）"));
    fireEvent.click(await screen.findByText("商品（5 条记录）"));
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionRun")));

    await waitFor(() => expect(analyzeCopilot).toHaveBeenCalledTimes(1));
    expect(buildCopilotIngestionSample).toHaveBeenCalledTimes(2);
    const payload = analyzeCopilot.mock.calls[0][0] as { dataFiles?: File[]; text: string };
    expect(payload.dataFiles?.map((file) => file.name)).toEqual(["海洋观测.csv", "商品.csv"]);
    expect(payload.text).toContain("海洋观测");
    expect(payload.text).toContain("商品");
  });

  it("does not silently preselect the first data ingestion dataset", async () => {
    listCopilotIngestionDatasets.mockResolvedValue({
      spaceName: "默认数据空间",
      datasets: [
        {
          id: "ds-existing",
          name: "旧业务数据",
          description: "",
          dataType: "tabular",
          recordCount: 10,
        },
        {
          id: "ds-new",
          name: "新业务数据",
          description: "",
          dataType: "tabular",
          recordCount: 5,
        },
      ],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionOpen")));

    await waitFor(() => expect(listCopilotIngestionDatasets).toHaveBeenCalledTimes(1));
    await screen.findByText(i18n.t("knowledgeNetwork.copilotIngestionTitle"));
    const runButton = screen
      .getByText(i18n.t("knowledgeNetwork.copilotIngestionRun"))
      .closest("button");
    expect(runButton).toBeDisabled();
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionRun")));
    expect(buildCopilotIngestionSample).not.toHaveBeenCalled();
  });

  it("generates one draft from multiple tables of a single data ingestion dataset", async () => {
    listCopilotIngestionDatasets.mockResolvedValue({
      spaceName: "默认数据空间",
      datasets: [
        {
          id: "ds-orders",
          name: "订单业务",
          description: "",
          dataType: "tabular",
          recordCount: 30,
          defaultTableId: "orders",
          tables: [
            { id: "orders", name: "订单", recordCount: 10, tableType: "table" },
            { id: "order_lines", name: "订单行", recordCount: 20, tableType: "table" },
          ],
        },
      ],
    });
    buildCopilotIngestionSample.mockImplementation((_dataset: { name: string }, tableId: string) =>
      Promise.resolve({
        fileName: `${tableId}.csv`,
        file: new File([`id\n${tableId}`], `${tableId}.csv`, { type: "text/csv" }),
        rows: 1,
        columns: ["id"],
      }),
    );
    analyzeCopilot.mockResolvedValue({
      ok: true,
      ir,
      mode: "llm",
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionOpen")));
    await waitFor(() => expect(listCopilotIngestionDatasets).toHaveBeenCalledTimes(1));
    const title = await screen.findByText(i18n.t("knowledgeNetwork.copilotIngestionTitle"));
    const modal = title.closest(".ant-modal") as HTMLElement;
    fireEvent.mouseDown(within(modal).getAllByRole("combobox")[0]);
    fireEvent.click(await screen.findByText("订单业务（30 条记录）"));

    expect(
      await screen.findByText(
        i18n.t("knowledgeNetwork.copilotIngestionTablesSelected", { selected: 2, total: 2 }),
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionRun")));

    await waitFor(() => expect(analyzeCopilot).toHaveBeenCalledTimes(1));
    expect(buildCopilotIngestionSample).toHaveBeenCalledTimes(2);
    expect(buildCopilotIngestionSample.mock.calls.map((call) => call[1] as string)).toEqual([
      "orders",
      "order_lines",
    ]);
    const payload = analyzeCopilot.mock.calls[0][0] as { dataFiles?: File[] };
    expect(payload.dataFiles?.map((file) => file.name)).toEqual(["orders.csv", "order_lines.csv"]);
  });

  it("generates one draft from multiple tables across multiple datasets", async () => {
    listCopilotIngestionDatasets.mockResolvedValue({
      spaceName: "默认数据空间",
      datasets: [
        {
          id: "ds-orders",
          name: "订单业务",
          description: "",
          dataType: "tabular",
          recordCount: 30,
          defaultTableId: "orders",
          tables: [
            { id: "orders", name: "订单", recordCount: 10, tableType: "table" },
            { id: "order_lines", name: "订单行", recordCount: 20, tableType: "table" },
          ],
        },
        {
          id: "ds-inventory",
          name: "库存业务",
          description: "",
          dataType: "tabular",
          recordCount: 24,
          defaultTableId: "inventory",
          tables: [
            { id: "inventory", name: "库存", recordCount: 12, tableType: "table" },
            { id: "warehouse", name: "仓库", recordCount: 12, tableType: "table" },
          ],
        },
      ],
    });
    buildCopilotIngestionSample.mockImplementation((_dataset: { name: string }, tableId: string) =>
      Promise.resolve({
        fileName: `${tableId}.csv`,
        file: new File([`id\n${tableId}`], `${tableId}.csv`, { type: "text/csv" }),
        rows: 1,
        columns: ["id"],
      }),
    );
    analyzeCopilot.mockResolvedValue({
      ok: true,
      ir,
      mode: "llm",
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionOpen")));
    await waitFor(() => expect(listCopilotIngestionDatasets).toHaveBeenCalledTimes(1));
    const title = await screen.findByText(i18n.t("knowledgeNetwork.copilotIngestionTitle"));
    const modal = title.closest(".ant-modal") as HTMLElement;
    fireEvent.mouseDown(within(modal).getAllByRole("combobox")[0]);
    fireEvent.click(await screen.findByText("订单业务（30 条记录）"));
    fireEvent.click(await screen.findByText("库存业务（24 条记录）"));

    expect(
      await screen.findByText(
        i18n.t("knowledgeNetwork.copilotIngestionSummary", { datasets: 2, tables: 4 }),
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("订单业务").length).toBeGreaterThan(0);
    expect(screen.getAllByText("库存业务").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotIngestionRun")));

    await waitFor(() => expect(analyzeCopilot).toHaveBeenCalledTimes(1));
    expect(buildCopilotIngestionSample).toHaveBeenCalledTimes(4);
    const payload = analyzeCopilot.mock.calls[0][0] as { dataFiles?: File[] };
    expect(payload.dataFiles?.map((file) => file.name)).toEqual([
      "orders.csv",
      "order_lines.csv",
      "inventory.csv",
      "warehouse.csv",
    ]);
  });

  it("merges synonym groups into the canonical object", async () => {
    const synonymIr: CopilotIr = {
      networkId: "kn_demo",
      networkName: "设备运维网络",
      objectTypes: [
        { id: "device", name: "设备", properties: [{ name: "equipment_id", type: "string" }] },
        { id: "equipment", name: "装备", properties: [{ name: "rated_power", type: "number" }] },
        { id: "component", name: "部件", properties: [] },
      ],
      relations: [
        { id: "r1", name: "包含部件", source: "device", target: "component" },
        { id: "r2", name: "包含部件", source: "equipment", target: "component" },
      ],
    };
    const mergedIr: CopilotIr = {
      ...synonymIr,
      objectTypes: [
        {
          id: "device",
          name: "设备",
          properties: [
            { name: "equipment_id", type: "string" },
            { name: "rated_power", type: "number" },
          ],
        },
        { id: "component", name: "部件", properties: [] },
      ],
      relations: [{ id: "r1", name: "包含部件", source: "device", target: "component" }],
    };
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir: synonymIr, warnings: [] });
    findCopilotSynonyms.mockResolvedValue({
      ok: true,
      groups: [
        {
          id: "syn_device",
          canonicalId: "device",
          canonicalName: "设备",
          confidence: "high",
          members: [
            { objectId: "device", name: "设备", reason: "保留为主对象" },
            { objectId: "equipment", name: "装备", reason: "常见同义词族" },
          ],
        },
      ],
    });
    mergeCopilotSynonyms.mockResolvedValue({
      ok: true,
      ir: mergedIr,
      mergedCount: 1,
      removedObjects: 1,
      warnings: [],
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备与装备" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByDisplayValue("装备")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText(i18n.t("knowledgeNetwork.copilotSynonyms")));
    await waitFor(() => expect(findCopilotSynonyms).toHaveBeenCalledTimes(1));
    await screen.findByText(i18n.t("knowledgeNetwork.copilotSynonymTitle"));

    fireEvent.click(screen.getByRole("button", { name: /合并所选|Merge selected/ }));

    await waitFor(() => expect(mergeCopilotSynonyms).toHaveBeenCalledTimes(1));
    expect(mergeCopilotSynonyms).toHaveBeenCalledWith(
      expect.objectContaining({ networkId: "kn_demo" }),
      [
        expect.objectContaining({
          objectIds: ["device", "equipment"],
          canonicalId: "device",
        }),
      ],
    );
    await waitFor(() => expect(screen.queryByDisplayValue("装备")).not.toBeInTheDocument());

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotDownload")));
    await waitFor(() => expect(downloadCopilotPackage).toHaveBeenCalled());
    const payload = downloadCopilotPackage.mock.calls[0][0] as CopilotIr;
    expect(payload.objectTypes.map((object) => object.id)).toEqual(["device", "component"]);
  });

  it("edits relation cardinality and description", async () => {
    const relationIr: CopilotIr = {
      networkId: "kn_demo",
      networkName: "设备运维网络",
      objectTypes: [
        { id: "device", name: "设备", properties: [{ name: "equipment_id", type: "string" }] },
        { id: "component", name: "部件", properties: [{ name: "component_id", type: "string" }] },
      ],
      relations: [{ id: "r1", name: "包含部件", source: "device", target: "component" }],
    };
    analyzeCopilot.mockResolvedValue({ ok: true, mode: "heuristic", ir: relationIr, warnings: [] });
    downloadCopilotPackage.mockResolvedValue(undefined);

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备包含部件" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByDisplayValue("包含部件")).toBeInTheDocument());
    fireEvent.click(
      screen.getByLabelText(`${i18n.t("knowledgeNetwork.copilotEditRelation")} 包含部件`),
    );

    const description = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotRelationDescription"),
    );
    fireEvent.change(description, { target: { value: "设备由多个部件组成" } });

    const selectors = Array.from(document.querySelectorAll(".ant-modal .ant-select-selector"));
    fireEvent.mouseDown(selectors[2]);
    fireEvent.click(await screen.findByText("1:N"));

    const saveButtons = screen.getAllByRole("button", { name: /保\s*存|Save/ });
    fireEvent.click(saveButtons[saveButtons.length - 1]);

    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotDownload")));

    await waitFor(() =>
      expect(downloadCopilotPackage).toHaveBeenCalledWith(
        expect.objectContaining({
          relations: [
            expect.objectContaining({
              cardinality: "1:N",
              description: "设备由多个部件组成",
              name: "包含部件",
            }),
          ],
        }),
      ),
    );
  });

  it("absorbs new material while keeping manual edits", async () => {
    const baseIr: CopilotIr = {
      networkId: "kn_demo",
      networkName: "设备运维网络",
      objectTypes: [
        {
          id: "device",
          name: "设备",
          properties: [{ name: "equipment_id", displayName: "设备编号（改）", type: "string" }],
        },
      ],
      relations: [],
    };
    const materialIr: CopilotIr = {
      networkId: "kn_material",
      networkName: "新材料",
      objectTypes: [
        { id: "device2", name: "设备", properties: [{ name: "workshop", type: "string" }] },
        { id: "gantry", name: "龙门吊", properties: [{ name: "gantry_id", type: "string" }] },
      ],
      relations: [{ id: "nr", name: "设备使用龙门吊", source: "device2", target: "gantry" }],
    };
    const mergedIr: CopilotIr = {
      ...baseIr,
      objectTypes: [
        {
          id: "device",
          name: "设备",
          properties: [
            { name: "equipment_id", displayName: "设备编号（改）", type: "string" },
            { name: "workshop", type: "string" },
          ],
        },
        { id: "gantry", name: "龙门吊", properties: [{ name: "gantry_id", type: "string" }] },
      ],
      relations: [{ id: "nr", name: "设备使用龙门吊", source: "device", target: "gantry" }],
    };
    analyzeCopilot
      .mockResolvedValueOnce({ ok: true, mode: "heuristic", ir: baseIr, warnings: [] })
      .mockResolvedValueOnce({ ok: true, mode: "heuristic", ir: materialIr, warnings: [] });
    mergeCopilotMaterial.mockResolvedValue({
      ok: true,
      ir: mergedIr,
      summary: {
        addedObjects: 1,
        addedProperties: 1,
        addedRelations: 1,
        addedActions: 0,
        addedConceptGroups: 0,
        addedRisks: 0,
        updatedObjects: 1,
      },
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备台账" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));
    await waitFor(() => expect(screen.getByDisplayValue("设备")).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText(i18n.t("knowledgeNetwork.copilotAbsorbMaterial")));
    const materialText = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotAbsorbText"),
    );
    fireEvent.change(materialText, { target: { value: "现场还有龙门吊，设备会使用龙门吊" } });
    fireEvent.click(screen.getByRole("button", { name: /解析并合并|Parse and merge/ }));

    await waitFor(() => expect(mergeCopilotMaterial).toHaveBeenCalledTimes(1));
    // 传给合并的「当前草案」必须带上人工改过的 displayName，证明没有用模型结果覆盖
    expect(mergeCopilotMaterial).toHaveBeenCalledWith(
      expect.objectContaining({
        objectTypes: [
          expect.objectContaining({
            properties: [expect.objectContaining({ displayName: "设备编号（改）" })],
          }),
        ],
      }),
      expect.objectContaining({ objectTypes: expect.any(Array) as unknown }),
    );
    await waitFor(() => expect(screen.getByDisplayValue("龙门吊")).toBeInTheDocument());
    expect(screen.getByText(/已合并|Merged/)).toBeInTheDocument();
  });

  it("shows the structural audit banner without refine actions", async () => {
    const audit = {
      verdict: "too-fine" as const,
      metrics: {
        objects: 6,
        properties: 9,
        relations: 2,
        propertiesPerObject: 1.5,
        singlePropertyObjects: 4,
        singlePropertyRatio: 0.67,
        fieldLeakObjects: 2,
        fieldLeakRatio: 0.33,
        isolatedObjects: 1,
        isolatedRatio: 0.17,
        objectsPerTable: 1.6,
        relationsPerObject: 0.33,
      },
      reasons: ["属性/对象比仅 1.5（< 2.5），对象普遍偏「瘦」"],
      suggestions: [{ action: "demote" as const, objectIds: ["education"], reason: "更像字段" }],
    };
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "llm",
      ir,
      warnings: [],
      audit,
    });

    render(
      <App>
        <OntologyCopilotDrawer open onClose={() => {}} />
      </App>,
    );
    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "设备包含部件，部件发生故障" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByText(/偏细|fine-grained/i)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /一键精炼|Refine now/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /抽取约束|Constraints/i })).not.toBeInTheDocument();
  });

  it("shows the baseline quality and chunk trace for long database input", async () => {
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "llm",
      ir,
      warnings: [],
      schemaBaseline: {
        quality: {
          tables: 10,
          columns: 60,
          foreignKeys: 8,
          objects: 6,
          properties: 40,
          mappedProperties: 32,
          mappedTables: 6,
          objectCoverage: 0.9,
          propertyCoverage: 0.8,
          relationRecall: 1,
          ungroundedRatio: 0.1,
          demotedTables: 2,
          ignoredTables: 1,
          extraObjects: 0,
        },
        summary: { objects: 6, relations: 8, demotedTables: 2, ignoredTables: 1 },
        questions: ["设备状态如何取值？"],
        decisions: [{ table: "t_log", role: "log", reason: "日志表" }],
        outOfScopeDropped: 1,
      },
      chunkTrace: {
        chunks: 3,
        totalChars: 42000,
        coveredChars: 40000,
        truncatedChars: 2000,
        failedChunks: 0,
        objects: 6,
        relations: 8,
        warnings: [],
        candidates: 12,
        mergedObjects: 2,
        selfRelationsDropped: 1,
      },
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "长文档" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() =>
      expect(screen.getByText(i18n.t("knowledgeNetwork.copilotQualityTitle"))).toBeInTheDocument(),
    );
    expect(screen.getByText(/对象覆盖|Object coverage/i)).toBeInTheDocument();
    expect(screen.getByText(/分块抽取：3 块|Chunked extraction: 3 chunks/)).toBeInTheDocument();
    expect(screen.getByText(/候选 12|12 candidates/i)).toBeInTheDocument();
  });

  it("shows the chunk trace for long text input without a database baseline", async () => {
    analyzeCopilot.mockResolvedValue({
      ok: true,
      mode: "llm",
      ir,
      warnings: [],
      chunkTrace: {
        chunks: 7,
        totalChars: 32000,
        coveredChars: 32000,
        truncatedChars: 0,
        failedChunks: 0,
        objects: 10,
        relations: 18,
        warnings: [],
        candidates: 10,
        mergedObjects: 3,
        selfRelationsDropped: 2,
      },
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "长文本" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() =>
      expect(screen.getByText(i18n.t("knowledgeNetwork.copilotChunkTitle"))).toBeInTheDocument(),
    );
    expect(screen.getByText(/分块抽取：7 块|Chunked extraction: 7 chunks/)).toBeInTheDocument();
    expect(screen.getByText(/合并同义对象 3 个|3 synonyms merged/)).toBeInTheDocument();
    expect(screen.queryByText(/对象覆盖|Object coverage/i)).not.toBeInTheDocument();
  });

  it("loads the maritime timeline scenario template without calling the model", async () => {
    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: i18n.t("knowledgeNetwork.copilotMaritimeTemplateApply"),
      }),
    );

    expect(
      await screen.findByText(i18n.t("knowledgeNetwork.copilotMaritimeTemplateApplied")),
    ).toBeInTheDocument();
    expect(analyzeCopilot).not.toHaveBeenCalled();
  });

  it("updates the build summary after a relation is deleted", async () => {
    const relationIr: CopilotIr = {
      networkId: "kn_demo",
      networkName: "订单履约",
      objectTypes: [
        { id: "order", name: "订单", properties: [{ name: "order_id", type: "string" }] },
        { id: "customer", name: "客户", properties: [{ name: "customer_id", type: "string" }] },
        {
          id: "order_line",
          name: "订单行",
          properties: [{ name: "order_line_id", type: "string" }],
        },
      ],
      relations: [
        { id: "r1", name: "关联", source: "order", target: "customer" },
        { id: "r2", name: "包含", source: "order", target: "order_line" },
      ],
    };
    analyzeCopilot.mockImplementation((input: { onStep?: (step: unknown) => void }) => {
      input.onStep?.({
        id: "generate",
        status: "done",
        label: "构建完成",
        ms: 100,
      });
      return Promise.resolve({ ok: true, mode: "heuristic", ir: relationIr, warnings: [] });
    });

    render(
      <App>
        <OntologyCopilotDrawer onClose={() => undefined} open />
      </App>,
    );

    const input = await screen.findByPlaceholderText(
      i18n.t("knowledgeNetwork.copilotInputPlaceholder"),
    );
    fireEvent.change(input, { target: { value: "订单与客户、订单行" } });
    fireEvent.click(screen.getByText(i18n.t("knowledgeNetwork.copilotGenerate")));

    await waitFor(() => expect(screen.getByText("2 条关系")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText(`${i18n.t("knowledgeNetwork.copilotDelete")} 关联`));

    await waitFor(() => expect(screen.getByText("1 条关系")).toBeInTheDocument());
  });
});
