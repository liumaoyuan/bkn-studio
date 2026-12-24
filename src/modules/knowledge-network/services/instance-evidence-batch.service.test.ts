/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { describe, expect, it } from "vitest";

import type { DataIngestionDatasetRecord } from "@/modules/data-ingestion/types/data-ingestion";
import {
  assignBatchEvidenceTarget,
  buildBatchEvidenceMountPayloads,
  imageFileMatchKey,
  isBatchImageRecord,
  isImageCapableDataset,
  matchBatchImageEvidence,
  parseBatchImageMappingCsv,
  type BatchEvidenceInstance,
} from "./instance-evidence-batch.service";

function record(filename: string, mediaType = "image/png"): DataIngestionDatasetRecord {
  return {
    asset_path: `raw/${filename}`,
    created_at: "2026-12-21T10:00:00+08:00",
    data_type: mediaType.startsWith("image/") ? "image" : "media",
    dataset_id: "dataset-1",
    id: `record-${filename}`,
    payload: {
      filename,
      media_type: mediaType,
      size: 100,
    },
    run_id: `run-${filename}`,
    source_id: null,
    source_object: filename,
    stable_record_id: `stable-${filename}`,
  };
}

function instance(productId: string, display = `商品 ${productId}`): BatchEvidenceInstance {
  return {
    display,
    identity: { product_id: productId },
    objectTypeId: "product",
    objectTypeName: "商品",
    row: { product_id: productId, product_name: display },
  };
}

describe("instance evidence batch matching", () => {
  it("normalizes image filenames without extension for matching", () => {
    expect(imageFileMatchKey("C:\\images\\ＮＰ００１.PNG")).toBe("np001");
    expect(imageFileMatchKey("/tmp/products/星云手机 X1.jpeg")).toBe("星云手机 x1");
  });

  it("parses mapping CSV aliases, BOM, and quoted values", () => {
    const mappings = parseBatchImageMappingCsv(
      "\uFEFF图片文件名,对象类型,实例主键\r\n" +
        '"星云手机,主图.png",商品,NP001\r\n' +
        "order.jpg,订单,NORD001\r\n",
    );

    expect(mappings).toEqual([
      {
        imageFile: "星云手机,主图.png",
        instanceKey: "NP001",
        objectType: "商品",
      },
      {
        imageFile: "order.jpg",
        instanceKey: "NORD001",
        objectType: "订单",
      },
    ]);
  });

  it("matches filenames to instances and leaves unmatched images for manual correction", () => {
    const existingMount = {
      id: "mount-existing",
      record_id: "record-used.png",
      sources: [],
      stable_record_id: "stable-NP003.png",
      target_instance_key: { product_id: "NP003" },
      target_object_type_id: "product",
    };
    const result = matchBatchImageEvidence({
      existingMounts: [existingMount as never],
      images: [
        { filename: "NP001.png", record: record("NP001.png") },
        { filename: "NP003.png", record: record("NP003.png") },
        { filename: "unknown.png", record: record("unknown.png") },
      ],
      instances: [instance("NP001"), instance("NP003")],
      mappingRows: null,
      matchProperty: "product_id",
      targetObjectTypeId: "product",
      targetObjectTypeName: "商品",
    });

    expect(result[0]).toMatchObject({
      sourceKey: "np001",
      status: "ready",
      target: { identity: { product_id: "NP001" } },
    });
    expect(result[1]).toMatchObject({
      status: "already_mounted",
      target: { identity: { product_id: "NP003" } },
    });
    expect(result[2]).toMatchObject({
      candidates: [],
      status: "unmatched",
      sourceKey: "unknown",
    });
  });

  it("uses mapping rows and rejects an object type that differs from the selected target", () => {
    const result = matchBatchImageEvidence({
      existingMounts: [],
      images: [
        { filename: "hero-a.png", record: record("hero-a.png") },
        { filename: "order-a.png", record: record("order-a.png") },
      ],
      instances: [instance("NP001"), instance("NP002")],
      mappingRows: [
        { imageFile: "hero-a.png", instanceKey: "NP002", objectType: "商品" },
        { imageFile: "order-a.png", instanceKey: "NORD001", objectType: "订单" },
      ],
      matchProperty: "product_id",
      targetObjectTypeId: "product",
      targetObjectTypeName: "商品",
    });

    expect(result[0]).toMatchObject({
      sourceKey: "np002",
      status: "ready",
      target: { identity: { product_id: "NP002" } },
    });
    expect(result[1]).toMatchObject({
      candidates: [],
      status: "unmatched",
    });
    expect(result[1].reason).toContain("对象类型");
  });

  it("builds instance mounts with ontology media sync disabled", () => {
    const matches = matchBatchImageEvidence({
      existingMounts: [],
      images: [{ filename: "NP001.png", record: record("NP001.png") }],
      instances: [instance("NP001")],
      mappingRows: null,
      matchProperty: "product_id",
      targetObjectTypeId: "product",
      targetObjectTypeName: "商品",
    });
    const payloads = buildBatchEvidenceMountPayloads({
      dataset: { id: "dataset-1", name: "商品图片" },
      matches,
      networkId: "kn_demo",
      space: { id: "default", name: "默认数据空间" },
    });

    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      dataset_id: "dataset-1",
      mount_kind: "evidence",
      origin: "manual",
      record_id: "record-NP001.png",
      sync_media_evidence: false,
      target_instance_key: { product_id: "NP001" },
      target_object_type_id: "product",
      target_scope: "instance",
    });
  });

  it("turns an unmatched image into a ready match after manual target selection", () => {
    const matches = matchBatchImageEvidence({
      existingMounts: [],
      images: [{ filename: "unknown.png", record: record("unknown.png") }],
      instances: [instance("NP001"), instance("NP002")],
      mappingRows: null,
      matchProperty: "product_id",
      targetObjectTypeId: "product",
      targetObjectTypeName: "商品",
    });
    const assigned = assignBatchEvidenceTarget(matches[0], instance("NP002"), []);

    expect(assigned).toMatchObject({
      reason: "已人工指定实例",
      status: "ready",
      target: { identity: { product_id: "NP002" } },
    });
  });

  it("recognizes image records and excludes videos", () => {
    expect(isBatchImageRecord(record("hero.png"))).toBe(true);
    expect(isBatchImageRecord(record("demo.mp4", "video/mp4"))).toBe(false);
  });

  it("recognizes dataset types that are allowed to contain images", () => {
    expect(isImageCapableDataset({ data_type: "media" })).toBe(true);
    expect(isImageCapableDataset({ data_type: "ocr" })).toBe(true);
    expect(isImageCapableDataset({ data_type: "mixed" })).toBe(true);
    expect(isImageCapableDataset({ data_type: "tabular" })).toBe(false);
    expect(isImageCapableDataset({ data_type: "document" })).toBe(false);
  });
});
