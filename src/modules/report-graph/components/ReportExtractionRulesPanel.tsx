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
import { REPORT_EXTRACTION_ACCEPTED_FILE_TYPES } from "@/modules/data-ingestion/lib/report-input-types";
import { ReportExtractionRuleBuilderModal } from "@/modules/report-graph/components/ReportExtractionRuleBuilderModal";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type {
  ReportAdapterRuleDraft,
  ReportExtractionRuleMode,
  ReportGraphRuleCatalog,
  ReportGraphRulePackage,
  ReportGraphRuleProfile,
  ReportGraphRuleTemplate,
  ReportRulePreview,
} from "@/modules/report-graph/types/report-graph";

type RuleCategory =
  "document" | "shooting_bulletin" | "annotated_image" | "spreadsheet_table" | "derivation";

type AdapterKey = "shooting_bulletin" | "annotated_image" | "spreadsheet_table";
type TemplateKey = AdapterKey | "document_text" | "derivation";
type RuleTextPreview = {
  kind: "effective" | "default" | "user";
  title: string;
  mode: ReportExtractionRuleMode;
  format: string;
  version: string;
  checksum: string;
  content: string;
  structured: boolean;
  fileTypes?: string[];
  applicationMode?: string;
  showAuthoringGuide?: boolean;
};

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
  mode?: ReportExtractionRuleMode;
  showModeTabs?: boolean;
  spaceId?: string;
  onChanged?: () => void | Promise<void>;
  onCatalogLoaded?: (catalog: ReportGraphRuleCatalog) => void;
};

function sourceTag(
  source: string,
  t: ReturnType<typeof useTranslation>["t"],
  mode: ReportExtractionRuleMode,
) {
  if (source === "user") {
    return <Tag color="green">{t("reportGraph.rules.sourceUser")}</Tag>;
  }
  if (source === "builtin_fallback") {
    return <Tag color="orange">{t("reportGraph.rules.sourceFallback")}</Tag>;
  }
  return (
    <Tag color="blue">
      {t(
        mode === "no_agent"
          ? "reportGraph.rules.sourceNoAgentStrategy"
          : "reportGraph.rules.sourceDefault",
      )}
    </Tag>
  );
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
  const targetCategory = profile.metadata?.target_category;
  if (
    targetCategory === "document" ||
    targetCategory === "shooting_bulletin" ||
    targetCategory === "annotated_image" ||
    targetCategory === "spreadsheet_table"
  ) {
    return targetCategory;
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

function templateKeyForCategory(category: RuleCategory): TemplateKey {
  if (category === "document") {
    return "document_text";
  }
  return category;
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
  mode = "agent",
  spaceId = "",
  onChanged,
  onCatalogLoaded,
}: ReportExtractionRulesPanelProps = {}) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const activeMode = mode;
  const [catalog, setCatalog] = useState<ReportGraphRuleCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingNaturalUpload, setPendingNaturalUpload] = useState<File | null>(null);
  const [naturalUploadCategory, setNaturalUploadCategory] = useState<RuleCategory>("document");
  const [builderOpen, setBuilderOpen] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [copyingId, setCopyingId] = useState("");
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
  const [ruleTextPreview, setRuleTextPreview] = useState<RuleTextPreview | null>(null);
  const [packagePreview, setPackagePreview] = useState<ReportGraphRulePackage | null>(null);
  const [loadingPackage, setLoadingPackage] = useState("");
  const [recomputingDerivation, setRecomputingDerivation] = useState(false);
  const requestSequence = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    try {
      const next = await reportGraphService.getRules(activeMode);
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
  }, [activeMode, message, onCatalogLoaded]);

  useEffect(() => {
    void load();
  }, [load, spaceId]);

  async function performUpload(
    file: File,
    options: {
      targetCategory?: string;
      tableType?: "" | "shooting_bulletin" | "spreadsheet_table";
    } = {},
  ) {
    setUploading(true);
    try {
      await reportGraphService.uploadRule(file, file.name, {
        ruleMode: activeMode,
        ...options,
      });
      message.success(t("reportGraph.rules.uploaded"));
      await load();
      await onChanged?.();
      return true;
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setUploading(false);
    }
  }

  const uploadProps: UploadProps = {
    accept: activeMode === "agent" ? ".txt,.md,.docx,.pdf,.json,.yaml,.yml" : ".json,.yaml,.yml",
    beforeUpload: async (file) => {
      const suffix = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;
      if (activeMode === "agent" && [".txt", ".md", ".docx", ".pdf"].includes(suffix)) {
        setNaturalUploadCategory("document");
        setPendingNaturalUpload(file);
        return Upload.LIST_IGNORE;
      }
      await performUpload(file);
      return Upload.LIST_IGNORE;
    },
    disabled: !canManage || uploading,
    maxCount: 1,
    showUploadList: false,
  };

  async function confirmNaturalUpload() {
    if (!pendingNaturalUpload) {
      return;
    }
    const tableType =
      naturalUploadCategory === "shooting_bulletin" || naturalUploadCategory === "spreadsheet_table"
        ? naturalUploadCategory
        : "";
    const uploaded = await performUpload(pendingNaturalUpload, {
      targetCategory: naturalUploadCategory,
      tableType,
    });
    if (uploaded) {
      setPendingNaturalUpload(null);
    }
  }

  async function copyProfile(profile: ReportGraphRuleProfile) {
    const targetMode: ReportExtractionRuleMode =
      (profile.rule_mode ?? activeMode) === "agent" ? "no_agent" : "agent";
    setCopyingId(profile.id);
    try {
      await reportGraphService.copyRule(profile.id, targetMode);
      message.success(t("reportGraph.rules.copiedToOtherMode"));
      await load();
      await onChanged?.();
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setCopyingId("");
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

  async function compileDraft(profile: ReportGraphRuleProfile) {
    const adapter = draftAdapters[profile.id] ?? "shooting_bulletin";
    setCompilingId(profile.id);
    try {
      const draft = await reportGraphService.compileAdapterRuleDraft(
        profile.id,
        adapter,
        profile.name,
        "agent",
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
      const draftName = t("reportGraph.rules.adapterDraftName", {
        name: adapterDraftProfile.name,
      });
      await reportGraphService.uploadRule(file, draftName, {
        confirmedAdapterDraft: true,
        sourceRuleProfileId: adapterDraftProfile.id,
        ruleMode: "agent",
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

  async function downloadTemplate(
    templateKey: TemplateKey,
    ruleFormat: "yaml" | "json" | "md" = "yaml",
  ) {
    setDownloadingTemplate(`${templateKey}:${ruleFormat}`);
    try {
      const template =
        templateKey === "document_text"
          ? await reportGraphService.getRuleTemplate(ruleFormat, activeMode)
          : templateKey === "derivation"
            ? await reportGraphService.getDerivationRuleTemplate(
                ruleFormat === "json" ? "json" : "yaml",
                activeMode,
              )
            : await reportGraphService.getAdapterRuleTemplate(templateKey, ruleFormat, activeMode);
      downloadText(
        template.filename,
        template.content,
        ruleFormat === "json"
          ? "application/json"
          : ruleFormat === "md"
            ? "text/markdown"
            : "application/yaml",
      );
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setDownloadingTemplate("");
    }
  }

  async function recomputeDerivation() {
    if (recomputingDerivation) {
      return;
    }
    setRecomputingDerivation(true);
    try {
      const result = await reportGraphService.recomputeDerivedStates();
      message.success(
        t("reportGraph.rules.derivationRecomputed", {
          count: result.items?.length ?? 0,
        }),
      );
      await onChanged?.();
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setRecomputingDerivation(false);
    }
  }

  async function openTemplateDraft() {
    setDownloadingTemplate("spreadsheet_draft");
    try {
      const template = await reportGraphService.getAdapterRuleTemplate(
        "spreadsheet_table",
        "yaml",
        activeMode,
      );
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
      await reportGraphService.uploadRule(file, templateDraft.name, {
        ruleMode: activeMode,
        tableType: "spreadsheet_table",
      });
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

  async function showRulePackage(category: ReportGraphRuleTemplate["category"]) {
    setLoadingPackage(category);
    try {
      setPackagePreview(
        await reportGraphService.getRulePackage(
          category,
          activeMode,
          activeMode === "agent" && category !== "derivation" ? "md" : "yaml",
        ),
      );
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setLoadingPackage("");
    }
  }

  async function runPreview() {
    if (!previewProfile || !previewFile) {
      message.warning(t("reportGraph.rules.previewFileRequired"));
      return;
    }
    setPreviewing(true);
    try {
      const result = await reportGraphService.previewRule(
        previewFile,
        previewProfile.id,
        activeMode,
      );
      setPreviewResult(result);
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
      setPreviewResult(null);
    } finally {
      setPreviewing(false);
    }
  }

  const effective = catalog?.effective;
  const userProfiles = (catalog?.user_profiles ?? []).filter(
    (profile) => !profile.rule_mode || profile.rule_mode === activeMode,
  );
  const groupedProfiles = RULE_CATEGORIES.map((category) => ({
    ...category,
    profiles: userProfiles.filter((profile) => profileCategory(profile) === category.key),
  }));
  const templateCategories: ReportGraphRuleTemplate[] = catalog?.templates?.length
    ? catalog.templates.filter((template) => !template.mode || template.mode === activeMode)
    : RULE_CATEGORIES.flatMap((category) =>
        category.templateKey
          ? [
              {
                key: category.templateKey,
                category: category.key,
                adapter: category.templateKey === "document_text" ? "document_text" : category.key,
                mode: activeMode,
                rule_mode: activeMode,
                name: category.labelKey,
                description: "",
                rule_format:
                  category.key === "document"
                    ? "structured-v1"
                    : category.key === "derivation"
                      ? "derivation-v1"
                      : "adapter-v1",
                file_types: category.fileTypes,
                builtin: true,
              },
            ]
          : [],
      );
  const referenceTemplates = templateCategories.filter(
    (template) => template.category !== "derivation",
  );
  const defaultBehaviorRows = [
    {
      behaviorKey: "reportGraph.rules.defaultBehaviorDocument",
      labelKey: "reportGraph.rules.categoryDocument",
    },
    {
      behaviorKey: "reportGraph.rules.defaultBehaviorImage",
      labelKey: "reportGraph.rules.categoryImage",
    },
    {
      behaviorKey: "reportGraph.rules.defaultBehaviorShooting",
      labelKey: "reportGraph.rules.categoryShooting",
    },
    {
      behaviorKey: "reportGraph.rules.defaultBehaviorSpreadsheet",
      labelKey: "reportGraph.rules.categorySpreadsheet",
    },
  ];
  const extra = (
    <Space wrap>
      <Button disabled={!canManage} icon={<PlusOutlined />} onClick={() => setBuilderOpen(true)}>
        {t("reportGraph.rules.visualCreate")}
      </Button>
      <Upload {...uploadProps}>
        <Button icon={<UploadOutlined />} loading={uploading}>
          {t("reportGraph.rules.upload")}
        </Button>
      </Upload>
    </Space>
  );

  const renderProfileCard = (profile: ReportGraphRuleProfile) => {
    const adapterKey = profileAdapterKey(profile);
    const profileMode = profile.rule_mode ?? activeMode;
    const otherModeLabel =
      profileMode === "agent"
        ? t("reportGraph.rules.noAgentRulesTab")
        : t("reportGraph.rules.agentRulesTab");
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
            <Tag color={profileMode === "agent" ? "geekblue" : "cyan"}>
              {profileMode === "agent"
                ? t("reportGraph.rules.agentRulesTab")
                : t("reportGraph.rules.noAgentRulesTab")}
            </Tag>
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
            {profile.table_type ? (
              <Typography.Text type="secondary">
                {t("reportGraph.rules.tableType")}：{profile.table_type}
              </Typography.Text>
            ) : null}
            {profile.header_fingerprint ? (
              <Typography.Text type="secondary">
                {t("reportGraph.rules.headerFingerprint")}：
                <Typography.Text code>{profile.header_fingerprint.slice(0, 12)}</Typography.Text>
              </Typography.Text>
            ) : null}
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
            <Button
              icon={<EyeOutlined />}
              onClick={() =>
                setRuleTextPreview({
                  applicationMode: profile.application_mode,
                  checksum: profile.checksum,
                  content: profile.content,
                  fileTypes: profile.applicable_file_types,
                  format: profile.rule_format || "natural_language",
                  kind: "user",
                  mode: profileMode,
                  structured: profile.rule_format !== "natural_language",
                  title: profile.name,
                  version: profile.version,
                })
              }
              size="small"
            >
              {t("reportGraph.rules.previewTemplate")}
            </Button>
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
            {profile.rule_format === "adapter-v1" ? (
              <Button
                disabled={!canManage}
                loading={copyingId === profile.id}
                onClick={() => void copyProfile(profile)}
                size="small"
              >
                {t("reportGraph.rules.copyToOtherMode", { mode: otherModeLabel })}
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
            description={
              activeMode === "agent"
                ? t("reportGraph.rules.modeLibraryAgentHint")
                : t("reportGraph.rules.modeLibraryNoAgentHint")
            }
            message={t("reportGraph.rules.templateLockedModeHint", {
              mode:
                activeMode === "agent"
                  ? t("reportGraph.rules.agentRulesTab")
                  : t("reportGraph.rules.noAgentRulesTab"),
            })}
            showIcon
            type="info"
          />
          <Alert
            description={t("reportGraph.rules.priorityHint")}
            message={t("reportGraph.rules.priorityTitle")}
            showIcon
            type="info"
          />
          {effective ? (
            <Space align="start" wrap>
              {sourceTag(effective.source, t, activeMode)}
              <Typography.Text strong>{effective.name}</Typography.Text>
              <Typography.Text code>{effective.version}</Typography.Text>
              <Typography.Text type="secondary">
                {t("reportGraph.rules.checksum", {
                  checksum: effective.checksum.slice(0, 12),
                })}
              </Typography.Text>
              <Button
                icon={<EyeOutlined />}
                onClick={() =>
                  setRuleTextPreview({
                    checksum: effective.checksum,
                    content: effective.content,
                    format: effective.rule_format || "default",
                    kind: "effective",
                    mode: effective.rule_mode || activeMode,
                    showAuthoringGuide: activeMode === "agent",
                    structured: effective.rule_format === "structured-v1",
                    title:
                      activeMode === "agent"
                        ? t("reportGraph.rules.previewEffectiveRule")
                        : t("reportGraph.rules.previewSystemDefaultStrategy"),
                    version: effective.version,
                  })
                }
                size="small"
              >
                {activeMode === "agent"
                  ? t("reportGraph.rules.previewEffectiveRule")
                  : t("reportGraph.rules.previewSystemDefaultStrategy")}
              </Button>
            </Space>
          ) : null}
          <Collapse
            items={[
              {
                key: "defaults",
                label: t("reportGraph.rules.defaultAndTemplates"),
                children: (
                  <Space direction="vertical" size={14} style={{ width: "100%" }}>
                    <Alert
                      description={
                        activeMode === "agent"
                          ? t("reportGraph.rules.sharedDefaultDescription")
                          : t("reportGraph.rules.noAgentStrategyDescription")
                      }
                      message={
                        activeMode === "agent"
                          ? t("reportGraph.rules.sharedDefaultTitle")
                          : t("reportGraph.rules.noAgentStrategyTitle")
                      }
                      showIcon
                      type="info"
                    />
                    <Space direction="vertical" size={6} style={{ width: "100%" }}>
                      <Typography.Text strong>
                        {t("reportGraph.rules.builtinBehaviorTitle")}
                      </Typography.Text>
                      {defaultBehaviorRows.map((row) => (
                        <Space key={row.labelKey} size={8} wrap>
                          <Tag color="blue">{t(row.labelKey)}</Tag>
                          <Typography.Text type="secondary">{t(row.behaviorKey)}</Typography.Text>
                        </Space>
                      ))}
                    </Space>
                    {catalog?.default ? (
                      <Button
                        icon={<EyeOutlined />}
                        onClick={() =>
                          setRuleTextPreview({
                            checksum: catalog.default.checksum,
                            content: catalog.default.content,
                            format: catalog.default.rule_format || "default",
                            kind: "default",
                            mode: catalog.default.rule_mode || activeMode,
                            showAuthoringGuide: activeMode === "agent",
                            structured: catalog.default.rule_format === "structured-v1",
                            title:
                              activeMode === "agent"
                                ? t("reportGraph.rules.previewSystemDefaultRule")
                                : t("reportGraph.rules.previewSystemDefaultStrategy"),
                            version: catalog.default.version,
                          })
                        }
                        size="small"
                      >
                        {activeMode === "agent"
                          ? t("reportGraph.rules.previewSystemDefaultRule")
                          : t("reportGraph.rules.previewSystemDefaultStrategy")}
                      </Button>
                    ) : null}
                    <Alert
                      description={
                        activeMode === "agent"
                          ? t("reportGraph.rules.uploadFormatsAgent")
                          : t("reportGraph.rules.uploadFormatsNoAgent")
                      }
                      message={t("reportGraph.rules.currentModeOnlyTitle")}
                      showIcon
                      type="warning"
                    />
                    <Space direction="vertical" size={8} style={{ width: "100%" }}>
                      <Typography.Text strong>
                        {t("reportGraph.rules.referenceTemplatesTitle")}
                      </Typography.Text>
                      <Typography.Text type="secondary">
                        {t("reportGraph.rules.referenceTemplatesHint")}
                      </Typography.Text>
                      {referenceTemplates.map((template) => {
                        const category =
                          RULE_CATEGORIES.find((item) => item.key === template.category) ??
                          RULE_CATEGORIES[0];
                        const templateKey = template.key;
                        return (
                          <Card key={`${template.mode}-${template.category}`} size="small">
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
                                  <Tag color="blue">{t("reportGraph.rules.referenceTemplate")}</Tag>
                                  <Tag>
                                    {activeMode === "agent"
                                      ? t("reportGraph.rules.agentRulesTab")
                                      : t("reportGraph.rules.noAgentRulesTab")}
                                  </Tag>
                                </Space>
                                {template.file_types.length ? (
                                  <Typography.Text type="secondary">
                                    {t("reportGraph.rules.applicableTypes", {
                                      types: template.file_types.join(" / "),
                                    })}
                                  </Typography.Text>
                                ) : null}
                              </Space>
                              <Space wrap>
                                {templateKey && template.category !== "derivation" ? (
                                  <>
                                    {activeMode === "agent" ? (
                                      <Button
                                        icon={<DownloadOutlined />}
                                        loading={downloadingTemplate === `${templateKey}:md`}
                                        onClick={() => void downloadTemplate(templateKey, "md")}
                                        size="small"
                                        type="primary"
                                      >
                                        {t("reportGraph.rules.downloadNaturalTemplate")}
                                      </Button>
                                    ) : null}
                                    <Button
                                      icon={<DownloadOutlined />}
                                      loading={downloadingTemplate === `${templateKey}:yaml`}
                                      onClick={() => void downloadTemplate(templateKey, "yaml")}
                                      size="small"
                                    >
                                      {t("reportGraph.rules.downloadYaml")}
                                    </Button>
                                    <Button
                                      icon={<DownloadOutlined />}
                                      loading={downloadingTemplate === `${templateKey}:json`}
                                      onClick={() => void downloadTemplate(templateKey, "json")}
                                      size="small"
                                    >
                                      {t("reportGraph.rules.downloadJson")}
                                    </Button>
                                  </>
                                ) : templateKey ? (
                                  <Button
                                    icon={<DownloadOutlined />}
                                    loading={downloadingTemplate === `${templateKey}:yaml`}
                                    onClick={() => void downloadTemplate(templateKey, "yaml")}
                                    size="small"
                                  >
                                    {t("reportGraph.rules.downloadTemplate")}
                                  </Button>
                                ) : null}
                                <Button
                                  icon={<EyeOutlined />}
                                  loading={loadingPackage === template.category}
                                  onClick={() => void showRulePackage(template.category)}
                                  size="small"
                                >
                                  {t("reportGraph.rules.previewTemplate")}
                                </Button>
                                {template.category === "spreadsheet_table" ? (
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
                        );
                      })}
                    </Space>
                  </Space>
                ),
              },
              {
                key: "derivation",
                label: t("reportGraph.rules.derivationManagementTitle"),
                children: (
                  <Space direction="vertical" size={12} style={{ width: "100%" }}>
                    <Typography.Text type="secondary">
                      {t("reportGraph.rules.derivationManagementDescription")}
                    </Typography.Text>
                    <Space direction="vertical" size={4}>
                      <Typography.Text strong>
                        {t("reportGraph.rules.derivationHowToTitle")}
                      </Typography.Text>
                      <ol style={{ lineHeight: 1.8, margin: 0, paddingInlineStart: 20 }}>
                        <li>{t("reportGraph.rules.derivationStep1")}</li>
                        <li>{t("reportGraph.rules.derivationStep2")}</li>
                        <li>{t("reportGraph.rules.derivationStep3")}</li>
                      </ol>
                    </Space>
                    <Space wrap>
                      <Button
                        icon={<DownloadOutlined />}
                        loading={downloadingTemplate === "derivation:yaml"}
                        onClick={() => void downloadTemplate("derivation")}
                        size="small"
                      >
                        {t("reportGraph.rules.downloadDerivationTemplate")}
                      </Button>
                      <Button
                        loading={recomputingDerivation}
                        onClick={() => void recomputeDerivation()}
                        size="small"
                        type="primary"
                      >
                        {t("reportGraph.rules.recomputeDerivation")}
                      </Button>
                    </Space>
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
            accept={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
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
                {previewResult.rule.rule_mode ? (
                  <Tag>
                    {previewResult.rule.rule_mode === "agent"
                      ? t("reportGraph.rules.agentRulesTab")
                      : t("reportGraph.rules.noAgentRulesTab")}
                  </Tag>
                ) : null}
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
      <Modal
        destroyOnHidden
        footer={
          <Button onClick={() => setRuleTextPreview(null)} type="primary">
            {t("reportGraph.actions.close")}
          </Button>
        }
        onCancel={() => setRuleTextPreview(null)}
        open={Boolean(ruleTextPreview)}
        title={`${t("reportGraph.rules.previewTemplate")} · ${ruleTextPreview?.title ?? ""}`}
        width={820}
      >
        {ruleTextPreview ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Space wrap>
              <Tag color={ruleTextPreview.mode === "agent" ? "geekblue" : "cyan"}>
                {ruleTextPreview.mode === "agent"
                  ? t("reportGraph.rules.agentRulesTab")
                  : t("reportGraph.rules.noAgentRulesTab")}
              </Tag>
              <Tag>{ruleTextPreview.format}</Tag>
              {ruleTextPreview.applicationMode ? (
                <Tag>{ruleTextPreview.applicationMode}</Tag>
              ) : null}
              {ruleTextPreview.version ? <Tag>{ruleTextPreview.version}</Tag> : null}
              {ruleTextPreview.checksum ? (
                <Typography.Text code>{ruleTextPreview.checksum.slice(0, 12)}</Typography.Text>
              ) : null}
            </Space>
            {ruleTextPreview.fileTypes?.length ? (
              <Typography.Text type="secondary">
                {t("reportGraph.rules.applicableTypes", {
                  types: ruleTextPreview.fileTypes.join(" / "),
                })}
              </Typography.Text>
            ) : null}
            {ruleTextPreview.kind === "user" ? (
              <Alert
                message={t("reportGraph.rules.uploadedRulePreviewHint")}
                showIcon
                type="info"
              />
            ) : ruleTextPreview.showAuthoringGuide === false ? (
              <Alert
                description={t("reportGraph.rules.noAgentStrategyPreviewHint")}
                message={t("reportGraph.rules.noAgentStrategyTitle")}
                showIcon
                type="info"
              />
            ) : (
              <Alert
                description={
                  <ol style={{ margin: 0, paddingInlineStart: 20 }}>
                    <li>{t("reportGraph.rules.templateHowToStep1")}</li>
                    <li>{t("reportGraph.rules.templateHowToStep2")}</li>
                    <li>{t("reportGraph.rules.templateHowToStep3")}</li>
                    <li>{t("reportGraph.rules.templateHowToStep4")}</li>
                  </ol>
                }
                message={t("reportGraph.rules.templateHowToTitle")}
                showIcon
                type="info"
              />
            )}
            <Card size="small" title={t("reportGraph.rules.ruleContentTitle")}>
              <div className="report-extraction-rules__content">
                {ruleContent(ruleTextPreview.content, ruleTextPreview.structured)}
              </div>
            </Card>
          </Space>
        ) : null}
      </Modal>
      <Modal
        destroyOnHidden
        footer={
          <Space wrap>
            <Button onClick={() => setPackagePreview(null)}>
              {t("reportGraph.actions.close")}
            </Button>
            {packagePreview ? (
              <>
                {packagePreview.mode === "agent" && packagePreview.category !== "derivation" ? (
                  <Button
                    icon={<DownloadOutlined />}
                    onClick={() =>
                      void downloadTemplate(templateKeyForCategory(packagePreview.category), "md")
                    }
                    type="primary"
                  >
                    {t("reportGraph.rules.downloadNaturalTemplate")}
                  </Button>
                ) : null}
                <Button
                  icon={<DownloadOutlined />}
                  onClick={() =>
                    void downloadTemplate(templateKeyForCategory(packagePreview.category), "yaml")
                  }
                  type={packagePreview.mode === "no_agent" ? "primary" : "default"}
                >
                  {t("reportGraph.rules.downloadYaml")}
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  onClick={() =>
                    void downloadTemplate(templateKeyForCategory(packagePreview.category), "json")
                  }
                >
                  {t("reportGraph.rules.downloadJson")}
                </Button>
              </>
            ) : null}
          </Space>
        }
        onCancel={() => setPackagePreview(null)}
        open={Boolean(packagePreview)}
        title={`${t("reportGraph.rules.templatePackageTitle")} · ${packagePreview?.name ?? ""}`}
        width={900}
      >
        {packagePreview ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Alert
              description={
                <ol style={{ margin: 0, paddingInlineStart: 20 }}>
                  <li>{t("reportGraph.rules.templateHowToStep1")}</li>
                  <li>{t("reportGraph.rules.templateHowToStep2")}</li>
                  <li>{t("reportGraph.rules.templateHowToStep3")}</li>
                  <li>{t("reportGraph.rules.templateHowToStep4")}</li>
                </ol>
              }
              message={t("reportGraph.rules.templateHowToTitle")}
              showIcon
              type="info"
            />
            <Space wrap>
              <Tag color="blue">
                {packagePreview.mode === "agent"
                  ? t("reportGraph.rules.agentRulesTab")
                  : t("reportGraph.rules.noAgentRulesTab")}
              </Tag>
              <Tag>{packagePreview.rule_format}</Tag>
              <Tag>{packagePreview.adapter}</Tag>
              <Tag>
                {t("reportGraph.rules.sampleFile")}：{packagePreview.sample.filename}
              </Tag>
            </Space>
            <Typography.Paragraph>{packagePreview.description}</Typography.Paragraph>
            {packagePreview.recommended_name ? (
              <Alert
                description={
                  <Space direction="vertical" size={6}>
                    <Typography.Text>
                      {t("reportGraph.rules.recommendedName")}：
                      <Typography.Text strong>{packagePreview.recommended_name}</Typography.Text>
                    </Typography.Text>
                    {packagePreview.file_name_example ? (
                      <Typography.Text>
                        {t("reportGraph.rules.fileNameExample")}：
                        <Typography.Text code>{packagePreview.file_name_example}</Typography.Text>
                      </Typography.Text>
                    ) : null}
                    {packagePreview.fill_steps?.length ? (
                      <ol style={{ margin: 0, paddingInlineStart: 20 }}>
                        {packagePreview.fill_steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    ) : null}
                  </Space>
                }
                message={t("reportGraph.rules.namingAndFillGuide")}
                showIcon
                type="info"
              />
            ) : null}
            {packagePreview.expected_result ? (
              <Alert
                message={t("reportGraph.rules.expectedResult")}
                description={packagePreview.expected_result}
                showIcon
                type="success"
              />
            ) : null}
            <Card
              size="small"
              title={
                packagePreview.rule_format === "natural_language"
                  ? t("reportGraph.rules.naturalTemplateTitle")
                  : t("reportGraph.rules.unifiedTemplateTitle")
              }
            >
              <pre
                style={{
                  margin: 0,
                  maxHeight: 260,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                }}
              >
                {packagePreview.content}
              </pre>
            </Card>
            <Card size="small" title={t("reportGraph.rules.fieldGuide")}>
              <pre
                style={{
                  margin: 0,
                  maxHeight: 220,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                }}
              >
                {packagePreview.guide}
              </pre>
            </Card>
            {Object.keys(packagePreview.json_schema).length ? (
              <Card size="small" title={t("reportGraph.rules.jsonSchema")}>
                <pre
                  style={{
                    margin: 0,
                    maxHeight: 220,
                    overflow: "auto",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {JSON.stringify(packagePreview.json_schema, null, 2)}
                </pre>
              </Card>
            ) : null}
            <Card size="small" title={t("reportGraph.rules.sampleFile")}>
              <Typography.Text type="secondary">
                {packagePreview.sample.filename} · {packagePreview.sample.media_type} ·{" "}
                {packagePreview.sample.encoding}
              </Typography.Text>
              {packagePreview.sample.encoding === "utf-8" ? (
                <pre
                  style={{
                    margin: "8px 0 0",
                    maxHeight: 160,
                    overflow: "auto",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {packagePreview.sample.content}
                </pre>
              ) : null}
            </Card>
          </Space>
        ) : null}
      </Modal>
      <Modal
        destroyOnHidden
        footer={
          <Space>
            <Button onClick={() => setPendingNaturalUpload(null)}>
              {t("reportGraph.actions.cancel")}
            </Button>
            <Button loading={uploading} onClick={() => void confirmNaturalUpload()} type="primary">
              {t("reportGraph.rules.confirmUpload")}
            </Button>
          </Space>
        }
        onCancel={() => setPendingNaturalUpload(null)}
        open={Boolean(pendingNaturalUpload)}
        title={t("reportGraph.rules.chooseTargetCategoryTitle")}
        width={560}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert
            description={t("reportGraph.rules.chooseTargetCategoryHint")}
            showIcon
            type="info"
          />
          <Typography.Text>{pendingNaturalUpload?.name}</Typography.Text>
          <Select
            aria-label={t("reportGraph.rules.selectRuleCategory")}
            onChange={(value) => setNaturalUploadCategory(value as RuleCategory)}
            options={RULE_CATEGORIES.filter((item) => item.key !== "derivation").map((item) => ({
              value: item.key,
              label: t(item.labelKey),
            }))}
            style={{ width: "100%" }}
            value={naturalUploadCategory}
          />
        </Space>
      </Modal>
      <ReportExtractionRuleBuilderModal
        canManage={canManage}
        mode={activeMode}
        onClose={() => setBuilderOpen(false)}
        onSaved={async () => {
          await load();
          await onChanged?.();
        }}
        open={builderOpen}
      />
    </>
  );
}
