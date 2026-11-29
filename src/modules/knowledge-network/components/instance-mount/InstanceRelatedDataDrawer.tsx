/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DownloadOutlined, FileTextOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  sanitizeDownloadFilename,
  triggerBrowserDownload,
} from "@/framework/download/file-download";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { instanceMountService } from "@/modules/data-ingestion/services/instance-mount.service";
import type { DataIngestionInstanceMount } from "@/modules/data-ingestion/types/data-ingestion";
import type { ObjectTypeDataProperty } from "@/modules/knowledge-network/types/object-type";

const { Paragraph, Text } = Typography;

interface InstanceRelatedDataDrawerProps {
  instanceDisplay: string;
  instanceIdentity?: Record<string, string | number | boolean>;
  instanceRow?: Record<string, string | number>;
  networkId: string;
  objectTypeId: string;
  objectTypeName: string;
  onClose: () => void;
  open: boolean;
  properties?: ObjectTypeDataProperty[];
}

function formatTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function AssetPanel({
  mount,
  t,
}: {
  mount: DataIngestionInstanceMount;
  t: (key: string) => string;
}) {
  const [assetUrl, setAssetUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const isImage = mount.media_type.startsWith("image/");
  const isVideo = mount.media_type.startsWith("video/");
  const isPdf = mount.media_type === "application/pdf" || /\.pdf$/i.test(mount.source_title || "");

  useEffect(() => {
    if (!mount.asset_path || (!isImage && !isPdf && !isVideo)) {
      setAssetUrl("");
      return;
    }
    let active = true;
    let url = "";
    setLoading(true);
    setError("");
    const request = isImage
      ? instanceMountService.getAssetPreview(mount.id)
      : instanceMountService.getAsset(mount.id);
    void request
      .then((blob) => {
        url = URL.createObjectURL(blob);
        if (active) {
          setAssetUrl(url);
        } else {
          URL.revokeObjectURL(url);
        }
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [isImage, isPdf, isVideo, mount.asset_path, mount.id]);

  if (!mount.asset_path) {
    return null;
  }
  if (loading) {
    return <Spin size="small" />;
  }
  if (error) {
    return <Alert message={error} showIcon type="warning" />;
  }
  if (isImage && assetUrl) {
    return (
      <img
        alt={mount.source_title || t("knowledgeNetwork.instanceRelatedDataAsset")}
        src={assetUrl}
        style={{ borderRadius: 8, display: "block", maxHeight: 360, maxWidth: "100%" }}
      />
    );
  }
  if (isPdf && assetUrl) {
    return (
      <iframe
        src={assetUrl}
        style={{ border: 0, borderRadius: 8, height: 420, width: "100%" }}
        title={mount.source_title || t("knowledgeNetwork.instanceRelatedDataAsset")}
      />
    );
  }
  if (isVideo && assetUrl) {
    return (
      <video
        controls
        src={assetUrl}
        style={{ borderRadius: 8, display: "block", maxHeight: 420, maxWidth: "100%" }}
      />
    );
  }
  return null;
}

export function InstanceRelatedDataDrawer({
  instanceDisplay,
  instanceIdentity,
  instanceRow,
  networkId,
  objectTypeId,
  objectTypeName,
  onClose,
  open,
  properties,
}: InstanceRelatedDataDrawerProps) {
  const { t } = useTranslation();
  const [mounts, setMounts] = useState<DataIngestionInstanceMount[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadMounts = useCallback(async () => {
    if (!open || !networkId || !objectTypeId) {
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [objectTypeMounts, instanceMounts] = await Promise.all([
        instanceMountService.listByObjectType({
          targetKnId: networkId,
          targetObjectTypeId: objectTypeId,
        }),
        instanceIdentity
          ? instanceMountService.listByInstance({
              targetKnId: networkId,
              targetObjectTypeId: objectTypeId,
              targetInstanceKey: instanceIdentity,
            })
          : Promise.resolve([]),
      ]);
      setMounts([...instanceMounts, ...objectTypeMounts]);
    } catch (loadError) {
      setError(extractRequestErrorMessage(loadError));
      setMounts([]);
    } finally {
      setLoading(false);
    }
  }, [instanceIdentity, networkId, objectTypeId, open]);

  useEffect(() => {
    void loadMounts();
  }, [loadMounts]);

  async function downloadAsset(mount: DataIngestionInstanceMount) {
    try {
      const blob = await instanceMountService.getAsset(mount.id);
      triggerBrowserDownload(
        blob,
        sanitizeDownloadFilename(mount.source_title || "asset", "asset"),
      );
    } catch (downloadError) {
      setError(extractRequestErrorMessage(downloadError));
    }
  }

  return (
    <Drawer
      destroyOnClose
      onClose={onClose}
      open={open}
      title={`${t(
        instanceIdentity
          ? "knowledgeNetwork.instanceRelatedDataTitle"
          : "knowledgeNetwork.objectTypeRelatedDataTitle",
      )} · ${instanceDisplay}`}
      width="min(980px, 94vw)"
    >
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        {instanceIdentity ? (
          <Descriptions bordered column={2} size="small" title={objectTypeName}>
            <Descriptions.Item label={t("knowledgeNetwork.instanceIdentity")} span={2}>
              <Space wrap>
                {Object.entries(instanceIdentity).map(([key, value]) => (
                  <Tag key={key}>
                    {key}: {String(value)}
                  </Tag>
                ))}
              </Space>
            </Descriptions.Item>
            {(properties ?? []).slice(0, 10).map((property) => (
              <Descriptions.Item key={property.name} label={property.displayName || property.name}>
                {String(instanceRow?.[property.name] ?? "-")}
              </Descriptions.Item>
            ))}
          </Descriptions>
        ) : (
          <Descriptions bordered column={1} size="small" title={objectTypeName}>
            <Descriptions.Item label={t("knowledgeNetwork.objectType")}>
              {objectTypeName}
            </Descriptions.Item>
          </Descriptions>
        )}

        <Card
          extra={
            <Button loading={loading} onClick={() => void loadMounts()} size="small">
              {t("common.refresh")}
            </Button>
          }
          title={t(
            instanceIdentity
              ? "knowledgeNetwork.instanceRelatedDataTitle"
              : "knowledgeNetwork.objectTypeRelatedDataTitle",
          )}
        >
          {error ? <Alert message={error} showIcon type="error" /> : null}
          {loading ? (
            <div style={{ padding: 32, textAlign: "center" }}>
              <Spin />
            </div>
          ) : mounts.length ? (
            <Space direction="vertical" size={14} style={{ width: "100%" }}>
              {mounts.map((mount) => (
                <Card
                  extra={
                    mount.asset_path ? (
                      <Button
                        icon={<DownloadOutlined />}
                        onClick={() => void downloadAsset(mount)}
                        size="small"
                      >
                        {t("knowledgeNetwork.instanceRelatedDataDownload")}
                      </Button>
                    ) : null
                  }
                  key={mount.id}
                  size="small"
                  title={
                    <Space>
                      <FileTextOutlined />
                      <span>
                        {mount.source_title || mount.source_object || mount.stable_record_id}
                      </span>
                      <Tag>{mount.source_kind}</Tag>
                      <Tag color={mount.target_scope === "object_type" ? "blue" : "green"}>
                        {t(
                          mount.target_scope === "object_type"
                            ? "knowledgeNetwork.objectTypeRelatedDataScope"
                            : "knowledgeNetwork.instanceRelatedDataScope",
                        )}
                      </Tag>
                    </Space>
                  }
                >
                  <Space direction="vertical" size={12} style={{ width: "100%" }}>
                    <Descriptions column={2} size="small">
                      <Descriptions.Item label={t("knowledgeNetwork.instanceRelatedDataDataset")}>
                        {mount.dataset_name || mount.dataset_id}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("knowledgeNetwork.instanceRelatedDataSpace")}>
                        {mount.source_space_name || mount.source_space_id}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("knowledgeNetwork.instanceRelatedDataMountedAt")}>
                        {formatTime(mount.created_at)}
                      </Descriptions.Item>
                      <Descriptions.Item label={t("knowledgeNetwork.instanceRelatedDataOrigin")}>
                        {mount.origin}
                      </Descriptions.Item>
                    </Descriptions>
                    <AssetPanel mount={mount} t={t} />
                    {mount.content_preview ? (
                      <Paragraph
                        ellipsis={{ rows: 5, expandable: true, symbol: t("common.more") }}
                        style={{ margin: 0, whiteSpace: "pre-wrap" }}
                      >
                        {mount.content_preview}
                      </Paragraph>
                    ) : null}
                    <Text code copyable>
                      {mount.stable_record_id}
                    </Text>
                  </Space>
                </Card>
              ))}
            </Space>
          ) : (
            <Empty
              description={t("knowledgeNetwork.instanceRelatedDataEmpty")}
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          )}
        </Card>
      </Space>
    </Drawer>
  );
}
