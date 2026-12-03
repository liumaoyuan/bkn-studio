/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  Alert,
  Checkbox,
  Collapse,
  Empty,
  Input,
  Modal,
  Progress,
  Radio,
  Select,
  Spin,
  Steps,
  Table,
  Tag,
  Upload,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { UploadOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import { instanceMountService } from "@/modules/data-ingestion/services/instance-mount.service";
import type { DataIngestionMountKind } from "@/modules/data-ingestion/types/data-ingestion";
import {
  listDataImportDatasets,
  listDataImportSheets,
  listDataImportSpaces,
  listDataImportConnections,
  listDataImportRelationMappings,
  listDataImportTables,
  previewDataConnection,
  previewDataFile,
  previewDataImport,
  runDataConnectionImport,
  runDataFileImport,
  runDataImport,
  saveDataImportRelationMapping,
  type DataImportConnection,
  type DataImportDataset,
  type DataImportSheet,
  type DataImportLastImport,
  type DataImportTable,
  type DataImportFilePreview,
  type DataImportMapping,
  type DataImportMountTarget,
  type DataImportMountSummary,
  type DataImportPreview,
  type DataImportRelationMapping,
  type DataImportRelationReport,
  type DataImportReport,
  type DataImportSourceField,
  type DataImportSpace,
  type DataImportWriteMode,
  type DataImportWriteOptions,
} from "@/modules/knowledge-network/services/data-import.service";
import {
  availableSourceFields,
  buildDataImportMapping,
} from "@/modules/knowledge-network/components/data-import/data-import-mapping";

import styles from "./DataImportWizard.module.css";

export type DataImportWizardProps = {
  initialObjectTypeId?: string;
  networkId: string;
  onClose: () => void;
  onImported?: (report: DataImportReport) => void;
  open: boolean;
};

type MountProgress = {
  completed: number;
  failed: number;
  mounted: number;
  total: number;
};

type MountAttemptResult = {
  failedTargets: DataImportMountTarget[];
  summary: DataImportMountSummary;
};

export function DataImportWizard({
  initialObjectTypeId,
  networkId,
  onClose,
  onImported,
  open,
}: DataImportWizardProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const [spaces, setSpaces] = useState<DataImportSpace[]>([]);
  const [datasets, setDatasets] = useState<DataImportDataset[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [sheets, setSheets] = useState<DataImportSheet[]>([]);
  const [sheetName, setSheetName] = useState("");
  const [sourceMode, setSourceMode] = useState<"dataset" | "file" | "connection">("dataset");
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<DataImportFilePreview | null>(null);
  const [connections, setConnections] = useState<DataImportConnection[]>([]);
  const [connectionId, setConnectionId] = useState("");
  const [tables, setTables] = useState<DataImportTable[]>([]);
  const [tableId, setTableId] = useState("");
  const [loadingConnections, setLoadingConnections] = useState(false);
  const [loadingTables, setLoadingTables] = useState(false);
  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [loadingDatasets, setLoadingDatasets] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<DataImportPreview | null>(null);
  const [excluded, setExcluded] = useState<Record<string, boolean>>({});
  const [routedTypeCount, setRoutedTypeCount] = useState(0);
  const [propertyNames, setPropertyNames] = useState<Record<string, Record<string, string>>>({});
  const [report, setReport] = useState<DataImportReport | null>(null);
  const [writeMode, setWriteMode] = useState<DataImportWriteMode>("replace");
  const [watermarkField, setWatermarkField] = useState("");
  const [watermarkCandidates, setWatermarkCandidates] = useState<string[]>([]);
  const [lastImport, setLastImport] = useState<DataImportLastImport | null>(null);
  const [relationMappings, setRelationMappings] = useState<DataImportRelationMapping[]>([]);
  const [relationDraft, setRelationDraft] = useState<
    Record<string, { source: string; target: string }>
  >({});
  const [savingRelationId, setSavingRelationId] = useState("");
  const [autoCreateRelationProperty, setAutoCreateRelationProperty] = useState(true);
  const [propertyNotice, setPropertyNotice] = useState("");
  const [mountAfterImport, setMountAfterImport] = useState(true);
  const [identityMode, setIdentityMode] = useState<"system" | "business">("system");
  const [mountKind, setMountKind] = useState<DataIngestionMountKind>("supporting_data");
  const [mountReason, setMountReason] = useState("");
  const [mountProgress, setMountProgress] = useState<MountProgress | null>(null);
  const [retryMountTargets, setRetryMountTargets] = useState<DataImportMountTarget[]>([]);
  const [retryingMounts, setRetryingMounts] = useState(false);

  const resetState = useCallback(() => {
    setStep(0);
    setDatasets([]);
    setDatasetId("");
    setSheets([]);
    setSheetName("");
    setFile(null);
    setFilePreview(null);
    setSourceMode("dataset");
    setPreview(null);
    setReport(null);
    setError("");
    setExcluded({});
    setRoutedTypeCount(0);
    setPropertyNames({});
    setWriteMode("replace");
    setWatermarkField("");
    setWatermarkCandidates([]);
    setLastImport(null);
    setMountAfterImport(true);
    setIdentityMode("system");
    setMountKind("supporting_data");
    setMountReason("");
    setMountProgress(null);
    setRetryMountTargets([]);
    setRetryingMounts(false);
  }, []);

  const loadSpaces = useCallback(async () => {
    setLoadingSpaces(true);
    setError("");
    try {
      const items = await listDataImportSpaces();
      setSpaces(items);
      const preferred = items.find((item) => item.isDefault) ?? items[0];
      setSpaceId((current) => current || preferred?.id || "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoadingSpaces(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    resetState();
    void loadSpaces();
  }, [loadSpaces, open, resetState]);

  useEffect(() => {
    if (!open || !spaceId) {
      return;
    }
    let cancelled = false;
    setLoadingDatasets(true);
    setDatasetId("");
    setDatasets([]);
    void listDataImportDatasets(spaceId)
      .then((items) => {
        if (!cancelled) {
          setDatasets(items);
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : String(loadError));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingDatasets(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, spaceId]);

  const selectedDataset = useMemo(
    () => datasets.find((item) => item.id === datasetId) ?? null,
    [datasetId, datasets],
  );

  useEffect(() => {
    if (!open || !spaceId || !datasetId) {
      setSheets([]);
      setSheetName("");
      return;
    }
    let cancelled = false;
    void listDataImportSheets(spaceId, datasetId)
      .then((items) => {
        if (cancelled) return;
        setSheets(items);
        const largest = items.reduce<DataImportSheet | null>(
          (best, item) => (best === null || item.rowCount > best.rowCount ? item : best),
          null,
        );
        const onlySheet = items.length === 1 ? items[0].name : "";
        setSheetName(items.length > 1 ? "" : onlySheet || largest?.name || "");
      })
      .catch(() => {
        if (!cancelled) {
          setSheets([]);
          setSheetName("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, spaceId, datasetId]);

  useEffect(() => {
    if (sourceMode !== "connection" || connections.length > 0) return;
    setLoadingConnections(true);
    void listDataImportConnections().then((result) => {
      if (result.ok) setConnections(result.connections);
      else setError(result.error);
      setLoadingConnections(false);
    });
  }, [connections.length, sourceMode]);

  useEffect(() => {
    if (!connectionId) {
      setTables([]);
      setTableId("");
      return;
    }
    setLoadingTables(true);
    void listDataImportTables(connectionId).then((result) => {
      if (result.ok) setTables(result.tables);
      else setError(result.error);
      setLoadingTables(false);
    });
  }, [connectionId]);

  const applyPreview = (source: DataImportPreview) => {
    setPreview(source);
    const nextExcluded: Record<string, boolean> = {};
    const nextPropertyNames: Record<string, Record<string, string>> = {};
    // 多对象类映射时，按行分派由后端行内打分决定：只默认勾选实际能分派到数据行的对象类。
    const counts = source.stats.byObjectType ?? {};
    const useRowRouting = source.mapping.objects.length > 1;
    const matchedTypes = source.mapping.objects.filter(
      (objectMapping) =>
        objectMapping.fields.length > 0 &&
        (Object.keys(counts).length === 0 || (counts[objectMapping.objectTypeId] ?? 0) > 0),
    );
    const preferredIds = new Set(
      (useRowRouting ? matchedTypes : source.mapping.objects).map(
        (objectMapping) => objectMapping.objectTypeId,
      ),
    );
    if (
      initialObjectTypeId &&
      source.objectTypes.some((objectType) => objectType.id === initialObjectTypeId)
    ) {
      preferredIds.clear();
      preferredIds.add(initialObjectTypeId);
    }
    if (preferredIds.size === 0 && source.objectTypes.length > 0) {
      preferredIds.add(source.objectTypes[0].id);
    }
    const sourceFields = availableSourceFields(source);
    for (const objectType of source.objectTypes) {
      nextExcluded[objectType.id] = !preferredIds.has(objectType.id);
      const objectMapping = source.mapping.objects.find(
        (item) => item.objectTypeId === objectType.id,
      );
      const fieldNames: Record<string, string> = {};
      const usedProperties = new Set(
        objectMapping?.fields.map((field) => field.propertyName) ?? [],
      );
      for (const sourceField of sourceFields) {
        const suggested =
          objectMapping?.fields.find((field) => field.sourceColumn === sourceField.name)
            ?.propertyName ??
          objectType.properties.find(
            (property) =>
              !usedProperties.has(property.name) &&
              (property.name.toLowerCase() === sourceField.name.toLowerCase() ||
                property.displayName.toLowerCase() === sourceField.name.toLowerCase()),
          )?.name ??
          "";
        if (suggested) usedProperties.add(suggested);
        fieldNames[sourceField.name] = suggested;
      }
      nextPropertyNames[objectType.id] = fieldNames;
    }
    setExcluded(nextExcluded);
    setPropertyNames(nextPropertyNames);
    setRoutedTypeCount(useRowRouting && matchedTypes.length > 1 ? matchedTypes.length : 0);
    setStep(1);
  };

  const handlePreview = async () => {
    setPreviewing(true);
    setError("");
    try {
      if (sourceMode === "file") {
        if (!file) return;
        const result = await previewDataFile({ file, networkId });
        setFilePreview(result);
        setWatermarkCandidates(result.watermarkCandidates ?? []);
        setLastImport(result.lastImport ?? null);
        applyPreview({
          dataset: {
            id: "file",
            name: result.fileName,
            dataType: "file",
            description: "",
            recordCount: result.rows,
            targetTable: result.sheetName,
          },
          mapping: result.mapping,
          objectTypes: result.objectTypes,
          sourceFields: result.sourceFields,
          warnings: result.warnings,
          stats: result.stats,
          documents: result.documents,
          issues: result.issues,
        });
        return;
      }
      if (sourceMode === "connection") {
        if (!connectionId || !tableId) return;
        const table = tables.find((item) => item.id === tableId);
        const result = await previewDataConnection({
          networkId,
          catalogId: connectionId,
          resourceId: tableId,
          tableName: table?.name ?? tableId,
        });
        setWatermarkCandidates(result.watermarkCandidates ?? []);
        setLastImport(result.lastImport ?? null);
        applyPreview({
          dataset: {
            id: tableId,
            name: table?.name ?? tableId,
            dataType: "table",
            description: "",
            recordCount: result.rows,
            targetTable: table?.sourceIdentifier ?? table?.name ?? tableId,
          },
          mapping: result.mapping,
          objectTypes: result.objectTypes,
          sourceFields: result.sourceFields,
          warnings: result.warnings,
          stats: result.stats,
          documents: result.documents,
          issues: result.issues,
        });
        return;
      }
      if (!spaceId || !datasetId) return;
      const result = await previewDataImport({
        spaceId,
        datasetId,
        networkId,
        sheetName: sheetName || undefined,
      });
      if (result.sheets && result.sheets.length > 0) {
        setSheets(result.sheets);
      }
      setWatermarkCandidates(result.watermarkCandidates ?? []);
      setLastImport(result.lastImport ?? null);
      applyPreview(result);
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : String(previewError));
    } finally {
      setPreviewing(false);
    }
  };

  const sourceFields = useMemo(() => (preview ? availableSourceFields(preview) : []), [preview]);

  const selectedObjectTypes = useMemo(
    () => (preview?.objectTypes ?? []).filter((objectType) => !excluded[objectType.id]),
    [excluded, preview?.objectTypes],
  );

  const mountObjectType = selectedObjectTypes.length === 1 ? selectedObjectTypes[0] : null;
  const mountPrimaryKeyColumn =
    mountObjectType?.primaryKey && preview
      ? sourceFields.find(
          (field) =>
            propertyNames[mountObjectType.id]?.[field.name]?.trim() === mountObjectType.primaryKey,
        )?.name
      : undefined;
  const canMountAfterImport =
    sourceMode === "dataset" &&
    Boolean(
      spaceId &&
      datasetId &&
      mountObjectType &&
      (identityMode === "system" || (mountObjectType.primaryKey && mountPrimaryKeyColumn)),
    );
  const mountUnavailableMessage =
    sourceMode !== "dataset"
      ? t("knowledgeNetwork.dataImportMountDatasetOnly")
      : selectedObjectTypes.length !== 1
        ? t("knowledgeNetwork.dataImportMountSingleObjectType")
        : identityMode === "system"
          ? ""
          : !mountObjectType?.primaryKey
            ? t("knowledgeNetwork.dataImportMountPrimaryKeyPropertyRequired")
            : t("knowledgeNetwork.dataImportMountPrimaryKeyColumnRequired");
  const mountProgressPercent =
    mountProgress && mountProgress.total > 0
      ? Math.round(((mountProgress.mounted + mountProgress.failed) / mountProgress.total) * 100)
      : 0;

  const mountImportedRecords = async (
    objectType: NonNullable<typeof mountObjectType>,
    mountTargets: DataImportMountTarget[],
  ): Promise<MountAttemptResult> => {
    const summary: DataImportMountSummary = {
      candidates: mountTargets.length,
      duplicateRows: 0,
      errors: [],
      failed: 0,
      missingPrimaryKeyRows: 0,
      mounted: 0,
      skipped: 0,
    };
    if (mountTargets.length === 0) {
      summary.errors.push(t("knowledgeNetwork.dataImportMountNoCandidates"));
      return { failedTargets: [], summary };
    }
    const payloads = mountTargets.map((target) => ({
      dataset_id: datasetId,
      mount_kind: mountKind,
      origin: "auto" as const,
      reason: mountReason.trim(),
      record_id: target.recordId,
      source_space_id: spaceId,
      stable_record_id: target.stableRecordId,
      target_instance_display: target.instanceKey,
      target_instance_key: {
        [target.instanceKeyProperty]: target.instanceKey,
      },
      target_kn_id: networkId,
      target_object_type_id: objectType.id,
      target_scope: "instance" as const,
    }));
    const failedTargets: DataImportMountTarget[] = [];
    try {
      setMountProgress({ completed: 0, failed: 0, mounted: 0, total: mountTargets.length });
      const batchItems = await instanceMountService.batchCreateAll(payloads);
      for (const item of batchItems) {
        if (item.mount) {
          summary.mounted += 1;
          if (
            (item.mount.media_sync_status === "partial" ||
              item.mount.media_sync_status === "failed") &&
            item.mount.media_sync_error
          ) {
            summary.errors.push(item.mount.media_sync_error);
          }
        } else {
          summary.failed += 1;
          summary.errors.push(item.error || `记录 ${item.index + 1} 挂载失败`);
          const failedTarget = mountTargets[item.index];
          if (failedTarget) failedTargets.push(failedTarget);
        }
      }
      setMountProgress({
        completed: summary.mounted + summary.failed,
        failed: summary.failed,
        mounted: summary.mounted,
        total: mountTargets.length,
      });
    } catch (mountError) {
      summary.failed = mountTargets.length - summary.mounted;
      failedTargets.push(...mountTargets.slice(summary.mounted));
      summary.errors.push(mountError instanceof Error ? mountError.message : String(mountError));
    }
    summary.errors = Array.from(new Set(summary.errors.filter(Boolean))).slice(0, 5);
    return { failedTargets, summary };
  };

  const buildMapping = (source: DataImportPreview): DataImportMapping => {
    return buildDataImportMapping(source, excluded, propertyNames, identityMode);
  };

  const handleImport = async () => {
    if (!preview) {
      return;
    }
    if (sourceMode === "dataset" && (!spaceId || !datasetId)) {
      return;
    }
    if (sourceMode === "file" && !file) {
      return;
    }
    if (sourceMode === "connection" && (!connectionId || !tableId)) {
      return;
    }
    const mapping = buildMapping(preview);
    if (mapping.objects.length === 0) {
      setError(t("knowledgeNetwork.dataImportNothingSelected"));
      return;
    }
    const mappingErrors: string[] = [];
    for (const objectMapping of mapping.objects) {
      const objectType = preview.objectTypes.find((item) => item.id === objectMapping.objectTypeId);
      if (objectMapping.fields.length === 0) {
        mappingErrors.push(
          t("knowledgeNetwork.dataImportObjectMappingEmpty", {
            objectType: objectMapping.objectTypeName,
          }),
        );
        continue;
      }
      const targets = objectMapping.fields.map((field) => field.propertyName);
      if (new Set(targets).size !== targets.length) {
        mappingErrors.push(
          t("knowledgeNetwork.dataImportPropertyDuplicate", {
            objectType: objectMapping.objectTypeName,
          }),
        );
      }
      if (
        identityMode === "business" &&
        objectType?.primaryKey &&
        !objectMapping.primaryKeyColumn
      ) {
        mappingErrors.push(
          t("knowledgeNetwork.dataImportPrimaryKeyRequired", {
            property: objectType.primaryKey,
          }),
        );
      }
    }
    if (mappingErrors.length > 0) {
      setError(mappingErrors.join("；"));
      return;
    }
    if (mountAfterImport && !canMountAfterImport) {
      setError(mountUnavailableMessage);
      return;
    }
    const options: DataImportWriteOptions = { writeMode };
    if (writeMode === "upsert" && watermarkField) {
      options.watermarkField = watermarkField;
      options.watermarkValue = lastImport?.watermark?.value ?? "";
    }
    setImporting(true);
    setMountProgress(null);
    setError("");
    try {
      const importedReport =
        sourceMode === "file" && file
          ? await runDataFileImport({ file, networkId, mapping, options })
          : sourceMode === "connection" && connectionId && tableId
            ? await runDataConnectionImport({
                networkId,
                catalogId: connectionId,
                resourceId: tableId,
                tableName: tables.find((item) => item.id === tableId)?.name ?? tableId,
                mapping,
                options,
              })
            : await runDataImport({
                spaceId,
                datasetId,
                networkId,
                mapping,
                sheetName: sheetName || undefined,
                options,
              });
      const importedMountTargets = mountObjectType
        ? importedReport.objects.find((item) => item.objectTypeId === mountObjectType.id)
            ?.mountTargets
        : undefined;
      const skippedRows =
        (importedReport.routing?.skipped ?? 0) + (importedReport.routing?.deduped ?? 0);
      let result = importedReport;
      setRetryMountTargets([]);
      if (mountAfterImport && mountObjectType) {
        const mountAttempt = await mountImportedRecords(
          mountObjectType,
          importedMountTargets ?? [],
        );
        setRetryMountTargets(mountAttempt.failedTargets);
        result = {
          ...importedReport,
          mountSummary: {
            ...mountAttempt.summary,
            skipped: skippedRows,
          },
        };
      }
      setReport(result);
      setStep(2);
      onImported?.(result);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : String(importError));
    } finally {
      setImporting(false);
    }
  };

  const retryFailedMounts = async () => {
    if (!mountObjectType || retryMountTargets.length === 0) {
      return;
    }
    setRetryingMounts(true);
    setError("");
    try {
      const mountAttempt = await mountImportedRecords(mountObjectType, retryMountTargets);
      setRetryMountTargets(mountAttempt.failedTargets);
      setReport((current) => {
        if (!current?.mountSummary) {
          return current;
        }
        return {
          ...current,
          mountSummary: {
            ...current.mountSummary,
            errors: mountAttempt.summary.errors,
            failed: mountAttempt.summary.failed,
            mounted: current.mountSummary.mounted + mountAttempt.summary.mounted,
          },
        };
      });
    } finally {
      setRetryingMounts(false);
    }
  };

  useEffect(() => {
    if (step !== 1 || !networkId) return undefined;
    let active = true;
    void listDataImportRelationMappings(networkId)
      .then((items) => {
        if (!active) return;
        setRelationMappings(items);
        setRelationDraft((current) => {
          const next = { ...current };
          for (const item of items) {
            if (!next[item.id])
              next[item.id] = { source: item.sourceProperty, target: item.targetProperty };
          }
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [networkId, step]);

  const watermarkFallback = useMemo(() => {
    const names = new Set<string>();
    for (const objectMapping of preview?.mapping.objects ?? []) {
      for (const field of objectMapping.fields) {
        if (field.type === "datetime" || field.type === "number") names.add(field.propertyName);
      }
    }
    return Array.from(names);
  }, [preview]);

  const relationRows = useMemo(() => {
    const objectIds = new Set(preview?.mapping.objects.map((item) => item.objectTypeId) ?? []);
    return relationMappings.filter(
      (item) => objectIds.has(item.sourceObjectTypeId) && objectIds.has(item.targetObjectTypeId),
    );
  }, [relationMappings, preview]);

  const propertyOptions = useCallback(
    (objectTypeId: string) => {
      const names = new Set<string>();
      const objectType = preview?.objectTypes.find((item) => item.id === objectTypeId);
      for (const property of objectType?.properties ?? []) names.add(property.name);
      const objectMapping = preview?.mapping.objects.find(
        (item) => item.objectTypeId === objectTypeId,
      );
      for (const field of objectMapping?.fields ?? []) {
        names.add(propertyNames[objectTypeId]?.[field.sourceColumn]?.trim() || field.propertyName);
      }
      return Array.from(names)
        .filter(Boolean)
        .map((name) => ({ value: name, label: name }));
    },
    [preview, propertyNames],
  );

  const handleSaveRelation = async (relation: DataImportRelationMapping) => {
    const draft = relationDraft[relation.id] ?? {
      source: relation.sourceProperty,
      target: relation.targetProperty,
    };
    if (!draft.source || !draft.target) return;
    setSavingRelationId(relation.id);
    setError("");
    try {
      const result = await saveDataImportRelationMapping({
        networkId,
        relationTypeId: relation.id,
        sourceProperty: draft.source,
        targetProperty: draft.target,
        autoCreate: autoCreateRelationProperty,
      });
      setRelationMappings((current) =>
        current.map((entry) => (entry.id === result.item.id ? result.item : entry)),
      );
      setPropertyNotice(
        result.createdProperties.length > 0
          ? t("knowledgeNetwork.dataImportPropertyCreated", {
              properties: result.createdProperties
                .map(
                  (property) =>
                    `${property.objectTypeName ?? property.objectTypeId}.${property.propertyName}`,
                )
                .join("、"),
            })
          : "",
      );
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setSavingRelationId("");
    }
  };

  const mappingItems = useMemo(() => {
    if (!preview) {
      return [];
    }
    return selectedObjectTypes.map((objectType) => {
      const mappedCount = sourceFields.filter((field) =>
        Boolean(propertyNames[objectType.id]?.[field.name]?.trim()),
      ).length;
      const primaryKeyColumn = objectType.primaryKey
        ? sourceFields.find(
            (field) => propertyNames[objectType.id]?.[field.name]?.trim() === objectType.primaryKey,
          )?.name
        : undefined;
      const columns = [
        {
          key: "sourceColumn",
          dataIndex: "name",
          title: t("knowledgeNetwork.dataImportSourceColumn"),
          width: 180,
        },
        {
          key: "sample",
          render: (_value: unknown, field: DataImportSourceField) => (
            <span className={styles.metaText}>{field.samples.slice(0, 2).join(" / ") || "--"}</span>
          ),
          title: t("knowledgeNetwork.dataImportSampleValue"),
          width: 180,
        },
        {
          key: "propertyName",
          render: (_value: unknown, field: DataImportSourceField) => {
            const selectedProperty = propertyNames[objectType.id]?.[field.name] ?? "";
            const usedByOther = new Set(
              sourceFields
                .filter((item) => item.name !== field.name)
                .map((item) => propertyNames[objectType.id]?.[item.name])
                .filter(Boolean),
            );
            return (
              <Select
                allowClear
                onChange={(value?: string) =>
                  setPropertyNames((current) => ({
                    ...current,
                    [objectType.id]: {
                      ...current[objectType.id],
                      [field.name]: value ?? "",
                    },
                  }))
                }
                optionFilterProp="label"
                options={objectType.properties.map((property) => ({
                  disabled: usedByOther.has(property.name),
                  label:
                    property.displayName && property.displayName !== property.name
                      ? `${property.displayName}（${property.name}）`
                      : property.name,
                  value: property.name,
                }))}
                placeholder={t("knowledgeNetwork.dataImportPropertyPlaceholder")}
                showSearch
                size="small"
                style={{ width: "100%" }}
                value={selectedProperty || undefined}
              />
            );
          },
          title: t("knowledgeNetwork.dataImportPropertyName"),
        },
        {
          key: "type",
          render: (_value: unknown, field: DataImportSourceField) => <Tag>{field.type}</Tag>,
          title: t("knowledgeNetwork.dataImportType"),
          width: 100,
        },
      ];
      return {
        key: objectType.id,
        label: (
          <div className={styles.mappingTitle}>
            <span>{objectType.name}</span>
            <span className={styles.metaText}>
              {t("knowledgeNetwork.dataImportFieldCount", { count: mappedCount })}
            </span>
            {identityMode === "system" ? (
              <Tag color="green">{t("knowledgeNetwork.dataImportIdentitySystem")}</Tag>
            ) : primaryKeyColumn ? (
              <Tag color="blue">
                {t("knowledgeNetwork.dataImportPrimaryKey", {
                  column: primaryKeyColumn,
                })}
              </Tag>
            ) : objectType.primaryKey ? (
              <Tag color="orange">
                {t("knowledgeNetwork.dataImportPrimaryKeyMissing", {
                  property: objectType.primaryKey,
                })}
              </Tag>
            ) : null}
          </div>
        ),
        children: (
          <Table
            columns={columns}
            dataSource={sourceFields}
            pagination={false}
            rowKey="name"
            size="small"
          />
        ),
      };
    });
  }, [identityMode, preview, propertyNames, selectedObjectTypes, sourceFields, t]);

  const relationColumns = useMemo(
    () => [
      {
        key: "name",
        title: t("knowledgeNetwork.dataImportRelationType"),
        dataIndex: "relationTypeName",
      },
      {
        key: "endpoints",
        title: t("knowledgeNetwork.dataImportRelationEndpoints"),
        render: (_: unknown, item: DataImportRelationReport) =>
          `${item.sourceObjectTypeId} → ${item.targetObjectTypeId}`,
      },
      {
        key: "edges",
        title: t("knowledgeNetwork.dataImportRelationEdges"),
        dataIndex: "edgeCount",
      },
      {
        key: "samples",
        title: t("knowledgeNetwork.dataImportRelationSample"),
        render: (_: unknown, item: DataImportRelationReport) =>
          item.samples.length > 0
            ? item.samples.map((sample) => `${sample.sourceId} → ${sample.targetId}`).join("；")
            : (item.note ?? "--"),
      },
    ],
    [t],
  );

  const reportColumns = useMemo(
    () => [
      {
        dataIndex: "objectTypeName",
        key: "objectTypeName",
        title: t("knowledgeNetwork.dataImportObjectType"),
      },
      {
        dataIndex: "written",
        key: "written",
        title: t("knowledgeNetwork.dataImportWritten"),
        width: 90,
      },
      {
        dataIndex: "failed",
        key: "failed",
        title: t("knowledgeNetwork.dataImportFailed"),
        width: 90,
      },
      {
        key: "bound",
        render: (_value: unknown, item: { bound: boolean }) =>
          item.bound ? (
            <Tag color="green">{t("knowledgeNetwork.dataImportBound")}</Tag>
          ) : (
            <Tag>--</Tag>
          ),
        title: t("knowledgeNetwork.dataImportDataBound"),
        width: 120,
      },
      {
        key: "error",
        render: (_value: unknown, item: { error?: string }) => item.error ?? "--",
        title: t("knowledgeNetwork.dataImportError"),
      },
    ],
    [t],
  );

  const steps = [
    { title: t("knowledgeNetwork.dataImportStepSource") },
    { title: t("knowledgeNetwork.dataImportStepMapping") },
    { title: t("knowledgeNetwork.dataImportStepResult") },
  ];

  const stats = preview?.stats;

  return (
    <Modal
      footer={null}
      onCancel={onClose}
      open={open}
      title={t("knowledgeNetwork.dataImportTitle")}
      width={860}
    >
      <p className={styles.intro}>{t("knowledgeNetwork.dataImportSubtitle")}</p>
      <Steps current={step} items={steps} size="small" />

      {error ? <Alert className={styles.alert} message={error} showIcon type="error" /> : null}

      {step === 0 ? (
        <div className={styles.body}>
          <label className={styles.field}>
            <span className={styles.label}>{t("knowledgeNetwork.dataImportSourceType")}</span>
            <Select
              onChange={(value: "dataset" | "file" | "connection") => {
                setSourceMode(value);
                setMountAfterImport(value === "dataset");
              }}
              options={[
                { label: t("knowledgeNetwork.dataImportSourceDataset"), value: "dataset" },
                { label: t("knowledgeNetwork.dataImportSourceFile"), value: "file" },
                { label: t("knowledgeNetwork.dataImportSourceConnection"), value: "connection" },
              ]}
              value={sourceMode}
            />
          </label>
          {sourceMode === "dataset" ? (
            <>
              <label className={styles.field}>
                <span className={styles.label}>{t("knowledgeNetwork.dataImportSpace")}</span>
                <Select
                  loading={loadingSpaces}
                  onChange={(value: string) => setSpaceId(value)}
                  options={spaces.map((item) => ({
                    label: `${item.name}（${item.databaseLabel}）`,
                    value: item.id,
                  }))}
                  placeholder={t("knowledgeNetwork.dataImportSpacePlaceholder")}
                  value={spaceId || undefined}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>{t("knowledgeNetwork.dataImportDataset")}</span>
                <Select
                  disabled={!spaceId}
                  loading={loadingDatasets}
                  notFoundContent={
                    loadingDatasets ? (
                      <Spin size="small" />
                    ) : (
                      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                    )
                  }
                  onChange={(value: string) => setDatasetId(value)}
                  options={datasets.map((item) => ({
                    label: `${item.name}（${item.recordCount} 条）`,
                    value: item.id,
                  }))}
                  placeholder={t("knowledgeNetwork.dataImportDatasetPlaceholder")}
                  showSearch
                  optionFilterProp="label"
                  value={datasetId || undefined}
                />
              </label>
              {sheets.length > 1 ? (
                <label className={styles.field}>
                  <span className={styles.label}>{t("knowledgeNetwork.dataImportSheet")}</span>
                  <Select
                    onChange={(value: string) => setSheetName(value)}
                    options={[
                      { label: t("knowledgeNetwork.dataImportSheetAll"), value: "" },
                      ...sheets.map((item) => ({
                        label: `${item.name || "--"}（${item.rowCount} 条）`,
                        value: item.name,
                      })),
                    ]}
                    value={sheetName}
                  />
                </label>
              ) : null}
              {selectedDataset ? (
                <div className={styles.datasetMeta}>
                  <Tag>{selectedDataset.dataType}</Tag>
                  <span className={styles.metaText}>
                    {t("knowledgeNetwork.dataImportDatasetMeta", {
                      count: selectedDataset.recordCount,
                      table: selectedDataset.targetTable || "--",
                    })}
                  </span>
                </div>
              ) : null}
            </>
          ) : sourceMode === "connection" ? (
            <>
              <label className={styles.field}>
                <span className={styles.label}>{t("knowledgeNetwork.dataImportConnection")}</span>
                <Select
                  loading={loadingConnections}
                  onChange={(value: string) => setConnectionId(value)}
                  options={connections.map((item) => ({
                    label: item.database ? `${item.name}（${item.database}）` : item.name,
                    value: item.id,
                  }))}
                  placeholder={t("knowledgeNetwork.dataImportConnectionPlaceholder")}
                  value={connectionId || undefined}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>{t("knowledgeNetwork.dataImportTable")}</span>
                <Select
                  disabled={!connectionId}
                  loading={loadingTables}
                  notFoundContent={
                    loadingTables ? (
                      <Spin size="small" />
                    ) : (
                      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                    )
                  }
                  onChange={(value: string) => setTableId(value)}
                  options={tables.map((item) => ({
                    label: item.sourceIdentifier
                      ? `${item.name}（${item.sourceIdentifier}）`
                      : item.name,
                    value: item.id,
                  }))}
                  placeholder={t("knowledgeNetwork.dataImportTablePlaceholder")}
                  showSearch
                  optionFilterProp="label"
                  value={tableId || undefined}
                />
              </label>
            </>
          ) : (
            <>
              <Upload.Dragger
                accept=".xlsx,.xls,.csv,.tsv"
                beforeUpload={(nextFile) => {
                  setFile(nextFile);
                  setFilePreview(null);
                  return false;
                }}
                fileList={
                  file ? [{ uid: file.name, name: file.name, status: "done" as const }] : []
                }
                maxCount={1}
                onRemove={() => {
                  setFile(null);
                  setFilePreview(null);
                }}
              >
                <p className="ant-upload-drag-icon">
                  <UploadOutlined />
                </p>
                <p className="ant-upload-text">{t("knowledgeNetwork.dataImportFileHint")}</p>
                <p className="ant-upload-hint">{t("knowledgeNetwork.dataImportFileAccept")}</p>
              </Upload.Dragger>
              {filePreview ? (
                <div className={styles.datasetMeta}>
                  <Tag color="blue">{filePreview.sheetName}</Tag>
                  <span className={styles.metaText}>
                    {t("knowledgeNetwork.dataImportFileMeta", { rows: filePreview.rows })}
                  </span>
                </div>
              ) : null}
            </>
          )}
          <div className={styles.actions}>
            <span className={styles.spacer} />
            <AppButton onClick={onClose} size="small" type="text">
              {t("knowledgeNetwork.dataImportCancel")}
            </AppButton>
            <AppButton
              disabled={
                sourceMode === "dataset"
                  ? !datasetId
                  : sourceMode === "connection"
                    ? !tableId
                    : !file
              }
              loading={previewing}
              onClick={() => void handlePreview()}
              size="small"
              type="primary"
            >
              {t("knowledgeNetwork.dataImportNext")}
            </AppButton>
          </div>
        </div>
      ) : null}

      {step === 1 && preview ? (
        <div className={styles.body}>
          <div className={styles.statsRow}>
            <Tag color="blue">
              {t("knowledgeNetwork.dataImportStatsRows", { count: stats?.rows ?? 0 })}
            </Tag>
            <Tag color="green">
              {t("knowledgeNetwork.dataImportStatsDocuments", { count: stats?.documents ?? 0 })}
            </Tag>
            <Tag>
              {t("knowledgeNetwork.dataImportStatsSkipped", { count: stats?.skipped ?? 0 })}
            </Tag>
          </div>
          {preview.warnings.length > 0 ? (
            <Alert
              className={styles.alert}
              description={
                <ul className={styles.issueList}>
                  {preview.warnings.slice(0, 5).map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              }
              message={t("knowledgeNetwork.dataImportWarnings")}
              showIcon
              type="warning"
            />
          ) : null}
          {routedTypeCount > 1 ? (
            <Alert
              className={styles.alert}
              message={t("knowledgeNetwork.dataImportRoutedHint", { count: routedTypeCount })}
              showIcon
              type="info"
            />
          ) : null}
          <div style={{ marginBottom: 12 }}>
            <div style={{ marginBottom: 6 }}>{t("knowledgeNetwork.dataImportWriteMode")}</div>
            <Select
              onChange={(value) => setWriteMode(value)}
              options={[
                { value: "replace", label: t("knowledgeNetwork.dataImportWriteModeReplace") },
                { value: "upsert", label: t("knowledgeNetwork.dataImportWriteModeUpsert") },
              ]}
              style={{ width: 280 }}
              value={writeMode}
            />
            {writeMode === "upsert" ? (
              <span style={{ marginLeft: 12 }}>
                {t("knowledgeNetwork.dataImportWatermark")}
                <Select
                  allowClear
                  onChange={(value) => setWatermarkField(value ?? "")}
                  options={(watermarkCandidates.length > 0
                    ? watermarkCandidates
                    : watermarkFallback
                  ).map((name) => ({
                    value: name,
                    label: name,
                  }))}
                  placeholder={t("knowledgeNetwork.dataImportWatermarkPlaceholder")}
                  style={{ width: 220, marginLeft: 6 }}
                  value={watermarkField || undefined}
                />
              </span>
            ) : null}
            {writeMode === "upsert" && !watermarkField ? (
              <div style={{ color: "#d46b08", fontSize: 12, marginTop: 6 }}>
                {t("knowledgeNetwork.dataImportWatermarkFallback")}
              </div>
            ) : null}
            {writeMode === "upsert" && lastImport?.watermark?.value ? (
              <div style={{ color: "#8c8c8c", fontSize: 12, marginTop: 6 }}>
                {t("knowledgeNetwork.dataImportLastWatermark", {
                  value: lastImport.watermark.value,
                  at: lastImport.finishedAt,
                })}
              </div>
            ) : null}
          </div>
          {relationRows.length > 0 ? (
            <div style={{ marginBottom: 12 }}>
              <div>{t("knowledgeNetwork.dataImportRelationMapping")}</div>
              <div style={{ color: "#8c8c8c", fontSize: 12, marginBottom: 6 }}>
                {t("knowledgeNetwork.dataImportRelationMappingHint")}
              </div>
              <div style={{ marginBottom: 8 }}>
                <Checkbox
                  checked={autoCreateRelationProperty}
                  onChange={(event) => setAutoCreateRelationProperty(event.target.checked)}
                >
                  {t("knowledgeNetwork.dataImportAutoCreateProperty")}
                </Checkbox>
                <span style={{ color: "#8c8c8c", fontSize: 12, marginLeft: 8 }}>
                  {t("knowledgeNetwork.dataImportAutoCreatePropertyHint")}
                </span>
              </div>
              {propertyNotice ? (
                <Alert
                  className={styles.alert}
                  message={propertyNotice}
                  showIcon
                  style={{ marginBottom: 8 }}
                  type="success"
                />
              ) : null}
              {relationRows.map((relation) => {
                const draft = relationDraft[relation.id] ?? {
                  source: relation.sourceProperty,
                  target: relation.targetProperty,
                };
                return (
                  <div
                    key={relation.id}
                    style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}
                  >
                    <span style={{ minWidth: 120 }}>{relation.name}</span>
                    <Select
                      onChange={(value) =>
                        setRelationDraft((current) => ({
                          ...current,
                          [relation.id]: { ...draft, source: value },
                        }))
                      }
                      options={propertyOptions(relation.sourceObjectTypeId)}
                      placeholder={t("knowledgeNetwork.dataImportRelationSource")}
                      style={{ width: 170 }}
                      value={draft.source || undefined}
                    />
                    <span>→</span>
                    <Select
                      onChange={(value) =>
                        setRelationDraft((current) => ({
                          ...current,
                          [relation.id]: { ...draft, target: value },
                        }))
                      }
                      options={propertyOptions(relation.targetObjectTypeId)}
                      placeholder={t("knowledgeNetwork.dataImportRelationTarget")}
                      style={{ width: 170 }}
                      value={draft.target || undefined}
                    />
                    <AppButton
                      loading={savingRelationId === relation.id}
                      onClick={() => void handleSaveRelation(relation)}
                      size="small"
                      type="link"
                    >
                      {t("knowledgeNetwork.dataImportSaveMapping")}
                    </AppButton>
                  </div>
                );
              })}
            </div>
          ) : null}
          <div className={styles.field}>
            <span className={styles.label}>
              {t("knowledgeNetwork.dataImportTargetObjectTypes")}
            </span>
            <Select
              mode="multiple"
              onChange={(values: string[]) =>
                setExcluded(
                  Object.fromEntries(
                    preview.objectTypes.map((objectType) => [
                      objectType.id,
                      !values.includes(objectType.id),
                    ]),
                  ),
                )
              }
              optionFilterProp="label"
              options={preview.objectTypes.map((objectType) => ({
                label: objectType.name,
                value: objectType.id,
              }))}
              placeholder={t("knowledgeNetwork.dataImportTargetObjectTypesPlaceholder")}
              showSearch
              value={selectedObjectTypes.map((objectType) => objectType.id)}
            />
            <span className={styles.metaText}>{t("knowledgeNetwork.dataImportMappingHelp")}</span>
          </div>
          <div className={styles.field}>
            <span className={styles.label}>{t("knowledgeNetwork.dataImportIdentityStrategy")}</span>
            <Radio.Group
              onChange={(event) => setIdentityMode(event.target.value as "system" | "business")}
              options={[
                {
                  label: t("knowledgeNetwork.dataImportIdentitySystemOption"),
                  value: "system",
                },
                {
                  disabled: !mountObjectType?.primaryKey,
                  label: t("knowledgeNetwork.dataImportIdentityBusinessOption"),
                  value: "business",
                },
              ]}
              value={identityMode}
            />
            <span className={styles.metaText}>
              {t(
                identityMode === "system"
                  ? "knowledgeNetwork.dataImportIdentitySystemHint"
                  : "knowledgeNetwork.dataImportIdentityBusinessHint",
              )}
            </span>
          </div>
          <div className={styles.mountPanel}>
            <div className={styles.mountHeader}>
              <Checkbox
                checked={mountAfterImport}
                disabled={sourceMode !== "dataset"}
                onChange={(event) => setMountAfterImport(event.target.checked)}
              >
                {t("knowledgeNetwork.dataImportMountAfterImport")}
              </Checkbox>
              <span className={styles.metaText}>
                {t("knowledgeNetwork.dataImportMountAfterImportHint")}
              </span>
            </div>
            {mountAfterImport ? (
              <>
                <div className={styles.mountControls}>
                  <Select<DataIngestionMountKind>
                    onChange={setMountKind}
                    options={(
                      ["evidence", "supporting_data", "source_attachment", "reference"] as const
                    ).map((value) => ({
                      label: t(`dataIngestion.instanceMount.kinds.${value}`),
                      value,
                    }))}
                    style={{ width: 180 }}
                    value={mountKind}
                  />
                  <Input.TextArea
                    maxLength={1000}
                    onChange={(event) => setMountReason(event.target.value)}
                    placeholder={t("dataIngestion.instanceMount.mountReasonPlaceholder")}
                    rows={2}
                    showCount
                    style={{ flex: 1, minWidth: 260 }}
                    value={mountReason}
                  />
                </div>
                <Alert
                  message={
                    canMountAfterImport
                      ? identityMode === "system"
                        ? t("knowledgeNetwork.dataImportMountReadySystem")
                        : t("knowledgeNetwork.dataImportMountReady", {
                            column: mountPrimaryKeyColumn,
                            property: mountObjectType?.primaryKey,
                          })
                      : mountUnavailableMessage
                  }
                  showIcon
                  type={canMountAfterImport ? "info" : "warning"}
                />
              </>
            ) : null}
          </div>
          <Collapse
            defaultActiveKey={selectedObjectTypes.map((item) => item.id)}
            items={mappingItems}
          />
          {preview.issues.length > 0 ? (
            <Alert
              className={styles.alert}
              description={
                <ul className={styles.issueList}>
                  {preview.issues.slice(0, 5).map((issue, index) => (
                    <li key={`${issue.row}-${index}`}>
                      {t("knowledgeNetwork.dataImportIssueRow", { row: issue.row })} {issue.message}
                    </li>
                  ))}
                </ul>
              }
              message={t("knowledgeNetwork.dataImportIssues")}
              showIcon
              type="info"
            />
          ) : null}
          {mountProgress ? (
            <div className={styles.mountProgress}>
              <Progress percent={mountProgressPercent} size="small" />
              <span className={styles.metaText}>
                {t("knowledgeNetwork.dataImportMountProgress", {
                  completed: mountProgress.completed,
                  failed: mountProgress.failed,
                  mounted: mountProgress.mounted,
                  total: mountProgress.total,
                })}
              </span>
            </div>
          ) : null}
          <div className={styles.actions}>
            <AppButton
              onClick={() => {
                setMountProgress(null);
                setStep(0);
              }}
              size="small"
              type="text"
            >
              {t("knowledgeNetwork.dataImportBack")}
            </AppButton>
            <span className={styles.spacer} />
            <AppButton
              loading={importing}
              onClick={() => void handleImport()}
              size="small"
              type="primary"
            >
              {importing
                ? t("knowledgeNetwork.dataImportImporting")
                : mountAfterImport
                  ? t("knowledgeNetwork.dataImportStartAndMount")
                  : t("knowledgeNetwork.dataImportStart")}
            </AppButton>
          </div>
        </div>
      ) : null}

      {step === 2 && report ? (
        <div className={styles.body}>
          <Alert
            message={
              report.ok
                ? t("knowledgeNetwork.dataImportReportOk", {
                    seconds: (report.elapsedMs / 1000).toFixed(1),
                  })
                : t("knowledgeNetwork.dataImportReportFail")
            }
            showIcon
            type={report.ok ? "success" : "error"}
          />
          {report.mountSummary ? (
            <Alert
              action={
                retryMountTargets.length > 0 ? (
                  <AppButton
                    loading={retryingMounts}
                    onClick={() => void retryFailedMounts()}
                    size="small"
                  >
                    {t("knowledgeNetwork.dataImportRetryFailedMounts")}
                  </AppButton>
                ) : undefined
              }
              className={styles.alert}
              description={
                <>
                  {report.mountSummary.errors.length > 0 ? (
                    <ul className={styles.issueList}>
                      {report.mountSummary.errors.map((mountError, index) => (
                        <li key={`${mountError}-${index}`}>{mountError}</li>
                      ))}
                    </ul>
                  ) : null}
                  {retryMountTargets.length > 0 ? (
                    <div>{t("knowledgeNetwork.dataImportRetryMountHint")}</div>
                  ) : null}
                </>
              }
              message={t("knowledgeNetwork.dataImportMountSummary", {
                candidates: report.mountSummary.candidates,
                failed: report.mountSummary.failed,
                mounted: report.mountSummary.mounted,
                skipped: report.mountSummary.skipped,
              })}
              showIcon
              type={
                report.mountSummary.failed > 0
                  ? report.mountSummary.mounted > 0
                    ? "warning"
                    : "error"
                  : report.mountSummary.errors.length > 0
                    ? "warning"
                    : "success"
              }
            />
          ) : null}
          <Table
            columns={reportColumns}
            dataSource={report.objects}
            pagination={false}
            rowKey={(item) => item.objectTypeId}
            size="small"
            style={{ marginTop: 16 }}
          />

          {report.routing && report.routing.total > 0 ? (
            <Alert
              className={styles.alert}
              message={t("knowledgeNetwork.dataImportRoutingSummary", {
                assigned: report.routing.assigned,
                deduped: report.routing.deduped ?? 0,
                skipped: report.routing.skipped,
                total: report.routing.total,
                types: Object.values(report.routing.byObjectType ?? {}).filter((count) => count > 0)
                  .length,
              })}
              showIcon
              style={{ marginTop: 12 }}
              type="info"
            />
          ) : null}

          {report.relations && report.relations.length > 0 ? (
            <Table
              columns={relationColumns}
              dataSource={report.relations}
              pagination={false}
              rowKey={(item) => item.relationTypeId}
              size="small"
              style={{ marginTop: 16 }}
              title={() => t("knowledgeNetwork.dataImportRelations")}
            />
          ) : null}
          {report.issues.length > 0 ? (
            <Alert
              className={styles.alert}
              description={
                <ul className={styles.issueList}>
                  {report.issues.slice(0, 5).map((issue, index) => (
                    <li key={`${issue.row}-${index}`}>
                      {t("knowledgeNetwork.dataImportIssueRow", { row: issue.row })} {issue.message}
                    </li>
                  ))}
                </ul>
              }
              message={t("knowledgeNetwork.dataImportIssues")}
              showIcon
              type="info"
            />
          ) : null}
          <div className={styles.actions}>
            <span className={styles.spacer} />
            <AppButton
              onClick={() => {
                setMountProgress(null);
                setStep(1);
              }}
              size="small"
              type="text"
            >
              {t("knowledgeNetwork.dataImportBackToMapping")}
            </AppButton>
            <AppButton onClick={onClose} size="small" type="primary">
              {t("knowledgeNetwork.dataImportDone")}
            </AppButton>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
