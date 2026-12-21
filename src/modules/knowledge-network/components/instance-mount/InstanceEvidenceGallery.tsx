/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  DatabaseOutlined,
  DeleteOutlined,
  PictureOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { Alert, Empty, Image, Space, Spin, Typography } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { InstanceDataMountModal } from "@/modules/knowledge-network/components/instance-mount/InstanceDataMountModal";
import { buildInstanceIdentityFromSampleRow } from "@/modules/knowledge-network/lib/object-type-instance-identity";
import {
  listInstanceEvidenceImages,
  uploadInstanceEvidenceImages,
} from "@/modules/knowledge-network/services/instance-evidence.service";
import { instanceMountService } from "@/modules/knowledge-network/services/instance-mount.service";
import { getKnowledgeNetworkObjectTypeDetail } from "@/modules/knowledge-network/services/object-type.service";
import type { InstanceMount } from "@/modules/knowledge-network/types/instance-mount";

import styles from "./InstanceEvidenceGallery.module.css";

const { Text } = Typography;
const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|jpe?g|png|webp)$/i;

interface InstanceEvidenceGalleryProps {
  instanceDisplay: string;
  instanceId: string;
  instanceRow: Record<string, string | number>;
  networkId: string;
  objectTypeId: string;
  objectTypeName: string;
  refreshKey?: number;
}

function isImageFile(file: File) {
  return file.type.startsWith("image/") || IMAGE_EXTENSION.test(file.name);
}

function mountTitle(mount: InstanceMount) {
  return mount.source_title || mount.source_object || mount.stable_record_id || mount.id;
}

function EvidenceImageCard({
  mount,
  onRemove,
  removing,
}: {
  mount: InstanceMount;
  onRemove: (mount: InstanceMount) => void;
  removing: boolean;
}) {
  const { t } = useTranslation();
  const [assetUrl, setAssetUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const title = mountTitle(mount);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setFailed(false);
    void instanceMountService
      .getAssetPreview(mount.id)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) {
          setAssetUrl(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      })
      .catch(() => {
        if (active) {
          setAssetUrl("");
          setFailed(true);
        }
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [mount.id, mount.updated_at]);

  return (
    <div className={styles.imageCard}>
      <div className={styles.imageFrame}>
        {assetUrl ? (
          <Image
            alt={title}
            className={styles.image}
            preview={{ mask: t("knowledgeNetwork.instanceMount.imageEvidence.preview") }}
            src={assetUrl}
            wrapperClassName={styles.imageWrapper}
          />
        ) : failed ? (
          <span className={styles.imageFallback}>
            <PictureOutlined />
          </span>
        ) : (
          <Spin size="small" />
        )}
      </div>
      <div className={styles.imageMeta}>
        <Text ellipsis={{ tooltip: title }} strong>
          {title}
        </Text>
        <AppButton
          aria-label={`${t("knowledgeNetwork.instanceMount.imageEvidence.unlink")} ${title}`}
          className={styles.removeButton}
          danger
          icon={<DeleteOutlined />}
          loading={removing}
          onClick={() => onRemove(mount)}
          size="small"
          type="text"
        />
      </div>
    </div>
  );
}

export function InstanceEvidenceGallery({
  instanceDisplay,
  instanceId,
  instanceRow,
  networkId,
  objectTypeId,
  objectTypeName,
  refreshKey = 0,
}: InstanceEvidenceGalleryProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loadSequenceRef = useRef(0);
  const [identity, setIdentity] = useState<Record<string, string | number | boolean> | null>(null);
  const [resolvingIdentity, setResolvingIdentity] = useState(true);
  const [mounts, setMounts] = useState<InstanceMount[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState("");
  const rowSignature = useMemo(() => JSON.stringify(instanceRow), [instanceRow]);

  useEffect(() => {
    let active = true;
    setResolvingIdentity(true);
    setIdentity(null);
    setMounts([]);
    setError("");
    void getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId)
      .then((detail) => {
        if (!active) return;
        const row = JSON.parse(rowSignature) as Record<string, string | number>;
        const primaryKeys = detail?.primaryKeys ?? [];
        const businessIdentity = buildInstanceIdentityFromSampleRow(row, primaryKeys);
        const systemId = row._instance_id || row.id || instanceId;
        const nextIdentity =
          businessIdentity ?? (primaryKeys.length === 0 && systemId ? { id: systemId } : null);
        if (!nextIdentity) {
          setError(t("knowledgeNetwork.instanceMount.imageEvidence.missingIdentity"));
          return;
        }
        setIdentity(nextIdentity);
      })
      .catch((loadError) => {
        if (active) setError(extractRequestErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setResolvingIdentity(false);
      });
    return () => {
      active = false;
    };
  }, [instanceId, networkId, objectTypeId, rowSignature, t]);

  const refreshMounts = useCallback(async () => {
    if (!identity) {
      setMounts([]);
      return;
    }
    const sequence = loadSequenceRef.current + 1;
    loadSequenceRef.current = sequence;
    setLoading(true);
    setError("");
    try {
      const items = await listInstanceEvidenceImages({
        instanceDisplay,
        instanceIdentity: identity,
        networkId,
        objectTypeId,
        objectTypeName,
      });
      if (loadSequenceRef.current === sequence) {
        setMounts(items);
      }
    } catch (loadError) {
      if (loadSequenceRef.current === sequence) {
        setError(extractRequestErrorMessage(loadError));
      }
    } finally {
      if (loadSequenceRef.current === sequence) {
        setLoading(false);
      }
    }
  }, [identity, instanceDisplay, networkId, objectTypeId, objectTypeName]);

  useEffect(() => {
    void refreshMounts();
  }, [refreshKey, refreshMounts]);

  async function handleFilesSelected(files: File[]) {
    if (!identity) {
      setError(t("knowledgeNetwork.instanceMount.imageEvidence.missingIdentity"));
      return;
    }
    const images = files.filter(isImageFile);
    if (images.length === 0) {
      setError(t("knowledgeNetwork.instanceMount.imageEvidence.imagesOnly"));
      return;
    }
    setUploading(true);
    setError("");
    try {
      await uploadInstanceEvidenceImages(images, {
        instanceDisplay,
        instanceIdentity: identity,
        networkId,
        objectTypeId,
        objectTypeName,
      });
      message.success(
        t("knowledgeNetwork.instanceMount.imageEvidence.uploadSuccess", {
          count: images.length,
        }),
      );
      await refreshMounts();
    } catch (uploadError) {
      setError(extractRequestErrorMessage(uploadError));
    } finally {
      setUploading(false);
    }
  }

  async function removeMount(mount: InstanceMount) {
    setRemovingId(mount.id);
    setError("");
    try {
      await instanceMountService.remove(mount.id);
      message.success(t("knowledgeNetwork.instanceMount.imageEvidence.unlinkSuccess"));
      await refreshMounts();
    } catch (removeError) {
      setError(extractRequestErrorMessage(removeError));
    } finally {
      setRemovingId("");
    }
  }

  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <div className={styles.title}>
          <PictureOutlined />
          <span>{t("knowledgeNetwork.instanceMount.imageEvidence.title")}</span>
        </div>
        <Space size={6} wrap>
          <input
            accept="image/*"
            hidden
            multiple
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void handleFilesSelected(files);
            }}
            ref={fileInputRef}
            type="file"
          />
          <AppButton
            disabled={!identity || uploading}
            icon={<UploadOutlined />}
            loading={uploading}
            onClick={() => fileInputRef.current?.click()}
            size="small"
          >
            {t("knowledgeNetwork.instanceMount.imageEvidence.upload")}
          </AppButton>
          <AppButton
            disabled={!identity || uploading}
            icon={<DatabaseOutlined />}
            onClick={() => setPickerOpen(true)}
            size="small"
          >
            {t("knowledgeNetwork.instanceMount.imageEvidence.pickFromIngestion")}
          </AppButton>
        </Space>
      </div>

      {error ? <Alert className={styles.alert} message={error} showIcon type="error" /> : null}

      {resolvingIdentity || loading ? (
        <div className={styles.loading}>
          <Spin size="small" />
        </div>
      ) : mounts.length === 0 ? (
        <Empty
          className={styles.empty}
          description={t("knowledgeNetwork.instanceMount.imageEvidence.empty")}
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      ) : (
        <Image.PreviewGroup>
          <div className={styles.grid}>
            {mounts.map((mount) => (
              <EvidenceImageCard
                key={mount.id}
                mount={mount}
                onRemove={(item) => void removeMount(item)}
                removing={removingId === mount.id}
              />
            ))}
          </div>
        </Image.PreviewGroup>
      )}

      <InstanceDataMountModal
        instanceDisplay={instanceDisplay}
        instanceIdentity={identity ?? undefined}
        mediaOnly
        networkId={networkId}
        objectTypeId={objectTypeId}
        objectTypeName={objectTypeName}
        onCancel={() => setPickerOpen(false)}
        onMounted={(complete) => {
          if (complete) setPickerOpen(false);
          void refreshMounts();
        }}
        open={pickerOpen}
        syncMediaEvidence={false}
      />
    </section>
  );
}
