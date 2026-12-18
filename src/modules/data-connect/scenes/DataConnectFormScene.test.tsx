/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { act, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { DataConnectFormScene } from "@/modules/data-connect/scenes/DataConnectFormScene";
import type { DataConnectConnectorType } from "@/modules/data-connect/types/data-connect";

vi.setConfig({ testTimeout: 20_000 });

const permissionState = vi.hoisted(() => ({
  values: new Set<string>(),
}));
type ModalConfirmOptions = {
  onOk?: () => void;
};
/** 集群档位。默认没有快照——社区部署,也是卖点该出现的那一侧。 */
const entitlementState = vi.hoisted(() => ({
  loading: false,
  snapshot: null as { capabilities: string[]; edition: string; extensions: string[] } | null,
}));
const createDataConnectRecordMock = vi.hoisted(() => vi.fn());
const getDataConnectConnectorTypeMock = vi.hoisted(() => vi.fn());
const getDataConnectRecordMock = vi.hoisted(() => vi.fn());
const listDataConnectConnectorTypesMock = vi.hoisted(() => vi.fn());
const testDataConnectConfigMock = vi.hoisted(() => vi.fn());
const testDataConnectRecordMock = vi.hoisted(() => vi.fn());
const updateDataConnectRecordMock = vi.hoisted(() => vi.fn());
const messageErrorMock = vi.hoisted(() => vi.fn());
const messageSuccessMock = vi.hoisted(() => vi.fn());
const modalConfirmMock = vi.hoisted(() => vi.fn<(options: ModalConfirmOptions) => void>());

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: {
      error: messageErrorMock,
      success: messageSuccessMock,
      warning: vi.fn(),
    },
    modal: {
      confirm: modalConfirmMock,
    },
    runtimeConfig: {
      currentUser: { permissions: [...permissionState.values] },
    },
  }),
}));

vi.mock("@/framework/entitlement/use-entitlement", () => ({
  useEntitlementContext: () => entitlementState,
}));

vi.mock("@/framework/permission/PermissionGate", () => ({
  PermissionGate: ({
    children,
    fallback = null,
    permissions,
  }: {
    children: ReactNode;
    fallback?: ReactNode;
    permissions: string | string[];
  }) => {
    const required = Array.isArray(permissions) ? permissions : [permissions];
    return required.every((permission) => permissionState.values.has(permission))
      ? children
      : fallback;
  },
}));

vi.mock("react-i18next", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-i18next")>();
  return {
    ...original,
    useTranslation: () => ({
      t: (key: string) => key,
    }),
  };
});

vi.mock("react-router-dom", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...original,
    useNavigate: () => vi.fn(),
  };
});

vi.mock("@/modules/data-connect/services/data-connect.service", () => ({
  createDataConnectRecord: createDataConnectRecordMock,
  getDataConnectConnectorType: getDataConnectConnectorTypeMock,
  getDataConnectRecord: getDataConnectRecordMock,
  isDataConnectConnectionTestFailure: vi.fn(() => false),
  listDataConnectConnectorTypes: listDataConnectConnectorTypesMock,
  testDataConnectConfig: testDataConnectConfigMock,
  testDataConnectRecord: testDataConnectRecordMock,
  updateDataConnectRecord: updateDataConnectRecordMock,
}));

/**
 * 走完整卡片选择 + 连接器表单的两条用例,本机就要 3s 出头,占掉默认 10s 超时的三分之一。
 * CI 的 runner 慢上数倍,那点余量不够——已经因此红过一次。这两条是真的重,不是卡住了。
 */
const HEAVY_SCENE_TIMEOUT_MS = 30_000;

/*
  `findBy*` 默认只等 1s。这一整页是真场景渲染 + antd 的异步表单校验,CI 的 runner 慢上
  数倍,断言会在提示渲染出来之前就放弃——已经因此红过一次(「rejects invalid JSON
  options」找不到 dataConnect.jsonObjectInvalid)。放宽只影响失败路径要多等多久。
*/
configure({ asyncUtilTimeout: 5_000 });

/**
 * 按名字取连接器卡片。
 *
 * 走 `findByText` 再上溯到按钮,而不是 `findByRole("button", { name })`:后者要对整片
 * 卡片逐个算 accessible name,而且每轮轮询重算一次——本机单条查询就要 3s,CI 的机器慢
 * 上数倍,直接把用例顶穿 10s 超时。
 */
async function findConnectorCard(name: string) {
  const label = await screen.findByText(name);
  const card = label.closest("button");

  if (!card) {
    throw new Error(`connector card not found: ${name}`);
  }

  return card;
}

// Avoid recalculating accessible names for every connector card on each step.
function getFormAction(name: string) {
  const button = screen.getByText(name).closest("button");
  if (!button) throw new Error(`form action not found: ${name}`);
  return button;
}

describe("DataConnectFormScene · connection preflight", () => {
  beforeAll(() => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches: false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }));
  });

  beforeEach(() => {
    vi.useRealTimers();
    permissionState.values = new Set(["catalog:modify"]);
    entitlementState.snapshot = null;
    messageErrorMock.mockReset();
    messageSuccessMock.mockReset();
    modalConfirmMock.mockReset();
    createDataConnectRecordMock.mockReset();
    createDataConnectRecordMock.mockResolvedValue(undefined);
    getDataConnectConnectorTypeMock.mockReset();
    getDataConnectConnectorTypeMock.mockImplementation((type: string) => {
      if (type === "sqlserver") {
        return {
          category: "table",
          description: "",
          enabled: true,
          fieldConfig: {
            api_token: connectorField("API Token", "string", false, true),
            application_name: connectorField("应用名称", "string", false),
            database: connectorField("数据库名", "string", true),
            host: connectorField("主机地址", "string", true),
            options: connectorField("连接参数", "object", false),
            password: connectorField("密码", "string", true, true),
            port: connectorField("端口号", "integer", true),
            schemas: connectorField("Schema 列表", "array", false),
            session_settings: connectorField("会话设置", "object", false),
            username: connectorField("用户名", "string", true),
          },
          mode: "local",
          name: "SQL Server",
          type,
        };
      }

      return {
        category: "table",
        description: "",
        enabled: true,
        fieldConfig: { host: connectorField("Host", "string", true) },
        mode: "local",
        name: "PostgreSQL",
        type,
      };
    });
    getDataConnectRecordMock.mockReset();
    testDataConnectConfigMock.mockReset();
    testDataConnectConfigMock.mockResolvedValue(undefined);
    testDataConnectRecordMock.mockReset();
    testDataConnectRecordMock.mockResolvedValue(undefined);
    updateDataConnectRecordMock.mockReset();
    updateDataConnectRecordMock.mockResolvedValue(undefined);
    listDataConnectConnectorTypesMock.mockResolvedValue([
      {
        available: true,
        category: "table",
        description: "",
        enabled: true,
        fieldConfig: {
          host: {
            description: "",
            encrypted: false,
            name: "Host",
            required: true,
            type: "string",
          },
        },
        mode: "local",
        name: "PostgreSQL",
        type: "postgresql",
      },
    ]);
    getDataConnectRecordMock.mockResolvedValue({
      category: "table",
      connectorConfig: { host: "db.example.com" },
      connectorType: "postgresql",
      createTime: "-",
      creatorName: "-",
      description: "",
      enabled: true,
      expectedUpdateTime: 100,
      healthCheckResult: "",
      healthStatus: "healthy",
      id: "catalog-1",
      lastCheckTime: "-",
      metadata: {},
      mode: "local",
      name: "orders",
      operations: ["modify", "view_detail"],
      status: "enabled",
      tags: [],
      type: "physical",
      updateTime: "-",
      updaterName: "-",
    });
  });

  it("shows a manual refresh hint without a retry button when connector types fail to load", async () => {
    permissionState.values = new Set(["catalog:create"]);
    listDataConnectConnectorTypesMock.mockRejectedValue(new Error("connectors unavailable"));

    render(<DataConnectFormScene mode="create" />);

    expect(await screen.findByText("connectors unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "common.retry" })).toBeNull();
    expect(screen.getByText("dataConnect.loadErrorRefreshHint")).toBeInTheDocument();
  });

  it(
    "confirms before leaving a create form with unsaved changes",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      const onBack = vi.fn();

      render(<DataConnectFormScene mode="create" onBack={onBack} />);

      fireEvent.click(await findConnectorCard("PostgreSQL"));
      fireEvent.click(screen.getByRole("button", { name: "common.next" }));
      fireEvent.change(await screen.findByPlaceholderText("dataConnect.namePlaceholder"), {
        target: { value: "orders" },
      });
      fireEvent.click(screen.getByRole("button", { name: /common\.back/ }));

      expect(modalConfirmMock).toHaveBeenCalledWith(
        expect.objectContaining({
          cancelText: "common.cancel",
          content: "dataConnect.discardChangesDescription",
          okText: "dataConnect.discardChangesConfirm",
          title: "dataConnect.discardChangesTitle",
        }),
      );
      expect(onBack).not.toHaveBeenCalled();

      const onOk = modalConfirmMock.mock.calls[0]?.[0]?.onOk;
      if (!onOk) {
        throw new Error("Expected the discard confirmation to provide an onOk callback");
      }
      onOk();
      expect(onBack).toHaveBeenCalledOnce();
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it(
    "leaves immediately when the form has no user changes",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      const onBack = vi.fn();

      render(<DataConnectFormScene mode="create" onBack={onBack} />);

      await findConnectorCard("PostgreSQL");
      fireEvent.click(screen.getByRole("button", { name: /common\.back/ }));

      expect(modalConfirmMock).not.toHaveBeenCalled();
      expect(onBack).toHaveBeenCalledOnce();
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it(
    "does not advance with a stale connector definition after the selection changes",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      const postgresqlDetail = createDeferred<DataConnectConnectorType>();
      getDataConnectConnectorTypeMock.mockImplementation((type: string) =>
        type === "postgresql"
          ? postgresqlDetail.promise
          : Promise.resolve({
              category: "table",
              description: "",
              enabled: true,
              fieldConfig: { database: connectorField("Database", "string", true) },
              mode: "local",
              name: "MySQL",
              type,
            }),
      );
      listDataConnectConnectorTypesMock.mockResolvedValue([
        {
          available: true,
          category: "table",
          description: "",
          enabled: true,
          fieldConfig: {},
          mode: "local",
          name: "PostgreSQL",
          type: "postgresql",
        },
        {
          available: true,
          category: "table",
          description: "",
          enabled: true,
          fieldConfig: {},
          mode: "local",
          name: "MySQL",
          type: "mysql",
        },
      ]);

      render(<DataConnectFormScene mode="create" />);

      fireEvent.click(await findConnectorCard("PostgreSQL"));
      fireEvent.click(screen.getByRole("button", { name: "common.next" }));
      await waitFor(() => {
        expect(getDataConnectConnectorTypeMock).toHaveBeenCalledWith("postgresql");
      });
      fireEvent.click(await findConnectorCard("MySQL"));
      postgresqlDetail.resolve({
        available: true,
        category: "table",
        description: "",
        enabled: true,
        fieldConfig: { host: connectorField("Host", "string", true) },
        mode: "local",
        name: "PostgreSQL",
        type: "postgresql",
      });

      await waitFor(() => {
        expect(
          screen.getByText("common.next").closest("button")?.classList.contains("ant-btn-loading"),
        ).toBe(false);
      });
      fireEvent.click(screen.getByRole("button", { name: "common.next" }));

      expect(await screen.findByPlaceholderText("dataConnect.namePlaceholder")).toBeTruthy();
      expect(getDataConnectConnectorTypeMock).toHaveBeenLastCalledWith("mysql");
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it(
    "does not show an error from a stale connector definition request",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      const postgresqlDetail = createDeferred<DataConnectConnectorType>();
      getDataConnectConnectorTypeMock.mockImplementation((type: string) =>
        type === "postgresql"
          ? postgresqlDetail.promise
          : Promise.resolve({
              category: "table",
              description: "",
              enabled: true,
              fieldConfig: { database: connectorField("Database", "string", true) },
              mode: "local",
              name: "MySQL",
              type,
            }),
      );
      listDataConnectConnectorTypesMock.mockResolvedValue([
        {
          available: true,
          category: "table",
          description: "",
          enabled: true,
          fieldConfig: {},
          mode: "local",
          name: "PostgreSQL",
          type: "postgresql",
        },
        {
          available: true,
          category: "table",
          description: "",
          enabled: true,
          fieldConfig: {},
          mode: "local",
          name: "MySQL",
          type: "mysql",
        },
      ]);

      render(<DataConnectFormScene mode="create" />);

      fireEvent.click(await findConnectorCard("PostgreSQL"));
      fireEvent.click(screen.getByRole("button", { name: "common.next" }));
      await waitFor(() => {
        expect(getDataConnectConnectorTypeMock).toHaveBeenCalledWith("postgresql");
      });
      fireEvent.click(await findConnectorCard("MySQL"));
      postgresqlDetail.reject(new Error("PostgreSQL definition unavailable"));

      await waitFor(() => {
        expect(
          screen.getByText("common.next").closest("button")?.classList.contains("ant-btn-loading"),
        ).toBe(false);
      });
      expect(messageErrorMock).not.toHaveBeenCalled();
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tests the saved record for an editor without catalog create permission", async () => {
    render(<DataConnectFormScene mode="edit" recordId="catalog-1" />);

    await screen.findByDisplayValue("orders");
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    await waitFor(() => expect(testDataConnectRecordMock).toHaveBeenCalledWith("catalog-1"));
    expect(testDataConnectConfigMock).not.toHaveBeenCalled();
  });

  it("does not test an unsaved draft through the saved-record endpoint", async () => {
    render(<DataConnectFormScene mode="edit" recordId="catalog-1" />);

    fireEvent.change(await screen.findByDisplayValue("orders"), {
      target: { value: "changed orders" },
    });
    const button = screen.getByRole("button", { name: "common.testConnection" });

    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("title")).toBe("dataConnect.saveBeforeTesting");
    expect(testDataConnectRecordMock).not.toHaveBeenCalled();
  });

  it("tests connector fields even when an unrelated catalog field is invalid", async () => {
    permissionState.values.add("catalog:create");
    render(<DataConnectFormScene mode="edit" recordId="catalog-1" />);

    const nameInput = await screen.findByDisplayValue("orders");
    fireEvent.change(nameInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    await waitFor(() => {
      expect(testDataConnectConfigMock).toHaveBeenCalledWith({
        connectorConfig: { host: "db.example.com" },
        connectorType: "postgresql",
      });
    });
    expect(messageSuccessMock).toHaveBeenCalledWith("dataConnect.testConnectionSuccess");
  });

  it("shows backend connection details when the preflight fails", async () => {
    permissionState.values.add("catalog:create");
    testDataConnectConfigMock.mockRejectedValue(
      new Error("dial tcp db.example.com:3306: i/o timeout"),
    );
    render(<DataConnectFormScene mode="edit" recordId="catalog-1" />);

    await screen.findByDisplayValue("orders");
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    await waitFor(() => {
      expect(messageErrorMock).toHaveBeenCalledWith("dial tcp db.example.com:3306: i/o timeout");
    });
    expect(messageSuccessMock).not.toHaveBeenCalled();
  });

  it("reloads the latest record after an update conflict", async () => {
    updateDataConnectRecordMock.mockRejectedValue({
      isAxiosError: true,
      response: { status: 409 },
    });
    getDataConnectRecordMock
      .mockResolvedValueOnce({
        category: "table",
        connectorConfig: { host: "db.example.com" },
        connectorType: "postgresql",
        createTime: "-",
        creatorName: "-",
        description: "",
        enabled: true,
        expectedUpdateTime: 100,
        healthCheckResult: "",
        healthStatus: "healthy",
        id: "catalog-1",
        lastCheckTime: "-",
        metadata: {},
        mode: "local",
        name: "orders",
        operations: ["modify", "view_detail"],
        status: "enabled",
        tags: [],
        type: "physical",
        updateTime: "-",
        updaterName: "-",
      })
      .mockResolvedValueOnce({
        category: "table",
        connectorConfig: { host: "db.example.com" },
        connectorType: "postgresql",
        createTime: "-",
        creatorName: "-",
        description: "changed elsewhere",
        enabled: true,
        expectedUpdateTime: 200,
        healthCheckResult: "",
        healthStatus: "healthy",
        id: "catalog-1",
        lastCheckTime: "-",
        metadata: {},
        mode: "local",
        name: "latest orders",
        operations: ["modify", "view_detail"],
        status: "enabled",
        tags: [],
        type: "physical",
        updateTime: "-",
        updaterName: "-",
      });

    render(<DataConnectFormScene mode="edit" recordId="catalog-1" />);

    await screen.findByDisplayValue("orders");
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));

    expect(await screen.findByDisplayValue("latest orders")).toBeTruthy();
    expect(getDataConnectRecordMock).toHaveBeenCalledTimes(2);
    expect(updateDataConnectRecordMock).toHaveBeenCalledWith(
      "catalog-1",
      expect.objectContaining({ expectedUpdateTime: 100 }),
      { skipErrorToast: true },
    );
  });

  it("normalizes SQL Server schemas and options in the connection test request", async () => {
    permissionState.values.add("catalog:create");
    mockSQLServerEditCatalog({ "connection timeout": 15, encrypt: true });

    render(<DataConnectFormScene mode="edit" recordId="catalog-sqlserver" />);

    await screen.findByDisplayValue("sqlserver-orders");
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    await waitFor(() => {
      expect(testDataConnectConfigMock).toHaveBeenCalledWith({
        connectorConfig: {
          database: "orders",
          host: "sqlserver.example.com",
          options: { "connection timeout": 15, encrypt: true },
          password: "test-password",
          port: 1433,
          schemas: ["sales", "audit"],
          username: "readonly_user",
        },
        connectorType: "sqlserver",
      });
    });
  });

  it("rejects invalid JSON options before testing the connection", async () => {
    permissionState.values.add("catalog:create");
    mockSQLServerEditCatalog({ encrypt: true });

    render(<DataConnectFormScene mode="edit" recordId="catalog-sqlserver" />);

    await screen.findByDisplayValue("sqlserver-orders");
    fireEvent.change(
      screen.getByPlaceholderText('例如 {"encrypt":true,"trustservercertificate":false}'),
      { target: { value: "{invalid" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    expect(
      await screen.findByText("dataConnect.jsonObjectInvalid", {}, { timeout: 5_000 }),
    ).toBeTruthy();
    expect(testDataConnectConfigMock).not.toHaveBeenCalled();
  });

  it("omits object fields cleared to an empty string", async () => {
    permissionState.values.add("catalog:create");
    mockSQLServerEditCatalog({ encrypt: true });

    render(<DataConnectFormScene mode="edit" recordId="catalog-sqlserver" />);

    await screen.findByDisplayValue("sqlserver-orders");
    fireEvent.change(
      screen.getByPlaceholderText('例如 {"encrypt":true,"trustservercertificate":false}'),
      { target: { value: "   " } },
    );
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    await waitFor(() => {
      expect(testDataConnectConfigMock).toHaveBeenCalledWith({
        connectorConfig: {
          database: "orders",
          host: "sqlserver.example.com",
          password: "test-password",
          port: 1433,
          schemas: ["sales", "audit"],
          username: "readonly_user",
        },
        connectorType: "sqlserver",
      });
    });
  });

  it("omits null options returned by the backend from the connection test", async () => {
    permissionState.values.add("catalog:create");
    mockSQLServerEditCatalog(null);

    render(<DataConnectFormScene mode="edit" recordId="catalog-sqlserver" />);

    await screen.findByDisplayValue("sqlserver-orders");
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    await waitFor(() => {
      expect(testDataConnectConfigMock).toHaveBeenCalledWith({
        connectorConfig: {
          database: "orders",
          host: "sqlserver.example.com",
          password: "test-password",
          port: 1433,
          schemas: ["sales", "audit"],
          username: "readonly_user",
        },
        connectorType: "sqlserver",
      });
    });
  });

  it("omits empty optional encrypted fields from the connection test", async () => {
    permissionState.values.add("catalog:create");
    mockSQLServerEditCatalog({}, { api_token: "" });

    render(<DataConnectFormScene mode="edit" recordId="catalog-sqlserver" />);

    await screen.findByDisplayValue("sqlserver-orders");
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    await waitFor(() => {
      expect(testDataConnectConfigMock).toHaveBeenCalledWith({
        connectorConfig: {
          database: "orders",
          host: "sqlserver.example.com",
          options: {},
          password: "test-password",
          port: 1433,
          schemas: ["sales", "audit"],
          username: "readonly_user",
        },
        connectorType: "sqlserver",
      });
    });
  });

  it("trims and preserves empty or null-like values outside options", async () => {
    permissionState.values.add("catalog:create");
    mockSQLServerEditCatalog(
      {},
      {
        application_name: "   ",
        host: "  null  ",
        password: "  padded-password  ",
        session_settings: { ansi_nulls: true },
      },
    );

    render(<DataConnectFormScene mode="edit" recordId="catalog-sqlserver" />);

    await screen.findByDisplayValue("sqlserver-orders");
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));

    await waitFor(() => {
      expect(testDataConnectConfigMock).toHaveBeenCalledWith({
        connectorConfig: {
          application_name: "",
          database: "orders",
          host: "null",
          options: {},
          password: "  padded-password  ",
          port: 1433,
          schemas: ["sales", "audit"],
          session_settings: { ansi_nulls: true },
          username: "readonly_user",
        },
        connectorType: "sqlserver",
      });
    });
  });

  it(
    "社区版显示连接器声明的专业版标签，并服从服务端 available 禁用选择",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      entitlementState.snapshot = {
        capabilities: [],
        edition: "community",
        extensions: [],
      };
      listDataConnectConnectorTypesMock.mockResolvedValue([mysqlConnectorType(true, false)]);

      render(<DataConnectFormScene mode="create" />);

      const mysqlButton = await findConnectorCard("MySQL");

      expect(mysqlButton.hasAttribute("disabled")).toBe(true);
      expect(mysqlButton.textContent).toContain("dataConnect.connectorTypeUnavailable");
      expect(mysqlButton.textContent).not.toContain("dataConnect.connectorTypeDisabled");
      expect(mysqlButton.textContent).toContain(
        "common.entitlement.editionsShort.professional",
      );
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it(
    "专业版及以上隐藏连接器声明的专业版标签",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      entitlementState.snapshot = {
        capabilities: [],
        edition: "professional",
        extensions: [],
      };
      listDataConnectConnectorTypesMock.mockResolvedValue([mysqlConnectorType(true, true)]);

      render(<DataConnectFormScene mode="create" />);

      const mysqlButton = await findConnectorCard("MySQL");

      expect(mysqlButton.hasAttribute("disabled")).toBe(false);
      expect(mysqlButton.textContent).not.toContain(
        "common.entitlement.editionsShort.professional",
      );
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it.each([
    ["professional", false],
    ["enterprise", true],
    ["industry", true],
  ])(
    "连接器声明需要企业版时，在 %s 档位显示对应可用状态",
    async (edition, available) => {
      permissionState.values = new Set(["catalog:create"]);
      entitlementState.snapshot = { capabilities: [], edition, extensions: [] };
      listDataConnectConnectorTypesMock.mockResolvedValue([
        {
          available,
          category: "table",
          description: "",
          enabled: true,
          fieldConfig: {},
          mode: "local",
          name: "MariaDB",
          requiredEdition: "enterprise",
          type: "mariadb",
        },
      ]);

      render(<DataConnectFormScene mode="create" />);
      const mariadbButton = await findConnectorCard("MariaDB");
      expect(mariadbButton.hasAttribute("disabled")).toBe(!available);
      if (available) {
        expect(mariadbButton.textContent).not.toContain("common.entitlement.editionsShort.enterprise");
        expect(mariadbButton.textContent).not.toContain("dataConnect.connectorTypeUnavailable");
      } else {
        expect(mariadbButton.textContent).toContain("common.entitlement.editionsShort.enterprise");
        expect(mariadbButton.textContent).toContain("dataConnect.connectorTypeUnavailable");
      }
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it(
    "MySQL 停用时服从服务端 enabled,不弹前端升级引导",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      entitlementState.snapshot = {
        capabilities: [],
        edition: "community",
        extensions: [],
      };
      listDataConnectConnectorTypesMock.mockResolvedValue([mysqlConnectorType(false, true)]);

      render(<DataConnectFormScene mode="create" />);

      const mysqlButton = await findConnectorCard("MySQL");

      expect(mysqlButton.hasAttribute("disabled")).toBe(true);
      expect(mysqlButton.textContent).toContain("dataConnect.connectorTypeDisabled");
      expect(mysqlButton.textContent).not.toContain("dataConnect.connectorTypeUnavailable");
      expect(mysqlButton.textContent).toContain(
        "common.entitlement.editionsShort.professional",
      );
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it(
    "连接器同时不可用且停用时只显示不可用标签",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      entitlementState.snapshot = {
        capabilities: [],
        edition: "community",
        extensions: [],
      };
      listDataConnectConnectorTypesMock.mockResolvedValue([mysqlConnectorType(false, false)]);

      render(<DataConnectFormScene mode="create" />);

      const mysqlButton = await findConnectorCard("MySQL");

      expect(mysqlButton.hasAttribute("disabled")).toBe(true);
      expect(mysqlButton.textContent).toContain("dataConnect.connectorTypeUnavailable");
      expect(mysqlButton.textContent).not.toContain("dataConnect.connectorTypeDisabled");
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it(
    "creates a PostgreSQL catalog with the default port",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      getDataConnectConnectorTypeMock.mockResolvedValue({
        category: "table",
        description: "PostgreSQL 关系型数据库连接器",
        enabled: true,
        fieldConfig: {
          database: connectorField("数据库名", "string", true),
          host: connectorField("主机地址", "string", true),
          password: connectorField("密码", "string", true, true),
          port: connectorField("端口号", "integer", true),
          username: connectorField("用户名", "string", true),
        },
        mode: "local",
        name: "PostgreSQL",
        type: "postgresql",
      });
      listDataConnectConnectorTypesMock.mockResolvedValue([
        {
          available: true,
          category: "table",
          description: "PostgreSQL 关系型数据库连接器",
          enabled: true,
          fieldConfig: {
            host: connectorField("主机地址", "string", true),
            port: connectorField("端口号", "integer", true),
            username: connectorField("用户名", "string", true),
            password: connectorField("密码", "string", true, true),
            database: connectorField("数据库名", "string", true),
          },
          mode: "local",
          name: "PostgreSQL",
          type: "postgresql",
        },
      ]);

      render(<DataConnectFormScene mode="create" />);

      fireEvent.click(await findConnectorCard("PostgreSQL"));
      fireEvent.click(screen.getByRole("button", { name: "common.next" }));

      fireEvent.change(await screen.findByPlaceholderText("dataConnect.namePlaceholder"), {
        target: { value: "postgresql-orders" },
      });
      expect(getDataConnectConnectorTypeMock).toHaveBeenCalledWith("postgresql");
      fireEvent.change(screen.getByPlaceholderText("例如 db.example.internal"), {
        target: { value: "postgresql.example.com" },
      });
      fireEvent.change(screen.getByPlaceholderText("例如 readonly_user"), {
        target: { value: "readonly_user" },
      });
      fireEvent.change(screen.getByPlaceholderText("dataConnect.encryptedFieldPlaceholder"), {
        target: { value: "test-password" },
      });
      fireEvent.change(screen.getByPlaceholderText("例如 supply_chain"), {
        target: { value: "orders" },
      });
      fireEvent.click(screen.getByRole("button", { name: "common.confirm" }));

      await waitFor(() => {
        expect(createDataConnectRecordMock).toHaveBeenCalledWith(
          {
            connectorConfig: {
              database: "orders",
              host: "postgresql.example.com",
              password: "test-password",
              port: 5432,
              username: "readonly_user",
            },
            connectorType: "postgresql",
            description: "",
            enabled: true,
            healthCheckSchedule: { cronExpr: undefined, mode: "inherit" },
            name: "postgresql-orders",
            tags: [],
          },
          { skipErrorToast: true },
        );
      });
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );

  it("only shows MariaDB, MySQL and PostgreSQL even when other connectors are available", async () => {
    permissionState.values = new Set(["catalog:create"]);
    const mysql = mysqlConnectorType(true, true);
    listDataConnectConnectorTypesMock.mockResolvedValue([
      mysql,
      { ...mysql, name: "Oracle", type: "oracle" },
      { ...mysql, name: "SAP HANA", type: "hana" },
      { ...mysql, name: "Custom", type: "custom" },
    ]);

    render(<DataConnectFormScene mode="create" />);

    expect(await findConnectorCard("MariaDB")).toBeDisabled();
    expect(await findConnectorCard("MySQL")).toBeEnabled();
    expect(await findConnectorCard("PostgreSQL")).toBeDisabled();
    for (const name of ["Oracle", "SAP HANA", "SQL Server", "OpenSearch", "Custom"]) {
      expect(screen.queryByText(name)).toBeNull();
    }
  });

  it("replaces MySQL defaults when switching to PostgreSQL without edited fields", async () => {
    permissionState.values = new Set(["catalog:create"]);
    const mysql = {
      available: true,
      category: "table",
      description: "",
      enabled: true,
      fieldConfig: {
        port: connectorField("Port", "integer", false),
        options: connectorField("Options", "object", false),
      },
      mode: "local",
      name: "MySQL",
      type: "mysql",
    } as DataConnectConnectorType;
    const postgres = {
      ...mysql,
      name: "PostgreSQL",
      type: "postgresql",
    };
    listDataConnectConnectorTypesMock.mockResolvedValue([mysql, postgres]);
    getDataConnectConnectorTypeMock.mockImplementation((type: string) =>
      Promise.resolve(type === "mysql" ? mysql : postgres),
    );

    render(<DataConnectFormScene mode="create" />);
    fireEvent.click(await findConnectorCard("MySQL"));
    fireEvent.click(screen.getByRole("button", { name: "common.next" }));
    expect(await screen.findByDisplayValue("3306")).toBeTruthy();
    expect(screen.queryByDisplayValue('{"tls":true}')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "common.previous" }));
    fireEvent.click(await findConnectorCard("PostgreSQL"));
    expect(modalConfirmMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "common.next" }));
    await screen.findByPlaceholderText("dataConnect.namePlaceholder");
    expect(screen.queryByDisplayValue("3306")).toBeNull();
    expect(screen.getByDisplayValue("5432")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "common.testConnection" }));
    await waitFor(() =>
      expect(testDataConnectConfigMock).toHaveBeenCalledWith({
        connectorConfig: { port: 5432 },
        connectorType: "postgresql",
      }),
    );
  }, 20_000);

  it(
    "preserves edited fields until continuing with a different connector",
    async () => {
      permissionState.values = new Set(["catalog:create"]);
      const mysql = {
        available: true,
        category: "table",
        description: "",
        enabled: true,
        fieldConfig: {
          host: connectorField("Host", "string", false),
          options: connectorField("Options", "object", false),
        },
        mode: "local",
        name: "MySQL",
        type: "mysql",
      } as DataConnectConnectorType;
      const postgres = { ...mysql, name: "PostgreSQL", type: "postgresql" };
      listDataConnectConnectorTypesMock.mockResolvedValue([mysql, postgres]);
      getDataConnectConnectorTypeMock.mockImplementation((type: string) =>
        Promise.resolve(type === "mysql" ? mysql : postgres),
      );

      render(<DataConnectFormScene mode="create" />);
      fireEvent.click(await findConnectorCard("MySQL"));
      fireEvent.click(getFormAction("common.next"));
      const host = await screen.findByPlaceholderText("例如 db.example.internal");
      fireEvent.change(host, { target: { value: "mysql.example.com" } });
      fireEvent.change(screen.getByPlaceholderText("请输入 JSON 配置"), {
        target: { value: '{"tls":true}' },
      });
      fireEvent.change(screen.getByPlaceholderText("dataConnect.namePlaceholder"), {
        target: { value: "Shared name" },
      });
      fireEvent.click(getFormAction("common.previous"));
      fireEvent.click(await findConnectorCard("MySQL"));
      expect(modalConfirmMock).not.toHaveBeenCalled();
      fireEvent.click(getFormAction("common.next"));
      expect(await screen.findByDisplayValue("mysql.example.com")).toBeTruthy();
      fireEvent.click(getFormAction("common.previous"));
      fireEvent.click(await findConnectorCard("PostgreSQL"));
      expect(modalConfirmMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "dataConnect.changeConnectorTitle",
          content: "dataConnect.changeConnectorDescription",
        }),
      );
      expect((await findConnectorCard("MySQL")).className).toContain("cardActive");

      const onOk = modalConfirmMock.mock.calls[0]?.[0]?.onOk;
      if (!onOk) throw new Error("Expected connector change confirmation");
      act(() => onOk());
      fireEvent.click(await findConnectorCard("MySQL"));
      expect(modalConfirmMock).toHaveBeenCalledTimes(1);
      fireEvent.click(getFormAction("common.next"));
      expect(await screen.findByDisplayValue("mysql.example.com")).toBeTruthy();
      expect(screen.getByDisplayValue('{"tls":true}')).toBeTruthy();
      fireEvent.click(getFormAction("common.previous"));
      fireEvent.click(await findConnectorCard("PostgreSQL"));
      const confirmSwitch = modalConfirmMock.mock.calls[1]?.[0]?.onOk;
      if (!confirmSwitch) throw new Error("Expected connector change confirmation");
      act(() => confirmSwitch());
      fireEvent.click(getFormAction("common.next"));
      await screen.findByPlaceholderText("dataConnect.namePlaceholder");
      expect(screen.getByDisplayValue("Shared name")).toBeTruthy();
      expect(screen.queryByDisplayValue("mysql.example.com")).toBeNull();
      expect(screen.queryByDisplayValue('{"tls":true}')).toBeNull();
      fireEvent.click(getFormAction("common.testConnection"));
      await waitFor(() =>
        expect(testDataConnectConfigMock).toHaveBeenCalledWith({
          connectorConfig: {},
          connectorType: "postgresql",
        }),
      );
    },
    HEAVY_SCENE_TIMEOUT_MS,
  );
});

function connectorField(_name: string, type: string, required: boolean, encrypted = false) {
  return {
    encrypted,
    required,
    type,
  };
}

function createDeferred<T>() {
  let resolve: (value: T) => void;
  let reject: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return {
    promise,
    reject: (reason?: unknown) => reject(reason),
    resolve: (value: T) => resolve(value),
  };
}

function mysqlConnectorType(enabled: boolean, available: boolean): DataConnectConnectorType {
  return {
    available,
    category: "table",
    description: "",
    enabled,
    fieldConfig: {},
    mode: "local",
    name: "MySQL",
    requiredEdition: "professional",
    type: "mysql",
  };
}

function mockSQLServerEditCatalog(
  options: unknown,
  connectorConfigOverrides: Record<string, unknown> = {},
) {
  listDataConnectConnectorTypesMock.mockResolvedValue([
    {
      available: true,
      category: "table",
      description: "",
      enabled: true,
      fieldConfig: {
        host: connectorField("主机地址", "string", true),
        port: connectorField("端口号", "integer", true),
        username: connectorField("用户名", "string", true),
        password: connectorField("密码", "string", true, true),
        database: connectorField("数据库名", "string", true),
        schemas: connectorField("Schema 列表", "array", false),
        options: connectorField("连接参数", "object", false),
        application_name: connectorField("应用名称", "string", false),
        session_settings: connectorField("会话设置", "object", false),
        api_token: connectorField("API Token", "string", false, true),
      },
      mode: "local",
      name: "SQL Server",
      type: "sqlserver",
    },
  ]);
  getDataConnectRecordMock.mockResolvedValue({
    category: "table",
    connectorConfig: {
      database: "orders",
      host: "sqlserver.example.com",
      options,
      password: "test-password",
      port: 1433,
      schemas: ["sales", "audit"],
      username: "readonly_user",
      ...connectorConfigOverrides,
    },
    connectorType: "sqlserver",
    createTime: "-",
    creatorName: "-",
    description: "",
    enabled: true,
    healthCheckResult: "",
    healthStatus: "healthy",
    id: "catalog-sqlserver",
    lastCheckTime: "-",
    metadata: {},
    mode: "local",
    name: "sqlserver-orders",
    operations: ["modify", "view_detail"],
    status: "enabled",
    tags: [],
    type: "physical",
    updateTime: "-",
    updaterName: "-",
  });
}
