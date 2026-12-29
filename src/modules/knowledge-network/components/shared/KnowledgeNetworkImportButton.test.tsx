/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KnowledgeNetworkImportConflictError } from "@/modules/knowledge-network/services/shared/runtime";

const mocks = vi.hoisted(() => ({
  form: {
    resetFields: vi.fn(),
    setFieldsValue: vi.fn(),
    validateFields: vi.fn(),
  },
  importManagedNetwork: vi.fn(),
  messageError: vi.fn(),
  messageSuccess: vi.fn(),
  filename: "orders.json",
  uploadFileSize: 2,
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) =>
      vars ? `${key}:${JSON.stringify(vars)}` : key,
  }),
}));

vi.mock("antd", () => {
  const Form = ({ children }: { children?: ReactNode }) => <form>{children}</form>;
  Form.Item = ({ children, label }: { children?: ReactNode; label?: ReactNode }) => (
    <label>
      {label}
      {children}
    </label>
  );
  Form.useForm = () => [mocks.form];

  return {
    Alert: ({ message }: { message?: ReactNode }) => <div>{message}</div>,
    Form,
    Input: () => <input />,
    Modal: ({
      children,
      footer,
      okText,
      onOk,
      open,
      title,
    }: {
      children?: ReactNode;
      footer?: ReactNode;
      okText?: ReactNode;
      onOk?: () => void;
      open?: boolean;
      title?: ReactNode;
    }) =>
      open ? (
        <div role="dialog">
          <h1>{title}</h1>
          {children}
          {footer ?? (
            <button onClick={onOk} type="button">
              {okText}
            </button>
          )}
        </div>
      ) : null,
    Upload: ({
      beforeUpload,
      children,
    }: {
      beforeUpload: (file: File) => boolean;
      children?: ReactNode;
    }) => (
      <div>
        <button
          onClick={() =>
            beforeUpload({
              name: mocks.filename,
              size: mocks.uploadFileSize,
            } as File)
          }
          type="button"
        >
          upload-file
        </button>
        {children}
      </div>
    ),
  };
});

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({
    message: {
      error: mocks.messageError,
      success: mocks.messageSuccess,
    },
  }),
}));

vi.mock("@/framework/ui/common/AppButton", () => ({
  AppButton: ({
    children,
    disabled,
    loading,
    onClick,
  }: {
    children?: ReactNode;
    disabled?: boolean;
    loading?: boolean;
    onClick?: () => void;
  }) => (
    <button
      data-loading={loading ? "true" : "false"}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  ),
}));

vi.mock(
  "@/modules/knowledge-network/services/knowledge-network.service",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/modules/knowledge-network/services/knowledge-network.service")
    >()),
    importManagedNetwork: mocks.importManagedNetwork,
  }),
);

import { KnowledgeNetworkImportButton } from "./KnowledgeNetworkImportButton";

describe("KnowledgeNetworkImportButton", () => {
  beforeEach(() => {
    mocks.form.resetFields.mockReset();
    mocks.form.setFieldsValue.mockReset();
    mocks.importManagedNetwork.mockReset();
    mocks.messageError.mockReset();
    mocks.messageSuccess.mockReset();
    mocks.filename = "orders.json";
    mocks.form.validateFields.mockReset();
    mocks.uploadFileSize = 2;
    mocks.importManagedNetwork.mockRejectedValue(
      new KnowledgeNetworkImportConflictError("Knowledge network ID already exists."),
    );
    vi.stubGlobal(
      "FileReader",
      class {
        onload: ((event: { target: { result: string } }) => void) | null = null;

        readAsText() {
          this.onload?.({ target: { result: '{"id":"orders","name":"Orders"}' } });
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects files larger than the configured gateway limit before reading them", async () => {
    mocks.uploadFileSize = 500 * 1024 * 1024 + 1;
    const readAsText = vi.fn();
    vi.stubGlobal(
      "FileReader",
      class {
        onload: ((event: { target: { result: string } }) => void) | null = null;

        readAsText = readAsText;
      },
    );
    render(<KnowledgeNetworkImportButton onImported={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "upload-file" }));

    await waitFor(() => {
      expect(mocks.messageError).toHaveBeenCalledWith(
        'knowledgeNetwork.importFileTooLarge:{"maxSizeMB":500}',
      );
    });
    expect(readAsText).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  function confirm() {
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "knowledgeNetwork.importButton",
      }),
    );
  }

  it("creates an independent copy on conflict and never offers overwrite", async () => {
    const onImported = vi.fn();
    render(<KnowledgeNetworkImportButton onImported={onImported} />);
    fireEvent.click(screen.getByText("upload-file"));
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("knowledgeNetwork.storageImport")).toBeInTheDocument();
    confirm();
    await waitFor(() => expect(mocks.form.setFieldsValue).toHaveBeenCalledOnce());
    expect(onImported).not.toHaveBeenCalled();
    const target = { identifier: "orders_copy", name: "Orders copy" };
    mocks.form.validateFields.mockResolvedValue(target);
    mocks.importManagedNetwork.mockResolvedValue(0);
    confirm();
    await waitFor(() => expect(onImported).toHaveBeenCalledOnce());
    expect(mocks.importManagedNetwork).toHaveBeenLastCalledWith(
      { id: "orders", name: "Orders" },
      null,
      expect.any(String),
      target,
    );
    expect(mocks.importManagedNetwork.mock.calls[0]?.[2]).not.toBe(
      mocks.importManagedNetwork.mock.calls[1]?.[2],
    );
  });

  it("keeps the same request when retrying an archive", async () => {
    mocks.filename = "orders.tar.gz";
    mocks.importManagedNetwork.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(0);
    const onImported = vi.fn();
    render(<KnowledgeNetworkImportButton onImported={onImported} />);
    fireEvent.click(screen.getByText("upload-file"));
    confirm();
    await screen.findByRole("button", { name: "upload-file" });
    await waitFor(() => expect(mocks.importManagedNetwork).toHaveBeenCalledTimes(1));
    confirm();
    await waitFor(() => expect(onImported).toHaveBeenCalledOnce());
    expect(mocks.importManagedNetwork.mock.calls[0]).toEqual(
      mocks.importManagedNetwork.mock.calls[1],
    );
    expect(mocks.importManagedNetwork.mock.calls[0]?.[1]).toMatchObject({ name: "orders.tar.gz" });
  });
});
