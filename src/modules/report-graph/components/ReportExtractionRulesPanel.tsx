/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Card, Collapse, Popconfirm, Space, Tag, Typography, Upload } from "antd";
import type { UploadProps } from "antd";
import { DeleteOutlined, PaperClipOutlined, UploadOutlined } from "@ant-design/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { MarkdownText } from "@/framework/ui/common/MarkdownText";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type {
  ReportGraphRuleCatalog,
  ReportGraphRuleProfile,
} from "@/modules/report-graph/types/report-graph";

export type ReportExtractionRulesPanelProps = {
  canManage?: boolean;
  compact?: boolean;
  spaceId?: string;
  onChanged?: () => void | Promise<void>;
};

function sourceTag(source: string, t: ReturnType<typeof useTranslation>["t"]) {
  if (source === "user") {
    return <Tag color="green">{t("reportGraph.rules.sourceUser")}</Tag>;
  }
  if (source === "builtin_fallback") {
    return <Tag color="orange">{t("reportGraph.rules.sourceFallback")}</Tag>;
  }
  return <Tag color="blue">{t("reportGraph.rules.sourceDefault")}</Tag>;
}

export function ReportExtractionRulesPanel({
  canManage = true,
  compact = false,
  spaceId = "",
  onChanged,
}: ReportExtractionRulesPanelProps = {}) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [catalog, setCatalog] = useState<ReportGraphRuleCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activatingId, setActivatingId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const requestSequence = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    try {
      const next = await reportGraphService.getRules();
      if (requestId === requestSequence.current) {
        setCatalog(next);
      }
    } catch (error) {
      if (requestId === requestSequence.current) {
        message.error(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (requestId === requestSequence.current) {
        setLoading(false);
      }
    }
  }, [message]);

  useEffect(() => {
    void load();
  }, [load, spaceId]);

  const uploadProps: UploadProps = {
    accept: ".txt,.md,.docx,.pdf",
    beforeUpload: async (file) => {
      setUploading(true);
      try {
        await reportGraphService.uploadRule(file, file.name, true);
        message.success(t("reportGraph.rules.uploaded"));
        await load();
        await onChanged?.();
      } catch (error) {
        message.error(error instanceof Error ? error.message : String(error));
      } finally {
        setUploading(false);
      }
      return Upload.LIST_IGNORE;
    },
    disabled: !canManage || uploading,
    maxCount: 1,
    showUploadList: false,
  };

  async function activate(profile: ReportGraphRuleProfile) {
    setActivatingId(profile.id);
    try {
      await reportGraphService.activateRule(profile.id);
      message.success(t("reportGraph.rules.activated"));
      await load();
      await onChanged?.();
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setActivatingId("");
    }
  }

  async function remove(profile: ReportGraphRuleProfile) {
    setDeletingId(profile.id);
    try {
      await reportGraphService.deleteRule(profile.id);
      message.success(t("reportGraph.rules.deleted"));
      await load();
      await onChanged?.();
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setDeletingId("");
    }
  }

  const effective = catalog?.effective;
  const userProfiles = catalog?.user_profiles ?? [];
  const extra = (
    <Upload {...uploadProps}>
      <Button icon={<UploadOutlined />} loading={uploading}>
        {t("reportGraph.rules.upload")}
      </Button>
    </Upload>
  );

  return (
    <Card
      className="report-extraction-rules"
      extra={canManage ? extra : null}
      loading={loading && !catalog}
      title={t("reportGraph.rules.title")}
    >
      <Space direction="vertical" size={14} style={{ width: "100%" }}>
        <Alert
          description={t("reportGraph.rules.priorityHint")}
          message={t("reportGraph.rules.priorityTitle")}
          showIcon
          type="info"
        />
        {effective ? (
          <Space align="start" wrap>
            {sourceTag(effective.source, t)}
            <Typography.Text strong>{effective.name}</Typography.Text>
            <Typography.Text code>{effective.version}</Typography.Text>
            <Typography.Text type="secondary">
              {t("reportGraph.rules.checksum", {
                checksum: effective.checksum.slice(0, 12),
              })}
            </Typography.Text>
          </Space>
        ) : null}
        <Collapse
          defaultActiveKey={compact ? [] : ["effective"]}
          items={[
            {
              key: "effective",
              label: t("reportGraph.rules.effectiveRules"),
              children: effective ? (
                <div className="report-extraction-rules__content">
                  <MarkdownText text={effective.content} />
                </div>
              ) : null,
            },
            ...(catalog?.default && catalog.default.checksum !== catalog.effective.checksum
              ? [
                  {
                    key: "default",
                    label: t("reportGraph.rules.defaultRules"),
                    children: (
                      <div className="report-extraction-rules__content">
                        <MarkdownText text={catalog.default.content} />
                      </div>
                    ),
                  },
                ]
              : []),
            ...(compact
              ? []
              : [
                  {
                    key: "profiles",
                    label: t("reportGraph.rules.userProfiles"),
                    children: (
                      <Space direction="vertical" size={10} style={{ width: "100%" }}>
                        {userProfiles.length ? (
                          userProfiles.map((profile) => (
                            <Card key={profile.id} size="small">
                              <Space direction="vertical" size={6} style={{ width: "100%" }}>
                                <Space wrap>
                                  <PaperClipOutlined />
                                  <Typography.Text strong>{profile.name}</Typography.Text>
                                  <Typography.Text code>{profile.version}</Typography.Text>
                                  <Tag color={profile.active ? "green" : "default"}>
                                    {profile.active
                                      ? t("reportGraph.rules.active")
                                      : t("reportGraph.rules.inactive")}
                                  </Tag>
                                  <Typography.Text type="secondary">
                                    {profile.file_name}
                                  </Typography.Text>
                                </Space>
                                <Space wrap>
                                  <Button
                                    disabled={!canManage || profile.active || Boolean(activatingId)}
                                    loading={activatingId === profile.id}
                                    onClick={() => void activate(profile)}
                                    size="small"
                                  >
                                    {t("reportGraph.rules.activate")}
                                  </Button>
                                  <Popconfirm
                                    disabled={!canManage || Boolean(deletingId)}
                                    onConfirm={() => void remove(profile)}
                                    title={t("reportGraph.rules.deleteConfirm")}
                                  >
                                    <Button
                                      danger
                                      icon={<DeleteOutlined />}
                                      loading={deletingId === profile.id}
                                      size="small"
                                    >
                                      {t("reportGraph.actions.delete")}
                                    </Button>
                                  </Popconfirm>
                                </Space>
                              </Space>
                            </Card>
                          ))
                        ) : (
                          <Typography.Text type="secondary">
                            {t("reportGraph.rules.noUserProfiles")}
                          </Typography.Text>
                        )}
                      </Space>
                    ),
                  },
                ]),
          ]}
        />
      </Space>
    </Card>
  );
}
