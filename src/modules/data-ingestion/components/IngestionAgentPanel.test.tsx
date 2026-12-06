/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const getAgentManifestMock = vi.hoisted(() => vi.fn());
const getAgentSessionMock = vi.hoisted(() => vi.fn());
const getAgentSkillMock = vi.hoisted(() => vi.fn());
const getAgentStatusMock = vi.hoisted(() => vi.fn());
const inspectUploadMock = vi.hoisted(() => vi.fn());
const listAgentBatchPlansMock = vi.hoisted(() => vi.fn());
const listAgentSessionsMock = vi.hoisted(() => vi.fn());
const listDatasetsMock = vi.hoisted(() => vi.fn());
const streamAgentMessageWithAttachmentsMock = vi.hoisted(() => vi.fn());
const approveAgentBatchPlanMock = vi.hoisted(() => vi.fn());
const executeAgentBatchMock = vi.hoisted(() => vi.fn());
const createAgentBatchDatasetsMock = vi.hoisted(() => vi.fn());
const updateAgentBatchPlanMock = vi.hoisted(() => vi.fn());
const validateDatasetNameMock = vi.hoisted(() => vi.fn());
const messageMock = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: messageMock }),
}));

vi.mock("@/modules/data-ingestion/services/data-ingestion.service", () => ({
  dataIngestionService: {
    getAgentManifest: getAgentManifestMock,
    getAgentSession: getAgentSessionMock,
    getAgentSkill: getAgentSkillMock,
    getAgentStatus: getAgentStatusMock,
    inspectUpload: inspectUploadMock,
    listAgentBatchPlans: listAgentBatchPlansMock,
    listDatasets: listDatasetsMock,
    listAgentSessions: listAgentSessionsMock,
    streamAgentMessageWithAttachments: streamAgentMessageWithAttachmentsMock,
    approveAgentBatchPlan: approveAgentBatchPlanMock,
    executeAgentBatch: executeAgentBatchMock,
    createAgentBatchDatasets: createAgentBatchDatasetsMock,
    updateAgentBatchPlan: updateAgentBatchPlanMock,
    validateDatasetName: validateDatasetNameMock,
    streamApproveAgentTool: approveAgentToolMock,
    approveAgentTool: approveAgentToolMock,
  },
}));

import { IngestionAgentPanel } from "./IngestionAgentPanel";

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

describe("IngestionAgentPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    listAgentBatchPlansMock.mockResolvedValue([]);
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
  });

  it("refreshes parent data after an Agent write is approved", async () => {
    const onDataChanged = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel onDataChanged={onDataChanged} />
      </MemoryRouter>,
    );

    const approvalTool = await screen.findByText("ingest_local_file");
    const approveButton = approvalTool.closest(".ant-alert")?.querySelector("button");
    expect(approveButton).toHaveTextContent("批准");
    fireEvent.click(approveButton!);

    await waitFor(() => expect(onDataChanged).toHaveBeenCalledTimes(1));
    expect(approveAgentToolMock).toHaveBeenCalledWith(
      "session-1",
      "approval-1",
      "",
      expect.any(Function),
    );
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

  it("approves all pending write tools in sequence", async () => {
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
    approveAgentToolMock
      .mockResolvedValueOnce({
        ...pendingDetail,
        approvals: [{ ...sessionDetail.approvals[0], status: "approved" }, secondApproval],
      })
      .mockResolvedValueOnce({
        ...pendingDetail,
        approvals: [
          { ...sessionDetail.approvals[0], status: "approved" },
          { ...secondApproval, status: "approved" },
        ],
        status: "idle",
      });
    const onDataChanged = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={["/data-ingestion/agent"]}>
        <IngestionAgentPanel onDataChanged={onDataChanged} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /批准全部 2 项/ }));

    await waitFor(() => expect(onDataChanged).toHaveBeenCalledTimes(1));
    expect(approveAgentToolMock).toHaveBeenNthCalledWith(1, "session-1", "approval-1", "");
    expect(approveAgentToolMock).toHaveBeenNthCalledWith(2, "session-1", "approval-2", "");
  });

  it("loads the report agent profile without ingestion batch tools", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/report-graph/agent"]}>
        <IngestionAgentPanel
          acceptedFileTypes=".txt,.md,.docx,.pdf"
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
    expect(screen.getByText("最多 20 个文件、总计 1 GB；支持 TXT、MD、DOCX、PDF")).toBeVisible();
    expect(container.querySelector<HTMLInputElement>('input[type="file"]')).toHaveAttribute(
      "accept",
      ".txt,.md,.docx,.pdf",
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
            data_type: "tabular",
            name: "新资料",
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

    fireEvent.click(await screen.findByRole("button", { name: "确认并执行" }));
    await waitFor(() =>
      expect(approveAgentBatchPlanMock).toHaveBeenCalledWith("session-1", "plan-1"),
    );
    expect(validateDatasetNameMock).toHaveBeenCalledWith("新资料");
    expect(updateAgentBatchPlanMock).toHaveBeenCalledWith("session-1", "plan-1", expect.any(Array));
    expect(createAgentBatchDatasetsMock).toHaveBeenCalledWith("session-1", "plan-1");
    expect(executeAgentBatchMock).toHaveBeenCalledWith("session-1", "plan-1");
  });
});
