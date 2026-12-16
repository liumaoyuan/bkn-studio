/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  ApartmentOutlined,
  CloudUploadOutlined,
  FileTextOutlined,
  RobotOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { Alert, Button, Card, Form, Select, Space, Spin, Tag, Typography, Upload } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { REPORT_EXTRACTION_ACCEPTED_FILE_TYPES } from "@/modules/data-ingestion/lib/report-input-types";
import { UniformZipError, expandUniformZip } from "@/modules/data-ingestion/lib/uniform-zip";
import {
  ReportExtractionModeGuide,
  type ReportExtractionExecutionMode,
} from "@/modules/report-graph/components/ReportExtractionModeGuide";
import { reportExtractionBatchService } from "@/modules/report-graph/services/report-extraction-batch.service";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { ReportExtractionBatchResult } from "@/modules/report-graph/types/report-extraction-batch";
import type {
  ReportGraphCollection,
  ReportGraphRuleCatalog,
  ReportGraphRuleProfile,
  ReportRulePreview,
  ReportSummary,
} from "@/modules/report-graph/types/report-graph";

const MAX_BATCH_FILES = 20;
const IMAGE_SUFFIXES = new Set([".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"]);
const SHOOTING_SUFFIXES = new Set([".csv", ".xlsx", ".xlsm"]);
const DOCUMENT_SUFFIXES = new Set([".txt", ".md", ".docx", ".pdf"]);

type AdapterKey = "tabular" | "annotated_image" | "general" | "zip";
type ZipGroup = "document_group" | "tabular_group" | "media_group" | "mixed" | "unknown";
type ZipAnalysis = {
  group: ZipGroup;
  detail: string;
  fileTypes: readonly string[];
};

function fileAdapterKind(file: File): AdapterKey {
  const name = file.name.toLowerCase();
  const suffix = name.slice(name.lastIndexOf("."));
  if (suffix === ".zip") {
    return "zip";
  }
  if (SHOOTING_SUFFIXES.has(suffix)) {
    return "tabular";
  }
  if (IMAGE_SUFFIXES.has(suffix)) {
    return "annotated_image";
  }
  return "general";
}

function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function fileSuffix(file: File) {
  const name = file.name.toLowerCase();
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index) : "";
}

function zipGroupFromMembers(members: File[]): ZipGroup {
  const groups = new Set<ZipGroup>();
  for (const member of members) {
    const suffix = fileSuffix(member);
    if (SHOOTING_SUFFIXES.has(suffix)) {
      groups.add("tabular_group");
    } else if (IMAGE_SUFFIXES.has(suffix)) {
      groups.add("media_group");
    } else if (DOCUMENT_SUFFIXES.has(suffix)) {
      groups.add("document_group");
    }
  }
  return groups.size === 1 ? [...groups][0] : "mixed";
}

function zipAnalysisKey(file: File) {
  return fileKey(file);
}

function profileApplicableFileTypes(profile: ReportGraphRuleProfile): Set<string> {
  const raw = profile.applicable_file_types ?? profile.metadata?.applicable_file_types;
  if (Array.isArray(raw) && raw.length) {
    return new Set(
      raw
        .filter((item): item is string => typeof item === "string")
        .map((item) => {
          const normalized = item.toLowerCase();
          return normalized.startsWith(".") ? normalized : `.${normalized}`;
        })
        .filter((item) => item !== ".zip"),
    );
  }
  const adapter = profileAdapter(profile);
  if (adapter === "annotated_image") {
    return IMAGE_SUFFIXES;
  }
  if (adapter === "shooting_bulletin" || adapter === "spreadsheet_table") {
    return SHOOTING_SUFFIXES;
  }
  return DOCUMENT_SUFFIXES;
}

function metadataRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function previewHeaderSummary(metadata: Record<string, unknown>) {
  const entries = metadata.recognized_headers;
  if (!Array.isArray(entries)) {
    return "";
  }
  return entries
    .map((entry) => {
      const record = metadataRecord(entry);
      const headers = Array.isArray(record.headers)
        ? record.headers.filter((item): item is string => typeof item === "string")
        : [];
      const prefix = [record.file, record.sheet].filter(Boolean).join("#");
      return headers.length ? `${prefix ? `${prefix}: ` : ""}${headers.join("、")}` : "";
    })
    .filter(Boolean)
    .join("；");
}

function previewMappedColumns(metadata: Record<string, unknown>) {
  const mapped = metadataRecord(metadata.mapped_columns);
  return Object.entries(mapped)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string")
    .map(([key, value]) => `${key}→${value}`)
    .join("、");
}

function previewMissingColumns(metadata: Record<string, unknown>) {
  return Array.isArray(metadata.missing_columns)
    ? metadata.missing_columns.filter((item): item is string => typeof item === "string").join("、")
    : "";
}

function profileAdapter(profile: ReportGraphRuleProfile): string {
  const value = profile.adapter ?? profile.metadata?.adapter;
  return typeof value === "string" ? value : "";
}

function profileCompatibleWithFiles(
  profile: ReportGraphRuleProfile,
  files: File[],
  zipAnalysis: Record<string, ZipAnalysis> = {},
): boolean {
  if (!files.length) {
    return true;
  }
  const adapter = profileAdapter(profile);
  const applicableFileTypes = profileApplicableFileTypes(profile);
  for (const file of files) {
    const kind = fileAdapterKind(file);
    if (kind === "zip") {
      const analysis = zipAnalysis[zipAnalysisKey(file)];
      if (!analysis || analysis.group === "unknown") {
        continue;
      }
      if (analysis.group === "mixed") {
        return false;
      }
      if (analysis.group === "tabular_group") {
        if (adapter !== "shooting_bulletin" && adapter !== "spreadsheet_table") {
          return false;
        }
      } else if (analysis.group === "media_group") {
        if (adapter !== "annotated_image") {
          return false;
        }
      } else if (analysis.group === "document_group") {
        if (adapter) {
          return false;
        }
      }
      if (
        analysis.fileTypes.length &&
        analysis.fileTypes.some((suffix) => !applicableFileTypes.has(suffix))
      ) {
        return false;
      }
      continue;
    }
    if (!applicableFileTypes.has(fileSuffix(file))) {
      return false;
    }
    if (!adapter) {
      if (kind !== "general") {
        return false;
      }
    } else if (adapter === "shooting_bulletin" || adapter === "spreadsheet_table") {
      if (kind !== "tabular") {
        return false;
      }
    } else if (adapter === "annotated_image") {
      if (kind !== "annotated_image") {
        return false;
      }
    } else {
      return false;
    }
  }
  return true;
}

export function ReportExtractionImportPanel({
  spaceId,
  spaceName,
  canUseAgent,
  onOpenAgent,
  onOpenReportGraph,
}: {
  spaceId: string;
  spaceName: string;
  canUseAgent: boolean;
  onOpenAgent: () => void;
  onOpenReportGraph: (graphId: string, reportId: string) => void;
}) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const requestedMode =
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("mode");
  const requestedGraphId =
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.search).get("graphId")?.trim() || "";
  const initialMode: ReportExtractionExecutionMode =
    requestedMode === "agent" || requestedMode === "no_agent"
      ? requestedMode
      : canUseAgent
        ? "agent"
        : "no_agent";
  const [mode, setMode] = useState<ReportExtractionExecutionMode>(initialMode);
  const [graphs, setGraphs] = useState<ReportGraphCollection[]>([]);
  const [graphId, setGraphId] = useState("");
  const [ruleCatalog, setRuleCatalog] = useState<ReportGraphRuleCatalog | null>(null);
  const [ruleProfileId, setRuleProfileId] = useState("");
  const [loadingRules, setLoadingRules] = useState(false);
  const [uploadingRule, setUploadingRule] = useState(false);
  const [downloadingRule, setDownloadingRule] = useState<"" | "yaml" | "json">("");
  const [downloadingAdapterRule, setDownloadingAdapterRule] = useState(false);
  const [previewingRule, setPreviewingRule] = useState(false);
  const [rulePreview, setRulePreview] = useState<ReportRulePreview | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [zipAnalysis, setZipAnalysis] = useState<Record<string, ZipAnalysis>>({});
  const [documentOperation, setDocumentOperation] = useState<"new" | "update">("new");
  const [targetReportId, setTargetReportId] = useState("");
  const [reportOptions, setReportOptions] = useState<ReportSummary[]>([]);
  const [loadingGraphs, setLoadingGraphs] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReportExtractionBatchResult | null>(null);
  const graphRequestIdRef = useRef(0);
  const ruleRequestIdRef = useRef(0);
  const spaceIdRef = useRef(spaceId);

  useEffect(() => {
    spaceIdRef.current = spaceId;
    setResult(null);
  }, [spaceId]);

  const loadGraphs = useCallback(async () => {
    const requestId = ++graphRequestIdRef.current;
    if (!spaceId) {
      setGraphs([]);
      setGraphId("");
      return;
    }
    setLoadingGraphs(true);
    setError("");
    try {
      reportGraphService.setActiveSpace(spaceId);
      const items = await reportGraphService.listGraphCollections();
      if (requestId !== graphRequestIdRef.current || spaceIdRef.current !== spaceId) {
        return;
      }
      const active = items.filter((item) => item.status === "active");
      setGraphs(active);
      setGraphId(
        (current) =>
          (active.some((item) => item.id === current) ? current : "") ||
          (active.some((item) => item.id === requestedGraphId) ? requestedGraphId : "") ||
          active.find((item) => item.is_default)?.id ||
          active[0]?.id ||
          "",
      );
    } catch (cause) {
      if (requestId === graphRequestIdRef.current) {
        setError(extractRequestErrorMessage(cause));
      }
    } finally {
      if (requestId === graphRequestIdRef.current) {
        setLoadingGraphs(false);
      }
    }
  }, [requestedGraphId, spaceId]);

  useEffect(() => {
    void loadGraphs();
  }, [loadGraphs]);

  const loadRules = useCallback(async () => {
    const requestId = ++ruleRequestIdRef.current;
    if (!spaceId) {
      setRuleCatalog(null);
      setRuleProfileId("");
      return;
    }
    setLoadingRules(true);
    try {
      reportGraphService.setActiveSpace(spaceId);
      const catalog = await reportGraphService.getRules();
      if (requestId !== ruleRequestIdRef.current || spaceIdRef.current !== spaceId) {
        return;
      }
      setRuleCatalog(catalog);
      setRuleProfileId((current) =>
        catalog.user_profiles.some(
          (profile) => profile.id === current && profile.no_agent_compatible,
        )
          ? current
          : "",
      );
    } catch (cause) {
      if (requestId === ruleRequestIdRef.current) {
        setError(extractRequestErrorMessage(cause));
      }
    } finally {
      if (requestId === ruleRequestIdRef.current) {
        setLoadingRules(false);
      }
    }
  }, [spaceId]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  useEffect(() => {
    const zipFiles = files.filter((file) => fileAdapterKind(file) === "zip");
    if (!zipFiles.length) {
      setZipAnalysis({});
      return;
    }
    let cancelled = false;
    void Promise.all(
      zipFiles.map(async (file) => {
        try {
          const members = await expandUniformZip(file);
          return [
            zipAnalysisKey(file),
            {
              group: zipGroupFromMembers(members),
              detail: "",
              fileTypes: members.map(fileSuffix),
            },
          ] as const;
        } catch (cause) {
          const code = cause instanceof UniformZipError ? cause.code : "";
          return [
            zipAnalysisKey(file),
            {
              group: code === "mixed_types" ? "mixed" : "unknown",
              detail: cause instanceof Error ? cause.message : String(cause),
              fileTypes: [],
            },
          ] as const;
        }
      }),
    ).then((entries) => {
      if (!cancelled) {
        const next: Record<string, ZipAnalysis> = {};
        for (const [key, value] of entries) {
          next[key] = value;
        }
        setZipAnalysis(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [files]);

  useEffect(() => {
    if (!spaceId || !graphId || documentOperation !== "update") {
      setReportOptions([]);
      setTargetReportId("");
      return;
    }
    let cancelled = false;
    reportGraphService.setActiveSpace(spaceId);
    reportGraphService.setActiveGraph(graphId);
    void reportGraphService
      .listReports({ page: 1, pageSize: 200 })
      .then((page) => {
        if (!cancelled) {
          setReportOptions(page.entries);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(extractRequestErrorMessage(cause));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [documentOperation, graphId, spaceId]);

  const selectMode = useCallback((nextMode: ReportExtractionExecutionMode) => {
    setMode(nextMode);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("mode", nextMode);
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);

  useEffect(() => {
    if (!canUseAgent && mode === "agent") {
      selectMode("no_agent");
    }
  }, [canUseAgent, mode, selectMode]);

  async function submitNoAgent() {
    if (!files.length) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.fileRequired"));
      return;
    }
    if (!graphId) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.graphRequired"));
      return;
    }
    if (files.some((file) => zipAnalysis[zipAnalysisKey(file)]?.group === "mixed")) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.mixedZipNotSupported"));
      return;
    }
    if (documentOperation === "update" && files.length !== 1) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.updateSingleFile"));
      return;
    }
    if (documentOperation === "update" && !targetReportId) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.updateTargetRequired"));
      return;
    }
    setSubmitting(true);
    setError("");
    const submittedSpaceId = spaceId;
    const submittedGraphId = graphId;
    try {
      const response = await reportExtractionBatchService.submit(
        files,
        submittedGraphId,
        ruleProfileId,
        documentOperation === "update" ? targetReportId : "",
      );
      if (spaceIdRef.current !== submittedSpaceId) {
        return;
      }
      setResult(response);
      setFiles([]);
      message.success(t("dataIngestion.reportExtractionModes.noAgent.submitted"));
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  }

  async function uploadStructuredRule(file: File) {
    setUploadingRule(true);
    setError("");
    try {
      const uploaded = await reportGraphService.uploadRule(file);
      await loadRules();
      if (uploaded.no_agent_compatible) {
        setRuleProfileId(uploaded.id);
      }
      message.success(t("dataIngestion.reportExtractionModes.noAgent.ruleUploaded"));
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setUploadingRule(false);
    }
    return Upload.LIST_IGNORE;
  }

  async function downloadRuleTemplate(ruleFormat: "yaml" | "json") {
    setDownloadingRule(ruleFormat);
    try {
      const template = await reportGraphService.getRuleTemplate(ruleFormat);
      const blob = new Blob([template.content], {
        type: ruleFormat === "json" ? "application/json" : "application/yaml",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = template.filename;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setDownloadingRule("");
    }
  }

  const allStructuredRules = useMemo(
    () => ruleCatalog?.user_profiles.filter((profile) => profile.no_agent_compatible) ?? [],
    [ruleCatalog],
  );
  const structuredRules = useMemo(() => allStructuredRules, [allStructuredRules]);
  const selectedRule = structuredRules.find((profile) => profile.id === ruleProfileId);
  const defaultRule = ruleCatalog?.default;
  const selectedRuleAdapter = selectedRule ? profileAdapter(selectedRule) : "";
  const mixedZipFiles = files.filter(
    (file) => zipAnalysis[zipAnalysisKey(file)]?.group === "mixed",
  );

  useEffect(() => {
    setRulePreview(null);
    if (
      ruleProfileId &&
      !structuredRules.some(
        (profile) =>
          profile.id === ruleProfileId && profileCompatibleWithFiles(profile, files, zipAnalysis),
      )
    ) {
      setRuleProfileId("");
    }
  }, [files, ruleProfileId, structuredRules, zipAnalysis]);

  const ruleAdapterLabel = (profile: ReportGraphRuleProfile) => {
    const adapter = profileAdapter(profile);
    if (adapter === "shooting_bulletin") {
      return t("dataIngestion.reportExtractionModes.noAgent.adapterShootingBulletin");
    }
    if (adapter === "annotated_image") {
      return t("dataIngestion.reportExtractionModes.noAgent.adapterAnnotatedImage");
    }
    if (adapter === "spreadsheet_table") {
      return t("dataIngestion.reportExtractionModes.noAgent.adapterSpreadsheetTable");
    }
    return t("dataIngestion.reportExtractionModes.noAgent.adapterGeneral");
  };

  const triggerDownload = (filename: string, content: string, mediaType: string) => {
    const blob = new Blob([content], { type: mediaType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  async function downloadAdapterRuleTemplate() {
    setDownloadingAdapterRule(true);
    setError("");
    try {
      const kinds = files.map(fileAdapterKind);
      const adapter =
        selectedRuleAdapter === "shooting_bulletin" ||
        selectedRuleAdapter === "annotated_image" ||
        selectedRuleAdapter === "spreadsheet_table"
          ? selectedRuleAdapter
          : kinds.length > 0 && kinds.every((kind) => kind === "annotated_image" || kind === "zip")
            ? "annotated_image"
            : "shooting_bulletin";
      const template = await reportGraphService.getAdapterRuleTemplate(adapter, "yaml");
      triggerDownload(template.filename, template.content, "application/yaml");
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
    } finally {
      setDownloadingAdapterRule(false);
    }
  }

  async function previewSelectedRule() {
    if (!ruleProfileId || !selectedRuleAdapter || files.length !== 1) {
      message.warning(t("dataIngestion.reportExtractionModes.noAgent.previewNoAdapter"));
      return;
    }
    setPreviewingRule(true);
    setError("");
    try {
      const preview = await reportGraphService.previewRule(files[0], ruleProfileId);
      setRulePreview(preview);
    } catch (cause) {
      setError(extractRequestErrorMessage(cause));
      setRulePreview(null);
    } finally {
      setPreviewingRule(false);
    }
  }

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <ReportExtractionModeGuide currentMode={mode} onSelect={selectMode} selectable />
      {mode === "agent" ? (
        <Card
          extra={
            <Button
              disabled={!canUseAgent}
              icon={<RobotOutlined />}
              onClick={onOpenAgent}
              type="primary"
            >
              {t("dataIngestion.reportExtractionModes.agent.open")}
            </Button>
          }
          title={t("dataIngestion.reportExtractionModes.agent.title")}
        >
          <Space direction="vertical" size={12}>
            <Alert
              description={t("dataIngestion.reportExtractionModes.agent.pageHint")}
              message={t("dataIngestion.reportExtractionModes.agent.pageTitle")}
              showIcon
              type="info"
            />
            <Space direction="vertical" size={4}>
              <Typography.Text>
                {t("reportGraph.space.label")}：{spaceName || spaceId}
              </Typography.Text>
              <Typography.Text>
                {t("reportGraph.graphCollection.label")}：
                {t("dataIngestion.reportExtractionModes.agent.selectOnPage")}
              </Typography.Text>
              <Typography.Text>
                {t("dataIngestion.reportExtractionModes.ruleLabel")}：
                {t("dataIngestion.reportExtractionModes.agent.rules")}
              </Typography.Text>
            </Space>
          </Space>
        </Card>
      ) : (
        <Card
          loading={loadingGraphs}
          title={
            <Space>
              <ApartmentOutlined />
              <span>{t("dataIngestion.reportExtractionModes.noAgent.formTitle")}</span>
            </Space>
          }
        >
          <Form layout="vertical">
            <Form.Item label={t("reportGraph.space.label")}>
              <Typography.Text>{spaceName || spaceId}</Typography.Text>
            </Form.Item>
            <Form.Item label={t("reportGraph.graphCollection.label")} required>
              <Select
                onChange={(value) => {
                  setGraphId(value);
                  setResult(null);
                }}
                options={graphs.map((graph) => ({
                  label: t("reportGraph.graphCollection.option", {
                    name: graph.name,
                    count: graph.report_count,
                  }),
                  value: graph.id,
                }))}
                placeholder={t("reportGraph.graphCollection.placeholder")}
                value={graphId || undefined}
              />
            </Form.Item>
            <Form.Item label={t("dataIngestion.reportExtractionModes.noAgent.documentOperation")}>
              <Select
                onChange={(value: "new" | "update") => {
                  setDocumentOperation(value);
                  setTargetReportId("");
                  setResult(null);
                }}
                options={[
                  {
                    label: t("dataIngestion.reportExtractionModes.noAgent.operationNew"),
                    value: "new",
                  },
                  {
                    label: t("dataIngestion.reportExtractionModes.noAgent.operationUpdate"),
                    value: "update",
                  },
                ]}
                value={documentOperation}
              />
            </Form.Item>
            {documentOperation === "update" ? (
              <Form.Item
                extra={t("dataIngestion.reportExtractionModes.noAgent.updateTargetHint")}
                label={t("dataIngestion.reportExtractionModes.noAgent.updateTarget")}
                required
              >
                <Select
                  onChange={setTargetReportId}
                  optionFilterProp="label"
                  options={reportOptions.map((report) => ({
                    label: `${report.title} · ${report.id}`,
                    value: report.id,
                  }))}
                  placeholder={t(
                    "dataIngestion.reportExtractionModes.noAgent.updateTargetPlaceholder",
                  )}
                  showSearch
                  value={targetReportId || undefined}
                />
              </Form.Item>
            ) : null}
            <Form.Item label={t("dataIngestion.reportExtractionModes.noAgent.rulePicker")}>
              <Space direction="vertical" size={8} style={{ width: "100%" }}>
                <Select
                  allowClear
                  loading={loadingRules}
                  options={[
                    {
                      label: t("dataIngestion.reportExtractionModes.noAgent.defaultRuleOption"),
                      value: "",
                    },
                    ...structuredRules.map((profile) => {
                      const compatible = profileCompatibleWithFiles(profile, files, zipAnalysis);
                      return {
                        disabled: !compatible,
                        label: `${profile.name} · ${ruleAdapterLabel(profile)} · ${
                          profile.application_mode || "extend"
                        }${compatible ? "" : ` · ${t("dataIngestion.reportExtractionModes.noAgent.incompatibleRule")}`}`,
                        value: profile.id,
                      };
                    }),
                  ]}
                  placeholder={t("dataIngestion.reportExtractionModes.noAgent.defaultRuleOption")}
                  style={{ width: "100%" }}
                  value={ruleProfileId}
                  onChange={(value) => {
                    setRuleProfileId(value || "");
                    setResult(null);
                  }}
                />
                <Space wrap>
                  <Upload
                    accept=".json,.yaml,.yml"
                    beforeUpload={(file) => uploadStructuredRule(file)}
                    disabled={uploadingRule}
                    maxCount={1}
                    showUploadList={false}
                  >
                    <Button icon={<UploadOutlined />} loading={uploadingRule}>
                      {t("dataIngestion.reportExtractionModes.noAgent.uploadRule")}
                    </Button>
                  </Upload>
                  <Button
                    loading={downloadingRule === "yaml"}
                    onClick={() => void downloadRuleTemplate("yaml")}
                  >
                    {t("dataIngestion.reportExtractionModes.noAgent.downloadYamlRule")}
                  </Button>
                  <Button
                    loading={downloadingRule === "json"}
                    onClick={() => void downloadRuleTemplate("json")}
                  >
                    {t("dataIngestion.reportExtractionModes.noAgent.downloadJsonRule")}
                  </Button>
                  <Button
                    loading={downloadingAdapterRule}
                    onClick={() => void downloadAdapterRuleTemplate()}
                  >
                    {t("dataIngestion.reportExtractionModes.noAgent.downloadAdapterRule")}
                  </Button>
                  <Button
                    disabled={!selectedRuleAdapter || files.length !== 1}
                    loading={previewingRule}
                    onClick={() => void previewSelectedRule()}
                  >
                    {previewingRule
                      ? t("dataIngestion.reportExtractionModes.noAgent.previewingRule")
                      : t("dataIngestion.reportExtractionModes.noAgent.previewRule")}
                  </Button>
                </Space>
                <Typography.Text type="secondary">
                  {t("dataIngestion.reportExtractionModes.noAgent.rulePickerHint")}
                </Typography.Text>
              </Space>
            </Form.Item>
            <Form.Item label={t("dataIngestion.reportExtractionModes.noAgent.file")}>
              <Upload.Dragger
                accept={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
                beforeUpload={(nextFile) => {
                  setFiles((current) => {
                    if (
                      current.length >= MAX_BATCH_FILES ||
                      current.some(
                        (item) =>
                          item.name === nextFile.name &&
                          item.size === nextFile.size &&
                          item.lastModified === nextFile.lastModified,
                      )
                    ) {
                      return current;
                    }
                    return [...current, nextFile];
                  });
                  setResult(null);
                  return Upload.LIST_IGNORE;
                }}
                disabled={submitting}
                multiple
                showUploadList={false}
              >
                <p className="ant-upload-drag-icon">
                  <CloudUploadOutlined />
                </p>
                <p className="ant-upload-text">
                  {t("dataIngestion.reportExtractionModes.noAgent.uploadHint")}
                </p>
                <p className="ant-upload-hint">
                  {t("dataIngestion.reportExtractionModes.noAgent.batchHint", {
                    count: MAX_BATCH_FILES,
                  })}
                </p>
              </Upload.Dragger>
              {files.length ? (
                <Space direction="vertical" size={4} style={{ marginTop: 10, width: "100%" }}>
                  {files.map((selected, index) => (
                    <Space key={`${selected.name}-${selected.lastModified}-${index}`} wrap>
                      <FileTextOutlined />
                      <Typography.Text>{selected.name}</Typography.Text>
                      <Typography.Text type="secondary">
                        {(selected.size / 1024).toFixed(1)} KB
                      </Typography.Text>
                      <Button
                        danger
                        onClick={() =>
                          setFiles((current) =>
                            current.filter((_, currentIndex) => currentIndex !== index),
                          )
                        }
                        size="small"
                        type="link"
                      >
                        {t("dataIngestion.actions.remove")}
                      </Button>
                    </Space>
                  ))}
                </Space>
              ) : null}
            </Form.Item>
            {mixedZipFiles.length ? (
              <Alert
                description={t("dataIngestion.reportExtractionModes.noAgent.mixedZipDescription", {
                  files: mixedZipFiles.map((file) => file.name).join("、"),
                })}
                message={t("dataIngestion.reportExtractionModes.noAgent.mixedZipTitle")}
                showIcon
                style={{ marginBottom: 12 }}
                type="error"
              />
            ) : null}
            <Alert
              description={t("dataIngestion.reportExtractionModes.noAgent.ruleNotice")}
              message={t("dataIngestion.reportExtractionModes.noAgent.ruleNoticeTitle")}
              showIcon
              type="warning"
            />
            <Card
              size="small"
              style={{ marginTop: 12 }}
              title={t("dataIngestion.reportExtractionModes.noAgent.ruleCardTitle")}
            >
              <Space direction="vertical" size={4}>
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.noAgent.ruleProfile")}：
                  <Typography.Text code>
                    {selectedRule?.name ||
                      defaultRule?.name ||
                      t("dataIngestion.reportExtractionModes.noAgent.ruleProfileValue")}
                  </Typography.Text>
                </Typography.Text>
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.noAgent.ruleApplication")}：
                  {selectedRule?.application_mode === "replace"
                    ? t("dataIngestion.reportExtractionModes.noAgent.ruleApplicationReplace")
                    : selectedRule
                      ? t("dataIngestion.reportExtractionModes.noAgent.ruleApplicationExtend")
                      : t("dataIngestion.reportExtractionModes.noAgent.ruleApplicationDefault")}
                </Typography.Text>
                {selectedRule ? (
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.ruleChecksum")}：
                    <Typography.Text code>{selectedRule.checksum.slice(0, 12)}</Typography.Text>
                  </Typography.Text>
                ) : null}
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.noAgent.engineVersion")}：
                  <Typography.Text code>
                    {selectedRule
                      ? `structured-rules-${selectedRule.schema_version || "1"}`
                      : t("dataIngestion.reportExtractionModes.noAgent.engineVersionValue")}
                  </Typography.Text>
                </Typography.Text>
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.noAgent.supportedEntities")}：
                  {t("dataIngestion.reportExtractionModes.noAgent.supportedEntitiesValue")}
                </Typography.Text>
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.noAgent.supportedRelations")}：
                  {t("dataIngestion.reportExtractionModes.noAgent.supportedRelationsValue")}
                </Typography.Text>
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.noAgent.supportedEvents")}：
                  {t("dataIngestion.reportExtractionModes.noAgent.supportedEventsValue")}
                </Typography.Text>
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.noAgent.ocr")}：
                  {t("dataIngestion.reportExtractionModes.noAgent.ocrValue")}
                </Typography.Text>
              </Space>
            </Card>
            {rulePreview ? (
              <Card
                size="small"
                style={{ marginTop: 12 }}
                title={t("dataIngestion.reportExtractionModes.noAgent.previewResult")}
              >
                <Space direction="vertical" size={6} style={{ width: "100%" }}>
                  <Space wrap>
                    <Tag color="blue">
                      {rulePreview.rule.adapter} · {rulePreview.rule.application_mode}
                    </Tag>
                    <Tag>
                      {t("dataIngestion.reportExtractionModes.noAgent.previewEvents")}{" "}
                      {rulePreview.counts.events}
                    </Tag>
                    {rulePreview.counts.entities !== undefined ? (
                      <Tag>
                        {t("dataIngestion.reportExtractionModes.noAgent.previewEntities")}{" "}
                        {rulePreview.counts.entities}
                      </Tag>
                    ) : null}
                    <Tag>
                      {t("dataIngestion.reportExtractionModes.noAgent.previewMentions")}{" "}
                      {rulePreview.counts.mentions}
                    </Tag>
                    <Tag>
                      {t("dataIngestion.reportExtractionModes.noAgent.previewRelations")}{" "}
                      {rulePreview.counts.relations}
                    </Tag>
                    {rulePreview.counts.dedup !== undefined ? (
                      <Tag>
                        {t("dataIngestion.reportExtractionModes.noAgent.previewDedup")}{" "}
                        {rulePreview.counts.dedup}
                      </Tag>
                    ) : null}
                    {rulePreview.counts.skipped_rows !== undefined ? (
                      <Tag>
                        {t("dataIngestion.reportExtractionModes.noAgent.previewSkippedRows")}{" "}
                        {rulePreview.counts.skipped_rows}
                      </Tag>
                    ) : null}
                    <Typography.Text code>{rulePreview.rule.checksum.slice(0, 12)}</Typography.Text>
                  </Space>
                  {previewHeaderSummary(rulePreview.metadata) ? (
                    <Typography.Text type="secondary">
                      {t("dataIngestion.reportExtractionModes.noAgent.previewRecognizedHeaders")}：
                      {previewHeaderSummary(rulePreview.metadata)}
                    </Typography.Text>
                  ) : null}
                  {previewMappedColumns(rulePreview.metadata) ? (
                    <Typography.Text type="secondary">
                      {t("dataIngestion.reportExtractionModes.noAgent.previewMappedColumns")}：
                      {previewMappedColumns(rulePreview.metadata)}
                    </Typography.Text>
                  ) : null}
                  {previewMissingColumns(rulePreview.metadata) ? (
                    <Typography.Text type="warning">
                      {t("dataIngestion.reportExtractionModes.noAgent.previewMissingColumns")}：
                      {previewMissingColumns(rulePreview.metadata)}
                    </Typography.Text>
                  ) : null}
                  {rulePreview.warnings.slice(0, 5).map((warning, index) => (
                    <Typography.Text key={`${warning.code || "warning"}-${index}`} type="warning">
                      {warning.code || "warning"}：{warning.message || ""}
                    </Typography.Text>
                  ))}
                  {rulePreview.samples.slice(0, 3).map((sample) => (
                    <div key={sample.record_id}>
                      <Typography.Text strong>{sample.title}</Typography.Text>
                      {sample.location_key ? (
                        <Tag style={{ marginLeft: 8 }} color="cyan">
                          {sample.location_key}
                        </Tag>
                      ) : null}
                      <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
                        {sample.mentions.map((item) => item.surface).join("、")}
                      </Typography.Text>
                    </div>
                  ))}
                </Space>
              </Card>
            ) : null}
            {error ? (
              <Alert
                message={t("dataIngestion.reportExtractionModes.noAgent.failed")}
                description={error}
                showIcon
                style={{ marginTop: 12 }}
                type="error"
              />
            ) : null}
            <Space style={{ marginTop: 16 }} wrap>
              <Button
                disabled={!files.length || !graphId || submitting || mixedZipFiles.length > 0}
                loading={submitting}
                onClick={() => void submitNoAgent()}
                type="primary"
              >
                {t("dataIngestion.reportExtractionModes.noAgent.submit")}
              </Button>
              <Button icon={<ApartmentOutlined />} onClick={() => void loadGraphs()}>
                {t("reportGraph.graphCollection.refresh")}
              </Button>
            </Space>
          </Form>
          {result ? (
            <Card
              size="small"
              style={{ marginTop: 16 }}
              title={t("dataIngestion.reportExtractionModes.noAgent.taskTitle")}
            >
              <Space direction="vertical" size={4}>
                <Typography.Text>
                  Batch ID：<Typography.Text code>{result.batch_id}</Typography.Text>
                </Typography.Text>
                <Typography.Text>
                  {t("dataIngestion.reportExtractionModes.noAgent.queueBoundary", {
                    files: result.max_files,
                    concurrency: result.concurrency,
                  })}
                </Typography.Text>
                {result.rule ? (
                  <Typography.Text>
                    {t("dataIngestion.reportExtractionModes.noAgent.resultRule")}：
                    <Typography.Text code>{result.rule.version}</Typography.Text>
                    {" · "}
                    {result.rule.application_mode}
                  </Typography.Text>
                ) : null}
                {result.items.map((item) => (
                  <Space key={`${item.index}-${item.filename}`} wrap>
                    <Tag color={item.status === "accepted" ? "green" : "red"}>{item.status}</Tag>
                    <Typography.Text>{item.filename}</Typography.Text>
                    {item.run_id ? <Typography.Text code>{item.run_id}</Typography.Text> : null}
                    {item.error ? (
                      <Typography.Text type="danger">{item.error}</Typography.Text>
                    ) : null}
                  </Space>
                ))}
              </Space>
              <Button
                icon={<ApartmentOutlined />}
                onClick={() => {
                  const first = result.items.find((item) => item.status === "accepted");
                  if (first) {
                    onOpenReportGraph(graphId, first.report_id);
                  }
                }}
                type="link"
              >
                {t("dataIngestion.reportExtractionModes.noAgent.openResult")}
              </Button>
            </Card>
          ) : null}
        </Card>
      )}
      {mode === "no_agent" && loadingGraphs && !graphs.length ? (
        <Space>
          <Spin size="small" />
          <Typography.Text type="secondary">
            {t("dataIngestion.reportExtractionModes.noAgent.loadingGraphs")}
          </Typography.Text>
        </Space>
      ) : null}
    </Space>
  );
}
