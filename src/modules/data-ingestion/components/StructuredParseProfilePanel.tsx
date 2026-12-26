/*
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { CopyOutlined, ReloadOutlined, SaveOutlined } from "@ant-design/icons";
import { Alert, Button, Divider, Input, Select, Space, Tag, Typography } from "antd";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import i18n from "@/app/locales/i18n";
import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { dataIngestionService } from "@/modules/data-ingestion/services/data-ingestion.service";
import type {
  DataIngestionInspection,
  DataIngestionStructuredFormat,
  DataIngestionStructuredProfile,
  DataIngestionStructuredProfileConfig,
} from "@/modules/data-ingestion/types/data-ingestion";

const { Text } = Typography;

export interface AppliedStructuredProfile {
  profileId?: string;
  profileVersion?: number;
  profileName?: string;
  config: DataIngestionStructuredProfileConfig;
  inspection: DataIngestionInspection;
}

type StructuredParseProfilePanelProps = {
  file: File;
  inspection: DataIngestionInspection;
  profileId?: string;
  profileVersion?: number;
  profileName?: string;
  config?: DataIngestionStructuredProfileConfig;
  onApplied: (value: AppliedStructuredProfile) => void;
};

function scalarText(value: unknown, fallback = ""): string {
  if (typeof value === "string") {
    return value || fallback;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null || value === undefined) {
    return fallback;
  }
  try {
    return JSON.stringify(value) || fallback;
  } catch {
    return fallback;
  }
}

function defaultConfig(inspection: DataIngestionInspection): DataIngestionStructuredProfileConfig {
  const existing = inspection.parse_plan?.structured_profile;
  const metadata =
    inspection.metadata && typeof inspection.metadata === "object" ? inspection.metadata : {};
  const detectedFormat = (existing?.format ||
    scalarText(metadata.format) ||
    "auto") as DataIngestionStructuredFormat;
  return {
    format: detectedFormat,
    record_path:
      existing?.record_path ||
      inspection.parse_plan?.record_path ||
      scalarText(metadata.record_path),
    context_fields: existing?.context_fields || {},
    expand_paths: existing?.expand_paths || [],
    object_paths: existing?.object_paths || [],
    collection_paths: existing?.collection_paths || [],
    missing_collection_strategy: existing?.missing_collection_strategy || "array",
    namespace_strategy: existing?.namespace_strategy || "uri_prefix",
    type_rules: existing?.type_rules || {},
    identifier_fields: existing?.identifier_fields || [],
    field_mappings: existing?.field_mappings || {},
    primary_key: existing?.primary_key || [],
    schema_evolution_strategy: existing?.schema_evolution_strategy || "union",
    table_match_strategy: existing?.table_match_strategy || "schema",
    target_table_id: existing?.target_table_id || "",
    encoding: existing?.encoding || "",
    header_mode: existing?.header_mode || inspection.header_mode || "auto",
    header_row: existing?.header_row ?? inspection.header_row ?? null,
    data_start_row: existing?.data_start_row ?? inspection.data_start_row ?? null,
    timezone: existing?.timezone || "UTC",
    document_indices: existing?.document_indices || [],
    cleaning_rules: existing?.cleaning_rules || {},
    fixed_schema: existing?.fixed_schema || [],
    max_records: existing?.max_records || 500000,
    max_fields: existing?.max_fields || 2000,
    max_depth: existing?.max_depth || 64,
    max_line_chars: existing?.max_line_chars || 1000000,
    max_staged_bytes: existing?.max_staged_bytes || 512 * 1024 * 1024,
  };
}

function parseJsonObject(value: string, label: string): Record<string, unknown> {
  if (!value.trim()) {
    return {};
  }
  const parsed = JSON.parse(value) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(i18n.t("dataIngestion.structuredProfile.mustBeJsonObject", { label }));
  }
  return parsed as Record<string, unknown>;
}

function parseStringRecord(value: string, label: string): Record<string, string> {
  const parsed = parseJsonObject(value, label);
  return Object.fromEntries(Object.entries(parsed).map(([key, item]) => [key, scalarText(item)]));
}

function parseJsonArray(value: string, label: string): Array<Record<string, unknown>> {
  if (!value.trim()) {
    return [];
  }
  const parsed = JSON.parse(value) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error(i18n.t("dataIngestion.structuredProfile.mustBeJsonArray", { label }));
  }
  return parsed
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object" && !Array.isArray(item)),
    )
    .map((item) => ({ ...item }));
}

function metadataObjectList(
  inspection: DataIngestionInspection,
  key: string,
): Array<Record<string, unknown>> {
  const value = inspection.metadata[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is Record<string, unknown> =>
    Boolean(item && typeof item === "object" && !Array.isArray(item)),
  );
}

function metadataStringList(inspection: DataIngestionInspection, key: string): string[] {
  const value = inspection.metadata[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(String).filter(Boolean);
}

export function StructuredParseProfilePanel({
  file,
  inspection,
  profileId,
  profileVersion,
  profileName,
  config: initialConfig,
  onApplied,
}: StructuredParseProfilePanelProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [profiles, setProfiles] = useState<DataIngestionStructuredProfile[]>([]);
  const [selectedId, setSelectedId] = useState(profileId || "");
  const [name, setName] = useState(profileName || "");
  const [description, setDescription] = useState("");
  const [config, setConfig] = useState<DataIngestionStructuredProfileConfig>(() =>
    initialConfig ? { ...initialConfig } : defaultConfig(inspection),
  );
  const [contextText, setContextText] = useState(() =>
    JSON.stringify((initialConfig || defaultConfig(inspection)).context_fields),
  );
  const [mappingText, setMappingText] = useState(() =>
    JSON.stringify((initialConfig || defaultConfig(inspection)).field_mappings),
  );
  const [typeRulesText, setTypeRulesText] = useState(() =>
    JSON.stringify((initialConfig || defaultConfig(inspection)).type_rules),
  );
  const [fixedSchemaText, setFixedSchemaText] = useState(() =>
    JSON.stringify((initialConfig || defaultConfig(inspection)).fixed_schema, null, 2),
  );
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");

  function updateConfig(patch: Partial<DataIngestionStructuredProfileConfig>) {
    setConfig((current) => ({ ...current, ...patch }));
    setDirty(true);
    setError("");
  }

  useEffect(() => {
    let cancelled = false;
    dataIngestionService
      .listStructuredProfiles()
      .then((items) => {
        if (!cancelled) {
          setProfiles(items);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const schemaFields = useMemo(
    () =>
      Array.isArray(inspection.metadata.field_schema)
        ? (inspection.metadata.field_schema as Array<Record<string, unknown>>)
        : [],
    [inspection.metadata.field_schema],
  );
  const recordCandidates = useMemo(
    () =>
      metadataObjectList(inspection, "record_candidates")
        .filter((candidate) => scalarText(candidate.record_path).trim())
        .slice(0, 6),
    [inspection],
  );
  const lateVariantFields = useMemo(
    () => metadataStringList(inspection, "late_variant_fields").slice(0, 20),
    [inspection],
  );
  const duplicateNodes = useMemo(
    () => metadataStringList(inspection, "duplicate_nodes").slice(0, 20),
    [inspection],
  );
  const containerConflictCount = useMemo(
    () => metadataObjectList(inspection, "container_conflicts").length,
    [inspection],
  );

  function assembleConfig(): DataIngestionStructuredProfileConfig {
    const next: DataIngestionStructuredProfileConfig = {
      ...config,
      context_fields: parseStringRecord(
        contextText,
        t("dataIngestion.structuredProfile.contextFields"),
      ),
      field_mappings: parseStringRecord(
        mappingText,
        t("dataIngestion.structuredProfile.fieldMappings"),
      ),
      type_rules: parseStringRecord(typeRulesText, t("dataIngestion.structuredProfile.typeRules")),
      fixed_schema: parseJsonArray(
        fixedSchemaText,
        t("dataIngestion.structuredProfile.fixedSchema"),
      ),
    };
    return next;
  }

  async function applyProfile(
    nextConfig: DataIngestionStructuredProfileConfig,
    nextProfileId: string,
    nextProfileVersion: number,
    nextProfileName: string,
  ) {
    setApplying(true);
    setError("");
    try {
      const validated = await dataIngestionService.validateStructuredProfile(nextConfig);
      const updatedInspection = await dataIngestionService.inspectUpload(
        file,
        undefined,
        validated.normalized_config,
      );
      setConfig(validated.normalized_config);
      setDirty(false);
      onApplied({
        profileId: nextProfileId || undefined,
        profileVersion: nextProfileVersion || undefined,
        profileName: nextProfileName || undefined,
        config: validated.normalized_config,
        inspection: updatedInspection,
      });
      message.success(t("dataIngestion.structuredProfile.applied"));
    } catch (applyError) {
      const detail = extractRequestErrorMessage(applyError);
      setError(detail);
      message.error(detail);
    } finally {
      setApplying(false);
    }
  }

  async function applyCurrent() {
    try {
      const nextConfig = assembleConfig();
      await applyProfile(
        nextConfig,
        dirty ? "" : selectedId,
        dirty ? 0 : selectedId ? profileVersion || 0 : 0,
        name,
      );
    } catch (assemblyError) {
      const detail = extractRequestErrorMessage(assemblyError);
      setError(detail);
      message.error(detail);
    }
  }

  async function selectProfile(value: string) {
    setSelectedId(value);
    if (!value) {
      setDirty(true);
      return;
    }
    setLoading(true);
    try {
      const profile = await dataIngestionService.getStructuredProfile(value);
      const loaded = profile.config || defaultConfig(inspection);
      setName(profile.name);
      setDescription(profile.description);
      setConfig(loaded);
      setContextText(JSON.stringify(loaded.context_fields || {}));
      setMappingText(JSON.stringify(loaded.field_mappings || {}));
      setTypeRulesText(JSON.stringify(loaded.type_rules || {}));
      setFixedSchemaText(JSON.stringify(loaded.fixed_schema || [], null, 2));
      setDirty(false);
      await applyProfile(
        loaded,
        profile.id,
        profile.version || profile.active_version,
        profile.name,
      );
    } catch (selectionError) {
      message.error(extractRequestErrorMessage(selectionError));
    } finally {
      setLoading(false);
    }
  }

  async function saveProfile(copy = false) {
    setLoading(true);
    try {
      const nextConfig = assembleConfig();
      const resolvedName = name.trim() || `${file.name.replace(/\.[^.]+$/, "")} Profile`;
      if (!resolvedName) {
        throw new Error(t("dataIngestion.structuredProfile.nameRequired"));
      }
      let saved: DataIngestionStructuredProfile;
      if (copy && selectedId) {
        saved = await dataIngestionService.copyStructuredProfile(selectedId, {
          name: `${resolvedName} ${t("dataIngestion.structuredProfile.copySuffix")}`,
          description,
          version: profileVersion || 0,
        });
      } else if (selectedId && !copy) {
        saved = await dataIngestionService.updateStructuredProfile(selectedId, {
          name: resolvedName,
          description,
          config: nextConfig,
        });
      } else {
        saved = await dataIngestionService.createStructuredProfile({
          name: resolvedName,
          description,
          config: nextConfig,
        });
      }
      setSelectedId(saved.id);
      setName(saved.name);
      setProfiles((current) => {
        const rest = current.filter((item) => item.id !== saved.id);
        return [saved, ...rest];
      });
      const savedConfig = saved.config || nextConfig;
      await applyProfile(savedConfig, saved.id, saved.version || saved.active_version, saved.name);
      message.success(t("dataIngestion.structuredProfile.saved"));
    } catch (saveError) {
      const detail = extractRequestErrorMessage(saveError);
      setError(detail);
      message.error(detail);
    } finally {
      setLoading(false);
    }
  }

  const detectedFormat =
    scalarText(inspection.metadata.format) ||
    inspection.parse_plan?.structured_profile?.format ||
    "auto";

  return (
    <Space direction="vertical" size={10} style={{ width: "100%" }}>
      <Space wrap>
        <Text strong>{t("dataIngestion.structuredProfile.title")}</Text>
        <Tag>{detectedFormat}</Tag>
        <Tag color="blue">
          {t("dataIngestion.structuredProfile.schemaSource")}:{" "}
          {scalarText(inspection.metadata.schema_source, "full_scan")}
        </Tag>
        <Text type="secondary">
          {t("dataIngestion.structuredProfile.fieldCount", {
            count: Number(inspection.metadata.column_count || schemaFields.length),
          })}
        </Text>
      </Space>
      {inspection.metadata.schema_version ? (
        <Text code>{scalarText(inspection.metadata.schema_version)}</Text>
      ) : null}
      {schemaFields.length ? (
        <Space size={[4, 6]} wrap>
          {schemaFields.slice(0, 80).map((field) => (
            <Tag key={scalarText(field.name)}>
              {scalarText(field.name)}: {scalarText(field.data_type, "string")}
              {field.nullable === false ? " *" : ""}
            </Tag>
          ))}
        </Space>
      ) : null}
      {recordCandidates.length ? (
        <Space size={[4, 4]} wrap>
          <Text type="secondary">{t("dataIngestion.structuredProfile.recordCandidates")}</Text>
          {recordCandidates.map((candidate) => {
            const recordPath = scalarText(candidate.record_path);
            const confidence = Math.round(Number(candidate.confidence || 0) * 100);
            return (
              <Button
                key={`${recordPath}-${scalarText(candidate.mode)}`}
                onClick={() => updateConfig({ record_path: recordPath })}
                size="small"
                type={config.record_path === recordPath ? "primary" : "default"}
              >
                {recordPath || "/"} · {confidence}%
              </Button>
            );
          })}
        </Space>
      ) : null}
      {lateVariantFields.length ? (
        <Alert
          message={t("dataIngestion.structuredProfile.lateVariantFields", {
            fields: lateVariantFields.join(", "),
          })}
          showIcon
          type="warning"
        />
      ) : null}
      {duplicateNodes.length || containerConflictCount ? (
        <Space size={[6, 6]} wrap>
          {duplicateNodes.length ? (
            <Tag color="gold">
              {t("dataIngestion.structuredProfile.duplicateNodes", {
                nodes: duplicateNodes.join(", "),
              })}
            </Tag>
          ) : null}
          {containerConflictCount ? (
            <Tag color="orange">
              {t("dataIngestion.structuredProfile.containerConflicts", {
                count: containerConflictCount,
              })}
            </Tag>
          ) : null}
        </Space>
      ) : null}
      <Space wrap>
        <Select
          allowClear
          loading={loading}
          onChange={(value) => void selectProfile(String(value || ""))}
          options={profiles.map((profile) => ({
            label: `${profile.name} · v${profile.active_version}`,
            value: profile.id,
          }))}
          placeholder={t("dataIngestion.structuredProfile.selectProfile")}
          style={{ minWidth: 260 }}
          value={selectedId || undefined}
        />
        <Input
          onChange={(event) => {
            setName(event.target.value);
            setDirty(true);
          }}
          placeholder={t("dataIngestion.structuredProfile.name")}
          style={{ width: 240 }}
          value={name}
        />
        <Button
          disabled={!selectedId}
          icon={<CopyOutlined />}
          loading={loading}
          onClick={() => void saveProfile(true)}
        >
          {t("dataIngestion.structuredProfile.copy")}
        </Button>
        <Button
          icon={<SaveOutlined />}
          loading={loading}
          onClick={() => void saveProfile(false)}
          type="primary"
        >
          {selectedId
            ? t("dataIngestion.structuredProfile.saveVersion")
            : t("dataIngestion.structuredProfile.save")}
        </Button>
      </Space>
      <Space wrap>
        <Input
          addonBefore={t("dataIngestion.structuredProfile.format")}
          disabled
          value={config.format}
        />
        <Input
          addonBefore={t("dataIngestion.structuredProfile.recordPath")}
          onChange={(event) => updateConfig({ record_path: event.target.value })}
          placeholder={t("dataIngestion.structuredProfile.recordPathPlaceholder")}
          style={{ minWidth: 340 }}
          value={config.record_path}
        />
        <Input
          addonBefore="encoding"
          onChange={(event) => updateConfig({ encoding: event.target.value })}
          placeholder="utf-8"
          style={{ width: 220 }}
          value={config.encoding}
        />
        <Input
          addonBefore="timezone"
          onChange={(event) => updateConfig({ timezone: event.target.value })}
          style={{ width: 220 }}
          value={config.timezone}
        />
      </Space>
      <Space wrap>
        <Select
          mode="tags"
          onChange={(value) => updateConfig({ collection_paths: value.map(String) })}
          placeholder={t("dataIngestion.structuredProfile.collectionPaths")}
          style={{ minWidth: 260 }}
          value={config.collection_paths}
        />
        <Select
          mode="tags"
          onChange={(value) => updateConfig({ expand_paths: value.map(String) })}
          placeholder={t("dataIngestion.structuredProfile.expandPaths")}
          style={{ minWidth: 260 }}
          value={config.expand_paths}
        />
        <Select
          mode="tags"
          onChange={(value) => updateConfig({ object_paths: value.map(String) })}
          placeholder={t("dataIngestion.structuredProfile.objectPaths")}
          style={{ minWidth: 240 }}
          value={config.object_paths}
        />
        <Select
          mode="tags"
          onChange={(value) => updateConfig({ identifier_fields: value.map(String) })}
          placeholder={t("dataIngestion.structuredProfile.identifierFields")}
          style={{ minWidth: 240 }}
          value={config.identifier_fields}
        />
        <Select
          mode="tags"
          onChange={(value) => updateConfig({ primary_key: value.map(String) })}
          placeholder={t("dataIngestion.structuredProfile.primaryKey")}
          style={{ minWidth: 220 }}
          value={config.primary_key}
        />
      </Space>
      <Space wrap>
        <Select
          onChange={(value) => updateConfig({ missing_collection_strategy: value })}
          options={[
            { label: "[]", value: "array" },
            { label: "null", value: "null" },
          ]}
          style={{ width: 180 }}
          value={config.missing_collection_strategy}
        />
        <Select
          aria-label={t("dataIngestion.structuredProfile.namespaceStrategy")}
          onChange={(value) => updateConfig({ namespace_strategy: value })}
          options={[
            {
              label: t("dataIngestion.structuredProfile.namespaceUriPrefix"),
              value: "uri_prefix",
            },
            {
              label: t("dataIngestion.structuredProfile.namespaceLocalName"),
              value: "local",
            },
          ]}
          style={{ width: 170 }}
          value={config.namespace_strategy}
        />
        <Select
          aria-label={t("dataIngestion.structuredProfile.schemaEvolutionStrategy")}
          onChange={(value) => updateConfig({ schema_evolution_strategy: value })}
          options={[
            { label: t("dataIngestion.structuredProfile.evolutionUnion"), value: "union" },
            { label: t("dataIngestion.structuredProfile.evolutionStrict"), value: "strict" },
            { label: t("dataIngestion.structuredProfile.evolutionNewTable"), value: "new_table" },
          ]}
          style={{ width: 180 }}
          value={config.schema_evolution_strategy}
        />
        <Select
          aria-label={t("dataIngestion.structuredProfile.tableMatchStrategy")}
          onChange={(value) => updateConfig({ table_match_strategy: value })}
          options={[
            { label: t("dataIngestion.structuredProfile.matchSchema"), value: "schema" },
            { label: t("dataIngestion.structuredProfile.matchExplicit"), value: "explicit" },
          ]}
          style={{ width: 160 }}
          value={config.table_match_strategy}
        />
        {config.table_match_strategy === "explicit" ? (
          <Input
            addonBefore={t("dataIngestion.structuredProfile.targetTableId")}
            onChange={(event) => updateConfig({ target_table_id: event.target.value.trim() })}
            style={{ width: 260 }}
            value={config.target_table_id}
          />
        ) : null}
        {config.format === "tsv" ? (
          <>
            <Select
              onChange={(value) => updateConfig({ header_mode: value })}
              options={[
                { label: t("dataIngestion.import.headerModeAuto"), value: "auto" },
                { label: t("dataIngestion.import.headerModeManual"), value: "manual" },
                { label: t("dataIngestion.import.headerModeNone"), value: "none" },
              ]}
              style={{ width: 150 }}
              value={config.header_mode}
            />
            {config.header_mode === "manual" ? (
              <Input
                addonBefore={t("dataIngestion.import.headerRow")}
                onChange={(event) =>
                  updateConfig({
                    header_row: Number(event.target.value) || null,
                  })
                }
                style={{ width: 180 }}
                type="number"
                value={config.header_row ?? ""}
              />
            ) : null}
          </>
        ) : null}
        {config.format === "yaml" ? (
          <Select
            mode="tags"
            onChange={(values) =>
              updateConfig({
                document_indices: values
                  .map((value) => Number.parseInt(String(value), 10))
                  .filter((value) => Number.isInteger(value) && value >= 0),
              })
            }
            placeholder={t("dataIngestion.structuredProfile.documentIndices")}
            style={{ minWidth: 220 }}
            value={config.document_indices.map(String)}
          />
        ) : null}
      </Space>
      <Divider style={{ margin: "4px 0" }} />
      <Space wrap align="start">
        <Input.TextArea
          onBlur={() => setDirty(true)}
          onChange={(event) => {
            setContextText(event.target.value);
            setDirty(true);
          }}
          placeholder={t("dataIngestion.structuredProfile.contextFields")}
          rows={2}
          style={{ width: 300 }}
          value={contextText}
        />
        <Input.TextArea
          onBlur={() => setDirty(true)}
          onChange={(event) => {
            setMappingText(event.target.value);
            setDirty(true);
          }}
          placeholder={t("dataIngestion.structuredProfile.fieldMappings")}
          rows={2}
          style={{ width: 300 }}
          value={mappingText}
        />
        <Input.TextArea
          onBlur={() => setDirty(true)}
          onChange={(event) => {
            setTypeRulesText(event.target.value);
            setDirty(true);
          }}
          placeholder={t("dataIngestion.structuredProfile.typeRules")}
          rows={2}
          style={{ width: 260 }}
          value={typeRulesText}
        />
        <Input.TextArea
          onBlur={() => setDirty(true)}
          onChange={(event) => {
            setFixedSchemaText(event.target.value);
            setDirty(true);
          }}
          placeholder={t("dataIngestion.structuredProfile.fixedSchema")}
          rows={2}
          style={{ width: 320 }}
          value={fixedSchemaText}
        />
      </Space>
      {error ? <Alert message={error} showIcon type="error" /> : null}
      <Space>
        <Button icon={<ReloadOutlined />} loading={applying} onClick={() => void applyCurrent()}>
          {t("dataIngestion.structuredProfile.apply")}
        </Button>
        {dirty ? (
          <Text type="warning">{t("dataIngestion.structuredProfile.unsavedHint")}</Text>
        ) : null}
      </Space>
    </Space>
  );
}
