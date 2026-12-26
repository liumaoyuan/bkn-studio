/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  DeleteOutlined,
  DownloadOutlined,
  FileTextOutlined,
  LinkOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Image,
  Pagination,
  Popconfirm,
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
import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { InstanceDataMountModal } from "@/modules/knowledge-network/components/instance-mount/InstanceDataMountModal";
import { instanceMountService } from "@/modules/knowledge-network/services/instance-mount.service";
import type { InstanceMount } from "@/modules/knowledge-network/types/instance-mount";
import type { ObjectTypeDataProperty } from "@/modules/knowledge-network/types/object-type";

const { Paragraph, Text } = Typography;
const MOUNT_PAGE_SIZE = 10;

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

function AssetPanel({ mount, t }: { mount: InstanceMount; t: (key: string) => string }) {
  const [assetUrl, setAssetUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const sourceName = mount.source_title || mount.source_object || "";
  const isImage =
    mount.media_type.startsWith("image/") || /\.(?:avif|bmp|gif|jpe?g|png|webp)$/i.test(sourceName);
  const isVideo =
    mount.media_type.startsWith("video/") || /\.(?:m4v|mkv|mov|mp4|webm)$/i.test(sourceName);
  const isPdf = mount.media_type === "application/pdf" || /\.pdf$/i.test(sourceName);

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
  }, [isImage, isPdf, isVideo, mount.asset_path, mount.id, mount.updated_at]);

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
      <Image
        alt={mount.source_title || t("knowledgeNetwork.instanceRelatedDataAsset")}
        height={190}
        preview
        src={assetUrl}
        style={{ borderRadius: 10, objectFit: "cover", width: "100%" }}
      />
    );
  }
  if (isPdf && assetUrl) {
    return (
      <iframe
        src={assetUrl}
        style={{ border: 0, borderRadius: 10, height: 230, width: "100%" }}
        title={mount.source_title || t("knowledgeNetwork.instanceRelatedDataAsset")}
      />
    );
  }
  if (isVideo && assetUrl) {
    return (
      <video
        controls
        src={assetUrl}
        style={{ borderRadius: 10, display: "block", maxHeight: 230, width: "100%" }}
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
  const { message } = useAppServices();
  const [mounts, setMounts] = useState<InstanceMount[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [syncingMountId, setSyncingMountId] = useState("");
  const [unmountingMountId, setUnmountingMountId] = useState("");
  const [mountModalOpen, setMountModalOpen] = useState(false);
  const [error, setError] = useState("");

  const loadMounts = useCallback(async () => {
    if (!open || !networkId || !objectTypeId) {
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await instanceMountService.listByTargetPage({
        targetKnId: networkId,
        targetObjectTypeId: objectTypeId,
        targetInstanceKey: instanceIdentity,
        includeUnhealthy: true,
        page,
        pageSize: MOUNT_PAGE_SIZE,
      });
      setMounts(result.items);
      setTotal(result.total);
      setPage(result.page);
    } catch (loadError) {
      setError(extractRequestErrorMessage(loadError));
      setMounts([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [instanceIdentity, networkId, objectTypeId, open, page]);

  useEffect(() => {
    setPage(1);
  }, [instanceIdentity, networkId, objectTypeId, open]);

  useEffect(() => {
    if (!open) {
      setMountModalOpen(false);
    }
  }, [open]);

  useEffect(() => {
    void loadMounts();
  }, [loadMounts]);

  async function downloadAsset(mount: InstanceMount) {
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

  async function reconcileMounts() {
    if (mounts.length === 0) {
      return;
    }
    setReconciling(true);
    try {
      const result = await instanceMountService.reconcile(mounts.map((mount) => mount.id));
      message.success(
        t("knowledgeNetwork.instanceRelatedDataReconcileResult", {
          active: result.active,
          stale: result.stale,
          orphaned: result.orphaned,
          missingAsset: result.missing_asset,
          skipped: result.skipped,
        }),
      );
      await loadMounts();
    } catch (reconcileError) {
      setError(extractRequestErrorMessage(reconcileError));
    } finally {
      setReconciling(false);
    }
  }

  async function syncMediaEvidence(mount: InstanceMount) {
    setSyncingMountId(mount.id);
    try {
      const updated = await instanceMountService.syncMediaEvidence(mount.id);
      setMounts((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      if (updated.media_sync_status === "synced") {
        message.success(t("knowledgeNetwork.instanceMount.mediaEvidenceSynced"));
      } else {
        message.warning(
          t("knowledgeNetwork.instanceMount.mediaEvidenceSyncFailed", {
            error: updated.media_sync_error || "-",
          }),
        );
      }
    } catch (syncError) {
      setError(extractRequestErrorMessage(syncError));
    } finally {
      setSyncingMountId("");
    }
  }

  async function removeMount(mount: InstanceMount) {
    setUnmountingMountId(mount.id);
    setError("");
    try {
      await instanceMountService.remove(mount.id);
      message.success(t("knowledgeNetwork.instanceMount.unmounted"));
      if (mounts.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await loadMounts();
      }
    } catch (removeError) {
      setError(extractRequestErrorMessage(removeError));
    } finally {
      setUnmountingMountId("");
    }
  }

  return (
    <>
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
                <Descriptions.Item
                  key={property.name}
                  label={property.displayName || property.name}
                >
                  {String(instanceRow?.[property.name] ?? "-")}
                </Descriptions.Item>
              ))}
            </Descriptions>
          ) : (
            <Descriptions bordered column={1} size="small" title={objectTypeName}>
              <Descriptions.Item label={t("knowledgeNetwork.instanceMount.objectType")}>
                {objectTypeName}
              </Descriptions.Item>
            </Descriptions>
          )}

          <Card
            extra={
              <Space>
                <Button
                  icon={<LinkOutlined />}
                  onClick={() => setMountModalOpen(true)}
                  size="small"
                  type="primary"
                >
                  {t("knowledgeNetwork.instanceMount.dataSelector.mountData")}
                </Button>
                <Button
                  disabled={mounts.length === 0}
                  icon={<SyncOutlined />}
                  loading={reconciling}
                  onClick={() => void reconcileMounts()}
                  size="small"
                >
                  {t("knowledgeNetwork.instanceRelatedDataReconcile")}
                </Button>
                <Button loading={loading} onClick={() => void loadMounts()} size="small">
                  {t("common.refresh")}
                </Button>
              </Space>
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
              <>
                <Text type="secondary">
                  {t("knowledgeNetwork.instanceRelatedDataSummary", {
                    count: total,
                  })}
                </Text>
                <div
                  style={{
                    display: "grid",
                    gap: 14,
                    gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
                    width: "100%",
                  }}
                >
                  {mounts.map((mount) => (
                    <Card
                      extra={
                        <Space>
                          <Popconfirm
                            cancelText={t("knowledgeNetwork.instanceMount.cancel")}
                            okText={t("knowledgeNetwork.instanceMount.unmountAction")}
                            onConfirm={() => void removeMount(mount)}
                            title={t("knowledgeNetwork.instanceMount.unmountAction")}
                          >
                            <Button
                              danger
                              icon={<DeleteOutlined />}
                              loading={unmountingMountId === mount.id}
                              size="small"
                            >
                              {t("knowledgeNetwork.instanceMount.unmountAction")}
                            </Button>
                          </Popconfirm>
                          {mount.media_sync_status === "partial" ||
                          mount.media_sync_status === "failed" ? (
                            <Button
                              icon={<SyncOutlined />}
                              loading={syncingMountId === mount.id}
                              onClick={() => void syncMediaEvidence(mount)}
                              size="small"
                            >
                              {t("knowledgeNetwork.instanceMount.mediaEvidenceSync")}
                            </Button>
                          ) : null}
                          {mount.asset_path ? (
                            <Button
                              icon={<DownloadOutlined />}
                              onClick={() => void downloadAsset(mount)}
                              size="small"
                            >
                              {t("knowledgeNetwork.instanceRelatedDataDownload")}
                            </Button>
                          ) : null}
                        </Space>
                      }
                      key={mount.id}
                      size="small"
                      title={
                        <div
                          style={{
                            alignItems: "center",
                            columnGap: 6,
                            display: "flex",
                            flexWrap: "wrap",
                            minWidth: 0,
                            rowGap: 4,
                            whiteSpace: "normal",
                          }}
                        >
                          <FileTextOutlined />
                          <span
                            title={
                              mount.source_title || mount.source_object || mount.stable_record_id
                            }
                            style={{
                              flex: "1 1 auto",
                              maxWidth: "100%",
                              minWidth: 0,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {mount.source_title || mount.source_object || mount.stable_record_id}
                          </span>
                          <Tag
                            style={{
                              marginInlineEnd: 0,
                              maxWidth: "100%",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                            title={mount.source_kind}
                          >
                            {mount.source_kind}
                          </Tag>
                          <Tag style={{ marginInlineEnd: 0 }}>
                            {t(`knowledgeNetwork.instanceMount.kinds.${mount.mount_kind}`, {
                              defaultValue: mount.mount_kind,
                            })}
                          </Tag>
                          <Tag
                            color={mount.target_scope === "object_type" ? "blue" : "green"}
                            style={{ marginInlineEnd: 0 }}
                          >
                            {t(
                              mount.target_scope === "object_type"
                                ? "knowledgeNetwork.objectTypeRelatedDataScope"
                                : "knowledgeNetwork.instanceRelatedDataScope",
                            )}
                          </Tag>
                          {(mount.source_count ?? 0) > 1 ? (
                            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                              {t("knowledgeNetwork.mediaEvidenceSourceCount", {
                                count: mount.source_count,
                              })}
                            </Tag>
                          ) : null}
                          {mount.status !== "active" ? (
                            <Tag
                              color={mount.status === "orphaned" ? "error" : "warning"}
                              style={{ marginInlineEnd: 0 }}
                            >
                              {t(
                                mount.status === "orphaned"
                                  ? "knowledgeNetwork.instanceRelatedDataStatusOrphaned"
                                  : mount.status === "asset_missing"
                                    ? "knowledgeNetwork.instanceRelatedDataStatusMissingAsset"
                                    : "knowledgeNetwork.instanceRelatedDataStatusStale",
                              )}
                            </Tag>
                          ) : null}
                        </div>
                      }
                    >
                      <Space direction="vertical" size={12} style={{ width: "100%" }}>
                        {mount.status !== "active" ? (
                          <Alert
                            message={t(
                              mount.status === "orphaned"
                                ? "knowledgeNetwork.instanceRelatedDataOrphanedHint"
                                : mount.status === "asset_missing"
                                  ? "knowledgeNetwork.instanceRelatedDataMissingAssetHint"
                                  : "knowledgeNetwork.instanceRelatedDataStaleHint",
                            )}
                            showIcon
                            type={mount.status === "orphaned" ? "error" : "warning"}
                          />
                        ) : null}
                        <Descriptions column={2} size="small">
                          {mount.sources?.some((source) => source.status !== "removed") ? (
                            <Descriptions.Item
                              label={t("knowledgeNetwork.mediaEvidenceSourceCount", {
                                count: mount.sources.filter((source) => source.status !== "removed")
                                  .length,
                              })}
                              span={2}
                            >
                              <Space direction="vertical" size={4}>
                                {mount.sources
                                  .filter((source) => source.status !== "removed")
                                  .map((source) => (
                                    <Tag
                                      color={source.status === "active" ? "blue" : "warning"}
                                      key={`${source.source_space_id}:${source.stable_record_id}`}
                                      title={source.record_id}
                                    >
                                      {source.source_space_name || source.source_space_id}
                                      {" / "}
                                      {source.dataset_name || source.dataset_id}
                                    </Tag>
                                  ))}
                              </Space>
                            </Descriptions.Item>
                          ) : (
                            <>
                              <Descriptions.Item
                                label={t("knowledgeNetwork.instanceRelatedDataDataset")}
                              >
                                {mount.dataset_name || mount.dataset_id}
                              </Descriptions.Item>
                              <Descriptions.Item
                                label={t("knowledgeNetwork.instanceRelatedDataSpace")}
                              >
                                {mount.source_space_name || mount.source_space_id}
                              </Descriptions.Item>
                            </>
                          )}
                          <Descriptions.Item
                            label={t("knowledgeNetwork.instanceRelatedDataMountedAt")}
                          >
                            {formatTime(mount.created_at)}
                          </Descriptions.Item>
                          <Descriptions.Item
                            label={t("knowledgeNetwork.instanceRelatedDataOrigin")}
                          >
                            {mount.origin}
                          </Descriptions.Item>
                          {mount.reason ? (
                            <Descriptions.Item
                              label={t("knowledgeNetwork.instanceMount.mountReason")}
                              span={2}
                            >
                              {mount.reason}
                            </Descriptions.Item>
                          ) : null}
                          <Descriptions.Item
                            label={t("knowledgeNetwork.instanceMount.mediaEvidenceStatus")}
                            span={2}
                          >
                            <Tag
                              color={
                                mount.media_sync_status === "synced"
                                  ? "success"
                                  : mount.media_sync_status === "partial" ||
                                      mount.media_sync_status === "failed" ||
                                      mount.media_sync_status === "delete_failed"
                                    ? "error"
                                    : "default"
                              }
                            >
                              {mount.media_sync_status === "synced"
                                ? t("knowledgeNetwork.instanceMount.mediaEvidenceStatusSynced")
                                : mount.media_sync_status === "partial"
                                  ? t("knowledgeNetwork.instanceMount.mediaEvidenceStatusPartial")
                                  : mount.media_sync_status === "failed"
                                    ? t("knowledgeNetwork.instanceMount.mediaEvidenceStatusFailed")
                                    : mount.media_sync_status === "disabled"
                                      ? t(
                                          "knowledgeNetwork.instanceMount.mediaEvidenceStatusDisabled",
                                        )
                                      : mount.media_sync_status === "delete_failed"
                                        ? t(
                                            "knowledgeNetwork.instanceMount.mediaEvidenceStatusDeleteFailed",
                                          )
                                        : t(
                                            "knowledgeNetwork.instanceMount.mediaEvidenceStatusNotApplicable",
                                          )}
                            </Tag>
                            {(mount.media_sync_status === "partial" ||
                              mount.media_sync_status === "failed" ||
                              mount.media_sync_status === "delete_failed") &&
                            mount.media_sync_error ? (
                              <Text type="danger" style={{ marginLeft: 8 }}>
                                {mount.media_sync_error}
                              </Text>
                            ) : null}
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
                </div>
              </>
            ) : (
              <Empty
                description={t("knowledgeNetwork.instanceRelatedDataEmpty")}
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            )}
            {total > MOUNT_PAGE_SIZE ? (
              <Pagination
                current={page}
                pageSize={MOUNT_PAGE_SIZE}
                showSizeChanger={false}
                total={total}
                onChange={setPage}
              />
            ) : null}
          </Card>
        </Space>
      </Drawer>
      <InstanceDataMountModal
        instanceDisplay={instanceDisplay}
        instanceIdentity={instanceIdentity}
        networkId={networkId}
        objectTypeId={objectTypeId}
        objectTypeName={objectTypeName}
        onCancel={() => setMountModalOpen(false)}
        onMounted={(complete) => {
          if (complete) {
            setMountModalOpen(false);
          }
          if (page === 1) {
            void loadMounts();
          } else {
            setPage(1);
          }
        }}
        open={open && mountModalOpen}
      />
    </>
  );
}
