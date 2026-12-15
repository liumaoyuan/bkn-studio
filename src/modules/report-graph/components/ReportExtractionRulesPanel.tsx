/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  Alert,
  Button,
  Card,
  Collapse,
  Modal,
  Popconfirm,
  Select,
  Space,
  Tag,
  Typography,
  Upload,
} from "antd";
import type { UploadProps } from "antd";
import { DeleteOutlined, PaperClipOutlined, UploadOutlined } from "@ant-design/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { MarkdownText } from "@/framework/ui/common/MarkdownText";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type {
  ReportAdapterRuleDraft,
  ReportGraphRuleCatalog,
  ReportGraphRuleProfile,
} from "@/modules/report-graph/types/report-graph";

export type ReportExtractionRulesPanelProps = {
  canManage?: boolean;
  compact?: boolean;
  spaceId?: string;
  onChanged?: () => void | Promise<void>;
  onCatalogLoaded?: (catalog: ReportGraphRuleCatalog) => void;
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

function ruleContent(content: string, structured: boolean) {
  if (!structured) {
    return <MarkdownText text={content} />;
  }
  return (
    <pre style={{ margin: 0, maxHeight: 360, overflow: "auto", whiteSpace: "pre-wrap" }}>
      {content}
    </pre>
  );
}

export function ReportExtractionRulesPanel({
  canManage = true,
  spaceId = "",
  onChanged,
  onCatalogLoaded,
}: ReportExtractionRulesPanelProps = {}) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [catalog, setCatalog] = useState<ReportGraphRuleCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [compilingId, setCompilingId] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftAdapters, setDraftAdapters] = useState<
    Record<string, "shooting_bulletin" | "annotated_image">
  >({});
  const [adapterDraft, setAdapterDraft] = useState<ReportAdapterRuleDraft | null>(null);
  const [adapterDraftProfile, setAdapterDraftProfile] = useState<ReportGraphRuleProfile | null>(
    null,
  );
  const requestSequence = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    try {
      const next = await reportGraphService.getRules();
      if (requestId === requestSequence.current) {
        setCatalog(next);
        onCatalogLoaded?.(next);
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
  }, [message, onCatalogLoaded]);

  useEffect(() => {
    void load();
  }, [load, spaceId]);

  const uploadProps: UploadProps = {
    accept: ".txt,.md,.docx,.pdf,.json,.yaml,.yml",
    beforeUpload: async (file) => {
      setUploading(true);
      try {
        await reportGraphService.uploadRule(file, file.name);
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

  async function compileDraft(profile: ReportGraphRuleProfile) {
    const adapter = draftAdapters[profile.id] ?? "shooting_bulletin";
    setCompilingId(profile.id);
    try {
      const draft = await reportGraphService.compileAdapterRuleDraft(
        profile.id,
        adapter,
        profile.name,
      );
      setAdapterDraftProfile(profile);
      setAdapterDraft(draft);
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setCompilingId("");
    }
  }

  async function confirmAdapterDraft() {
    if (!adapterDraft || !adapterDraftProfile) {
      return;
    }
    setSavingDraft(true);
    try {
      const suffix = adapterDraft.adapter === "annotated_image" ? "image" : "shooting";
      const file = new File(
        [adapterDraft.content],
        `${adapterDraftProfile.name}-${suffix}-adapter-rule.yaml`,
        { type: "application/yaml" },
      );
      await reportGraphService.uploadRule(file, `${adapterDraftProfile.name}（适配器草稿）`, {
        confirmedAdapterDraft: true,
        sourceRuleProfileId: adapterDraftProfile.id,
      });
      message.success(t("reportGraph.rules.adapterDraftSaved"));
      setAdapterDraft(null);
      setAdapterDraftProfile(null);
      await load();
      await onChanged?.();
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingDraft(false);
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
    <>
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
            items={[
              {
                key: "effective",
                label: t("reportGraph.rules.effectiveRules"),
                children: effective ? (
                  <div className="report-extraction-rules__content">
                    {ruleContent(effective.content, effective.rule_format === "structured-v1")}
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
                          {ruleContent(catalog.default.content, false)}
                        </div>
                      ),
                    },
                  ]
                : []),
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
                              <Typography.Text type="secondary">
                                {profile.file_name}
                              </Typography.Text>
                              <Tag
                                color={profile.rule_format === "structured-v1" ? "green" : "blue"}
                              >
                                {profile.rule_format === "structured-v1"
                                  ? t("reportGraph.rules.structuredRule")
                                  : t("reportGraph.rules.naturalLanguageRule")}
                              </Tag>
                              {profile.no_agent_compatible ? (
                                <Tag color="cyan">{t("reportGraph.rules.noAgentCompatible")}</Tag>
                              ) : null}
                            </Space>
                            {!profile.rule_format || profile.rule_format === "natural_language" ? (
                              <Space wrap>
                                <Select
                                  aria-label={t("reportGraph.rules.adapterTarget")}
                                  onChange={(adapter) =>
                                    setDraftAdapters((current) => ({
                                      ...current,
                                      [profile.id]: adapter,
                                    }))
                                  }
                                  options={[
                                    {
                                      label: t("reportGraph.rules.adapterShooting"),
                                      value: "shooting_bulletin",
                                    },
                                    {
                                      label: t("reportGraph.rules.adapterImage"),
                                      value: "annotated_image",
                                    },
                                  ]}
                                  style={{ width: 180 }}
                                  value={draftAdapters[profile.id] ?? "shooting_bulletin"}
                                />
                                <Button
                                  disabled={!canManage}
                                  loading={compilingId === profile.id}
                                  onClick={() => void compileDraft(profile)}
                                  size="small"
                                >
                                  {t("reportGraph.rules.compileAdapterDraft")}
                                </Button>
                              </Space>
                            ) : null}
                            <Space wrap>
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
                            <Collapse
                              ghost
                              items={[
                                {
                                  key: "content",
                                  label: t("reportGraph.rules.viewRuleContent"),
                                  children: ruleContent(
                                    profile.content,
                                    profile.rule_format === "structured-v1",
                                  ),
                                },
                              ]}
                              size="small"
                            />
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
            ]}
          />
        </Space>
      </Card>
      <Modal
        destroyOnHidden
        footer={
          <Space>
            <Button
              onClick={() => {
                setAdapterDraft(null);
                setAdapterDraftProfile(null);
              }}
            >
              {t("reportGraph.actions.cancel")}
            </Button>
            <Button loading={savingDraft} onClick={() => void confirmAdapterDraft()} type="primary">
              {t("reportGraph.rules.confirmAdapterDraft")}
            </Button>
          </Space>
        }
        onCancel={() => {
          setAdapterDraft(null);
          setAdapterDraftProfile(null);
        }}
        open={Boolean(adapterDraft)}
        title={t("reportGraph.rules.adapterDraftTitle")}
        width={760}
      >
        {adapterDraft ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Alert
              description={t("reportGraph.rules.adapterDraftHint")}
              message={t("reportGraph.rules.adapterDraftReview")}
              showIcon
              type="warning"
            />
            <Space wrap>
              <Tag color="blue">{adapterDraft.adapter}</Tag>
              <Tag>{adapterDraft.application_mode}</Tag>
              <Tag>{adapterDraft.recognized_items}</Tag>
              <Typography.Text code>{adapterDraft.checksum.slice(0, 12)}</Typography.Text>
            </Space>
            {adapterDraft.warnings.length ? (
              <Space direction="vertical" size={2}>
                {adapterDraft.warnings.map((warning, index) => (
                  <Typography.Text key={`${warning}-${index}`} type="warning">
                    {warning}
                  </Typography.Text>
                ))}
              </Space>
            ) : null}
            <pre
              style={{
                margin: 0,
                maxHeight: 360,
                overflow: "auto",
                padding: 12,
                borderRadius: 8,
                background: "rgba(15, 23, 42, 0.04)",
                whiteSpace: "pre-wrap",
              }}
            >
              {adapterDraft.content}
            </pre>
          </Space>
        ) : null}
      </Modal>
    </>
  );
}
