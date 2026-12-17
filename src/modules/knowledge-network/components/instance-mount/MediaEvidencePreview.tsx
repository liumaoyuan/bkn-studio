/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { EyeOutlined, FileTextOutlined } from "@ant-design/icons";
import { Button, Modal, Space, Spin, Typography } from "antd";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { instanceMountService } from "@/modules/knowledge-network/services/instance-mount.service";

const { Text } = Typography;

interface MediaEvidencePreviewProps {
  fileName: string;
  mediaType: string;
  mountId: string;
}

export function MediaEvidencePreview({ fileName, mediaType, mountId }: MediaEvidencePreviewProps) {
  const { t } = useTranslation();
  const [assetUrl, setAssetUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const isImage =
    mediaType.startsWith("image/") || /\.(?:avif|bmp|gif|jpe?g|png|webp)$/i.test(fileName);
  const isVideo = mediaType.startsWith("video/") || /\.(?:m4v|mkv|mov|mp4|webm)$/i.test(fileName);
  const isPdf = mediaType === "application/pdf" || /\.pdf$/i.test(fileName);

  useEffect(() => {
    if (!mountId || (!isImage && !isVideo && !isPdf)) {
      setAssetUrl("");
      setError("");
      return;
    }
    let active = true;
    let objectUrl = "";
    setLoading(true);
    setError("");
    const request = isImage
      ? instanceMountService.getAssetPreview(mountId)
      : instanceMountService.getAsset(mountId);
    void request
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) {
          setAssetUrl(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      })
      .catch(() => {
        if (active) setError(t("knowledgeNetwork.mediaEvidencePreviewFailed"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isImage, isPdf, isVideo, mountId, t]);

  if (!mountId) {
    return <Text type="secondary">-</Text>;
  }
  if (loading) {
    return <Spin size="small" />;
  }
  if (error) {
    return <Text type="danger">{error}</Text>;
  }
  if (isImage && assetUrl) {
    return (
      <>
        <Button
          onClick={() => setPreviewOpen(true)}
          style={{ height: 64, overflow: "hidden", padding: 2, width: 96 }}
          type="text"
        >
          <img
            alt={fileName}
            src={assetUrl}
            style={{ height: "100%", objectFit: "cover", width: "100%" }}
          />
        </Button>
        <Modal
          footer={null}
          onCancel={() => setPreviewOpen(false)}
          open={previewOpen}
          title={fileName}
          width="min(960px, 92vw)"
        >
          <img alt={fileName} src={assetUrl} style={{ display: "block", width: "100%" }} />
        </Modal>
      </>
    );
  }
  if (isVideo && assetUrl) {
    return (
      <video
        controls
        preload="metadata"
        src={assetUrl}
        style={{ borderRadius: 6, maxHeight: 180, width: 260 }}
      />
    );
  }
  if (isPdf && assetUrl) {
    return (
      <>
        <Button
          icon={<EyeOutlined />}
          onClick={() => setPreviewOpen(true)}
          size="small"
          type="link"
        >
          {t("knowledgeNetwork.mediaEvidenceViewPdf")}
        </Button>
        <Modal
          footer={null}
          onCancel={() => setPreviewOpen(false)}
          open={previewOpen}
          title={fileName}
          width="min(1080px, 94vw)"
        >
          <iframe
            src={assetUrl}
            style={{ border: 0, height: "72vh", width: "100%" }}
            title={fileName}
          />
        </Modal>
      </>
    );
  }
  return (
    <Space size={4}>
      <FileTextOutlined />
      <Text ellipsis style={{ maxWidth: 160 }}>
        {fileName || t("knowledgeNetwork.mediaEvidenceFile")}
      </Text>
      {assetUrl ? <EyeOutlined /> : null}
    </Space>
  );
}
