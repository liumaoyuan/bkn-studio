/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { InstanceMount } from "@/modules/knowledge-network/types/instance-mount";

const mocks = vi.hoisted(() => ({
  getObjectTypeDetail: vi.fn(),
  getAssetPreview: vi.fn(),
  listInstanceEvidenceImages: vi.fn(),
  message: {
    success: vi.fn(),
  },
  removeMount: vi.fn(),
  uploadInstanceEvidenceImages: vi.fn(),
}));

vi.mock("@/framework/context/use-app-services", () => ({
  useAppServices: () => ({ message: mocks.message }),
}));

vi.mock("@/modules/knowledge-network/services/object-type.service", () => ({
  getKnowledgeNetworkObjectTypeDetail: mocks.getObjectTypeDetail,
}));

vi.mock("@/modules/knowledge-network/services/instance-evidence.service", () => ({
  listInstanceEvidenceImages: mocks.listInstanceEvidenceImages,
  uploadInstanceEvidenceImages: mocks.uploadInstanceEvidenceImages,
}));

vi.mock("@/modules/knowledge-network/services/instance-mount.service", () => ({
  instanceMountService: {
    getAssetPreview: mocks.getAssetPreview,
    remove: mocks.removeMount,
  },
}));

vi.mock("./InstanceDataMountModal", () => ({
  InstanceDataMountModal: (props: {
    mediaOnly?: boolean;
    onMounted: (complete: boolean) => void;
    open: boolean;
    syncMediaEvidence?: boolean;
  }) =>
    props.open ? (
      <div data-testid="media-picker">
        <span data-testid="media-picker-props">
          {JSON.stringify({
            mediaOnly: props.mediaOnly,
            syncMediaEvidence: props.syncMediaEvidence,
          })}
        </span>
        <button onClick={() => props.onMounted(true)} type="button">
          确认选择
        </button>
      </div>
    ) : null,
}));

import { InstanceEvidenceGallery } from "./InstanceEvidenceGallery";

function imageMount(overrides: Partial<InstanceMount> = {}): InstanceMount {
  return {
    asset_path: "raw/product.png",
    confidence: 1,
    content_preview: "",
    created_at: "2026-12-21T10:00:00+08:00",
    created_by: "admin",
    dataset_id: "dataset-1",
    dataset_name: "商品图片",
    file_size: 100,
    id: "mount-1",
    media_sync_error: "",
    media_sync_status: "disabled",
    media_synced_at: null,
    media_type: "image/png",
    media_instance_id: "",
    media_object_type_id: "",
    media_relation_type_id: "",
    mount_kind: "evidence",
    origin: "manual",
    reason: "",
    record_id: "record-1",
    run_id: "run-1",
    source_kind: "image",
    source_object: "product.png",
    source_space_id: "default",
    source_space_name: "默认空间",
    source_title: "product.png",
    stable_record_id: "stable-1",
    status: "active",
    target_instance_display: "星云手机 X1",
    target_instance_key: { product_id: "P001" },
    target_instance_uk: "P001",
    target_kn_id: "kn_demo",
    target_kn_name: "演示网络",
    target_object_type_id: "product",
    target_object_type_name: "商品",
    target_scope: "instance",
    updated_at: "2026-12-21T10:00:00+08:00",
    verified_by: "",
    ...overrides,
  };
}

describe("InstanceEvidenceGallery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    });
    Object.defineProperty(window, "ResizeObserver", {
      configurable: true,
      value: class {
        disconnect() {}
        observe() {}
        unobserve() {}
      },
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:evidence-image"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    mocks.getObjectTypeDetail.mockResolvedValue({ primaryKeys: ["product_id"] });
    mocks.getAssetPreview.mockResolvedValue(new Blob(["image"], { type: "image/png" }));
  });

  it("uploads local images to ingestion and refreshes the instance evidence", async () => {
    const mount = imageMount();
    mocks.listInstanceEvidenceImages.mockResolvedValueOnce([]).mockResolvedValueOnce([mount]);
    mocks.uploadInstanceEvidenceImages.mockResolvedValue([mount]);

    const { container } = render(
      <InstanceEvidenceGallery
        instanceDisplay="星云手机 X1"
        instanceId="product-row-1"
        instanceRow={{ product_id: "P001", name: "星云手机 X1" }}
        networkId="kn_demo"
        objectTypeId="product"
        objectTypeName="商品"
      />,
    );

    await screen.findByText("暂无图片证据");
    const file = new File(["image"], "product.png", { type: "image/png" });
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [file] },
    });

    await waitFor(() =>
      expect(mocks.uploadInstanceEvidenceImages).toHaveBeenCalledWith(
        [file],
        expect.objectContaining({
          instanceDisplay: "星云手机 X1",
          instanceIdentity: { product_id: "P001" },
          networkId: "kn_demo",
        }),
      ),
    );
    await screen.findByText("product.png");
    expect(mocks.listInstanceEvidenceImages).toHaveBeenCalledTimes(2);
  }, 30_000);

  it("removes only the instance association", async () => {
    mocks.listInstanceEvidenceImages
      .mockResolvedValueOnce([imageMount()])
      .mockResolvedValueOnce([]);
    mocks.removeMount.mockResolvedValue({ deleted: true });

    render(
      <InstanceEvidenceGallery
        instanceDisplay="星云手机 X1"
        instanceId="product-row-1"
        instanceRow={{ product_id: "P001", name: "星云手机 X1" }}
        networkId="kn_demo"
        objectTypeId="product"
        objectTypeName="商品"
      />,
    );

    await screen.findByText("product.png");
    fireEvent.click(screen.getByRole("button", { name: /解除图片关联/ }));
    await waitFor(() => expect(mocks.removeMount).toHaveBeenCalledWith("mount-1"));
    await waitFor(() => expect(mocks.listInstanceEvidenceImages).toHaveBeenCalledTimes(2));
  }, 30_000);

  it("opens the ingestion image picker without creating media ontology objects", async () => {
    mocks.listInstanceEvidenceImages.mockResolvedValue([]);

    render(
      <InstanceEvidenceGallery
        instanceDisplay="星云手机 X1"
        instanceId="product-row-1"
        instanceRow={{ product_id: "P001", name: "星云手机 X1" }}
        networkId="kn_demo"
        objectTypeId="product"
        objectTypeName="商品"
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /从数据入库选择/ }));
    expect(await screen.findByTestId("media-picker-props")).toHaveTextContent(
      '{"mediaOnly":true,"syncMediaEvidence":false}',
    );
  }, 30_000);
});
