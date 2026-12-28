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
  Modal,
  Radio,
  Select,
  Spin,
  Steps,
  Table,
  Tag,
  Upload,
} from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UploadOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import {
  listDataImportDatasets,
  listDataImportDatasetTables,
  listDataImportReportGraphs,
  listDataImportSpaces,
  listDataImportConnections,
  listDataImportRelationMappings,
  listDataImportTables,
  previewDataConnection,
  previewDataFile,
  previewDataImport,
  previewDataReportGraph,
  fetchDataImportRows,
  runDataConnectionImport,
  runDataFileImport,
  runDataImport,
  runDataReportGraphImport,
  runMergedDataImport,
  fetchSheetLinks,
  resolveSheetLinkRelationMappings,
  saveDataImportRelationMapping,
  suggestRelationJoins,
  type DataImportConnection,
  type DataImportDataset,
  type DataImportDatasetTable,
  type DataImportDatasetObjectBinding,
  type DataImportLastImport,
  type DataImportTable,
  type DataImportFilePreview,
  type DataImportMapping,
  type DataImportPreview,
  type DataImportRelationMapping,
  type DataImportRelationReport,
  type DataImportReport,
  type DataImportReportGraph,
  type DataImportReportGraphRecordType,
  type DataImportRoutingMode,
  type DataImportSourceField,
  type DataImportSpace,
  type DataImportWriteMode,
  type DataImportWriteOptions,
  type DataImportSheetLink,
} from "@/modules/knowledge-network/services/data-import.service";
import {
  availableSourceFields,
  buildDataImportMapping,
  suggestImportPropertyName,
  trustedDataImportMapping,
} from "@/modules/knowledge-network/components/data-import/data-import-mapping";
import {
  applyEntityContextMappings,
  batchContextBaseMapping,
  entityContextRelationMapping,
  entityInstanceLabel,
  listContextRelationCandidates,
  type DataImportContextRelationCandidate,
  type DataImportEntityContext,
} from "@/modules/knowledge-network/components/data-import/data-import-entity-context";
import {
  assessRelationValidity,
  suggestRelationValidity,
  type RelationValidityConfig,
} from "@/modules/knowledge-network/services/relation-validity";
import { listObjectTypeInstancesForMount } from "@/modules/knowledge-network/services/object-type.service";
import {
  editableRowEditorColumns,
  normalizeRowEditorFieldNames,
  rowEditorInputValue,
  rowEditorRowsForSheet,
  rowEditorRowsWithData,
  rowEditorScrollWidth,
  rowEditorSheetNames,
  rowEditorSourceIndex,
} from "@/modules/knowledge-network/components/data-import/data-import-row-editor";
import {
  chosenImportablePreflightRows,
  duplicatePreflightObjectTypes,
  fullPreflightRowCount,
  initialPreflightSelection,
  isNormalBatchImportable,
  isWideMappingUnderrouted,
  mergeableJoinColumn,
  orderPreflightRowsForReview,
  type PreflightSelectionMode,
} from "@/modules/knowledge-network/components/data-import/data-import-preflight-selection";

import styles from "./DataImportWizard.module.css";

type MappingPreviewState = Pick<DataImportPreview, "documents" | "issues" | "stats">;

type BatchImportResult = {
  sheet: string;
  written: number;
  failed: number;
  objects: string[];
  error?: string;
};

type EntityContextDraft = {
  parentInstanceKey: string;
  relationKey: string;
};

type EntityInstanceOption = {
  label: string;
  value: string;
};

type BatchContextItem = {
  error?: string;
  mapping: DataImportMapping;
  preview: DataImportPreview;
  table: DataImportDatasetTable;
  targetObjectTypeIds: string[];
};

function entityContextRelationKey(relationId: string, parentObjectTypeId: string) {
  return `${relationId}::${parentObjectTypeId}`;
}

function batchEntityContextKey(tableId: string, objectTypeId: string) {
  return `${tableId}::${objectTypeId}`;
}

function displayPreviewValue(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "--";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? "--";
  } catch {
    return "--";
  }
}

function createBatchImportReport(
  networkId: string,
  startedAtMs: number,
  results: BatchImportResult[],
): DataImportReport {
  const finishedAtMs = Date.now();
  return {
    ok: results.length > 0 && results.every((item) => !item.error && item.failed === 0),
    networkId,
    datasetId: "batch",
    startedAt: new Date(startedAtMs).toISOString(),
    finishedAt: new Date(finishedAtMs).toISOString(),
    elapsedMs: Math.max(0, finishedAtMs - startedAtMs),
    objects: results.map((item, index) => ({
      objectTypeId: `batch-${index}`,
      objectTypeName: item.sheet || `#${index + 1}`,
      written: item.written,
      failed: item.failed,
      bound: item.written > 0 && !item.error,
      error: item.error,
    })),
    issues: results.flatMap((item, index) =>
      item.error ? [{ row: index + 1, message: `${item.sheet}: ${item.error}` }] : [],
    ),
  };
}

export type DataImportWizardProps = {
  initialObjectTypeId?: string;
  networkId: string;
  onClose: () => void;
  onImported?: (report: DataImportReport) => void;
  open: boolean;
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
  const [reportGraphs, setReportGraphs] = useState<DataImportReportGraph[]>([]);
  const [reportGraphId, setReportGraphId] = useState("");
  const [reportGraphRecordType, setReportGraphRecordType] =
    useState<DataImportReportGraphRecordType>("entity");
  const [loadingReportGraphs, setLoadingReportGraphs] = useState(false);
  const [spaceId, setSpaceId] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [datasetTables, setDatasetTables] = useState<DataImportDatasetTable[]>([]);
  const [datasetTableId, setDatasetTableId] = useState("");
  const [datasetTableIds, setDatasetTableIds] = useState<string[]>([]);
  const [batchImporting, setBatchImporting] = useState(false);
  const [batchProgress, setBatchProgress] = useState("");
  const [batchResults, setBatchResults] = useState<BatchImportResult[]>([]);
  const [batchContextOpen, setBatchContextOpen] = useState(false);
  const [batchContextLoading, setBatchContextLoading] = useState(false);
  const [batchContextItems, setBatchContextItems] = useState<BatchContextItem[]>([]);
  const [batchContextDrafts, setBatchContextDrafts] = useState<Record<string, EntityContextDraft>>(
    {},
  );
  const [batchContextOptions, setBatchContextOptions] = useState<
    Record<string, EntityInstanceOption[]>
  >({});
  const [batchContextLoadingKeys, setBatchContextLoadingKeys] = useState<Record<string, boolean>>(
    {},
  );
  const [sheetName, setSheetName] = useState("");
  const [sourceMode, setSourceMode] = useState<
    "dataset" | "report_graph" | "file" | "connection"
  >("dataset");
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
  const [routingMode, setRoutingMode] = useState<DataImportRoutingMode>("single");
  const [propertyNames, setPropertyNames] = useState<Record<string, Record<string, string>>>({});
  const [report, setReport] = useState<DataImportReport | null>(null);
  const [mappingPreview, setMappingPreview] = useState<MappingPreviewState | null>(null);
  const [mappingPreviewLoading, setMappingPreviewLoading] = useState(false);
  const [mappingPreviewError, setMappingPreviewError] = useState("");
  const [writeMode, setWriteMode] = useState<DataImportWriteMode>("replace");
  const [watermarkField, setWatermarkField] = useState("");
  const [watermarkCandidates, setWatermarkCandidates] = useState<string[]>([]);
  const [lastImport, setLastImport] = useState<DataImportLastImport | null>(null);
  const [relationMappings, setRelationMappings] = useState<DataImportRelationMapping[]>([]);
  const [relationDraft, setRelationDraft] = useState<
    Record<
      string,
      {
        source: string;
        target: string;
        validFrom: string;
        validTo: string;
      }
    >
  >({});
  const [entityContextDrafts, setEntityContextDrafts] = useState<
    Record<string, EntityContextDraft>
  >({});
  const [entityInstanceOptions, setEntityInstanceOptions] = useState<
    Record<string, EntityInstanceOption[]>
  >({});
  const [entityInstanceLoading, setEntityInstanceLoading] = useState<Record<string, boolean>>({});
  const [savingRelationId, setSavingRelationId] = useState("");
  const [autoCreateRelationProperty, setAutoCreateRelationProperty] = useState(true);
  const [propertyNotice, setPropertyNotice] = useState("");
  const [identityMode, setIdentityMode] = useState<"system" | "business">("system");
  const [preflightOpen, setPreflightOpen] = useState(false);
  const [rowEditorOpen, setRowEditorOpen] = useState(false);
  const [rowEditorLoading, setRowEditorLoading] = useState(false);
  const [rowEditorRows, setRowEditorRows] = useState<Array<Record<string, unknown>>>([]);
  const [rowEditorSheet, setRowEditorSheet] = useState("");
  const [rowExcluded, setRowExcluded] = useState<number[]>([]);
  const [rowOverrides, setRowOverrides] = useState<Record<number, Record<string, unknown>>>({});
  const [sheetLinks, setSheetLinks] = useState<DataImportSheetLink[]>([]);
  const [sheetLinkApplying, setSheetLinkApplying] = useState(false);
  const [sheetLinkApplyNotice, setSheetLinkApplyNotice] = useState("");
  const [sheetLinkApplyFailed, setSheetLinkApplyFailed] = useState(false);
  const [preflightSelectedIds, setPreflightSelectedIds] = useState<string[]>([]);
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [showIncompatiblePreflight, setShowIncompatiblePreflight] = useState(false);
  const preferredDatasetTableIdRef = useRef("");
  const [preflightRows, setPreflightRows] = useState<
    {
      id: string;
      name: string;
      rows: number;
      objects: string[];
      objectBindings: DataImportDatasetObjectBinding[];
      zeroObjects: string[];
      error?: string;
      lastIngestedAt?: string;
    }[]
  >([]);

  const resetState = useCallback(() => {
    setStep(0);
    setDatasets([]);
    setReportGraphs([]);
    setReportGraphId("");
    setReportGraphRecordType("entity");
    setLoadingReportGraphs(false);
    setDatasetId("");
    setDatasetTables([]);
    setDatasetTableId("");
    setDatasetTableIds([]);
    preferredDatasetTableIdRef.current = "";
    setSheetName("");
    setFile(null);
    setFilePreview(null);
    setSourceMode("dataset");
    setPreview(null);
    setMappingPreview(null);
    setMappingPreviewLoading(false);
    setMappingPreviewError("");
    setReport(null);
    setError("");
    setExcluded({});
    setRowEditorOpen(false);
    setRowEditorRows([]);
    setRowEditorSheet("");
    setRowExcluded([]);
    setRowOverrides({});
    setSheetLinks([]);
    setSheetLinkApplying(false);
    setSheetLinkApplyNotice("");
    setSheetLinkApplyFailed(false);
    setPreflightRows([]);
    setPreflightSelectedIds([]);
    setPreflightLoading(false);
    setShowIncompatiblePreflight(false);
    setBatchProgress("");
    setBatchContextOpen(false);
    setBatchContextLoading(false);
    setBatchContextItems([]);
    setBatchContextDrafts({});
    setBatchContextOptions({});
    setBatchContextLoadingKeys({});
    setRoutingMode("single");
    setPropertyNames({});
    setWriteMode("replace");
    setWatermarkField("");
    setWatermarkCandidates([]);
    setLastImport(null);
    setIdentityMode("system");
    setRelationMappings([]);
    setRelationDraft({});
    setEntityContextDrafts({});
    setEntityInstanceOptions({});
    setEntityInstanceLoading({});
    setSavingRelationId("");
    setAutoCreateRelationProperty(true);
    setPropertyNotice("");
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

  useEffect(() => {
    if (!open || !spaceId || sourceMode !== "report_graph") {
      return;
    }
    let cancelled = false;
    setLoadingReportGraphs(true);
    setReportGraphId("");
    setReportGraphs([]);
    void listDataImportReportGraphs(spaceId)
      .then((items) => {
        if (!cancelled) setReportGraphs(items);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : String(loadError));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingReportGraphs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, sourceMode, spaceId]);

  const selectedDataset = useMemo(
    () => datasets.find((item) => item.id === datasetId) ?? null,
    [datasetId, datasets],
  );
  const selectedReportGraph = useMemo(
    () => reportGraphs.find((item) => item.id === reportGraphId) ?? null,
    [reportGraphId, reportGraphs],
  );

  useEffect(() => {
    if (!open || !spaceId || !datasetId) {
      setDatasetTables([]);
      setDatasetTableId("");
      setDatasetTableIds([]);
      preferredDatasetTableIdRef.current = "";
      setSheetName("");
      return;
    }
    let cancelled = false;
    const embeddedTables = selectedDataset?.tables ?? [];
    if (embeddedTables.length > 0) {
      const requestedTableId = preferredDatasetTableIdRef.current;
      const preferred =
        (requestedTableId
          ? embeddedTables.find((item) => item.id === requestedTableId)
          : undefined) ??
        embeddedTables.find((item) => item.isDefault) ??
        (embeddedTables.length === 1 ? embeddedTables[0] : undefined);
      setDatasetTables(embeddedTables);
      setDatasetTableId(preferred?.id ?? "");
      setDatasetTableIds(preferred ? [preferred.id] : []);
      preferredDatasetTableIdRef.current = "";
      setSheetName("");
      return;
    }
    setDatasetTables([]);
    setDatasetTableId("");
    setDatasetTableIds([]);
    setSheetName("");
    void listDataImportDatasetTables(spaceId, datasetId)
      .then((items) => {
        if (cancelled) return;
        setDatasetTables(items);
        const requestedTableId = preferredDatasetTableIdRef.current;
        const preferred =
          (requestedTableId ? items.find((item) => item.id === requestedTableId) : undefined) ??
          items.find((item) => item.isDefault) ??
          (items.length === 1 ? items[0] : undefined);
        setDatasetTableId(preferred?.id ?? "");
        setDatasetTableIds(preferred ? [preferred.id] : []);
        preferredDatasetTableIdRef.current = "";
      })
      .catch(() => {
        if (!cancelled) {
          setDatasetTables([]);
          setDatasetTableId("");
          setDatasetTableIds([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedDataset, spaceId, datasetId]);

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
    setMappingPreview({
      documents: source.documents,
      issues: source.issues,
      stats: source.stats,
    });
    setMappingPreviewError("");
    const nextExcluded: Record<string, boolean> = {};
    const nextPropertyNames: Record<string, Record<string, string>> = {};
    // 后端已根据显式路由模式完成分派；只勾选实际建议且能生成文档的对象类。
    const counts = source.stats.byObjectType ?? {};
    const suggestedMappings = source.mapping.objects.filter(
      (objectMapping) => objectMapping.fields.length > 0,
    );
    const matchedTypes = source.mapping.objects.filter(
      (objectMapping) =>
        objectMapping.fields.length > 0 &&
        (Object.keys(counts).length === 0 || (counts[objectMapping.objectTypeId] ?? 0) > 0),
    );
    const preferredIds = new Set(
      (matchedTypes.length > 0 ? matchedTypes : suggestedMappings).map(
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
          suggestImportPropertyName(objectType, sourceField.name, usedProperties);
        if (suggested) usedProperties.add(suggested);
        fieldNames[sourceField.name] = suggested;
      }
      nextPropertyNames[objectType.id] = fieldNames;
    }
    setExcluded(nextExcluded);
    setPropertyNames(nextPropertyNames);
    setRoutingMode(source.mapping.routingMode ?? "single");
    setStep(1);
  };

  const handlePreview = async () => {
    setPreviewing(true);
    setError("");
    setEntityContextDrafts({});
    setEntityInstanceOptions({});
    setEntityInstanceLoading({});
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
      if (sourceMode === "report_graph") {
        if (!spaceId || !reportGraphId) return;
        const result = await previewDataReportGraph({
          spaceId,
          networkId,
          graphId: reportGraphId,
          recordType: reportGraphRecordType,
        });
        applyPreview(result);
        return;
      }
      if (!spaceId || !datasetId) return;
      const result = await previewDataImport({
        spaceId,
        datasetId,
        tableId: datasetTableId || undefined,
        networkId,
        sheetName: sheetName || undefined,
      });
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

  const singleObjectType = selectedObjectTypes.length === 1 ? selectedObjectTypes[0] : null;
  const contextCandidatesByObjectType = useMemo(() => {
    const result = new Map<string, DataImportContextRelationCandidate[]>();
    for (const objectType of selectedObjectTypes) {
      result.set(
        objectType.id,
        listContextRelationCandidates(relationMappings, preview?.objectTypes ?? [], objectType.id),
      );
    }
    return result;
  }, [preview?.objectTypes, relationMappings, selectedObjectTypes]);
  const entityContexts = useMemo(() => {
    const result: Record<string, DataImportEntityContext> = {};
    for (const objectType of selectedObjectTypes) {
      const draft = entityContextDrafts[objectType.id];
      const candidate = contextCandidatesByObjectType
        .get(objectType.id)
        ?.find(
          (item) =>
            entityContextRelationKey(item.relationId, item.parentObjectTypeId) ===
            draft?.relationKey,
        );
      if (!candidate || !draft?.parentInstanceKey) continue;
      const optionKey = entityContextRelationKey(
        candidate.relationId,
        candidate.parentObjectTypeId,
      );
      const option = entityInstanceOptions[optionKey]?.find(
        (item) => item.value === draft.parentInstanceKey,
      );
      if (!option) continue;
      result[objectType.id] = {
        ...candidate,
        parentInstanceKey: option.value,
        parentInstanceLabel: option.label,
      };
    }
    return result;
  }, [
    contextCandidatesByObjectType,
    entityContextDrafts,
    entityInstanceOptions,
    selectedObjectTypes,
  ]);
  const hasIncompleteEntityContext = useMemo(
    () =>
      selectedObjectTypes.some((objectType) => {
        const draft = entityContextDrafts[objectType.id];
        return Boolean(draft?.relationKey && !draft.parentInstanceKey);
      }),
    [entityContextDrafts, selectedObjectTypes],
  );
  const hasIncompleteBatchContext = useMemo(
    () =>
      batchContextItems.some((item) =>
        item.targetObjectTypeIds.some((objectTypeId) => {
          const draft = batchContextDrafts[batchEntityContextKey(item.table.id, objectTypeId)];
          return Boolean(draft?.relationKey && !draft.parentInstanceKey);
        }),
      ),
    [batchContextDrafts, batchContextItems],
  );

  async function fetchEntityInstanceOptions(
    candidate: DataImportContextRelationCandidate,
    objectTypes: DataImportPreview["objectTypes"],
  ) {
    const result = await listObjectTypeInstancesForMount(networkId, candidate.parentObjectTypeId, {
      limit: 100,
    });
    const parentObjectType = objectTypes.find((item) => item.id === candidate.parentObjectTypeId);
    if (!parentObjectType) return [];
    const seen = new Set<string>();
    return result.rows.flatMap((row) => {
      const raw = row[candidate.parentPrimaryKey];
      if (raw === null || raw === undefined || String(raw).trim() === "") return [];
      const value = String(raw).trim();
      if (seen.has(value)) return [];
      seen.add(value);
      const label = entityInstanceLabel(row, parentObjectType, candidate.parentPrimaryKey);
      return [
        {
          label: label === value ? value : `${label}（${value}）`,
          value,
        },
      ];
    });
  }

  async function loadEntityInstances(candidate: DataImportContextRelationCandidate) {
    const optionKey = entityContextRelationKey(candidate.relationId, candidate.parentObjectTypeId);
    setEntityInstanceLoading((current) => ({ ...current, [optionKey]: true }));
    try {
      const options = await fetchEntityInstanceOptions(candidate, preview?.objectTypes ?? []);
      setEntityInstanceOptions((current) => ({ ...current, [optionKey]: options }));
    } catch (loadError) {
      setEntityInstanceOptions((current) => ({ ...current, [optionKey]: [] }));
      setError(
        t("knowledgeNetwork.dataImportRelatedEntityLoadError", {
          error: loadError instanceof Error ? loadError.message : String(loadError),
        }),
      );
    } finally {
      setEntityInstanceLoading((current) => ({ ...current, [optionKey]: false }));
    }
  }

  function selectEntityContextRelation(
    objectTypeId: string,
    candidate: DataImportContextRelationCandidate | undefined,
  ) {
    if (!candidate) {
      setEntityContextDrafts((current) => {
        const next = { ...current };
        delete next[objectTypeId];
        return next;
      });
      return;
    }
    const relationKey = entityContextRelationKey(
      candidate.relationId,
      candidate.parentObjectTypeId,
    );
    setEntityContextDrafts((current) => ({
      ...current,
      [objectTypeId]: {
        parentInstanceKey: "",
        relationKey,
      },
    }));
    const optionKey = relationKey;
    if (!entityInstanceOptions[optionKey] && !entityInstanceLoading[optionKey]) {
      void loadEntityInstances(candidate);
    }
  }

  const rowEditorMappedColumns = useMemo(
    () =>
      Array.from(
        new Set(
          (preview?.mapping.objects ?? []).flatMap((mapping) =>
            (mapping.fields ?? [])
              .map((field) => field.sourceColumn)
              .filter((name): name is string => Boolean(name)),
          ),
        ),
      ),
    [preview?.mapping.objects],
  );
  const rowEditorSheets = useMemo(() => rowEditorSheetNames(rowEditorRows), [rowEditorRows]);
  const rowEditorSheetRows = useMemo(
    () => rowEditorRowsForSheet(rowEditorRows, rowEditorSheet),
    [rowEditorRows, rowEditorSheet],
  );
  const rowEditorColumns = useMemo(
    () => editableRowEditorColumns(rowEditorSheetRows, rowEditorMappedColumns),
    [rowEditorMappedColumns, rowEditorSheetRows],
  );
  const visibleRowEditorRows = useMemo(
    () => rowEditorRowsWithData(rowEditorSheetRows, rowEditorColumns),
    [rowEditorColumns, rowEditorSheetRows],
  );
  const rowEditorHasMultipleSheets = rowEditorSheets.length > 1;

  const buildMapping = (source: DataImportPreview): DataImportMapping => {
    return applyEntityContextMappings(
      buildDataImportMapping(source, excluded, propertyNames, identityMode, routingMode),
      entityContexts,
    );
  };

  useEffect(() => {
    if (step !== 1 || !preview) {
      return undefined;
    }
    const mapping = applyEntityContextMappings(
      buildDataImportMapping(preview, excluded, propertyNames, identityMode, routingMode),
      entityContexts,
    );
    if (mapping.objects.length === 0 || mapping.objects.every((item) => item.fields.length === 0)) {
      setMappingPreview({ documents: {}, issues: [], stats: preview.stats });
      setMappingPreviewError("");
      setMappingPreviewLoading(false);
      return undefined;
    }
    if (sourceMode === "file" && !file) {
      setMappingPreviewLoading(false);
      return undefined;
    }
    if (sourceMode === "connection" && (!connectionId || !tableId)) {
      setMappingPreviewLoading(false);
      return undefined;
    }
    if (sourceMode === "report_graph" && (!spaceId || !reportGraphId)) {
      setMappingPreviewLoading(false);
      return undefined;
    }
    if (
      sourceMode === "dataset" &&
      (!spaceId || !datasetId || (datasetTables.length > 1 && !datasetTableId))
    ) {
      setMappingPreviewLoading(false);
      return undefined;
    }

    let cancelled = false;
    setMappingPreviewLoading(true);
    setMappingPreviewError("");
    const timer = window.setTimeout(() => {
      const request =
        sourceMode === "file" && file
          ? previewDataFile({ file, mapping, networkId })
          : sourceMode === "connection" && connectionId && tableId
            ? previewDataConnection({
                catalogId: connectionId,
                mapping,
                networkId,
                resourceId: tableId,
                tableName: tables.find((item) => item.id === tableId)?.name ?? tableId,
              })
            : sourceMode === "report_graph"
              ? previewDataReportGraph({
                  graphId: reportGraphId,
                  mapping,
                  networkId,
                  recordType: reportGraphRecordType,
                  spaceId,
                })
              : previewDataImport({
                  datasetId,
                  tableId: datasetTableId || undefined,
                  mapping,
                  networkId,
                  sheetName: sheetName || undefined,
                  spaceId,
                });
      void request
        .then((result) => {
          if (cancelled) return;
          setMappingPreview({
            documents: result.documents,
            issues: result.issues,
            stats: result.stats,
          });
        })
        .catch((previewError: unknown) => {
          if (cancelled) return;
          setMappingPreview(null);
          setMappingPreviewError(
            previewError instanceof Error ? previewError.message : String(previewError),
          );
        })
        .finally(() => {
          if (!cancelled) setMappingPreviewLoading(false);
        });
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    connectionId,
    datasetId,
    datasetTableId,
    datasetTables,
    entityContexts,
    excluded,
    file,
    identityMode,
    networkId,
    preview,
    propertyNames,
    reportGraphId,
    reportGraphRecordType,
    routingMode,
    sheetName,
    sourceMode,
    spaceId,
    step,
    tableId,
    tables,
  ]);

  const handleImport = async () => {
    if (!preview) {
      return;
    }
    const mapping = buildMapping(preview);
    const routedCounts = mappingPreview?.stats.byObjectType ?? {};
    const routedTypeIds = new Set(
      Object.entries(routedCounts)
        .filter(([, count]) => count > 0)
        .map(([objectTypeId]) => objectTypeId),
    );
    if (
      routingMode === "project" &&
      isWideMappingUnderrouted(mapping.objects.length, routedTypeIds.size)
    ) {
      setError(t("knowledgeNetwork.dataImportWideUnderrouted"));
      return;
    }
    const missingProjectedObjects =
      routingMode === "project"
        ? mapping.objects
            .filter((item) => !routedTypeIds.has(item.objectTypeId))
            .map((item) => item.objectTypeName)
        : [];
    if (missingProjectedObjects.length > 0) {
      setError(
        t("knowledgeNetwork.dataImportProjectMissingObjects", {
          objects: missingProjectedObjects.join("、"),
        }),
      );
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
    if (sourceMode === "report_graph" && (!spaceId || !reportGraphId)) {
      return;
    }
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
    const options: DataImportWriteOptions = {
      writeMode,
      ...(sourceMode === "dataset" && rowExcluded.length > 0
        ? { excludeIndexes: rowExcluded }
        : {}),
      ...(sourceMode === "dataset" && Object.keys(rowOverrides).length > 0
        ? { overrides: rowOverrides }
        : {}),
    };
    if (writeMode === "upsert" && watermarkField) {
      options.watermarkField = watermarkField;
      options.watermarkValue = lastImport?.watermark?.value ?? "";
    }
    setImporting(true);
    setError("");
    try {
      const contextRelationIds = new Set<string>();
      for (const context of Object.values(entityContexts)) {
        const relation = relationMappings.find((item) => item.id === context.relationId);
        if (!relation) {
          throw new Error(
            t("knowledgeNetwork.dataImportRelatedEntityRelationMissing", {
              relation: context.relationId,
            }),
          );
        }
        const relationUpdate = entityContextRelationMapping(context, relation);
        const draft = relationDraft[relation.id];
        const saved = await saveDataImportRelationMapping({
          networkId,
          relationTypeId: relation.id,
          sourceProperty: relationUpdate.sourceProperty,
          targetProperty: relationUpdate.targetProperty,
          autoCreate: true,
          validFromProperty: draft?.validFrom ?? relation.validFromProperty ?? "",
          validToProperty: draft?.validTo ?? relation.validToProperty ?? "",
        });
        contextRelationIds.add(relation.id);
        setRelationMappings((current) =>
          current.map((entry) => (entry.id === saved.item.id ? saved.item : entry)),
        );
      }
      const objectIds = new Set(preview?.mapping.objects.map((item) => item.objectTypeId) ?? []);
      const pendingRelationSaves = relationMappings.filter((relation) => {
        if (contextRelationIds.has(relation.id)) return false;
        if (
          !objectIds.has(relation.sourceObjectTypeId) ||
          !objectIds.has(relation.targetObjectTypeId)
        ) {
          return false;
        }
        const draft = relationDraft[relation.id];
        if (!draft?.source || !draft.target) return false;
        return (
          draft.source !== relation.sourceProperty ||
          draft.target !== relation.targetProperty ||
          draft.validFrom !== (relation.validFromProperty ?? "") ||
          draft.validTo !== (relation.validToProperty ?? "")
        );
      });
      for (const relation of pendingRelationSaves) {
        const draft = relationDraft[relation.id];
        const saved = await saveDataImportRelationMapping({
          networkId,
          relationTypeId: relation.id,
          sourceProperty: draft.source,
          targetProperty: draft.target,
          autoCreate: autoCreateRelationProperty,
          validFromProperty: draft.validFrom,
          validToProperty: draft.validTo,
        });
        setRelationMappings((current) =>
          current.map((entry) => (entry.id === saved.item.id ? saved.item : entry)),
        );
      }
      if (pendingRelationSaves.length > 0) {
        setPropertyNotice(
          t("knowledgeNetwork.dataImportRelationAutoSaved", { count: pendingRelationSaves.length }),
        );
      }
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
            : sourceMode === "report_graph"
              ? await runDataReportGraphImport({
                  graphId: reportGraphId,
                  mapping,
                  networkId,
                  options,
                  recordType: reportGraphRecordType,
                  spaceId,
                })
              : await runDataImport({
                  spaceId,
                  datasetId,
                  tableId: datasetTableId || undefined,
                  networkId,
                  mapping,
                  sheetName: sheetName || undefined,
                  options,
                });
      setReport(importedReport);
      setStep(2);
      onImported?.(importedReport);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : String(importError));
    } finally {
      setImporting(false);
    }
  };

  /** 打开“编辑导入数据行”：读取原始行，供剔除/改单元格。 */
  const openRowEditor = async () => {
    if (sourceMode !== "dataset" || !spaceId || !datasetId) {
      return;
    }
    setRowEditorOpen(true);
    setRowEditorLoading(true);
    try {
      let rows: unknown[] = [];
      try {
        rows = await fetchDataImportRows({
          spaceId,
          datasetId,
          tableId: datasetTableId || undefined,
          sheetName: sheetName || undefined,
          limit: 50,
        });
      } catch {
        rows = preview?.rows ?? [];
      }
      if (rows.length === 0) {
        rows = preview?.rows ?? [];
      }
      const mappingNames = Array.from(
        new Set(
          (preview?.mapping?.objects ?? []).flatMap((mapping) =>
            (mapping.fields ?? [])
              .map((item) => item.sourceColumn)
              .filter((name): name is string => Boolean(name)),
          ),
        ),
      );
      const rawFieldNames =
        mappingNames.length > 0
          ? mappingNames
          : (preview?.sourceFields ?? []).map((field) => field.name);
      const splitFieldNames = normalizeRowEditorFieldNames(rawFieldNames);
      const looksLikeCharKeys = (value: object) => {
        const keys = Object.keys(value);
        return keys.length > 3 && keys.every((key) => key.length <= 1 || /^\d+$/.test(key));
      };
      const firstRow = rows[0];
      let fieldNames = splitFieldNames;
      if (
        fieldNames.length === 0 &&
        firstRow &&
        typeof firstRow === "object" &&
        !Array.isArray(firstRow) &&
        looksLikeCharKeys(firstRow)
      ) {
        const joined = Object.keys(firstRow).join("");
        fieldNames = joined.includes(",") ? joined.split(",").map((name) => name.trim()) : [];
      }
      const normalizedRows = rows.map((row, rowIndex) => {
        const raw: unknown = row;
        if (typeof raw === "string") {
          const cells = raw.split(",");
          const normalized: Record<string, unknown> = {};
          cells.forEach((cell, index) => {
            const key = fieldNames[index] ?? `col_${index + 1}`;
            normalized[key] = cell;
          });
          normalized.__row_index = rowIndex;
          return normalized;
        }
        if (Array.isArray(raw)) {
          const normalized: Record<string, unknown> = {};
          (raw as unknown[]).forEach((cell, index) => {
            const key = fieldNames[index] ?? `col_${index + 1}`;
            normalized[key] = cell;
          });
          normalized.__row_index = rowIndex;
          return normalized;
        }
        const record = raw as Record<string, unknown>;
        if (looksLikeCharKeys(record)) {
          const cells = Object.values(record);
          const normalized: Record<string, unknown> = {};
          cells.forEach((cell, index) => {
            const key = fieldNames[index] ?? `col_${index + 1}`;
            normalized[key] = cell;
          });
          normalized.__row_index = rowIndex;
          return normalized;
        }
        return { ...record, __row_index: rowIndex };
      });
      const normalized = normalizedRows;
      setRowEditorRows(normalized);
      setRowEditorSheet(rowEditorSheetNames(normalized)[0] ?? "");
      setRowExcluded([]);
      setRowOverrides({});
    } catch (rowError) {
      setError(rowError instanceof Error ? rowError.message : String(rowError));
    } finally {
      setRowEditorLoading(false);
    }
  };

  /** 批量导入全部数据集：逐数据集/表预览 → 自动映射 → 导入，结果按表汇总。 */
  const handleBatchImportDatasets = async (datasetIds?: Iterable<string>) => {
    const allowedIds = new Set(
      preflightRows.filter((row) => isNormalBatchImportable(row)).map((row) => row.id),
    );
    const requestedIds =
      datasetIds ??
      preflightRows.filter((row) => isNormalBatchImportable(row)).map((row) => row.id);
    const effectiveIds = Array.from(requestedIds).filter((id) => allowedIds.has(id));
    const selected = new Set(Array.from(effectiveIds));
    const selectedDatasets = new Set(
      Array.from(selected, (value) => value.split("::")[0] || value),
    );
    const importDatasets = datasets.filter((dataset) => selectedDatasets.has(dataset.id));
    if (!spaceId || importDatasets.length === 0) {
      return;
    }
    setBatchImporting(true);
    setBatchProgress("");
    setBatchResults([]);
    setError("");
    const startedAtMs = Date.now();
    const results: BatchImportResult[] = [];
    let currentStep = 0;
    try {
      for (const dataset of importDatasets) {
        const datasetTableList = dataset.tables?.length
          ? dataset.tables
          : await listDataImportDatasetTables(spaceId, dataset.id).catch(() => []);
        const selectedTables = !selected.has(dataset.id)
          ? datasetTableList.filter((table) => selected.has(`${dataset.id}::${table.id}`))
          : datasetTableList;
        for (const table of selectedTables.length > 0 ? selectedTables : [null]) {
          currentStep += 1;
          setBatchProgress(
            t("knowledgeNetwork.dataImportBatchProgress", {
              current: currentStep,
              total: Math.max(selected.size, currentStep),
              name: table?.displayName ? `${dataset.name} / ${table.displayName}` : dataset.name,
            }),
          );
          try {
            const datasetPreview = await previewDataImport({
              allowFallback: false,
              spaceId,
              datasetId: dataset.id,
              tableId: table?.id,
              networkId,
            });
            const mapping = trustedDataImportMapping(datasetPreview);
            const mapped = mapping.objects.filter((item) => item.fields.length > 0);
            const label = table ? `${dataset.name} / ${table.displayName}` : dataset.name;
            if (mapped.length === 0) {
              results.push({
                sheet: label,
                written: 0,
                failed: table?.recordCount ?? dataset.recordCount,
                objects: [],
                error: "无字段可映射",
              });
            } else {
              const report = await runDataImport({
                spaceId,
                datasetId: dataset.id,
                tableId: table?.id,
                networkId,
                mapping: { ...mapping, objects: mapped },
                options: { writeMode },
              });
              results.push({
                sheet: label,
                written: report.objects.reduce((sum, item) => sum + item.written, 0),
                failed: report.objects.reduce((sum, item) => sum + item.failed, 0),
                objects: report.objects.map((item) => item.objectTypeName),
              });
            }
          } catch (batchError) {
            results.push({
              sheet: table ? `${dataset.name} / ${table.displayName}` : dataset.name,
              written: 0,
              failed: 0,
              objects: [],
              error: batchError instanceof Error ? batchError.message : String(batchError),
            });
          }
          setBatchResults([...results]);
        }
      }
      const importReport = createBatchImportReport(networkId, startedAtMs, results);
      setBatchResults([...results]);
      setReport(importReport);
      onImported?.(importReport);
      setStep(2);
    } finally {
      setBatchImporting(false);
      setBatchProgress("");
    }
  };

  /** 导入预检：逐数据集试映射，报告可写入/无字段的对象类，并识别宽表。 */
  const handlePreflight = async (selectionMode: PreflightSelectionMode = "all") => {
    if (!spaceId || datasets.length === 0) {
      return;
    }
    setPreflightRows([]);
    setPreflightSelectedIds([]);
    setSheetLinks([]);
    setSheetLinkApplyNotice("");
    setSheetLinkApplyFailed(false);
    setShowIncompatiblePreflight(false);
    setPreflightOpen(true);
    setPreflightLoading(true);
    const liveRelations = await listDataImportRelationMappings(networkId).catch(
      () => relationMappings,
    );
    if (liveRelations.length > 0) {
      setRelationMappings(liveRelations);
    }
    const rows: {
      id: string;
      name: string;
      rows: number;
      objects: string[];
      objectBindings: DataImportDatasetObjectBinding[];
      zeroObjects: string[];
      error?: string;
      lastIngestedAt?: string;
    }[] = [];
    for (const dataset of datasets) {
      const datasetTableList = dataset.tables?.length
        ? dataset.tables
        : await listDataImportDatasetTables(spaceId, dataset.id).catch(() => []);
      for (const table of datasetTableList.length > 0 ? datasetTableList : [null]) {
        const rowId = table ? `${dataset.id}::${table.id}` : dataset.id;
        const rowName =
          table && table.displayName !== dataset.name
            ? `${dataset.name} / ${table.displayName}`
            : dataset.name;
        try {
          const datasetPreview = await previewDataImport({
            allowFallback: false,
            spaceId,
            datasetId: dataset.id,
            tableId: table?.id,
            networkId,
          });
          const mapping = trustedDataImportMapping(datasetPreview);
          const matchedObjectIds = new Set(
            mapping.objects
              .filter((item) => item.fields.length > 0)
              .map((item) => item.objectTypeId),
          );
          rows.push({
            id: rowId,
            name: rowName,
            rows: fullPreflightRowCount(
              table?.recordCount,
              dataset.recordCount,
              datasetPreview.stats?.rows,
              Object.values(datasetPreview.documents ?? {}).reduce(
                (sum, docs) => sum + docs.length,
                0,
              ),
            ),
            objects: mapping.objects
              .filter((item) => item.fields.length > 0)
              .map((item) => item.objectTypeName),
            objectBindings: mapping.objects
              .filter((item) => item.fields.length > 0)
              .map((item) => ({
                objectTypeId: item.objectTypeId,
                fields: item.fields.map((field) => ({
                  sourceColumn: field.sourceColumn,
                  propertyName: field.propertyName,
                })),
              })),
            zeroObjects: datasetPreview.objectTypes
              .filter((item) => !matchedObjectIds.has(item.id))
              .map((item) => item.name),
            lastIngestedAt: dataset.lastIngestedAt,
          });
        } catch (preflightError) {
          rows.push({
            id: rowId,
            name: rowName,
            rows: table?.recordCount ?? dataset.recordCount,
            objects: [],
            objectBindings: [],
            zeroObjects: [],
            error:
              preflightError instanceof Error ? preflightError.message : String(preflightError),
            lastIngestedAt: dataset.lastIngestedAt,
          });
        }
        setPreflightRows([...rows]);
      }
    }
    const importable = rows.filter((row) => row.objects.length > 0 && row.rows > 0);
    setPreflightSelectedIds(initialPreflightSelection(rows, selectionMode));
    if (importable.length >= 2) {
      const links = await fetchSheetLinks({
        spaceId,
        datasets: importable.map((row) => {
          const [datasetId, tableId] = row.id.split("::");
          return { datasetId, tableId, label: row.name };
        }),
      }).catch(() => []);
      setSheetLinks(links);
    } else {
      setSheetLinks([]);
    }
    setPreflightLoading(false);
  };

  /** 批量导入：逐个工作表预览 → 自动映射 → 导入，结果按表汇总。 */
  /** 合并导入：把预检里能写入的数据集按自动连接列合并后一次写入。 */
  const handleMergedImport = async (datasetIds?: Iterable<string>) => {
    if (!networkId) return;
    const sources = datasetIds
      ? chosenImportablePreflightRows(preflightRows, datasetIds)
      : preflightRows.filter((row) => isNormalBatchImportable(row));
    if (sources.length < 2) return;
    setBatchImporting(true);
    setBatchResults([]);
    try {
      const merged = await runMergedDataImport({
        spaceId: spaceId || "default",
        networkId,
        sheets: sources.map((row) => {
          const [datasetId, tableId] = row.id.split("::");
          return { datasetId, tableId, label: row.name };
        }),
        options: { writeMode: "replace" },
      });
      const written = merged.report.objects.reduce((total, item) => total + item.written, 0);
      const failed = merged.report.objects.reduce((total, item) => total + item.failed, 0);
      setBatchResults([
        {
          sheet: `合并导入（连接列 ${merged.joinKey}）`,
          written,
          failed,
          objects: sources.map((row) => row.name),
        },
      ]);
      setReport(merged.report);
      onImported?.(merged.report);
      setStep(2);
    } catch (mergeError) {
      setBatchResults([
        {
          sheet: "合并导入",
          written: 0,
          failed: 0,
          objects: [],
          error: mergeError instanceof Error ? mergeError.message : String(mergeError),
        },
      ]);
    } finally {
      setBatchImporting(false);
      setPreflightOpen(false);
    }
  };

  async function loadBatchEntityInstances(
    candidate: DataImportContextRelationCandidate,
    objectTypes: DataImportPreview["objectTypes"],
  ) {
    const optionKey = entityContextRelationKey(candidate.relationId, candidate.parentObjectTypeId);
    setBatchContextLoadingKeys((current) => ({ ...current, [optionKey]: true }));
    try {
      const options = await fetchEntityInstanceOptions(candidate, objectTypes);
      setBatchContextOptions((current) => ({ ...current, [optionKey]: options }));
    } catch (loadError) {
      setError(
        t("knowledgeNetwork.dataImportRelatedEntityLoadError", {
          error: loadError instanceof Error ? loadError.message : String(loadError),
        }),
      );
    } finally {
      setBatchContextLoadingKeys((current) => ({ ...current, [optionKey]: false }));
    }
  }

  function selectBatchContextRelation(
    tableId: string,
    objectTypeId: string,
    candidate: DataImportContextRelationCandidate | undefined,
    objectTypes: DataImportPreview["objectTypes"],
  ) {
    const rowKey = batchEntityContextKey(tableId, objectTypeId);
    if (!candidate) {
      setBatchContextDrafts((current) => {
        const next = { ...current };
        delete next[rowKey];
        return next;
      });
      return;
    }
    const relationKey = entityContextRelationKey(
      candidate.relationId,
      candidate.parentObjectTypeId,
    );
    setBatchContextDrafts((current) => ({
      ...current,
      [rowKey]: {
        parentInstanceKey: "",
        relationKey,
      },
    }));
    if (!batchContextOptions[relationKey] && !batchContextLoadingKeys[relationKey]) {
      void loadBatchEntityInstances(candidate, objectTypes);
    }
  }

  const openBatchContextImport = async (tableIds: string[] = datasetTableIds) => {
    const selectedTables = datasetTables.filter((table) => tableIds.includes(table.id));
    if (!spaceId || !datasetId || selectedTables.length === 0) return;
    setBatchContextOpen(true);
    setBatchContextLoading(true);
    setBatchContextItems([]);
    setBatchContextDrafts({});
    setBatchContextOptions({});
    setBatchContextLoadingKeys({});
    setBatchResults([]);
    setError("");
    try {
      const liveRelations = await listDataImportRelationMappings(networkId).catch(
        () => relationMappings,
      );
      setRelationMappings(liveRelations);
      const items: BatchContextItem[] = [];
      for (const table of selectedTables) {
        const sheetPreview = await previewDataImport({
          allowFallback: false,
          spaceId,
          datasetId,
          tableId: table.id,
          networkId,
          sheetName: sheetName || undefined,
        });
        const mapping = batchContextBaseMapping(sheetPreview);
        items.push({
          ...(mapping.objects.length === 0
            ? { error: t("knowledgeNetwork.dataImportBatchManualMappingError") }
            : {}),
          mapping,
          preview: sheetPreview,
          table,
          targetObjectTypeIds: mapping.objects.map((item) => item.objectTypeId),
        });
      }
      setBatchContextItems(items);
    } catch (previewError) {
      setBatchContextOpen(false);
      setError(previewError instanceof Error ? previewError.message : String(previewError));
    } finally {
      setBatchContextLoading(false);
    }
  };

  const handleConfiguredBatchImport = async () => {
    if (!spaceId || !datasetId || batchContextItems.length === 0) return;
    if (hasIncompleteBatchContext) {
      setError(t("knowledgeNetwork.dataImportRelatedEntityIncomplete"));
      return;
    }
    setBatchImporting(true);
    setBatchProgress("");
    setError("");
    const startedAtMs = Date.now();
    const results: BatchImportResult[] = [];
    try {
      const prepared = batchContextItems.map((item) => {
        const contexts: Record<string, DataImportEntityContext> = {};
        for (const objectTypeId of item.targetObjectTypeIds) {
          const rowKey = batchEntityContextKey(item.table.id, objectTypeId);
          const draft = batchContextDrafts[rowKey];
          if (!draft?.relationKey || !draft.parentInstanceKey) continue;
          const candidates = listContextRelationCandidates(
            relationMappings,
            item.preview.objectTypes,
            objectTypeId,
          );
          const candidate = candidates.find(
            (entry) =>
              entityContextRelationKey(entry.relationId, entry.parentObjectTypeId) ===
              draft.relationKey,
          );
          const option = batchContextOptions[draft.relationKey]?.find(
            (entry) => entry.value === draft.parentInstanceKey,
          );
          if (!candidate || !option) continue;
          contexts[objectTypeId] = {
            ...candidate,
            parentInstanceKey: option.value,
            parentInstanceLabel: option.label,
          };
        }
        return { contexts, item };
      });

      const savedRelations = new Set<string>();
      for (const { contexts } of prepared) {
        for (const context of Object.values(contexts)) {
          const relation = relationMappings.find((item) => item.id === context.relationId);
          if (!relation) {
            throw new Error(
              t("knowledgeNetwork.dataImportRelatedEntityRelationMissing", {
                relation: context.relationId,
              }),
            );
          }
          const update = entityContextRelationMapping(context, relation);
          const saveKey = `${relation.id}:${update.sourceProperty}:${update.targetProperty}`;
          if (savedRelations.has(saveKey)) continue;
          const saved = await saveDataImportRelationMapping({
            networkId,
            relationTypeId: relation.id,
            sourceProperty: update.sourceProperty,
            targetProperty: update.targetProperty,
            autoCreate: true,
            validFromProperty: relation.validFromProperty ?? "",
            validToProperty: relation.validToProperty ?? "",
          });
          savedRelations.add(saveKey);
          setRelationMappings((current) =>
            current.map((entry) => (entry.id === saved.item.id ? saved.item : entry)),
          );
        }
      }

      for (const [index, { contexts, item }] of prepared.entries()) {
        setBatchProgress(
          t("knowledgeNetwork.dataImportBatchProgress", {
            current: index + 1,
            total: prepared.length,
            name: `${selectedDataset?.name ?? datasetId} / ${item.table.displayName}`,
          }),
        );
        if (item.error) {
          results.push({
            sheet: item.table.displayName,
            written: 0,
            failed: item.table.recordCount,
            objects: [],
            error: item.error,
          });
          setBatchResults([...results]);
          continue;
        }
        const report = await runDataImport({
          spaceId,
          datasetId,
          tableId: item.table.id,
          networkId,
          mapping: applyEntityContextMappings(item.mapping, contexts),
          options: { writeMode },
        });
        results.push({
          sheet: item.table.displayName,
          written: report.objects.reduce((sum, entry) => sum + entry.written, 0),
          failed: report.objects.reduce((sum, entry) => sum + entry.failed, 0),
          objects: report.objects.map((entry) => entry.objectTypeName),
          ...(report.error ? { error: report.error } : {}),
        });
        setBatchResults([...results]);
      }

      const importReport = createBatchImportReport(networkId, startedAtMs, results);
      setBatchResults([...results]);
      setReport(importReport);
      setBatchContextOpen(false);
      onImported?.(importReport);
      setStep(2);
    } catch (batchError) {
      setError(batchError instanceof Error ? batchError.message : String(batchError));
    } finally {
      setBatchImporting(false);
      setBatchProgress("");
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
              next[item.id] = {
                source: item.sourceProperty,
                target: item.targetProperty,
                validFrom: item.validFromProperty ?? "",
                validTo: item.validToProperty ?? "",
              };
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

  const sheetLinkRelationResolution = useMemo(
    () =>
      resolveSheetLinkRelationMappings({
        selectedDatasetIds: preflightSelectedIds,
        links: sheetLinks,
        datasets: preflightRows.map((row) => ({
          datasetId: row.id.split("::")[0] || row.id,
          objects: row.objectBindings,
        })),
        relations: relationMappings,
      }),
    [preflightRows, preflightSelectedIds, relationMappings, sheetLinks],
  );

  const handleApplySheetLinkRelations = async () => {
    if (sheetLinkRelationResolution.candidates.length === 0) return;
    setSheetLinkApplying(true);
    setSheetLinkApplyNotice("");
    setSheetLinkApplyFailed(false);
    let applied = 0;
    let firstError = "";
    for (const candidate of sheetLinkRelationResolution.candidates) {
      const relation = relationMappings.find((item) => item.id === candidate.relationId);
      if (!relation) {
        firstError ||= candidate.relationName;
        continue;
      }
      try {
        const saved = await saveDataImportRelationMapping({
          networkId,
          relationTypeId: candidate.relationId,
          sourceProperty: candidate.sourceProperty,
          targetProperty: candidate.targetProperty,
          autoCreate: autoCreateRelationProperty,
          validFromProperty: relation.validFromProperty ?? "",
          validToProperty: relation.validToProperty ?? "",
        });
        applied += 1;
        setRelationMappings((current) =>
          current.map((item) => (item.id === saved.item.id ? saved.item : item)),
        );
        setRelationDraft((current) => ({
          ...current,
          [saved.item.id]: {
            source: saved.item.sourceProperty,
            target: saved.item.targetProperty,
            validFrom: saved.item.validFromProperty ?? "",
            validTo: saved.item.validToProperty ?? "",
          },
        }));
      } catch (applyError) {
        firstError ||= applyError instanceof Error ? applyError.message : String(applyError);
      }
    }
    setSheetLinkApplyNotice(
      firstError
        ? t("knowledgeNetwork.dataImportSheetRelationApplyError", {
            applied,
            error: firstError,
          })
        : t("knowledgeNetwork.dataImportSheetRelationApplied", { count: applied }),
    );
    setSheetLinkApplyFailed(Boolean(firstError));
    setSheetLinkApplying(false);
  };

  const relationSuggestions = useMemo(() => {
    if (!preview || relationRows.length === 0)
      return new Map<string, { source: string; target: string }>();
    const suggestions = suggestRelationJoins({
      relations: relationRows,
      documents: preview.documents ?? {},
      objectTypes: preview.objectTypes,
    });
    return new Map(
      suggestions.map((item) => [
        item.relationId,
        { source: item.sourceProperty, target: item.targetProperty },
      ]),
    );
  }, [preview, relationRows]);

  const relationValiditySuggestions = useMemo(() => {
    const suggestions = new Map<string, RelationValidityConfig>();
    for (const relation of relationRows) {
      const rows = preview?.documents?.[relation.sourceObjectTypeId] ?? [];
      suggestions.set(relation.id, suggestRelationValidity(rows));
    }
    return suggestions;
  }, [preview?.documents, relationRows]);

  const invalidRelationValidityCount = useMemo(() => {
    return relationRows.reduce((count, relation) => {
      const draft = relationDraft[relation.id] ?? {
        validFrom: relation.validFromProperty ?? "",
        validTo: relation.validToProperty ?? "",
      };
      const assessment = assessRelationValidity(
        preview?.documents?.[relation.sourceObjectTypeId] ?? [],
        {
          validFromProperty: draft.validFrom,
          validToProperty: draft.validTo,
        },
      );
      return count + (assessment.unparsedRows > 0 || assessment.reversedRows > 0 ? 1 : 0);
    }, 0);
  }, [preview?.documents, relationDraft, relationRows]);

  useEffect(() => {
    if (step !== 1 || relationSuggestions.size === 0) return;
    setRelationDraft((current) => {
      let changed = false;
      const next = { ...current };
      for (const relation of relationRows) {
        const suggestion = relationSuggestions.get(relation.id);
        if (!suggestion) continue;
        const draft = next[relation.id] ?? {
          source: relation.sourceProperty,
          target: relation.targetProperty,
          validFrom: relation.validFromProperty ?? "",
          validTo: relation.validToProperty ?? "",
        };
        const untouched =
          draft.source === relation.sourceProperty && draft.target === relation.targetProperty;
        if (!untouched) continue;
        if (draft.source === suggestion.source && draft.target === suggestion.target) continue;
        next[relation.id] = { ...draft, ...suggestion };
        changed = true;
      }
      return changed ? next : current;
    });
  }, [relationRows, relationSuggestions, step]);

  useEffect(() => {
    if (step !== 1 || relationValiditySuggestions.size === 0) return;
    setRelationDraft((current) => {
      let changed = false;
      const next = { ...current };
      for (const relation of relationRows) {
        const suggestion = relationValiditySuggestions.get(relation.id);
        if (!suggestion) continue;
        const draft = next[relation.id] ?? {
          source: relation.sourceProperty,
          target: relation.targetProperty,
          validFrom: relation.validFromProperty ?? "",
          validTo: relation.validToProperty ?? "",
        };
        const untouched =
          draft.validFrom === (relation.validFromProperty ?? "") &&
          draft.validTo === (relation.validToProperty ?? "");
        if (!untouched) continue;
        const validFrom = suggestion.validFromProperty ?? "";
        const validTo = suggestion.validToProperty ?? "";
        if (draft.validFrom === validFrom && draft.validTo === validTo) continue;
        next[relation.id] = { ...draft, validFrom, validTo };
        changed = true;
      }
      return changed ? next : current;
    });
  }, [relationRows, relationValiditySuggestions, step]);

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
      validFrom: relation.validFromProperty ?? "",
      validTo: relation.validToProperty ?? "",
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
        validFromProperty: draft.validFrom,
        validToProperty: draft.validTo,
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
            scroll={{ x: "max-content" }}
            size="small"
          />
        ),
      };
    });
  }, [identityMode, preview, propertyNames, selectedObjectTypes, sourceFields, t]);

  const mappingPreviewRows = useMemo(() => {
    if (!mappingPreview) return [];
    const objectTypeNames = new Map(
      (preview?.objectTypes ?? []).map((objectType) => [objectType.id, objectType.name]),
    );
    return Object.entries(mappingPreview.documents).flatMap(([objectTypeId, documents]) =>
      documents.slice(0, 5).map((document, index) => ({
        ...document,
        __key: `${objectTypeId}:${index}`,
        __objectType: objectTypeNames.get(objectTypeId) ?? objectTypeId,
      })),
    );
  }, [mappingPreview, preview?.objectTypes]);

  const mappingPreviewFieldNames = useMemo(() => {
    const names = new Set<string>();
    for (const row of mappingPreviewRows) {
      for (const name of Object.keys(row)) {
        if (!name.startsWith("__")) names.add(name);
      }
    }
    return Array.from(names).slice(0, 8);
  }, [mappingPreviewRows]);

  const mappingPreviewColumns = useMemo(
    () => [
      {
        dataIndex: "__objectType",
        key: "__objectType",
        title: t("knowledgeNetwork.dataImportPreviewObjectType"),
        width: 180,
      },
      ...mappingPreviewFieldNames.map((fieldName) => {
        const property = preview?.objectTypes
          .flatMap((objectType) => objectType.properties)
          .find((item) => item.name === fieldName);
        return {
          dataIndex: fieldName,
          ellipsis: true,
          key: fieldName,
          render: displayPreviewValue,
          title: property?.displayName || fieldName,
          width: 150,
        };
      }),
    ],
    [mappingPreviewFieldNames, preview?.objectTypes, t],
  );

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
  const routedTypeCount = Object.values(
    mappingPreview?.stats.byObjectType ?? stats?.byObjectType ?? {},
  ).filter((count) => count > 0).length;

  const preflightWide = preflightRows.find((row) => row.objects.length >= 2) ?? null;
  const preflightWideId = preflightWide?.id ?? "";
  const preflightWideName = preflightWide?.name ?? "";
  const duplicatePreflightObjects = duplicatePreflightObjectTypes(preflightRows);
  const importablePreflightRows = preflightRows.filter((row) => isNormalBatchImportable(row));
  const selectedPreflightRows = chosenImportablePreflightRows(preflightRows, preflightSelectedIds);
  const orderedPreflightRows = orderPreflightRowsForReview(preflightRows);
  const incompatiblePreflightRows = preflightRows.filter(
    (row) => row.objects.length === 0 || row.rows === 0,
  );
  const visiblePreflightRows = showIncompatiblePreflight
    ? orderedPreflightRows
    : orderedPreflightRows.filter((row) => row.objects.length > 0 && row.rows > 0);
  const selectedPreflightDatasetIds = new Set(
    selectedPreflightRows.map((row) => row.id.split("::")[0] || row.id),
  );
  const visiblePreflightLinksForRow = (rowId: string) => {
    const rowDatasetId = rowId.split("::")[0] || rowId;
    if (!selectedPreflightDatasetIds.has(rowDatasetId)) {
      return [];
    }
    const bestByOtherDataset = new Map<string, { link: DataImportSheetLink; other: string }>();
    for (const link of sheetLinks) {
      const isLeft = link.leftDatasetId === rowDatasetId;
      const isRight = link.rightDatasetId === rowDatasetId;
      if (!isLeft && !isRight) continue;
      const otherDatasetId = isLeft ? link.rightDatasetId : link.leftDatasetId;
      if (otherDatasetId === rowDatasetId || !selectedPreflightDatasetIds.has(otherDatasetId)) {
        continue;
      }
      const current = bestByOtherDataset.get(otherDatasetId);
      if (!current || link.matchRate > current.link.matchRate) {
        bestByOtherDataset.set(otherDatasetId, {
          link,
          other: isLeft ? link.rightLabel : link.leftLabel,
        });
      }
    }
    return Array.from(bestByOtherDataset.values());
  };
  const allImportableSelected =
    importablePreflightRows.length > 0 &&
    selectedPreflightRows.length === importablePreflightRows.length;
  const mergeJoinColumn = preflightLoading
    ? ""
    : mergeableJoinColumn(selectedPreflightRows, sheetLinks);

  return (
    <Modal
      className={preflightOpen ? styles.preflightHidden : undefined}
      footer={null}
      onCancel={onClose}
      open={open}
      styles={{
        body: {
          // 数据量、字段多时内容会超出视口；限制高度并在弹窗内部滚动，
          // 避免整页被撑高、底部操作按钮被裁掉。
          maxHeight: "calc(100vh - 220px)",
          overflow: "auto",
        },
      }}
      title={t("knowledgeNetwork.dataImportTitle")}
      width={860}
    >
      <p className={styles.intro}>{t("knowledgeNetwork.dataImportSubtitle")}</p>
      <Steps current={batchImporting ? 2 : step} items={steps} size="small" />

      {error ? <Alert className={styles.alert} message={error} showIcon type="error" /> : null}

      {step === 0 ? (
        <div className={styles.body}>
          {batchImporting ? null : (
            <>
              <label className={styles.field}>
                <span className={styles.label}>{t("knowledgeNetwork.dataImportSourceType")}</span>
                <Select
                  onChange={(value: "dataset" | "report_graph" | "file" | "connection") => {
                    setSourceMode(value);
                  }}
                  options={[
                    { label: t("knowledgeNetwork.dataImportSourceDataset"), value: "dataset" },
                    {
                      label: t("knowledgeNetwork.dataImportSourceReportGraph"),
                      value: "report_graph",
                    },
                    { label: t("knowledgeNetwork.dataImportSourceFile"), value: "file" },
                    {
                      label: t("knowledgeNetwork.dataImportSourceConnection"),
                      value: "connection",
                    },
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
                      onChange={(value: string) => {
                        preferredDatasetTableIdRef.current = "";
                        setDatasetId(value);
                      }}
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
                  {datasetTables.length > 1 ? (
                    <label className={styles.field}>
                      <span className={styles.label}>{t("knowledgeNetwork.dataImportSheet")}</span>
                      <Select
                        allowClear
                        maxTagCount="responsive"
                        mode="multiple"
                        onChange={(values: string[]) => {
                          setDatasetTableIds(values);
                          setDatasetTableId(values[0] ?? "");
                        }}
                        options={datasetTables.map((item) => ({
                          label: `${item.displayName || "--"}（${item.recordCount} 条）`,
                          value: item.id,
                        }))}
                        placeholder={t("knowledgeNetwork.dataImportSheetMultiPlaceholder", {
                          count: datasetTables.length,
                        })}
                        value={datasetTableIds}
                      />
                      <span className={styles.metaText}>
                        {t("knowledgeNetwork.dataImportSheetMultiHint", {
                          selected: datasetTableIds.length,
                          total: datasetTables.length,
                        })}
                      </span>
                    </label>
                  ) : null}
                  {selectedDataset ? (
                    <div className={styles.datasetMeta}>
                      <Tag>{selectedDataset.dataType}</Tag>
                      <span className={styles.metaText}>
                        {t("knowledgeNetwork.dataImportDatasetMeta", {
                          count:
                            datasetTableIds.length > 0
                              ? datasetTables
                                  .filter((item) => datasetTableIds.includes(item.id))
                                  .reduce((sum, item) => sum + item.recordCount, 0)
                              : selectedDataset.recordCount,
                          table:
                            datasetTables
                              .filter((item) => datasetTableIds.includes(item.id))
                              .map((item) => item.displayName)
                              .filter(Boolean)
                              .join("、") ||
                            selectedDataset.targetTable ||
                            "--",
                        })}
                      </span>
                    </div>
                  ) : null}
                </>
              ) : sourceMode === "report_graph" ? (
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
                    <span className={styles.label}>
                      {t("knowledgeNetwork.dataImportReportGraph")}
                    </span>
                    <Select
                      disabled={!spaceId}
                      loading={loadingReportGraphs}
                      notFoundContent={
                        loadingReportGraphs ? (
                          <Spin size="small" />
                        ) : (
                          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                        )
                      }
                      onChange={(value: string) => setReportGraphId(value)}
                      options={reportGraphs.map((item) => ({
                        label: t("knowledgeNetwork.dataImportReportGraphOption", {
                          name: item.name,
                          count: item.reportCount,
                        }),
                        value: item.id,
                      }))}
                      placeholder={t("knowledgeNetwork.dataImportReportGraphPlaceholder")}
                      showSearch
                      optionFilterProp="label"
                      value={reportGraphId || undefined}
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.label}>
                      {t("knowledgeNetwork.dataImportReportGraphRecordType")}
                    </span>
                    <Select
                      onChange={(value: DataImportReportGraphRecordType) =>
                        setReportGraphRecordType(value)
                      }
                      options={[
                        {
                          label: t(
                            "knowledgeNetwork.dataImportReportGraphRecordTypeEntity",
                          ),
                          value: "entity",
                        },
                        {
                          label: t(
                            "knowledgeNetwork.dataImportReportGraphRecordTypeAssertion",
                          ),
                          value: "assertion",
                        },
                        {
                          label: t(
                            "knowledgeNetwork.dataImportReportGraphRecordTypeEvent",
                          ),
                          value: "event",
                        },
                      ]}
                      value={reportGraphRecordType}
                    />
                  </label>
                  {selectedReportGraph ? (
                    <div className={styles.datasetMeta}>
                      <Tag>report_graph_{reportGraphRecordType}</Tag>
                      <span className={styles.metaText}>
                        {t("knowledgeNetwork.dataImportReportGraphMeta", {
                          name: selectedReportGraph.name,
                          count: selectedReportGraph.reportCount,
                        })}
                      </span>
                    </div>
                  ) : null}
                </>
              ) : sourceMode === "connection" ? (
                <>
                  <label className={styles.field}>
                    <span className={styles.label}>
                      {t("knowledgeNetwork.dataImportConnection")}
                    </span>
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
            </>
          )}
          {batchImporting && batchProgress ? (
            <Alert className={styles.alert} message={batchProgress} showIcon type="info" />
          ) : null}
          {batchResults.length > 0 ? (
            <div className={styles.batchSummary}>
              <div className={styles.batchTitle}>
                {batchImporting
                  ? t("knowledgeNetwork.dataImportBatchProcessed", { count: batchResults.length })
                  : t("knowledgeNetwork.dataImportBatchDone", { count: batchResults.length })}
              </div>
              {batchResults.map((item, index) => (
                <div className={styles.batchRow} key={`${item.sheet}-${index}`}>
                  <span className={styles.batchSheet}>{item.sheet || "--"}</span>
                  <span>
                    {t("knowledgeNetwork.dataImportBatchItem", {
                      written: item.written,
                      failed: item.failed,
                    })}
                  </span>
                  <span className={styles.batchObjects}>{item.objects.join("、") || "--"}</span>
                  {item.error ? <span className={styles.batchError}>{item.error}</span> : null}
                </div>
              ))}
            </div>
          ) : null}
          <div className={styles.actions}>
            <span className={styles.spacer} />
            <AppButton onClick={onClose} size="small" type="text">
              {t("knowledgeNetwork.dataImportCancel")}
            </AppButton>
            {sourceMode === "dataset" && datasetTables.length <= 1 && datasets.length > 1 ? (
              <AppButton
                disabled={!spaceId || batchImporting}
                onClick={() => void handlePreflight("none")}
                size="small"
              >
                {t("knowledgeNetwork.dataImportMultiSelect")}
              </AppButton>
            ) : null}
            {sourceMode === "dataset" && datasetTables.length <= 1 && datasets.length > 1 ? (
              <AppButton
                disabled={!spaceId || batchImporting}
                onClick={() => void handlePreflight("all")}
                size="small"
              >
                {t("knowledgeNetwork.dataImportPreflight")}
              </AppButton>
            ) : null}
            {sourceMode === "dataset" && datasetTables.length > 1 && datasetTableIds.length > 1 ? (
              <AppButton
                disabled={!datasetId || datasetTableIds.length === 0 || batchImporting}
                loading={batchImporting}
                onClick={() => void openBatchContextImport(datasetTableIds)}
                size="small"
              >
                {batchImporting
                  ? t("knowledgeNetwork.dataImportBatchRunning")
                  : t("knowledgeNetwork.dataImportBatchAll", { count: datasetTableIds.length })}
              </AppButton>
            ) : null}
            {sourceMode === "dataset" && datasetId ? (
              <AppButton
                disabled={
                  batchImporting || (datasetTables.length > 1 && datasetTableIds.length !== 1)
                }
                onClick={() => void openRowEditor()}
                size="small"
              >
                {t("knowledgeNetwork.dataImportEditRows")}
                {rowExcluded.length > 0 ? ` (${rowExcluded.length})` : ""}
              </AppButton>
            ) : null}
            <AppButton
              disabled={
                sourceMode === "dataset"
                  ? !datasetId ||
                    batchImporting ||
                    (datasetTables.length > 1 && datasetTableIds.length !== 1)
                  : sourceMode === "report_graph"
                    ? !spaceId || !reportGraphId || batchImporting
                    : sourceMode === "connection"
                      ? !tableId || batchImporting
                      : !file || batchImporting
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
          {routingMode === "project" && routedTypeCount > 1 ? (
            <Alert
              className={styles.alert}
              message={t("knowledgeNetwork.dataImportRoutedHint", { count: routedTypeCount })}
              showIcon
              type="info"
            />
          ) : null}
          {selectedObjectTypes.length > 1 ? (
            <div style={{ marginBottom: 12 }}>
              <div style={{ marginBottom: 6 }}>
                {t("knowledgeNetwork.dataImportRoutingStrategy")}
              </div>
              <Radio.Group
                onChange={(event) =>
                  setRoutingMode(event.target.value as DataImportRoutingMode)
                }
                options={[
                  {
                    label: t("knowledgeNetwork.dataImportRoutingSingle"),
                    value: "single",
                  },
                  {
                    label: t("knowledgeNetwork.dataImportRoutingProject"),
                    value: "project",
                  },
                ]}
                value={routingMode}
              />
              <div style={{ color: "#8c8c8c", fontSize: 12, marginTop: 6 }}>
                {t(
                  routingMode === "project"
                    ? "knowledgeNetwork.dataImportRoutingProjectHint"
                    : "knowledgeNetwork.dataImportRoutingSingleHint",
                )}
              </div>
            </div>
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
          <span
            data-autofill-count={relationSuggestions.size}
            data-autofill-keys={Array.from(relationSuggestions.values())
              .map((item) => item.source)
              .join(",")}
            data-preview-doc-count={Object.keys(preview?.documents ?? {}).length}
            data-preview-doc-keys={Object.entries(preview?.documents ?? {})
              .map(([key, rows]) => `${key}:${Object.keys(rows[0] ?? {}).join("|")}`)
              .join(";")}
            data-relation-rows={relationRows.length}
            style={{ display: "none" }}
          />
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
              {relationSuggestions.size > 0 ? (
                <div style={{ color: "#1677ff", fontSize: 12, marginBottom: 8 }}>
                  {t("knowledgeNetwork.dataImportRelationAutoFillHint", {
                    count: relationSuggestions.size,
                  })}
                </div>
              ) : null}
              {invalidRelationValidityCount > 0 ? (
                <Alert
                  className={styles.alert}
                  message={t("knowledgeNetwork.dataImportRelationValidityWarning", {
                    count: invalidRelationValidityCount,
                  })}
                  showIcon
                  type="warning"
                />
              ) : null}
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
                  validFrom: relation.validFromProperty ?? "",
                  validTo: relation.validToProperty ?? "",
                };
                return (
                  <div
                    key={relation.id}
                    data-relation-validity={`${draft.validFrom || "-"}>${draft.validTo || "-"}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 8,
                      marginTop: 8,
                    }}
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
                    <span className={styles.metaText}>
                      {t("knowledgeNetwork.dataImportRelationValidity")}
                    </span>
                    <Select
                      allowClear
                      onChange={(value?: string) =>
                        setRelationDraft((current) => ({
                          ...current,
                          [relation.id]: { ...draft, validFrom: value ?? "" },
                        }))
                      }
                      options={propertyOptions(relation.sourceObjectTypeId)}
                      placeholder={t("knowledgeNetwork.dataImportRelationValidFrom")}
                      style={{ width: 170 }}
                      value={draft.validFrom || undefined}
                    />
                    <span>→</span>
                    <Select
                      allowClear
                      onChange={(value?: string) =>
                        setRelationDraft((current) => ({
                          ...current,
                          [relation.id]: { ...draft, validTo: value ?? "" },
                        }))
                      }
                      options={propertyOptions(relation.sourceObjectTypeId)}
                      placeholder={t("knowledgeNetwork.dataImportRelationValidTo")}
                      style={{ width: 170 }}
                      value={draft.validTo || undefined}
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
          {selectedObjectTypes.some(
            (objectType) => (contextCandidatesByObjectType.get(objectType.id)?.length ?? 0) > 0,
          ) ? (
            <div className={styles.field}>
              <span className={styles.label}>{t("knowledgeNetwork.dataImportRelatedEntity")}</span>
              <span className={styles.metaText}>
                {t("knowledgeNetwork.dataImportRelatedEntityHint")}
              </span>
              {selectedObjectTypes.map((objectType) => {
                const candidates = contextCandidatesByObjectType.get(objectType.id) ?? [];
                if (candidates.length === 0) return null;
                const draft = entityContextDrafts[objectType.id];
                const relationKey = draft?.relationKey ?? "";
                const candidate = candidates.find(
                  (item) =>
                    entityContextRelationKey(item.relationId, item.parentObjectTypeId) ===
                    relationKey,
                );
                const optionKey = relationKey;
                const instanceOptions = entityInstanceOptions[optionKey] ?? [];
                const selectedContext = entityContexts[objectType.id];
                return (
                  <div
                    key={objectType.id}
                    style={{
                      alignItems: "center",
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 8,
                      marginTop: 8,
                    }}
                  >
                    <span style={{ minWidth: 100 }}>{objectType.name}</span>
                    <Select
                      allowClear
                      onChange={(value?: string) =>
                        selectEntityContextRelation(
                          objectType.id,
                          candidates.find(
                            (item) =>
                              entityContextRelationKey(item.relationId, item.parentObjectTypeId) ===
                              value,
                          ),
                        )
                      }
                      optionFilterProp="label"
                      options={candidates.map((item) => ({
                        label: `${item.relationName} · ${item.parentObjectTypeName}`,
                        value: entityContextRelationKey(item.relationId, item.parentObjectTypeId),
                      }))}
                      placeholder={t("knowledgeNetwork.dataImportRelatedEntityRelationPlaceholder")}
                      showSearch
                      style={{ width: 260 }}
                      value={candidate ? relationKey : undefined}
                    />
                    {candidate ? (
                      <Select
                        allowClear
                        loading={Boolean(entityInstanceLoading[optionKey])}
                        notFoundContent={
                          entityInstanceLoading[optionKey] ? (
                            <Spin size="small" />
                          ) : (
                            <Empty
                              description={t(
                                "knowledgeNetwork.dataImportRelatedEntityInstanceEmpty",
                              )}
                              image={Empty.PRESENTED_IMAGE_SIMPLE}
                            />
                          )
                        }
                        onChange={(value?: string) =>
                          setEntityContextDrafts((current) => ({
                            ...current,
                            [objectType.id]: {
                              parentInstanceKey: value ?? "",
                              relationKey,
                            },
                          }))
                        }
                        optionFilterProp="label"
                        options={instanceOptions}
                        placeholder={t(
                          "knowledgeNetwork.dataImportRelatedEntityInstancePlaceholder",
                        )}
                        showSearch
                        style={{ width: 300 }}
                        value={draft?.parentInstanceKey || undefined}
                      />
                    ) : null}
                    {selectedContext ? (
                      <span className={styles.metaText}>
                        {t("knowledgeNetwork.dataImportRelatedEntitySelected", {
                          entity: selectedContext.parentInstanceLabel,
                          property: `${objectType.name}.${selectedContext.childPropertyName}`,
                        })}
                      </span>
                    ) : candidate ? (
                      <span style={{ color: "#d46b08", fontSize: 12 }}>
                        {t("knowledgeNetwork.dataImportRelatedEntityIncomplete")}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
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
                  disabled: !singleObjectType?.primaryKey,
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
          <Collapse
            defaultActiveKey={selectedObjectTypes.map((item) => item.id)}
            items={mappingItems}
          />
          <div className={styles.previewPanel}>
            <div className={styles.previewHeader}>
              <strong>{t("knowledgeNetwork.dataImportPreviewTitle")}</strong>
              <Tag color="blue">{t("knowledgeNetwork.dataImportPreviewNotWritten")}</Tag>
              {mappingPreviewLoading ? <Spin size="small" /> : null}
            </div>
            <div className={styles.metaText}>{t("knowledgeNetwork.dataImportPreviewHint")}</div>
            {mappingPreviewError ? (
              <Alert message={mappingPreviewError} showIcon type="error" />
            ) : mappingPreviewRows.length > 0 ? (
              <Table
                columns={mappingPreviewColumns}
                dataSource={mappingPreviewRows}
                pagination={false}
                rowKey="__key"
                scroll={{ x: Math.max(520, mappingPreviewColumns.length * 150) }}
                size="small"
              />
            ) : !mappingPreviewLoading ? (
              <Empty
                description={t("knowledgeNetwork.dataImportPreviewEmpty")}
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ) : null}
          </div>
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
          <div className={styles.actions}>
            <AppButton
              onClick={() => {
                setStep(0);
              }}
              size="small"
              type="text"
            >
              {t("knowledgeNetwork.dataImportBack")}
            </AppButton>
            <span className={styles.spacer} />
            {sourceMode === "dataset" && datasetId ? (
              <AppButton onClick={() => void openRowEditor()} size="small">
                {t("knowledgeNetwork.dataImportEditRows")}
                {rowExcluded.length > 0 ? ` (${rowExcluded.length})` : ""}
              </AppButton>
            ) : null}
            <AppButton
              disabled={
                mappingPreviewLoading || Boolean(mappingPreviewError) || hasIncompleteEntityContext
              }
              loading={importing}
              onClick={() => void handleImport()}
              size="small"
              type="primary"
            >
              {importing
                ? t("knowledgeNetwork.dataImportImporting")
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
          <Table
            columns={reportColumns}
            dataSource={report.objects}
            pagination={false}
            rowKey={(item) => item.objectTypeId}
            scroll={{ x: "max-content" }}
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
              scroll={{ x: "max-content" }}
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
                setStep(preview ? 1 : 0);
              }}
              size="small"
              type="text"
            >
              {preview
                ? t("knowledgeNetwork.dataImportBackToMapping")
                : t("knowledgeNetwork.dataImportBackToSource")}
            </AppButton>
            <AppButton onClick={onClose} size="small" type="primary">
              {t("knowledgeNetwork.dataImportDone")}
            </AppButton>
          </div>
        </div>
      ) : null}
      <Modal
        footer={null}
        onCancel={() => {
          setPreflightOpen(false);
        }}
        open={preflightOpen}
        title={t("knowledgeNetwork.dataImportPreflightTitle")}
        width={720}
      >
        <p className={styles.preflightHint}>{t("knowledgeNetwork.dataImportPreflightHint")}</p>
        {duplicatePreflightObjects.length > 0 ? (
          <Alert
            description={t("knowledgeNetwork.dataImportPreflightDuplicateHint")}
            message={t("knowledgeNetwork.dataImportPreflightDuplicate", {
              names: duplicatePreflightObjects.join("、"),
            })}
            showIcon
            style={{ marginBottom: 12 }}
            type="warning"
          />
        ) : null}
        <div
          style={{
            alignItems: "center",
            display: "flex",
            gap: 10,
            marginBottom: 10,
          }}
        >
          <Checkbox
            checked={allImportableSelected}
            disabled={preflightLoading || importablePreflightRows.length === 0}
            indeterminate={selectedPreflightRows.length > 0 && !allImportableSelected}
            onChange={(event) =>
              setPreflightSelectedIds(
                event.target.checked ? importablePreflightRows.map((row) => row.id) : [],
              )
            }
          >
            {t("knowledgeNetwork.dataImportPreflightSelectAll")}
          </Checkbox>
          <span className={styles.metaText}>
            {t("knowledgeNetwork.dataImportPreflightSelected", {
              selected: selectedPreflightRows.length,
              total: importablePreflightRows.length,
            })}
          </span>
        </div>
        {preflightRows.length === 0 ? (
          <div className={styles.preflightLoading}>
            {t("knowledgeNetwork.dataImportPreflightRunning")}
          </div>
        ) : (
          <>
            {preflightLoading ? (
              <div className={styles.preflightLoading}>
                {t("knowledgeNetwork.dataImportPreflightRunning")}
              </div>
            ) : null}
            <div className={styles.preflightList}>
              {visiblePreflightRows.map((row) => (
                <div className={styles.preflightRow} key={row.id}>
                  <div className={styles.preflightName}>
                    <Checkbox
                      checked={preflightSelectedIds.includes(row.id)}
                      disabled={preflightLoading || !isNormalBatchImportable(row)}
                      onChange={(event) =>
                        setPreflightSelectedIds((current) =>
                          event.target.checked
                            ? Array.from(new Set([...current, row.id]))
                            : current.filter((id) => id !== row.id),
                        )
                      }
                    />
                    <span>{row.name}</span>
                  </div>
                  <div className={styles.preflightMeta}>
                    {t("knowledgeNetwork.dataImportPreflightRows", { rows: row.rows })}
                    {" · "}
                    {row.objects.length > 0
                      ? t("knowledgeNetwork.dataImportPreflightObjects", {
                          names: row.objects.join("、"),
                        })
                      : t("knowledgeNetwork.dataImportPreflightNoObjects")}
                  </div>
                  {row.zeroObjects.length > 0 ? (
                    <div className={styles.preflightWarning}>
                      {t("knowledgeNetwork.dataImportPreflightZero", {
                        names: row.zeroObjects.join("、"),
                      })}
                    </div>
                  ) : null}
                  {visiblePreflightLinksForRow(row.id).map(({ link, other }) => (
                    <p className={styles.preflightLink} key={`${row.id}:${link.column}:${other}`}>
                      {t("knowledgeNetwork.dataImportSheetLink", {
                        other,
                        column: link.column,
                        rate: Math.round(link.matchRate * 100),
                      })}
                    </p>
                  ))}
                  {row.error ? <div className={styles.preflightError}>{row.error}</div> : null}
                </div>
              ))}
            </div>
          </>
        )}
        {incompatiblePreflightRows.length > 0 ? (
          <div style={{ marginTop: 8 }}>
            <AppButton
              onClick={() => setShowIncompatiblePreflight((current) => !current)}
              size="small"
              type="text"
            >
              {showIncompatiblePreflight
                ? t("knowledgeNetwork.dataImportPreflightHideIncompatible")
                : t("knowledgeNetwork.dataImportPreflightShowIncompatible", {
                    count: incompatiblePreflightRows.length,
                  })}
            </AppButton>
          </div>
        ) : null}
        {preflightWideId ? (
          <p className={styles.preflightRecommend}>
            {t("knowledgeNetwork.dataImportPreflightWide", { name: preflightWideName })}
          </p>
        ) : null}
        {sheetLinkRelationResolution.candidates.length > 0 ||
        sheetLinkRelationResolution.skipped > 0 ? (
          <div style={{ marginTop: 12 }}>
            <Alert
              message={t("knowledgeNetwork.dataImportSheetRelationHint", {
                count: sheetLinkRelationResolution.candidates.length,
              })}
              description={
                sheetLinkRelationResolution.candidates.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {sheetLinkRelationResolution.candidates.map((candidate) => (
                      <Tag color="blue" key={candidate.relationId}>
                        {candidate.relationName}: {candidate.sourceProperty} →{" "}
                        {candidate.targetProperty}
                      </Tag>
                    ))}
                  </div>
                ) : null
              }
              showIcon
              type="info"
            />
            {sheetLinkRelationResolution.skipped > 0 ? (
              <div className={styles.metaText} style={{ marginTop: 6 }}>
                {t("knowledgeNetwork.dataImportSheetRelationSkipped", {
                  count: sheetLinkRelationResolution.skipped,
                })}
              </div>
            ) : null}
            {sheetLinkApplyNotice ? (
              <Alert
                style={{ marginTop: 8 }}
                message={sheetLinkApplyNotice}
                showIcon
                type={sheetLinkApplyFailed ? "warning" : "success"}
              />
            ) : null}
          </div>
        ) : null}
        <div className={`${styles.actions} ${styles.preflightActions}`}>
          <AppButton
            onClick={() => {
              setPreflightOpen(false);
            }}
            size="small"
            type="text"
          >
            {t("knowledgeNetwork.dataImportCancel")}
          </AppButton>
          <AppButton
            disabled={preflightLoading || batchImporting || selectedPreflightRows.length === 0}
            loading={batchImporting}
            onClick={() => {
              setPreflightOpen(false);
              void handleBatchImportDatasets(preflightSelectedIds);
            }}
            size="small"
            type="primary"
          >
            {t("knowledgeNetwork.dataImportPreflightImportSelected", {
              count: selectedPreflightRows.length,
            })}
          </AppButton>
          <AppButton
            disabled={preflightLoading || batchImporting || importablePreflightRows.length === 0}
            loading={batchImporting}
            onClick={() => {
              setPreflightOpen(false);
              void handleBatchImportDatasets();
            }}
            size="small"
          >
            {t("knowledgeNetwork.dataImportPreflightAll")}
          </AppButton>
          {sheetLinkRelationResolution.candidates.length > 0 ? (
            <AppButton
              disabled={preflightLoading || batchImporting}
              loading={sheetLinkApplying}
              onClick={() => void handleApplySheetLinkRelations()}
              size="small"
            >
              {t("knowledgeNetwork.dataImportSheetRelationApply", {
                count: sheetLinkRelationResolution.candidates.length,
              })}
            </AppButton>
          ) : null}
          {mergeJoinColumn && selectedPreflightRows.length >= 2 ? (
            <AppButton
              disabled={preflightLoading || batchImporting}
              loading={batchImporting}
              onClick={() => void handleMergedImport(preflightSelectedIds)}
              size="small"
            >
              {t("knowledgeNetwork.dataImportPreflightMergeSelected", {
                count: selectedPreflightRows.length,
              })}
            </AppButton>
          ) : null}
          {preflightWideId ? (
            <AppButton
              disabled={preflightLoading}
              onClick={() => {
                const [wideDatasetId, wideTableId] = preflightWideId.split("::");
                preferredDatasetTableIdRef.current = wideTableId ?? "";
                setPreflightOpen(false);
                setDatasetId(wideDatasetId);
              }}
              size="small"
            >
              {t("knowledgeNetwork.dataImportPreflightUseWide")}
            </AppButton>
          ) : null}
        </div>
      </Modal>

      <Modal
        footer={null}
        onCancel={() => setBatchContextOpen(false)}
        open={batchContextOpen}
        title={t("knowledgeNetwork.dataImportBatchContextTitle")}
        width={860}
      >
        <p className={styles.metaText}>{t("knowledgeNetwork.dataImportBatchContextHint")}</p>
        {error ? (
          <Alert
            className={styles.alert}
            message={error}
            showIcon
            style={{ marginBottom: 12 }}
            type="error"
          />
        ) : null}
        {batchImporting && batchProgress ? (
          <Alert
            className={styles.alert}
            message={batchProgress}
            showIcon
            style={{ marginBottom: 12 }}
            type="info"
          />
        ) : null}
        {batchContextLoading ? (
          <div className={styles.preflightLoading}>
            <Spin />
          </div>
        ) : batchContextItems.length === 0 ? (
          <Empty
            description={t("knowledgeNetwork.dataImportBatchContextEmpty")}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : (
          <div style={{ maxHeight: "55vh", overflow: "auto" }}>
            {batchContextItems.map((item) => (
              <div
                key={item.table.id}
                style={{
                  borderBottom: "1px solid #f0f0f0",
                  padding: "12px 0",
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 8 }}>{item.table.displayName}</div>
                {item.error ? (
                  <Alert message={item.error} showIcon style={{ marginBottom: 8 }} type="error" />
                ) : null}
                {item.targetObjectTypeIds.map((objectTypeId) => {
                  const objectType = item.preview.objectTypes.find(
                    (entry) => entry.id === objectTypeId,
                  );
                  const candidates = listContextRelationCandidates(
                    relationMappings,
                    item.preview.objectTypes,
                    objectTypeId,
                  );
                  if (candidates.length === 0) return null;
                  const rowKey = batchEntityContextKey(item.table.id, objectTypeId);
                  const draft = batchContextDrafts[rowKey];
                  const relationKey = draft?.relationKey ?? "";
                  const candidate = candidates.find(
                    (entry) =>
                      entityContextRelationKey(entry.relationId, entry.parentObjectTypeId) ===
                      relationKey,
                  );
                  const instanceOptions = batchContextOptions[relationKey] ?? [];
                  const selectedOption = instanceOptions.find(
                    (entry) => entry.value === draft?.parentInstanceKey,
                  );
                  return (
                    <div
                      key={objectTypeId}
                      style={{
                        alignItems: "center",
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <span style={{ minWidth: 100 }}>{objectType?.name ?? objectTypeId}</span>
                      <Select
                        allowClear
                        onChange={(value?: string) =>
                          selectBatchContextRelation(
                            item.table.id,
                            objectTypeId,
                            candidates.find(
                              (entry) =>
                                entityContextRelationKey(
                                  entry.relationId,
                                  entry.parentObjectTypeId,
                                ) === value,
                            ),
                            item.preview.objectTypes,
                          )
                        }
                        optionFilterProp="label"
                        options={candidates.map((entry) => ({
                          label: `${entry.relationName} · ${entry.parentObjectTypeName}`,
                          value: entityContextRelationKey(
                            entry.relationId,
                            entry.parentObjectTypeId,
                          ),
                        }))}
                        placeholder={t(
                          "knowledgeNetwork.dataImportRelatedEntityRelationPlaceholder",
                        )}
                        showSearch
                        style={{ width: 260 }}
                        value={candidate ? relationKey : undefined}
                      />
                      {candidate ? (
                        <Select
                          allowClear
                          loading={Boolean(batchContextLoadingKeys[relationKey])}
                          notFoundContent={
                            batchContextLoadingKeys[relationKey] ? (
                              <Spin size="small" />
                            ) : (
                              <Empty
                                description={t(
                                  "knowledgeNetwork.dataImportRelatedEntityInstanceEmpty",
                                )}
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                              />
                            )
                          }
                          onChange={(value?: string) =>
                            setBatchContextDrafts((current) => ({
                              ...current,
                              [rowKey]: {
                                parentInstanceKey: value ?? "",
                                relationKey,
                              },
                            }))
                          }
                          optionFilterProp="label"
                          options={instanceOptions}
                          placeholder={t(
                            "knowledgeNetwork.dataImportRelatedEntityInstancePlaceholder",
                          )}
                          showSearch
                          style={{ width: 300 }}
                          value={draft?.parentInstanceKey || undefined}
                        />
                      ) : null}
                      {selectedOption ? (
                        <span className={styles.metaText}>
                          {t("knowledgeNetwork.dataImportRelatedEntitySelected", {
                            entity: selectedOption.label,
                            property: `${objectType?.name ?? objectTypeId}.${candidate?.childPropertyName ?? ""}`,
                          })}
                        </span>
                      ) : candidate ? (
                        <span style={{ color: "#d46b08", fontSize: 12 }}>
                          {t("knowledgeNetwork.dataImportRelatedEntityIncomplete")}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        <div className={styles.actions}>
          <span className={styles.spacer} />
          <AppButton onClick={() => setBatchContextOpen(false)} size="small" type="text">
            {t("knowledgeNetwork.dataImportCancel")}
          </AppButton>
          <AppButton
            disabled={
              batchContextLoading ||
              batchImporting ||
              batchContextItems.length === 0 ||
              hasIncompleteBatchContext
            }
            loading={batchImporting}
            onClick={() => void handleConfiguredBatchImport()}
            size="small"
            type="primary"
          >
            {t("knowledgeNetwork.dataImportBatchContextImport", {
              count: batchContextItems.length,
            })}
          </AppButton>
        </div>
      </Modal>

      <Modal
        footer={null}
        onCancel={() => setRowEditorOpen(false)}
        open={rowEditorOpen}
        title={t("knowledgeNetwork.dataImportRowEditorTitle")}
        width={980}
      >
        <p className={styles.metaText}>{t("knowledgeNetwork.dataImportRowEditorHint")}</p>
        {!rowEditorLoading && rowEditorRows.length > 0 ? (
          <p className={styles.metaText}>
            {t("knowledgeNetwork.dataImportRowEditorScope", {
              shown: visibleRowEditorRows.length,
              total: rowEditorRows.length,
              columns: rowEditorColumns.length,
            })}
          </p>
        ) : null}
        {!rowEditorLoading && rowEditorHasMultipleSheets ? (
          <div className={styles.rowEditorSheetFilter}>
            <span>{t("knowledgeNetwork.dataImportRowEditorSheet")}</span>
            <Select
              onChange={(value) => setRowEditorSheet(value)}
              options={rowEditorSheets.map((name) => ({
                label: name,
                value: name,
              }))}
              value={rowEditorSheet}
            />
          </div>
        ) : null}
        {rowEditorLoading ? (
          <Spin />
        ) : (
          <Table
            columns={[
              {
                key: "__drop",
                title: t("knowledgeNetwork.dataImportRowEditorDrop"),
                width: 70,
                render: (_value: unknown, row: Record<string, unknown>, index: number) => {
                  const sourceIndex = rowEditorSourceIndex(row, index);
                  return (
                    <Checkbox
                      checked={rowExcluded.includes(sourceIndex)}
                      onChange={(event) => {
                        setRowExcluded((current) =>
                          event.target.checked
                            ? [...current, sourceIndex]
                            : current.filter((item) => item !== sourceIndex),
                        );
                      }}
                    />
                  );
                },
              },
              ...rowEditorColumns.map((key) => ({
                key,
                title: <span title={key}>{key}</span>,
                width: Math.min(260, Math.max(140, key.length * 20 + 48)),
                render: (_value: unknown, row: Record<string, unknown>, index: number) => {
                  const sourceIndex = rowEditorSourceIndex(row, index);
                  return (
                    <input
                      className={styles.rowEditorInput}
                      onChange={(event) => {
                        const value = event.target.value;
                        setRowOverrides((current) => ({
                          ...current,
                          [sourceIndex]: { ...(current[sourceIndex] ?? {}), [key]: value },
                        }));
                      }}
                      value={rowEditorInputValue(rowOverrides[sourceIndex]?.[key] ?? row[key])}
                    />
                  );
                },
              })),
            ]}
            dataSource={visibleRowEditorRows}
            locale={{ emptyText: t("knowledgeNetwork.dataImportRowEditorNoRows") }}
            pagination={false}
            rowKey={(row: Record<string, unknown>, index?: number) =>
              String(rowEditorSourceIndex(row, index ?? 0))
            }
            scroll={{
              x: rowEditorScrollWidth(rowEditorColumns),
              y: 380,
            }}
            size="small"
          />
        )}
        <div className={styles.actions}>
          <span className={styles.spacer} />
          <AppButton onClick={() => setRowEditorOpen(false)} size="small">
            {t("knowledgeNetwork.dataImportRowEditorDone")}
          </AppButton>
        </div>
      </Modal>
    </Modal>
  );
}
