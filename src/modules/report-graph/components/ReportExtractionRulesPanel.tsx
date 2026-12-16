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
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Tag,
  Typography,
  Upload,
} from "antd";
import type { UploadProps } from "antd";
import {
  DeleteOutlined,
  DownloadOutlined,
  EyeOutlined,
  PaperClipOutlined,
  PlusOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { MarkdownText } from "@/framework/ui/common/MarkdownText";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type {
  ReportAdapterRuleDraft,
  ReportGraphRuleCatalog,
  ReportGraphRuleProfile,
  ReportRulePreview,
} from "@/modules/report-graph/types/report-graph";

type RuleCategory =
  "document" | "shooting_bulletin" | "annotated_image" | "spreadsheet_table" | "derivation";

type AdapterKey = "shooting_bulletin" | "annotated_image" | "spreadsheet_table";
type TemplateKey = AdapterKey | "document_text" | "derivation";

const RULE_CATEGORIES: Array<{
  key: RuleCategory;
  labelKey: string;
  templateKey?: TemplateKey;
  fileTypes: string[];
}> = [
  {
    key: "document",
    labelKey: "reportGraph.rules.categoryDocument",
    templateKey: "document_text",
    fileTypes: ["txt", "md", "docx", "pdf", "zip"],
  },
  {
    key: "shooting_bulletin",
    labelKey: "reportGraph.rules.categoryShooting",
    templateKey: "shooting_bulletin",
    fileTypes: ["csv", "xlsx", "xlsm", "zip"],
  },
  {
    key: "annotated_image",
    labelKey: "reportGraph.rules.categoryImage",
    templateKey: "annotated_image",
    fileTypes: ["jpg", "png", "webp", "bmp", "tiff", "zip"],
  },
  {
    key: "spreadsheet_table",
    labelKey: "reportGraph.rules.categorySpreadsheet",
    templateKey: "spreadsheet_table",
    fileTypes: ["csv", "xlsx", "xlsm", "zip"],
  },
  {
    key: "derivation",
    labelKey: "reportGraph.rules.categoryDerivation",
    templateKey: "derivation",
    fileTypes: [],
  },
];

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

function profileAdapterKey(profile: ReportGraphRuleProfile): AdapterKey | "" {
  const value = profile.adapter ?? profile.metadata?.adapter;
  if (
    value === "shooting_bulletin" ||
    value === "annotated_image" ||
    value === "spreadsheet_table"
  ) {
    return value;
  }
  return "";
}

function profileCategory(profile: ReportGraphRuleProfile): RuleCategory {
  if (profile.rule_format === "derivation-v1") {
    return "derivation";
  }
  return profileAdapterKey(profile) || "document";
}

function downloadText(filename: string, content: string, mediaType: string) {
  const blob = new Blob([content], { type: mediaType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function previewMetadata(metadata: Record<string, unknown>) {
  const headers = Array.isArray(metadata.recognized_headers)
    ? metadata.recognized_headers
        .map((entry) => {
          if (!entry || typeof entry !== "object") {
            return "";
          }
          const record = entry as Record<string, unknown>;
          const values = Array.isArray(record.headers)
            ? record.headers.filter((item): item is string => typeof item === "string")
            : [];
          return values.join("、");
        })
        .filter(Boolean)
        .join("；")
    : "";
  const mapping =
    metadata.mapped_columns &&
    typeof metadata.mapped_columns === "object" &&
    !Array.isArray(metadata.mapped_columns)
      ? Object.entries(metadata.mapped_columns as Record<string, unknown>)
          .filter((entry): entry is [string, string] => typeof entry[1] === "string")
          .map(([key, value]) => `${key}→${value}`)
          .join("、")
      : "";
  const missing = Array.isArray(metadata.missing_columns)
    ? metadata.missing_columns.filter((item): item is string => typeof item === "string").join("、")
    : "";
  return { headers, mapping, missing };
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
  const [savingTemplateDraft, setSavingTemplateDraft] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState("");
  const [draftAdapters, setDraftAdapters] = useState<Record<string, AdapterKey>>({});
  const [adapterDraft, setAdapterDraft] = useState<ReportAdapterRuleDraft | null>(null);
  const [adapterDraftProfile, setAdapterDraftProfile] = useState<ReportGraphRuleProfile | null>(
    null,
  );
  const [templateDraft, setTemplateDraft] = useState<{
    name: string;
    fileName: string;
    content: string;
  } | null>(null);
  const [previewProfile, setPreviewProfile] = useState<ReportGraphRuleProfile | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewResult, setPreviewResult] = useState<ReportRulePreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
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
      const suffix =
        adapterDraft.adapter === "annotated_image"
          ? "image"
          : adapterDraft.adapter === "spreadsheet_table"
            ? "sheet"
            : "shooting";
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

  async function downloadTemplate(templateKey: TemplateKey) {
    setDownloadingTemplate(templateKey);
    try {
      const template =
        templateKey === "document_text"
          ? await reportGraphService.getRuleTemplate("yaml")
          : templateKey === "derivation"
            ? await reportGraphService.getDerivationRuleTemplate("yaml")
            : await reportGraphService.getAdapterRuleTemplate(templateKey, "yaml");
      downloadText(template.filename, template.content, "application/yaml");
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setDownloadingTemplate("");
    }
  }

  async function openTemplateDraft() {
    setDownloadingTemplate("spreadsheet_draft");
    try {
      const template = await reportGraphService.getAdapterRuleTemplate("spreadsheet_table", "yaml");
      setTemplateDraft({
        name: t("reportGraph.rules.spreadsheetDraftDefaultName"),
        fileName: template.filename,
        content: template.content,
      });
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setDownloadingTemplate("");
    }
  }

  async function saveTemplateDraft() {
    if (!templateDraft) {
      return;
    }
    setSavingTemplateDraft(true);
    try {
      const file = new File([templateDraft.content], templateDraft.fileName, {
        type: "application/yaml",
      });
      await reportGraphService.uploadRule(file, templateDraft.name);
      message.success(t("reportGraph.rules.templateDraftSaved"));
      setTemplateDraft(null);
      await load();
      await onChanged?.();
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingTemplateDraft(false);
    }
  }

  async function runPreview() {
    if (!previewProfile || !previewFile) {
      message.warning(t("reportGraph.rules.previewFileRequired"));
      return;
    }
    setPreviewing(true);
    try {
      const result = await reportGraphService.previewRule(previewFile, previewProfile.id);
      setPreviewResult(result);
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
      setPreviewResult(null);
    } finally {
      setPreviewing(false);
    }
  }

  const effective = catalog?.effective;
  const userProfiles = catalog?.user_profiles ?? [];
  const groupedProfiles = RULE_CATEGORIES.map((category) => ({
    ...category,
    profiles: userProfiles.filter((profile) => profileCategory(profile) === category.key),
  }));
  const extra = (
    <Upload {...uploadProps}>
      <Button icon={<UploadOutlined />} loading={uploading}>
        {t("reportGraph.rules.upload")}
      </Button>
    </Upload>
  );

  const renderProfileCard = (profile: ReportGraphRuleProfile) => {
    const adapterKey = profileAdapterKey(profile);
    return (
      <Card key={profile.id} size="small">
        <Space direction="vertical" size={6} style={{ width: "100%" }}>
          <Space wrap>
            <PaperClipOutlined />
            <Typography.Text strong>{profile.name}</Typography.Text>
            <Typography.Text code>{profile.version}</Typography.Text>
            <Typography.Text type="secondary">{profile.file_name}</Typography.Text>
            <Tag color={profile.rule_format === "structured-v1" ? "green" : "blue"}>
              {profile.rule_format === "derivation-v1"
                ? t("reportGraph.rules.derivationRule")
                : profile.rule_format === "structured-v1" ||
                    adapterKey ||
                    profile.rule_format === "adapter-v1"
                  ? t("reportGraph.rules.structuredRule")
                  : t("reportGraph.rules.naturalLanguageRule")}
            </Tag>
            {adapterKey ? <Tag color="purple">{adapterKey}</Tag> : null}
            {profile.application_mode ? <Tag>{profile.application_mode}</Tag> : null}
            {profile.no_agent_compatible ? (
              <Tag color="cyan">{t("reportGraph.rules.noAgentCompatible")}</Tag>
            ) : null}
            {profile.referenced_run_count ? (
              <Tag color="orange">
                {t("reportGraph.rules.referencedRuns", {
                  count: profile.referenced_run_count,
                })}
              </Tag>
            ) : null}
          </Space>
          <Space wrap>
            <Typography.Text type="secondary">
              {t("reportGraph.rules.checksum", {
                checksum: profile.checksum.slice(0, 12),
              })}
            </Typography.Text>
            <Typography.Text type="secondary">
              {t("reportGraph.rules.createdBy", {
                creator: profile.created_by || "-",
              })}
            </Typography.Text>
            {profile.applicable_file_types?.length ? (
              <Typography.Text type="secondary">
                {t("reportGraph.rules.applicableTypes", {
                  types: profile.applicable_file_types.join(" / "),
                })}
              </Typography.Text>
            ) : null}
          </Space>
          {!profile.rule_format || profile.rule_format === "natural_language" ? (
            <Space wrap>
              <Select
                aria-label={t("reportGraph.rules.adapterTarget")}
                onChange={(adapter: AdapterKey) =>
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
                  {
                    label: t("reportGraph.rules.adapterSpreadsheet"),
                    value: "spreadsheet_table",
                  },
                ]}
                style={{ width: 200 }}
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
            {profile.preview_supported || profile.rule_format === "adapter-v1" ? (
              <Button
                icon={<EyeOutlined />}
                onClick={() => {
                  setPreviewProfile(profile);
                  setPreviewFile(null);
                  setPreviewResult(null);
                }}
                size="small"
              >
                {t("reportGraph.rules.previewRule")}
              </Button>
            ) : null}
            <Popconfirm
              disabled={!canManage || Boolean(deletingId)}
              onConfirm={() => void remove(profile)}
              title={
                profile.referenced_run_count
                  ? t("reportGraph.rules.deleteReferencedConfirm", {
                      count: profile.referenced_run_count,
                    })
                  : t("reportGraph.rules.deleteConfirm")
              }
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
                children: ruleContent(profile.content, profile.rule_format !== "natural_language"),
              },
            ]}
            size="small"
          />
        </Space>
      </Card>
    );
  };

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
                key: "templates",
                label: t("reportGraph.rules.templatesAndCategories"),
                children: (
                  <Space direction="vertical" size={10} style={{ width: "100%" }}>
                    {RULE_CATEGORIES.filter((category) => category.templateKey).map((category) => (
                      <Card key={category.key} size="small">
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: 12,
                          }}
                        >
                          <Space direction="vertical" size={2}>
                            <Space wrap>
                              <Typography.Text strong>{t(category.labelKey)}</Typography.Text>
                              <Tag color="blue">{t("reportGraph.rules.builtinTemplate")}</Tag>
                            </Space>
                            {category.fileTypes.length ? (
                              <Typography.Text type="secondary">
                                {t("reportGraph.rules.applicableTypes", {
                                  types: category.fileTypes.join(" / "),
                                })}
                              </Typography.Text>
                            ) : null}
                          </Space>
                          <Space wrap>
                            {category.templateKey ? (
                              <Button
                                icon={<DownloadOutlined />}
                                loading={downloadingTemplate === category.templateKey}
                                onClick={() => void downloadTemplate(category.templateKey!)}
                                size="small"
                              >
                                {t("reportGraph.rules.downloadTemplate")}
                              </Button>
                            ) : null}
                            {category.key === "spreadsheet_table" ? (
                              <Button
                                icon={<PlusOutlined />}
                                loading={downloadingTemplate === "spreadsheet_draft"}
                                onClick={() => void openTemplateDraft()}
                                size="small"
                                type="primary"
                              >
                                {t("reportGraph.rules.newMappingDraft")}
                              </Button>
                            ) : null}
                          </Space>
                        </div>
                      </Card>
                    ))}
                  </Space>
                ),
              },
              {
                key: "profiles",
                label: t("reportGraph.rules.userProfiles"),
                children: (
                  <Space direction="vertical" size={10} style={{ width: "100%" }}>
                    {userProfiles.length ? (
                      groupedProfiles
                        .filter((group) => group.profiles.length > 0)
                        .map((group) => (
                          <Space
                            direction="vertical"
                            key={group.key}
                            size={8}
                            style={{ width: "100%" }}
                          >
                            <Space wrap>
                              <Typography.Text strong>{t(group.labelKey)}</Typography.Text>
                              <Tag>{group.profiles.length}</Tag>
                            </Space>
                            {group.profiles.map(renderProfileCard)}
                          </Space>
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
      <Modal
        destroyOnHidden
        footer={
          <Space>
            <Button onClick={() => setTemplateDraft(null)}>
              {t("reportGraph.actions.cancel")}
            </Button>
            <Button
              disabled={!canManage || !templateDraft?.content.trim()}
              loading={savingTemplateDraft}
              onClick={() => void saveTemplateDraft()}
              type="primary"
            >
              {t("reportGraph.rules.saveMappingDraft")}
            </Button>
          </Space>
        }
        onCancel={() => setTemplateDraft(null)}
        open={Boolean(templateDraft)}
        title={t("reportGraph.rules.newMappingDraft")}
        width={820}
      >
        {templateDraft ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Alert
              description={t("reportGraph.rules.mappingDraftHint")}
              message={t("reportGraph.rules.mappingDraftTitle")}
              showIcon
              type="info"
            />
            <Input
              aria-label={t("reportGraph.rules.ruleName")}
              onChange={(event) =>
                setTemplateDraft((current) =>
                  current ? { ...current, name: event.target.value } : current,
                )
              }
              placeholder={t("reportGraph.rules.ruleName")}
              value={templateDraft.name}
            />
            <Input.TextArea
              aria-label={t("reportGraph.rules.mappingContent")}
              autoSize={{ minRows: 16, maxRows: 28 }}
              onChange={(event) =>
                setTemplateDraft((current) =>
                  current ? { ...current, content: event.target.value } : current,
                )
              }
              spellCheck={false}
              value={templateDraft.content}
            />
          </Space>
        ) : null}
      </Modal>
      <Modal
        destroyOnHidden
        footer={
          <Space>
            <Button
              onClick={() => {
                setPreviewProfile(null);
                setPreviewFile(null);
                setPreviewResult(null);
              }}
            >
              {t("reportGraph.actions.cancel")}
            </Button>
            <Button
              disabled={!previewFile || !canManage}
              loading={previewing}
              onClick={() => void runPreview()}
              type="primary"
            >
              {t("reportGraph.rules.previewRule")}
            </Button>
          </Space>
        }
        onCancel={() => {
          setPreviewProfile(null);
          setPreviewFile(null);
          setPreviewResult(null);
        }}
        open={Boolean(previewProfile)}
        title={`${t("reportGraph.rules.previewRule")} · ${previewProfile?.name ?? ""}`}
        width={820}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Upload
            accept=".csv,.xlsx,.xlsm,.zip,.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff"
            beforeUpload={(file) => {
              setPreviewFile(file);
              setPreviewResult(null);
              return false;
            }}
            maxCount={1}
            onRemove={() => {
              setPreviewFile(null);
              setPreviewResult(null);
            }}
          >
            <Button icon={<UploadOutlined />}>{t("reportGraph.rules.selectSampleFile")}</Button>
          </Upload>
          {previewResult ? (
            <Space direction="vertical" size={8} style={{ width: "100%" }}>
              {(() => {
                const table = previewMetadata(previewResult.metadata);
                return (
                  <>
                    {table.headers ? (
                      <Typography.Text type="secondary">
                        {t("reportGraph.rules.previewRecognizedHeaders")}：{table.headers}
                      </Typography.Text>
                    ) : null}
                    {table.mapping ? (
                      <Typography.Text type="secondary">
                        {t("reportGraph.rules.previewMappedColumns")}：{table.mapping}
                      </Typography.Text>
                    ) : null}
                    {table.missing ? (
                      <Typography.Text type="warning">
                        {t("reportGraph.rules.previewMissingColumns")}：{table.missing}
                      </Typography.Text>
                    ) : null}
                  </>
                );
              })()}
              <Space wrap>
                <Tag color="blue">{previewResult.rule.adapter}</Tag>
                <Tag>{previewResult.rule.application_mode}</Tag>
                <Tag>
                  {t("reportGraph.rules.previewEvents")} {previewResult.counts.events}
                </Tag>
                <Tag>
                  {t("reportGraph.rules.previewEntities")}{" "}
                  {previewResult.counts.entities ?? previewResult.counts.mentions}
                </Tag>
                <Tag>
                  {t("reportGraph.rules.previewRelations")} {previewResult.counts.relations}
                </Tag>
                <Tag>
                  {t("reportGraph.rules.previewDedup")} {previewResult.counts.dedup ?? 0}
                </Tag>
              </Space>
              {previewResult.warnings.slice(0, 8).map((warning, index) => (
                <Typography.Text key={`${warning.code || "warning"}-${index}`} type="warning">
                  {warning.code || "warning"}：{warning.message || ""}
                </Typography.Text>
              ))}
              {previewResult.samples.slice(0, 5).map((sample) => (
                <Card key={sample.record_id} size="small">
                  <Typography.Text strong>{sample.title}</Typography.Text>
                  <div>{sample.mentions.map((item) => item.surface).join("、")}</div>
                  {sample.relations.length ? (
                    <Typography.Text type="secondary">
                      {sample.relations
                        .map(
                          (item) => `${item.subject_key} -${item.predicate}-> ${item.object_key}`,
                        )
                        .join("；")}
                    </Typography.Text>
                  ) : null}
                </Card>
              ))}
            </Space>
          ) : null}
        </Space>
      </Modal>
    </>
  );
}
