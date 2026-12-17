/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    addEventListener: vi.fn(),
    addListener: vi.fn(),
    dispatchEvent: vi.fn(),
    matches: false,
    media: query,
    onchange: null,
    removeEventListener: vi.fn(),
    removeListener: vi.fn(),
  })),
  writable: true,
});

const approveAgentToolMock = vi.hoisted(() => vi.fn());
const approveAgentToolsBatchMock = vi.hoisted(() => vi.fn());
const createAgentSessionMock = vi.hoisted(() => vi.fn());
const getAgentManifestMock = vi.hoisted(() => vi.fn());
const getAgentSessionMock = vi.hoisted(() => vi.fn());
const getAgentSkillMock = vi.hoisted(() => vi.fn());
const getAgentStatusMock = vi.hoisted(() => vi.fn());
const inspectUploadMock = vi.hoisted(() => vi.fn());
const listAgentBatchPlansMock = vi.hoisted(() => vi.fn());
const listAgentSessionsMock = vi.hoisted(() => vi.fn());
const listDatasetsMock = vi.hoisted(() => vi.fn());
const streamAgentMessageMock = vi.hoisted(() => vi.fn());
const streamAgentMessageWithAttachmentMock = vi.hoisted(() => vi.fn());
const streamAgentMessageWithAttachmentsMock = vi.hoisted(() => vi.fn());
const approveAgentBatchPlanMock = vi.hoisted(() => vi.fn());
const executeAgentBatchMock = vi.hoisted(() => vi.fn());
const createAgentBatchDatasetsMock = vi.hoisted(() => vi.fn());
const updateAgentBatchPlanMock = vi.hoisted(() => vi.fn());
const getAgentBatchStatusMock = vi.hoisted(() => vi.fn());
const retryAgentBatchMock = vi.hoisted(() => vi.fn());
const cancelAgentBatchMock = vi.hoisted(() => vi.fn());
const validateDatasetNameMock = vi.hoisted(() => vi.fn());
const messageMock = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: messageMock }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    createAgentSession: createAgentSessionMock,
    getAgentManifest: getAgentManifestMock,
    getAgentSession: getAgentSessionMock,
    getAgentSkill: getAgentSkillMock,
    getAgentStatus: getAgentStatusMock,
    inspectUpload: inspectUploadMock,
    listAgentBatchPlans: listAgentBatchPlansMock,
    listDatasets: listDatasetsMock,
    listAgentSessions: listAgentSessionsMock,
    streamAgentMessage: streamAgentMessageMock,
    streamAgentMessageWithAttachment: streamAgentMessageWithAttachmentMock,
    streamAgentMessageWithAttachments: streamAgentMessageWithAttachmentsMock,
    approveAgentBatchPlan: approveAgentBatchPlanMock,
    executeAgentBatch: executeAgentBatchMock,
    createAgentBatchDatasets: createAgentBatchDatasetsMock,
    updateAgentBatchPlan: updateAgentBatchPlanMock,
    getAgentBatchStatus: getAgentBatchStatusMock,
    retryAgentBatch: retryAgentBatchMock,
    cancelAgentBatch: cancelAgentBatchMock,
    validateDatasetName: validateDatasetNameMock,
    streamApproveAgentTool: approveAgentToolMock,
    approveAgentTool: approveAgentToolMock,
    approveAgentToolsBatch: approveAgentToolsBatchMock,
  },
}));

import { IngestionAgentPanel } from "./IngestionAgentPanel";
import { selectedSessionStorageKey, targetableAgentDatasets } from "./agentSelection";
import { REPORT_EXTRACTION_ACCEPTED_FILE_TYPES } from "../lib/report-input-types";

const session = {
  created_at: "2026-11-25T14:00:00Z",
  id: "session-1",
  status: "awaiting_approval",
  title: "三管线入库验证",
  updated_at: "2026-11-25T14:00:01Z",
};

const sessionDetail = {
  ...session,
  approvals: [
    {
      arguments: {
        dataset_id: "dataset-1",
        file_path: "/data/codex-e2e/sample.csv",
        template_code: "tabular_standard",
      },
      created_at: "2026-11-25T14:00:01Z",
      id: "approval-1",
      message_id: "message-1",
      reason: "写入数据库属于需要人工确认的操作",
      resolved_at: null,
      result: {},
      session_id: session.id,
      status: "pending",
      tool_call_id: "call-1",
      tool_name: "ingest_local_file",
    },
  ],
  memories: [],
  messages: [],
};

const emptySummary = {
  active: 0,
  cancelled: 0,
  completed: 0,
  duplicate: 0,
  duplicate_count: 0,
  failed: 0,
  finished: 0,
  inserted_count: 0,
  progress: 0,
  queued: 0,
  remaining: 0,
  run_count: 0,
  running: 0,
  skipped: 0,
  total: 1,
  updated_count: 0,
};

function makePlan(options: {
  id: string;
  filename: string;
  target: string;
  status?: string;
  itemStatus?: string;
  failed?: number;
  running?: number;
}) {
  const itemStatus = options.itemStatus || "queued";
  return {
    approved_at: null,
    created_at: "2026-12-04T12:00:00Z",
    created_by: "alice",
    data_space_id: "default",
    groups: [
      {
        attachment_ids: [`${options.id}-attachment`],
        data_type_group: "tabular_group",
        dataset_action: "use_existing",
        dataset_confirmation: {
          allow_mixed_data_types: false,
          data_type: "tabular",
          name: options.target,
          physical_table: "di_records_orders",
          storage_mode: "dedicated",
          target_table: "orders",
        },
        dataset_create_spec: {
          allow_mixed_data_types: false,
          data_type: "tabular",
          name: options.target,
          physical_table: "di_records_orders",
          storage_mode: "dedicated",
          target_table: "orders",
          upsert_keys: [],
        },
        file_types: ["csv"],
        id: `${options.id}-group`,
        plan_id: options.id,
        status: "pending",
        target_dataset_id: "dataset-1",
        target_dataset_name: options.target,
        template_code: "tabular_standard",
      },
    ],
    id: options.id,
    items: [
      {
        attachment_id: `${options.id}-attachment`,
        dataset_action: "use_existing",
        dataset_create_spec: {},
        error: itemStatus === "failed" ? "模拟失败" : "",
        file_path: `/tmp/${options.filename}`,
        file_type: "csv",
        filename: options.filename,
        group_id: `${options.id}-group`,
        id: `${options.id}-item`,
        plan_id: options.id,
        run_ids: [],
        runs: [],
        sheet_names: [],
        source_kind: "attachment",
        status: itemStatus,
        target_dataset_id: "dataset-1",
        target_dataset_name: options.target,
        target_source: "existing",
        template_code: "tabular_standard",
      },
    ],
    session_id: "session-1",
    status: options.status || "draft",
    summary: {
      ...emptySummary,
      cancelled: options.status === "cancelled" ? 1 : 0,
      completed: options.status === "completed" ? 1 : 0,
      failed: options.failed || 0,
      finished:
        (options.failed || 0) +
        (options.status === "completed" || options.status === "cancelled" ? 1 : 0),
      running: options.running || 0,
    },
    warnings: [],
  };
}

describe("IngestionAgentPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    getAgentManifestMock.mockResolvedValue({
      description: "Agent",
      dsh: {},
      id: "agent-1",
      mcp: { configured: true, endpoint: "/mcp" },
      name: "数据入库 Agent",
      permissions: {},
      preset: {},
      skill: {},
      tools: [],
      workflow: [],
    });
    getAgentSkillMock.mockResolvedValue({
      content: "",
      loaded: true,
      name: "multisource-ingestion",
      path: "/skill",
    });
    getAgentStatusMock.mockResolvedValue({
      configured: true,
      default_model_id: "model-1",
      default_model_name: "Default model",
      managed_by: "model-resources",
    });
    listAgentSessionsMock.mockResolvedValue([session]);
    createAgentSessionMock.mockResolvedValue({
      ...session,
      id: "session-new",
      status: "idle",
      title: "新会话",
      updated_at: "2026-12-07T15:00:00Z",
    });
    listAgentBatchPlansMock.mockResolvedValue([]);
    getAgentBatchStatusMock.mockResolvedValue(
      makePlan({
        filename: "poll.csv",
        id: "plan-poll",
        itemStatus: "completed",
        status: "completed",
        target: "轮询资料",
      }),
    );
    retryAgentBatchMock.mockImplementation(() =>
      makePlan({
        filename: "retry.csv",
        id: "plan-retry",
        itemStatus: "queued",
        status: "running",
        target: "重试资料",
      }),
    );
    cancelAgentBatchMock.mockImplementation(() =>
      makePlan({
        filename: "cancel.csv",
        id: "plan-cancel",
        itemStatus: "cancelled",
        status: "cancelled",
        target: "取消资料",
      }),
    );
    listDatasetsMock.mockResolvedValue([]);
    getAgentSessionMock.mockResolvedValue(sessionDetail);
    inspectUploadMock.mockResolvedValue({
      columns: [],
      file_type: "csv",
      filename: "sample.csv",
      media_type: "text/csv",
      metadata: {},
      preview_type: "table",
      recommended_pipeline: "tabular_standard",
      rows: [],
      sheets: [],
      size: 10,
      warnings: [],
    });
    approveAgentToolMock.mockResolvedValue({
      error: "",
      session: {
        ...sessionDetail,
        approvals: [{ ...sessionDetail.approvals[0], status: "approved" }],
        status: "idle",
      },
    });
    approveAgentToolsBatchMock.mockResolvedValue({
      failed: 0,
      items: [],
      session: {
        ...sessionDetail,
        approvals: [{ ...sessionDetail.approvals[0], status: "approved" }],
        status: "idle",
      },
      succeeded: 1,
    });
  });

  it("refreshes parent data after an Agent write is approved", async () => {
    const onDataChanged = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel onDataChanged={onDataChanged} />
      </MemoryRouter>,
    );

    const approvalPanel = await screen.findByTestId("agent-approval-panel");
    expect(within(approvalPanel).getByText("ingest_local_file")).toBeInTheDocument();
    const approveButton = within(approvalPanel).getByRole("button", { name: /批准/ });
    expect(approveButton).toHaveTextContent("批准");
    fireEvent.click(approveButton);

    await waitFor(() => expect(onDataChanged).toHaveBeenCalledTimes(1));
    expect(approveAgentToolMock).toHaveBeenCalledWith(
      "session-1",
      "approval-1",
      "",
      expect.any(Function),
    );
  });

  it("restores the last selected Agent session after a remount", async () => {
    const older = {
      ...session,
      id: "session-older",
      title: "较早会话",
      updated_at: "2026-11-20T10:00:00Z",
    };
    const newest = {
      ...session,
      id: "session-newest",
      title: "最新会话",
      updated_at: "2026-11-25T10:00:00Z",
    };
    window.localStorage.setItem(selectedSessionStorageKey("marine-data-ingestion-agent"), older.id);
    listAgentSessionsMock.mockResolvedValue([newest, older]);
    getAgentSessionMock.mockImplementation((id: string) => ({
      ...sessionDetail,
      id,
      title: id === older.id ? older.title : newest.title,
      approvals: [],
      status: "idle",
    }));

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getAgentSessionMock).toHaveBeenCalledWith(older.id));
    expect(getAgentSessionMock).not.toHaveBeenCalledWith(newest.id);
    expect(await screen.findAllByText("较早会话")).not.toHaveLength(0);
  });

  it("starts a clean ingestion session without carrying the previous batch plan", async () => {
    const previousPlan = makePlan({
      filename: "previous.csv",
      id: "plan-previous",
      status: "completed",
      target: "上一个批次",
    });
    listAgentBatchPlansMock.mockResolvedValue([previousPlan]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel />
      </MemoryRouter>,
    );

    expect(await screen.findByDisplayValue("上一个批次")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /新会话/ }));

    await waitFor(() =>
      expect(createAgentSessionMock).toHaveBeenCalledWith("", "marine-data-ingestion-agent"),
    );
    expect(screen.queryByText("批量入库计划")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("上一个批次")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("描述要导入或查询的数据，以及目标数据集。")).toBeVisible();
  });

  it("starts a clean report Agent session without carrying messages or approvals", async () => {
    const reportAgentKey = "marine-message-graph-agent";
    const previousSession = {
      ...session,
      id: "session-report-old",
      title: "旧报文抽取会话",
    };
    listAgentSessionsMock.mockResolvedValue([previousSession]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      ...previousSession,
      messages: [
        {
          attachments: [],
          content: "旧报文抽取会话的残留消息",
          created_at: "2026-12-07T14:00:00Z",
          id: "message-old",
          name: "",
          role: "assistant",
          tool_call_id: "",
          tool_calls: [],
        },
      ],
    });
    createAgentSessionMock.mockResolvedValue({
      ...previousSession,
      id: "session-report-new",
      status: "idle",
      title: "新会话",
      updated_at: "2026-12-07T15:01:00Z",
    });

    render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          acceptedFileTypes={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
          agentKey={reportAgentKey}
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText("旧报文抽取会话的残留消息")).toBeVisible();
    expect(screen.getByTestId("agent-approval-panel")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /新会话/ }));

    await waitFor(() => expect(createAgentSessionMock).toHaveBeenCalledWith("", reportAgentKey));
    expect(screen.queryByText("旧报文抽取会话的残留消息")).not.toBeInTheDocument();
    expect(screen.queryByTestId("agent-approval-panel")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("描述报文、附件，以及希望抽取或核验的内容。")).toBeVisible();
  });

  it("ignores a late session list response after creating a new session", async () => {
    let resolveSessions: ((sessions: Array<typeof session>) => void) | undefined;
    listAgentSessionsMock.mockReturnValue(
      new Promise<Array<typeof session>>((resolve) => {
        resolveSessions = resolve;
      }),
    );
    getAgentSessionMock.mockResolvedValue(sessionDetail);

    render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          acceptedFileTypes={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
          agentKey="marine-message-graph-agent"
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /新会话/ }));
    await waitFor(() =>
      expect(createAgentSessionMock).toHaveBeenCalledWith("", "marine-message-graph-agent"),
    );
    await act(async () => {
      resolveSessions?.([session]);
      await Promise.resolve();
    });

    expect(screen.queryByTestId("agent-approval-panel")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("描述报文、附件，以及希望抽取或核验的内容。")).toBeVisible();
  });

  it("polls a running session and shows approvals created after returning", async () => {
    listAgentSessionsMock.mockResolvedValue([
      { ...session, status: "running", title: "后台运行会话" },
    ]);
    getAgentSessionMock
      .mockResolvedValueOnce({
        ...sessionDetail,
        approvals: [],
        status: "running",
        title: "后台运行会话",
      })
      .mockResolvedValue({
        ...sessionDetail,
        approvals: sessionDetail.approvals,
        status: "awaiting_approval",
        title: "后台运行会话",
      });

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("agent-approval-panel", {}, { timeout: 5000 })).toBeVisible();
    expect(
      within(screen.getByTestId("agent-approval-panel")).getByText("ingest_local_file"),
    ).toBeVisible();
  });

  it("restores a running Agent session after unmounting and returning", async () => {
    const runningSession = {
      ...session,
      status: "running",
      title: "后台运行会话",
    };
    listAgentSessionsMock.mockResolvedValue([runningSession]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      ...runningSession,
      approvals: [],
    });

    const firstRender = render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          acceptedFileTypes={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
          agentKey="marine-message-graph-agent"
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText("执行中")).length).toBeGreaterThan(0);
    firstRender.unmount();

    render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          acceptedFileTypes={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
          agentKey="marine-message-graph-agent"
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getAgentSessionMock).toHaveBeenCalledWith(runningSession.id));
    expect((await screen.findAllByText("执行中")).length).toBeGreaterThan(0);
  });

  it("filters orphan Excel Sheet datasets from Agent targets", () => {
    const datasets = [
      {
        id: "parent-dataset",
        name: "父数据集",
        slug: "parent",
        description: "",
        data_type: "tabular",
        target_table: "parent",
        record_count: 0,
        last_ingested_at: null,
        created_at: "2026-12-07T00:00:00Z",
        source_metadata: { dataset_role: "template" },
      },
      {
        id: "orphan-sheet",
        name: "孤儿 Sheet",
        slug: "orphan",
        description: "",
        data_type: "tabular",
        target_table: "orphan",
        record_count: 0,
        last_ingested_at: null,
        created_at: "2026-12-07T00:00:00Z",
        source_metadata: {
          kind: "excel_sheet",
          base_dataset_id: "missing-parent",
        },
      },
    ];

    expect(targetableAgentDatasets(datasets).map((dataset) => dataset.id)).toEqual([
      "parent-dataset",
    ]);
  });

  it("keeps session history readable while storage confirmation is locked", async () => {
    render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          agentKey="marine-message-graph-agent"
          interactionDisabled
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText("三管线入库验证")).length).toBeGreaterThan(0);
    expect(screen.getByText(/历史会话可以浏览；确认本次存储位置后/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/描述报文/)).toBeDisabled();
    expect(screen.getByText("新会话").closest("button")).toBeDisabled();
    expect(approveAgentToolMock).not.toHaveBeenCalled();
  });

  it("approves all pending write tools through the ordered batch endpoint", async () => {
    const secondApproval = {
      ...sessionDetail.approvals[0],
      id: "approval-2",
      tool_call_id: "call-2",
      tool_name: "ingest_report_file",
    };
    const pendingDetail = {
      ...sessionDetail,
      approvals: [sessionDetail.approvals[0], secondApproval],
    };
    getAgentSessionMock.mockResolvedValue(pendingDetail);
    approveAgentToolsBatchMock.mockResolvedValueOnce({
      failed: 0,
      items: [
        {
          approval_id: "approval-1",
          error: "",
          result: {},
          status: "approved",
          success: true,
        },
        {
          approval_id: "approval-2",
          error: "",
          result: {},
          status: "approved",
          success: true,
        },
      ],
      session: {
        ...pendingDetail,
        approvals: [
          { ...sessionDetail.approvals[0], status: "approved" },
          { ...secondApproval, status: "approved" },
        ],
        status: "idle",
      },
      succeeded: 2,
    });
    const onDataChanged = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel onDataChanged={onDataChanged} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /批准全部 2 项/ }));

    await waitFor(() => expect(onDataChanged).toHaveBeenCalledTimes(1));
    expect(approveAgentToolsBatchMock).toHaveBeenCalledWith(
      "session-1",
      ["approval-1", "approval-2"],
      "",
    );
  });

  it("reports partial batch approval results without claiming all succeeded", async () => {
    const secondApproval = {
      ...sessionDetail.approvals[0],
      id: "approval-2",
      tool_call_id: "call-2",
      tool_name: "ingest_report_file",
    };
    const pendingDetail = {
      ...sessionDetail,
      approvals: [sessionDetail.approvals[0], secondApproval],
    };
    getAgentSessionMock.mockResolvedValue(pendingDetail);
    approveAgentToolsBatchMock.mockResolvedValueOnce({
      failed: 1,
      items: [],
      session: {
        ...pendingDetail,
        approvals: [{ ...sessionDetail.approvals[0], status: "approved" }, secondApproval],
        status: "awaiting_approval",
      },
      succeeded: 1,
    });

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /批准全部 2 项/ }));

    await waitFor(() =>
      expect(messageMock.warning).toHaveBeenCalledWith("批准完成：成功 1 项，失败 1 项"),
    );
    expect(messageMock.success).not.toHaveBeenCalledWith("已批准全部 2 项");
  });

  it("loads the report agent profile without ingestion batch tools", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          acceptedFileTypes={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
          agentKey="marine-message-graph-agent"
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getAgentManifestMock).toHaveBeenCalledWith("marine-message-graph-agent");
      expect(listAgentSessionsMock).toHaveBeenCalledWith("marine-message-graph-agent");
    });
    expect(listAgentBatchPlansMock).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("描述报文、附件，以及希望抽取或核验的内容。")).toBeVisible();
    expect(
      screen.getByText(
        "最多 20 个文件、总计 1 GB；支持普通报文、射击公告 CSV/Excel/ZIP 和带标注图片",
      ),
    ).toBeVisible();
    expect(container.querySelector<HTMLInputElement>('input[type="file"]')).toHaveAttribute(
      "accept",
      REPORT_EXTRACTION_ACCEPTED_FILE_TYPES,
    );
  });

  it("sends multiple queued attachments in one Agent request", async () => {
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });
    streamAgentMessageWithAttachmentsMock.mockResolvedValue({
      error: "",
      session: {
        ...sessionDetail,
        approvals: [],
        status: "idle",
      },
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel />
      </MemoryRouter>,
    );

    await screen.findAllByText("三管线入库验证");
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    const files = [
      new File(["id,name\n1,a\n"], "first.csv", { type: "text/csv" }),
      new File(["id,name\n2,b\n"], "second.csv", { type: "text/csv" }),
    ];
    fireEvent.change(fileInput!, { target: { files } });
    await screen.findByText(/first\.csv/);
    fireEvent.click(screen.getByRole("button", { name: /发送$/ }));

    await waitFor(() =>
      expect(streamAgentMessageWithAttachmentsMock).toHaveBeenCalledWith(
        "session-1",
        "",
        expect.arrayContaining(files),
        expect.any(Function),
        expect.any(AbortSignal),
      ),
    );
  });

  it("requires an explicit table type before sending report-agent table attachments", async () => {
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });
    streamAgentMessageWithAttachmentMock.mockResolvedValue({
      error: "",
      session: {
        ...sessionDetail,
        approvals: [],
        status: "idle",
      },
    });
    const { container } = render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          agentKey="marine-message-graph-agent"
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );
    await screen.findAllByText("三管线入库验证");
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    const csv = new File(["舰号,地点\n101,左营港\n"], "activity.csv", {
      type: "text/csv",
    });
    fireEvent.change(fileInput!, { target: { files: [csv] } });
    const tableType = await screen.findByTestId("agent-table-type-select");
    fireEvent.click(screen.getByRole("button", { name: /发送$/ }));
    await waitFor(() => expect(messageMock.warning).toHaveBeenCalled());
    expect(streamAgentMessageWithAttachmentMock).not.toHaveBeenCalled();

    fireEvent.mouseDown(tableType.querySelector("input[role='combobox']") ?? tableType);
    fireEvent.click(await screen.findByText("射击公告"));
    fireEvent.click(screen.getByRole("button", { name: /发送$/ }));
    await waitFor(() =>
      expect(streamAgentMessageWithAttachmentMock).toHaveBeenCalledWith(
        "session-1",
        expect.stringContaining("table_type=shooting_bulletin"),
        csv,
        expect.any(Function),
        expect.any(AbortSignal),
      ),
    );
  });

  it("builds a per-file manifest with independent rules and table types", async () => {
    inspectUploadMock.mockImplementation((file: File) => {
      const name = file.name.toLowerCase();
      if (name.endsWith(".png")) {
        return Promise.resolve({
          columns: [],
          file_type: "image",
          filename: file.name,
          media_type: "image/png",
          metadata: {},
          preview_type: "media",
          recommended_pipeline: "media_standard",
          rows: [],
          sheets: [],
          size: file.size,
          warnings: [],
        });
      }
      if (name.endsWith(".csv")) {
        return Promise.resolve({
          columns: [],
          file_type: "csv",
          filename: file.name,
          media_type: "text/csv",
          metadata: {},
          preview_type: "table",
          recommended_pipeline: "tabular_standard",
          rows: [],
          sheets: [],
          size: file.size,
          warnings: [],
        });
      }
      return Promise.resolve({
        columns: [],
        file_type: "txt",
        filename: file.name,
        media_type: "text/plain",
        metadata: {},
        preview_type: "document",
        recommended_pipeline: "document_standard",
        rows: [],
        sheets: [],
        size: file.size,
        warnings: [],
      });
    });
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });
    streamAgentMessageWithAttachmentsMock.mockResolvedValue({
      error: "",
      session: {
        ...sessionDetail,
        approvals: [],
        status: "idle",
      },
    });
    const ruleAssignments = {
      document: {
        profileId: "doc-rule",
        name: "文档规则",
        version: "doc-v1",
        checksum: "doc-checksum",
      },
      annotated_image: {
        profileId: "image-rule",
        name: "图片规则",
        version: "image-v1",
        checksum: "image-checksum",
      },
      shooting_bulletin: {
        profileId: "shoot-rule",
        name: "射击公告规则",
        version: "shoot-v1",
        checksum: "shoot-checksum",
      },
      spreadsheet_table: {
        profileId: "sheet-rule",
        name: "通用表格映射",
        version: "sheet-v1",
        checksum: "sheet-checksum",
      },
    };
    const { container } = render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          agentKey="marine-message-graph-agent"
          messageContext="[系统注入的本次抽取模板配置]"
          ruleAssignments={ruleAssignments}
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );
    await screen.findAllByText("三管线入库验证");
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    const files = [
      new File(["doc"], "report.txt", { type: "text/plain" }),
      new File(["img"], "annotated.png", { type: "image/png" }),
      new File(["shoot"], "shooting.csv", { type: "text/csv" }),
      new File(["generic"], "generic.csv", { type: "text/csv" }),
    ];
    fireEvent.change(fileInput!, { target: { files } });

    const firstTableType = await screen.findByTestId("agent-table-type-select");
    fireEvent.mouseDown(firstTableType.querySelector("input[role='combobox']") ?? firstTableType);
    fireEvent.click(await screen.findByText("射击公告"));
    const secondTableType = screen.getByTestId("agent-table-type-select-1");
    fireEvent.mouseDown(secondTableType.querySelector("input[role='combobox']") ?? secondTableType);
    fireEvent.click((await screen.findAllByText("通用军事表格")).at(-1)!);
    fireEvent.click(screen.getByRole("button", { name: /发送$/ }));

    await waitFor(() =>
      expect(streamAgentMessageWithAttachmentsMock).toHaveBeenCalledWith(
        "session-1",
        expect.stringContaining(
          "file_name=report.txt; file_type=txt; category=document; table_type=; rule_profile_id=doc-rule; rule_source=user",
        ),
        files,
        expect.any(Function),
        expect.any(AbortSignal),
      ),
    );
    const content = streamAgentMessageWithAttachmentsMock.mock.calls[0][1] as string;
    expect(content).toContain(
      "file_name=annotated.png; file_type=image; category=annotated_image; table_type=; rule_profile_id=image-rule; rule_source=user",
    );
    expect(content).toContain(
      "file_name=shooting.csv; file_type=csv; category=shooting_bulletin; table_type=shooting_bulletin; rule_profile_id=shoot-rule; rule_source=user",
    );
    expect(content).toContain(
      "file_name=generic.csv; file_type=csv; category=spreadsheet_table; table_type=spreadsheet_table; rule_profile_id=sheet-rule; rule_source=user",
    );
    expect(content).toContain("[本次附件处理清单]");
    expect(content).toContain("batch_id=agent-batch-");
  });

  it("blocks generic military-table attachments without a mapping rule", async () => {
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });
    streamAgentMessageWithAttachmentMock.mockResolvedValue({
      error: "",
      session: {
        ...sessionDetail,
        approvals: [],
        status: "idle",
      },
    });
    const { container } = render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          agentKey="marine-message-graph-agent"
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );
    await screen.findAllByText("三管线入库验证");
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    const csv = new File(["舰号,地点\n101,左营港\n"], "activity.csv", {
      type: "text/csv",
    });
    fireEvent.change(fileInput!, { target: { files: [csv] } });
    const tableType = await screen.findByTestId("agent-table-type-select");
    fireEvent.mouseDown(tableType.querySelector("input[role='combobox']") ?? tableType);
    fireEvent.click((await screen.findAllByText("通用军事表格")).at(-1)!);
    fireEvent.click(screen.getByRole("button", { name: /发送$/ }));
    await waitFor(() =>
      expect(messageMock.warning).toHaveBeenCalledWith("通用军事表格必须选择映射规则后再发送"),
    );
    expect(streamAgentMessageWithAttachmentMock).not.toHaveBeenCalled();
  });

  it("includes the selected rule context in plain Agent messages", async () => {
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });
    streamAgentMessageMock.mockResolvedValue({
      error: "",
      session: {
        ...sessionDetail,
        approvals: [],
        status: "idle",
      },
    });
    render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          agentKey="marine-message-graph-agent"
          messageContext="本次入库必须使用用户规则“舰船规则”\nrule_profile_id=rule-1"
          showBatchPlans={false}
          showCapabilityManagers={false}
        />
      </MemoryRouter>,
    );

    await screen.findAllByText("三管线入库验证");
    fireEvent.change(screen.getByPlaceholderText("描述报文、附件，以及希望抽取或核验的内容。"), {
      target: { value: "请入库附件中的报文" },
    });
    fireEvent.click(screen.getByRole("button", { name: /发送$/ }));

    await waitFor(() =>
      expect(streamAgentMessageMock).toHaveBeenCalledWith(
        "session-1",
        expect.stringContaining("rule_profile_id=rule-1"),
        expect.any(Function),
        expect.any(AbortSignal),
      ),
    );
  });

  it("confirms and executes a persisted batch plan", async () => {
    const plan = {
      approved_at: null,
      created_at: "2026-12-04T12:00:00Z",
      created_by: "alice",
      data_space_id: "default",
      groups: [
        {
          attachment_ids: ["attachment-1"],
          data_type_group: "tabular_group",
          dataset_action: "create_dataset",
          dataset_create_spec: {
            allow_mixed_data_types: true,
            data_type: "tabular",
            name: "新资料",
            planned_physical_table: "di_records_xinziliao_1234567890",
            planned_target_table: "xinziliao",
            storage_mode: "dedicated",
            upsert_keys: [],
          },
          file_types: ["csv"],
          id: "group-1",
          plan_id: "plan-1",
          status: "pending",
          target_dataset_id: null,
          target_dataset_name: "新资料",
          template_code: "tabular_standard",
        },
      ],
      id: "plan-1",
      items: [],
      session_id: "session-1",
      status: "draft",
      summary: {
        active: 0,
        cancelled: 0,
        completed: 0,
        duplicate: 0,
        duplicate_count: 0,
        failed: 0,
        finished: 0,
        inserted_count: 0,
        progress: 0,
        queued: 0,
        remaining: 0,
        run_count: 0,
        running: 0,
        skipped: 0,
        total: 0,
        updated_count: 0,
      },
      warnings: [],
    };
    listAgentBatchPlansMock.mockResolvedValue([plan]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });
    approveAgentBatchPlanMock.mockResolvedValue({ ...plan, status: "approved" });
    createAgentBatchDatasetsMock.mockResolvedValue({
      ...plan,
      status: "approved",
    });
    executeAgentBatchMock.mockResolvedValue({ ...plan, status: "running" });
    updateAgentBatchPlanMock.mockResolvedValue(plan);
    validateDatasetNameMock.mockResolvedValue({
      available: true,
      conflict_dataset_id: null,
      conflict_dataset_name: "",
      name: "新资料",
      normalized_name: "新资料",
      valid: true,
    });

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel />
      </MemoryRouter>,
    );

    const confirmButton = await screen.findByRole("button", {
      name: "确认并执行",
    });
    expect(screen.getByText(/混合数据类型:\s*允许/)).toBeVisible();
    expect(screen.getByText(/存储模式:\s*dedicated/)).toBeVisible();
    expect(screen.getByText("di_records_xinziliao_1234567890")).toBeVisible();
    fireEvent.click(confirmButton);
    await waitFor(() =>
      expect(approveAgentBatchPlanMock).toHaveBeenCalledWith("session-1", "plan-1"),
    );
    expect(validateDatasetNameMock).toHaveBeenCalledWith("新资料");
    expect(updateAgentBatchPlanMock).toHaveBeenCalledWith("session-1", "plan-1", expect.any(Array));
    expect(createAgentBatchDatasetsMock).toHaveBeenCalledWith("session-1", "plan-1");
    expect(executeAgentBatchMock).toHaveBeenCalledWith("session-1", "plan-1");
  }, 30_000);

  it("switches between persisted batch plan history", async () => {
    const newest = makePlan({
      filename: "newest.csv",
      id: "plan-newest",
      target: "新资料",
    });
    const older = makePlan({
      filename: "older.csv",
      id: "plan-older",
      target: "旧资料",
    });
    listAgentBatchPlansMock.mockResolvedValue([newest, older]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel />
      </MemoryRouter>,
    );

    expect(await screen.findByDisplayValue("新资料")).toBeVisible();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "批次历史计划" }));
    fireEvent.click(await screen.findByText(/older\.csv/));
    expect(await screen.findByDisplayValue("旧资料")).toBeVisible();
  });

  it("keeps polling after a temporary batch status failure", async () => {
    const running = makePlan({
      filename: "running.csv",
      id: "plan-running",
      itemStatus: "running",
      running: 1,
      status: "running",
      target: "运行资料",
    });
    listAgentBatchPlansMock.mockResolvedValue([running]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });
    getAgentBatchStatusMock.mockReset();
    getAgentBatchStatusMock.mockRejectedValue(new Error("temporary"));

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel batchPollIntervalMs={10} />
      </MemoryRouter>,
    );

    expect(await screen.findByText("批次状态刷新暂时失败", {}, { timeout: 5000 })).toBeVisible();
    await waitFor(() =>
      expect(getAgentBatchStatusMock.mock.calls.length).toBeGreaterThanOrEqual(2),
    );
  });

  it("recovers a running batch after remount and applies its completed status", async () => {
    const running = makePlan({
      filename: "refresh.csv",
      id: "plan-refresh",
      itemStatus: "running",
      running: 1,
      status: "running",
      target: "刷新资料",
    });
    const completed = makePlan({
      filename: "refresh.csv",
      id: "plan-refresh",
      itemStatus: "completed",
      status: "completed",
      target: "刷新资料",
    });
    listAgentBatchPlansMock.mockResolvedValue([running]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });
    getAgentBatchStatusMock.mockResolvedValue(completed);

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel batchPollIntervalMs={10} />
      </MemoryRouter>,
    );

    await waitFor(
      () => expect(getAgentBatchStatusMock).toHaveBeenCalledWith("session-1", "plan-refresh"),
      { timeout: 30_000 },
    );
    expect((await screen.findAllByText("已完成", {}, { timeout: 30_000 })).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText(/完成 1，取消 0，失败 0，重复 0/)).toBeVisible();
  }, 30_000);

  it("retries one failed batch item", async () => {
    const failed = makePlan({
      failed: 1,
      filename: "retry.csv",
      id: "plan-retry",
      itemStatus: "failed",
      status: "completed_with_errors",
      target: "重试资料",
    });
    listAgentBatchPlansMock.mockResolvedValue([failed]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "重试" }));
    await waitFor(() =>
      expect(retryAgentBatchMock).toHaveBeenCalledWith("session-1", "plan-retry", [
        "plan-retry-item",
      ]),
    );
  });

  it("cancels the remaining work of a running batch", async () => {
    const running = makePlan({
      failed: 1,
      filename: "cancel.csv",
      id: "plan-cancel",
      itemStatus: "running",
      running: 1,
      status: "running",
      target: "取消资料",
    });
    listAgentBatchPlansMock.mockResolvedValue([running]);
    getAgentSessionMock.mockResolvedValue({
      ...sessionDetail,
      approvals: [],
      status: "idle",
    });

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel batchPollIntervalMs={60_000} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "取消批次" }));
    fireEvent.click(await screen.findByRole("button", { name: /确\s*定|OK/ }));
    await waitFor(() =>
      expect(cancelAgentBatchMock).toHaveBeenCalledWith("session-1", "plan-cancel"),
    );
    expect(await screen.findByText(/完成 0，取消 1，失败 0，重复 0/)).toBeVisible();
  }, 30_000);
});
