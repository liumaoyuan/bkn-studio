/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Descriptions,
  Divider,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Row,
  Select,
  Segmented,
  Skeleton,
  Slider,
  Space,
  Spin,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  type TableColumnsType,
} from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

import { extractRequestErrorMessage, isRequestNotFound } from "@/framework/request/error-message";
import { useAppServices } from "@/framework/context/use-app-services";
import { formatDateTimeYmdHms } from "@/framework/i18n/format";
import { EmptyStatePanel } from "@/framework/ui/common/EmptyStatePanel";
import { EntityAttributeEditor } from "@/modules/report-graph/components/EntityAttributeEditor";
import { EvidenceSourceActions } from "@/modules/report-graph/components/EvidenceSourceActions";
import { EntityAlignmentReviewList } from "@/modules/report-graph/components/EntityAlignmentReviewList";
import { EventReplacementModal } from "@/modules/report-graph/components/EventReplacementModal";
import { HistoricalFactDetailDrawer } from "@/modules/report-graph/components/HistoricalFactDetailDrawer";
import { RelationIntervalPanel } from "@/modules/report-graph/components/RelationIntervalPanel";
import { ReportGraphGraph } from "@/modules/report-graph/components/ReportGraphGraph";
import { ReportExtractionRulesPanel } from "@/modules/report-graph/components/ReportExtractionRulesPanel";
import { ReportWarningDetails } from "@/modules/report-graph/components/ReportWarningDetails";
import {
  ReportExportModal,
  type ReportExportSelection,
} from "@/modules/report-graph/components/ReportExportModal";
import {
  mergeReportWarnings,
  warningTitleKey,
} from "@/modules/report-graph/components/warning-details";
import { RevisionHistoryDrawer } from "@/modules/report-graph/components/RevisionHistoryDrawer";
import { SourceClaimsPanel } from "@/modules/report-graph/components/SourceClaimsPanel";
import { TemporalContextBar } from "@/modules/report-graph/components/TemporalContextBar";
import { TemporalTimeline } from "@/modules/report-graph/components/TemporalTimeline";
import { applyAssertionFilterChange } from "@/modules/report-graph/scenes/assertion-filters";
import { applyPagedReload } from "@/modules/report-graph/scenes/paged-reload";
import {
  REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT,
  reportGraphService,
} from "@/modules/report-graph/services/report-graph.service";
import {
  graphSyncStatusDescriptor,
  shouldDrainProjection,
  statusDescriptor,
} from "@/modules/report-graph/status";
import type {
  AssertionView,
  DeadLetterView,
  EntityDetail,
  EntityAlignmentView,
  EntityView,
  EventView,
  EventAlignmentView,
  EvidenceView,
  GraphEdge,
  HardCaseView,
  LexiconTermView,
  PageResult,
  ProjectionHistoryItem,
  ReportDetail,
  ReportDerivedState,
  ReportGraphCapabilities,
  ReportGraphCollection,
  ReportGraphStatus,
  ReportGraphSpace,
  ReportSourceText,
  ReportSummary,
  SubgraphView,
  SyncOverview,
  TimelineItem,
} from "@/modules/report-graph/types/report-graph";
import {
  collectAllPages,
  entityAlignmentBatchSelection,
  loadReviewPage,
  pairBatchReviewFailures,
  reviewSelectionKey,
  type FailedReviewSelection,
  type ReviewSelectionItem,
  type ReviewTargetType,
} from "@/modules/report-graph/scenes/review-selection";
import {
  buildEntityAttributeRows,
  type EntityAttributeRow,
} from "@/modules/report-graph/scenes/entity-attributes";
import {
  buildEntityAttributesFromEditorRows,
  splitEntityAttributesForEditor,
  type EntityAttributeEditorRow,
} from "@/modules/report-graph/scenes/entity-editor";
import {
  entityTypeLabel,
  entityTypeValueFromInput,
  modalityLabel,
  sourceStanceLabel,
} from "@/modules/report-graph/scenes/display-labels";
import { groupEntityMentions } from "@/modules/report-graph/scenes/entity-mentions";
import { graphChangeMoments } from "@/modules/report-graph/scenes/graph-changes";
import {
  buildCanonicalGraphVersion,
  collapseOverviewGraph,
} from "@/modules/report-graph/scenes/graph-version";
import { compactEvidenceGraph } from "@/modules/report-graph/scenes/evidence-graph";
import {
  REPORT_POLL_INTERVAL_MS,
  shouldPollReports,
} from "@/modules/report-graph/scenes/report-polling";
import { mergeSourceText } from "@/modules/report-graph/scenes/source-text";
import {
  assertionInterval,
  assertionTemporalState,
  contextForInterval,
  contextForTimelineItem,
  createDefaultTemporalContext,
  carryForwardStatefulEdges,
  edgeInterval,
  filterAssertions,
  filterGraphEdges,
  filterTimelineItems,
  graphHistoryQueryFromContext,
  isHistoricalGraphNode,
  isHistoricalTimelineItem,
  itemInterval,
  requestErrorStatus,
  temporalQueryFromContext,
  temporalStateForItem,
  temporalStateFor,
  timelineItemIdentity,
  type SharedTemporalContext,
  type TemporalBounds,
  type TemporalInterval,
  type TemporalValidityState,
} from "@/modules/report-graph/scenes/temporal";

import styles from "./ReportGraphWorkbenchScene.module.css";

type TabKey =
  | "reports"
  | "entities"
  | "assertions"
  | "timeline"
  | "graph"
  | "review"
  | "rules"
  | "lexicon"
  | "hardCases"
  | "sync";

const REPORT_GRAPH_TAB_KEYS: readonly TabKey[] = [
  "reports",
  "entities",
  "assertions",
  "timeline",
  "graph",
  "review",
  "rules",
  "lexicon",
  "hardCases",
  "sync",
];

function reportGraphTabFromSearch(search: string): TabKey {
  const requested = new URLSearchParams(search).get("tab") as TabKey | null;
  return requested && REPORT_GRAPH_TAB_KEYS.includes(requested) ? requested : "reports";
}

type GraphScope = "overview" | "entity";

const GRAPH_OVERVIEW_PAGE_SIZE = 100;
const GRAPH_MAX_NODES = 250;
const GRAPH_OVERVIEW_PAGE_SIZE_OPTIONS = [50, 100, 200, GRAPH_MAX_NODES];
const TIMELINE_PAGE_SIZE = 100;
const TIMELINE_ASSERTION_PAGE_SIZE = 50;
const SOURCE_TEXT_CHUNK_LIMIT = 50;
const SOURCE_TEXT_DEFAULT_MAX_CHARS = 200_000;
const SOURCE_TEXT_EXPANDED_MAX_CHARS = 500_000;
const TEXT_PREVIEW_MAX_CHARS = 1500;
const MAX_REVIEW_SELECTION_ITEMS = 20_000;
const CLIENT_TABLE_PAGINATION = {
  pageSize: 10,
  showSizeChanger: false,
  hideOnSinglePage: true,
};
const TIMELINE_DISPLAY_CONTEXT: SharedTemporalContext = {
  ...createDefaultTemporalContext(),
  mode: "range",
  at: null,
  startAt: null,
  endAt: null,
  playheadAt: null,
};

type EvidenceDetail = {
  evidence: EvidenceView;
  report: {
    id: string;
    title: string;
    source_uri: string;
    classification: string;
  };
  chunk: {
    id: string;
    text: string;
    char_start: number;
    char_end: number;
    page_start: number | null;
    page_end: number | null;
    paragraph_start: number | null;
    paragraph_end: number | null;
  } | null;
};

type TermFormValues = {
  abbreviations?: string;
  aliases?: string;
  canonicalMeaning?: string;
  confidence?: number;
  entityType?: string;
  reviewStatus?: string;
  scope?: string;
  surfaceForm?: string;
};

type MergeFormValues = {
  reason?: string;
  targetEntityId?: string;
};

type SplitFormValues = {
  canonicalName?: string;
  entityType?: string;
  mentionIds?: string;
  reason?: string;
};

type EntityCorrectionValues = {
  attributes?: EntityAttributeEditorRow[];
  canonicalName?: string;
  entityType?: string;
  reason?: string;
};

type EntityCreateValues = {
  attributes?: EntityAttributeEditorRow[];
  canonicalName?: string;
  entityType?: string;
  reason?: string;
};

type HardCaseFormValues = {
  notes?: string;
  reason?: string;
  reportId?: string;
  tags?: string;
  targetId?: string;
  targetType?: string;
};

type AssertionCorrectionValues = {
  confidence?: number;
  objectEntityId?: string | null;
  modality?: string;
  occurredAt?: Dayjs | null;
  predicate?: string;
  reason?: string;
  sourceStance?: string;
  subjectEntityId?: string;
  swapDirection?: boolean;
  validFrom?: Dayjs | null;
  validTo?: Dayjs | null;
};

type GraphCollectionFormValues = {
  description?: string;
  name?: string;
};

function emptyPage<T>(): PageResult<T> {
  return {
    entries: [],
    total: 0,
    page: 1,
    page_size: 20,
    next_cursor: null,
  };
}

function isoOrUndefined(value: Dayjs | null | undefined) {
  return value?.toISOString();
}

function metadataText(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "—";
  }
}

function businessTime(value: string | null | undefined) {
  return value ? formatDateTimeYmdHms(value) : "—";
}

function reviewEventTime(event: Pick<EventView, "time_start" | "time_end">) {
  if (!event.time_start) {
    return "—";
  }
  const start = formatDateTimeYmdHms(event.time_start);
  if (!event.time_end) {
    return start;
  }
  const end = formatDateTimeYmdHms(event.time_end);
  return start === end ? start : `${start} – ${end}`;
}

function rangeBoundsFromIntervals(intervals: TemporalInterval[]): TemporalBounds {
  const dates: Date[] = [];
  for (const interval of intervals) {
    if (interval.start) {
      dates.push(interval.start);
    }
    if (interval.end) {
      dates.push(interval.end);
    }
  }
  if (!dates.length) {
    return { start: null, end: null };
  }
  dates.sort((left, right) => left.valueOf() - right.valueOf());
  return { start: dates[0], end: dates[dates.length - 1] };
}

export function ReportGraphWorkbenchScene() {
  const { t, i18n } = useTranslation();
  const { message, modal } = useAppServices();
  const displayLocale = i18n.language || "zh-CN";
  const navigate = useNavigate();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<TabKey>(() =>
    reportGraphTabFromSearch(location.search),
  );
  useEffect(() => {
    setActiveTab(reportGraphTabFromSearch(location.search));
  }, [location.search]);
  const [spaces, setSpaces] = useState<ReportGraphSpace[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [graphCollections, setGraphCollections] = useState<ReportGraphCollection[]>([]);
  const [graphId, setGraphId] = useState("");
  const [capabilities, setCapabilities] = useState<ReportGraphCapabilities | null>(null);
  const [loading, setLoading] = useState(false);
  const [retryingFallbacks, setRetryingFallbacks] = useState(false);
  const [reports, setReports] = useState<PageResult<ReportSummary>>(emptyPage());
  const [retryingReportIds, setRetryingReportIds] = useState<string[]>([]);
  const [reportQuery, setReportQuery] = useState("");
  const [reportStatus, setReportStatus] = useState("");
  const lastReportFilterRef = useRef({ query: "", status: "" });
  const [entities, setEntities] = useState<PageResult<EntityView>>(emptyPage());
  const [relationEntityChoices, setRelationEntityChoices] = useState<EntityView[]>([]);
  const [entityQuery, setEntityQuery] = useState("");
  const [entityType, setEntityType] = useState("");
  const [entityStatus, setEntityStatus] = useState("");
  const lastEntityFilterRef = useRef({
    query: "",
    entityType: "",
    status: "",
  });
  const [assertions, setAssertions] = useState<PageResult<AssertionView>>(emptyPage());
  const [predicateFilter, setPredicateFilter] = useState("");
  const [assertionStatus, setAssertionStatus] = useState("");
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [timelineAssertions, setTimelineAssertions] = useState<AssertionView[]>([]);
  const [timelinePage, setTimelinePage] = useState(1);
  const [timelineTotal, setTimelineTotal] = useState(0);
  const [timelineTruncated, setTimelineTruncated] = useState(false);
  const [timelineLimit, setTimelineLimit] = useState<number | null>(null);
  const [timelineAssertionPage, setTimelineAssertionPage] = useState(1);
  const [timelineAssertionTotal, setTimelineAssertionTotal] = useState(0);
  const [timelinePendingTotal, setTimelinePendingTotal] = useState(0);
  const [temporalContext, setTemporalContext] = useState<SharedTemporalContext>(() =>
    createDefaultTemporalContext(),
  );
  const [selectedTimelineKey, setSelectedTimelineKey] = useState("");
  const [selectedTimelineItem, setSelectedTimelineItem] = useState<TimelineItem | null>(null);
  const [sync, setSync] = useState<SyncOverview | null>(null);
  const [deadLetters, setDeadLetters] = useState<PageResult<DeadLetterView>>(emptyPage());
  const [projectionHistory, setProjectionHistory] =
    useState<PageResult<ProjectionHistoryItem>>(emptyPage());
  const [projectionHistoryPage, setProjectionHistoryPage] = useState(1);
  const [terms, setTerms] = useState<PageResult<LexiconTermView>>(emptyPage());
  const [termQuery, setTermQuery] = useState("");
  const [termPage, setTermPage] = useState(1);
  const [hardCases, setHardCases] = useState<PageResult<HardCaseView>>(emptyPage());
  const [hardCasePage, setHardCasePage] = useState(1);
  const [deadLetterPage, setDeadLetterPage] = useState(1);
  const [reviewEntities, setReviewEntities] = useState<EntityView[]>([]);
  const [reviewAssertions, setReviewAssertions] = useState<AssertionView[]>([]);
  const [reviewEvents, setReviewEvents] = useState<EventView[]>([]);
  const [reviewEntityAlignments, setReviewEntityAlignments] =
    useState<PageResult<EntityAlignmentView>>(emptyPage());
  const [reviewEventAlignments, setReviewEventAlignments] =
    useState<PageResult<EventAlignmentView>>(emptyPage());
  const [reviewEntityPage, setReviewEntityPage] = useState(1);
  const [reviewAssertionPage, setReviewAssertionPage] = useState(1);
  const [reviewEventPage, setReviewEventPage] = useState(1);
  const [reviewEntityAlignmentPage, setReviewEntityAlignmentPage] = useState(1);
  const [reviewEventAlignmentPage, setReviewEventAlignmentPage] = useState(1);
  const [reviewEntityTotal, setReviewEntityTotal] = useState(0);
  const [reviewAssertionTotal, setReviewAssertionTotal] = useState(0);
  const [reviewEventTotal, setReviewEventTotal] = useState(0);
  const [selectedReviewItems, setSelectedReviewItems] = useState<ReviewSelectionItem[]>([]);
  const [reviewSelectionLoading, setReviewSelectionLoading] = useState(false);
  const [batchReviewSubmitting, setBatchReviewSubmitting] = useState(false);
  const [entityAlignmentSubmittingIds, setEntityAlignmentSubmittingIds] = useState<Set<string>>(
    () => new Set(),
  );
  const entityAlignmentSubmittingRef = useRef(new Set<string>());
  const reviewLoadRequestIdRef = useRef(0);
  const reportsRequestIdRef = useRef(0);
  const entitiesRequestIdRef = useRef(0);
  const assertionsRequestIdRef = useRef(0);
  const timelineRequestIdRef = useRef(0);
  const graphCollectionsRequestIdRef = useRef(0);
  const graphStatusRequestIdRef = useRef(0);
  const derivedStatesRequestIdRef = useRef(0);
  const sourceClaimsRequestIdRef = useRef(0);
  const graphDetailRequestIdRef = useRef(0);
  const graphEdgeUniverseRef = useRef(new Map<string, GraphEdge>());
  const reportDetailRequestIdRef = useRef(0);
  const selectedReportIdRef = useRef("");
  const reportSectionRequestIdsRef = useRef<Record<string, number>>({});
  const handledReportNavigationRef = useRef("");
  const graphStatusRef = useRef<ReportGraphStatus | null>(null);
  const autoRefreshTimerRef = useRef<number | null>(null);
  const autoRefreshInFlightRef = useRef(false);
  const autoRefreshPendingRef = useRef(false);
  const lastDerivedStatusFilterRef = useRef("");
  const [batchReviewFailureState, setBatchReviewFailureState] = useState<{
    decision: "approve" | "reject";
    failures: FailedReviewSelection[];
  } | null>(null);
  const [selectedReport, setSelectedReport] = useState<ReportDetail | null>(null);
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [reportExportOpen, setReportExportOpen] = useState(false);
  const [reportExportInitialIds, setReportExportInitialIds] = useState<string[]>([]);
  const [reportExportInitialReports, setReportExportInitialReports] = useState<
    ReportExportSelection[]
  >([]);
  const [reportChunkPage, setReportChunkPage] = useState(1);
  const [reportMentionPage, setReportMentionPage] = useState(1);
  const [reportAssertionPage, setReportAssertionPage] = useState(1);
  const [reportEventPage, setReportEventPage] = useState(1);
  const [sourceTextReport, setSourceTextReport] = useState<ReportSourceText | null>(null);
  const [sourceTextOpen, setSourceTextOpen] = useState(false);
  const [sourceTextLoading, setSourceTextLoading] = useState(false);
  const [comparison, setComparison] = useState<{
    counts_delta: Record<string, number>;
    differences: {
      mentions_added: string[];
      mentions_removed: string[];
      assertions_added: string[];
      assertions_removed: string[];
      events_added: string[];
      events_removed: string[];
    };
  } | null>(null);
  const [compareLeft, setCompareLeft] = useState("");
  const [compareRight, setCompareRight] = useState("");
  const [selectedEntity, setSelectedEntity] = useState<EntityDetail | null>(null);
  const [correctionAssertion, setCorrectionAssertion] = useState<AssertionView | null>(null);
  const [evidenceDetail, setEvidenceDetail] = useState<EvidenceDetail | null>(null);
  const [graph, setGraph] = useState<SubgraphView | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphRefreshToken, setGraphRefreshToken] = useState(0);
  const [graphStatus, setGraphStatus] = useState<ReportGraphStatus | null>(null);
  const [derivedStates, setDerivedStates] = useState<ReportDerivedState[]>([]);
  const [derivedStatusFilter, setDerivedStatusFilter] = useState("");
  const [showDerivedStates, setShowDerivedStates] = useState(true);
  const [graphScope, setGraphScope] = useState<GraphScope>("overview");
  const [selectedGraphEntity, setSelectedGraphEntity] = useState<EntityDetail | null>(null);
  const [selectedGraphAssertion, setSelectedGraphAssertion] = useState<AssertionView | null>(null);
  const [selectedGraphAssertionIds, setSelectedGraphAssertionIds] = useState<string[]>([]);
  const [selectedGraphEdge, setSelectedGraphEdge] = useState<GraphEdge | null>(null);
  const [selectedGraphEvent, setSelectedGraphEvent] = useState<EventView | null>(null);
  const [sourceClaims, setSourceClaims] = useState<AssertionView[]>([]);
  const [sourceClaimsLoading, setSourceClaimsLoading] = useState(false);
  const [sourceClaimsPage, setSourceClaimsPage] = useState(1);
  const [sourceClaimsTotal, setSourceClaimsTotal] = useState(0);
  const [revisionDrawer, setRevisionDrawer] = useState<{
    targetType: "assertion" | "event";
    targetId: string;
    title: string;
  } | null>(null);
  const [eventReplacementOpen, setEventReplacementOpen] = useState(false);
  const [historicalFact, setHistoricalFact] = useState<{
    targetType: "assertion" | "event";
    targetId: string;
    revisionId: string;
    title: string;
  } | null>(null);
  const [graphRootId, setGraphRootId] = useState("");
  const [graphEmptyReason, setGraphEmptyReason] = useState("");
  const [graphOptions, setGraphOptions] = useState<EntityView[]>([]);
  const [graphHops, setGraphHops] = useState(1);
  const [graphPage, setGraphPage] = useState(1);
  const [graphPageSize, setGraphPageSize] = useState(GRAPH_OVERVIEW_PAGE_SIZE);
  const [graphMode, setGraphMode] = useState<"canonical" | "evidence">("canonical");
  const [graphEvidenceDepth, setGraphEvidenceDepth] = useState<"summary" | "evidence">("summary");
  const [graphIncludeUnreviewed, setGraphIncludeUnreviewed] = useState(false);
  const [graphRelationTypes, setGraphRelationTypes] = useState<string[]>([]);
  const [graphCollectionOpen, setGraphCollectionOpen] = useState(false);
  const [termOpen, setTermOpen] = useState(false);
  const [hardCaseOpen, setHardCaseOpen] = useState(false);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionMode, setCorrectionMode] = useState<"create" | "edit">("edit");
  const [entityCreateOpen, setEntityCreateOpen] = useState(false);
  const [entityCreateTypeOpen, setEntityCreateTypeOpen] = useState(false);
  const [entityDeleteOpen, setEntityDeleteOpen] = useState(false);
  const [entityDeleteTarget, setEntityDeleteTarget] = useState<EntityView | null>(null);
  const [entityEditTargetId, setEntityEditTargetId] = useState("");
  const [entityDeleteReason, setEntityDeleteReason] = useState("");
  const [deletingEntity, setDeletingEntity] = useState(false);
  const [assertionDeleteTarget, setAssertionDeleteTarget] = useState<AssertionView | null>(null);
  const [assertionDeleteIds, setAssertionDeleteIds] = useState<string[]>([]);
  const [assertionDeleteReason, setAssertionDeleteReason] = useState("");
  const [assertionDeleteAcknowledged, setAssertionDeleteAcknowledged] = useState(false);
  const [deletingAssertion, setDeletingAssertion] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [entityCorrectionOpen, setEntityCorrectionOpen] = useState(false);
  const [entityCorrectionTypeOpen, setEntityCorrectionTypeOpen] = useState(false);
  const [projectionVersion, setProjectionVersion] = useState(
    `studio-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}`,
  );
  const [graphCollectionForm] = Form.useForm<GraphCollectionFormValues>();
  const [termForm] = Form.useForm<TermFormValues>();
  const [mergeForm] = Form.useForm<MergeFormValues>();
  const [splitForm] = Form.useForm<SplitFormValues>();
  const [entityCorrectionForm] = Form.useForm<EntityCorrectionValues>();
  const [entityCreateForm] = Form.useForm<EntityCreateValues>();
  const entityCorrectionPreservedAttributesRef = useRef<Record<string, unknown>>({});
  const entityTypeOptions = useMemo(
    () =>
      capabilities?.graph_entity_types ??
      (capabilities?.entity_types ?? []).filter((value) => value !== "unknown"),
    [capabilities],
  );
  const registerEntityType = useCallback(
    (entityType: string) => {
      const normalized = entityType.trim();
      if (!normalized) {
        return;
      }
      setCapabilities((current) => {
        if (!current) {
          return current;
        }
        const graphEntityTypes = current.graph_entity_types ?? entityTypeOptions;
        const nextGraphEntityTypes = graphEntityTypes.includes(normalized)
          ? graphEntityTypes
          : [...graphEntityTypes, normalized];
        const nextEntityTypes = current.entity_types.includes(normalized)
          ? current.entity_types
          : [...current.entity_types, normalized];
        if (nextGraphEntityTypes === graphEntityTypes && nextEntityTypes === current.entity_types) {
          return current;
        }
        return {
          ...current,
          entity_types: nextEntityTypes,
          graph_entity_types: nextGraphEntityTypes,
        };
      });
    },
    [entityTypeOptions],
  );
  const entityTypeMatchesInput = useCallback(
    (value: string) => {
      const query = value.trim().toLowerCase();
      if (!query) {
        return true;
      }
      return entityTypeOptions.some((type) =>
        entityTypeLabel(type, displayLocale).toLowerCase().includes(query),
      );
    },
    [displayLocale, entityTypeOptions],
  );
  const [hardCaseForm] = Form.useForm<HardCaseFormValues>();
  const [correctionForm] = Form.useForm<AssertionCorrectionValues>();

  const showError = useCallback(
    (prefixKey: "reportGraph.errors.load" | "reportGraph.errors.action", error: unknown) => {
      message.error(
        t(prefixKey, {
          message: extractRequestErrorMessage(error),
        }),
      );
    },
    [message, t],
  );

  const showTemporalQueryError = useCallback(
    (error: unknown) => {
      const status = requestErrorStatus(error);
      if (status === 400 || status === 413) {
        message.error(t("reportGraph.temporal.errors.tooLarge", { status }));
        return;
      }
      showError("reportGraph.errors.load", error);
    },
    [message, showError, t],
  );

  const loadSourceClaims = (assertion: AssertionView, page: number) => {
    const requestId = ++sourceClaimsRequestIdRef.current;
    setSourceClaimsLoading(true);
    void reportGraphService
      .listAssertions({
        page,
        pageSize: 50,
        predicate: assertion.predicate,
        subjectEntityId: assertion.subject_entity_id,
        objectEntityId: assertion.object_entity_id ?? undefined,
        includeHistory: true,
        includeSuperseded: true,
      })
      .then((result) => {
        if (requestId !== sourceClaimsRequestIdRef.current) {
          return;
        }
        setSourceClaims(result.entries);
        setSourceClaimsPage(result.page);
        setSourceClaimsTotal(result.total);
      })
      .catch(showTemporalQueryError)
      .finally(() => {
        if (requestId === sourceClaimsRequestIdRef.current) {
          setSourceClaimsLoading(false);
        }
      });
  };

  const showAssertionDetail = (
    assertion: AssertionView,
    assertionIds: string[] = [assertion.id],
  ) => {
    sourceClaimsRequestIdRef.current += 1;
    setSelectedGraphAssertion(assertion);
    setSelectedGraphAssertionIds(
      assertionIds.length ? Array.from(new Set(assertionIds)) : [assertion.id],
    );
    setSelectedGraphEvent(null);
    setSourceClaims([]);
    setSourceClaimsPage(1);
    setSourceClaimsTotal(0);
    loadSourceClaims(assertion, 1);
  };

  const loadReports = useCallback(
    async (page = 1) => {
      const requestId = ++reportsRequestIdRef.current;
      const result = await reportGraphService.listReports({
        page,
        pageSize: 20,
        q: reportQuery,
        status: reportStatus,
      });
      if (requestId === reportsRequestIdRef.current) {
        setReports(result);
      }
      return result;
    },
    [reportQuery, reportStatus],
  );
  const hasActiveReports = activeTab === "reports" && shouldPollReports(reports.entries);

  useEffect(() => {
    if (!spaceId || !graphId) {
      return;
    }
    if (
      lastReportFilterRef.current.query === reportQuery &&
      lastReportFilterRef.current.status === reportStatus
    ) {
      return;
    }
    lastReportFilterRef.current = {
      query: reportQuery,
      status: reportStatus,
    };
    const timer = window.setTimeout(() => {
      void loadReports(1).catch((error) => {
        showError("reportGraph.errors.load", error);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [graphId, loadReports, reportQuery, reportStatus, showError, spaceId]);

  useEffect(() => {
    if (!hasActiveReports) {
      return;
    }
    let cancelled = false;
    let timer = 0;
    const poll = async () => {
      let continuePolling = true;
      try {
        const next = await loadReports(reports.page);
        continuePolling = shouldPollReports(next.entries);
      } catch (error) {
        if (!cancelled) {
          showError("reportGraph.errors.load", error);
        }
      } finally {
        if (!cancelled && continuePolling) {
          timer = window.setTimeout(() => void poll(), REPORT_POLL_INTERVAL_MS);
        }
      }
    };
    timer = window.setTimeout(() => void poll(), REPORT_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hasActiveReports, loadReports, reports.page, showError]);

  const loadEntities = useCallback(
    async (page = 1) => {
      const requestId = ++entitiesRequestIdRef.current;
      const result = await reportGraphService.listEntities({
        page,
        pageSize: 20,
        q: entityQuery,
        entityType,
        status: entityStatus,
      });
      if (requestId === entitiesRequestIdRef.current) {
        setEntities(result);
        setGraphOptions(result.entries);
      }
    },
    [entityQuery, entityStatus, entityType],
  );

  useEffect(() => {
    if (!spaceId || !graphId) {
      return;
    }
    if (
      lastEntityFilterRef.current.query === entityQuery &&
      lastEntityFilterRef.current.entityType === entityType &&
      lastEntityFilterRef.current.status === entityStatus
    ) {
      return;
    }
    lastEntityFilterRef.current = {
      query: entityQuery,
      entityType,
      status: entityStatus,
    };
    const timer = window.setTimeout(() => {
      void loadEntities(1).catch((error) => {
        showError("reportGraph.errors.load", error);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [entityQuery, entityStatus, entityType, graphId, loadEntities, showError, spaceId]);

  const loadAssertions = useCallback(
    async (
      page = 1,
      filters?: {
        predicate?: string;
        status?: string;
      },
    ) => {
      const requestId = ++assertionsRequestIdRef.current;
      const result = await reportGraphService.listAssertions({
        page,
        pageSize: 20,
        predicate: filters?.predicate ?? predicateFilter,
        status: filters?.status ?? assertionStatus,
      });
      if (requestId === assertionsRequestIdRef.current) {
        setAssertions(result);
      }
    },
    [assertionStatus, predicateFilter],
  );

  const loadTimeline = useCallback(
    async (
      pagination: {
        timelinePage?: number;
        timelineAssertionPage?: number;
      } = {},
    ) => {
      const requestId = ++timelineRequestIdRef.current;
      const requestedTimelinePage = pagination.timelinePage ?? timelinePage;
      const requestedAssertionPage = pagination.timelineAssertionPage ?? timelineAssertionPage;
      const query = temporalQueryFromContext(TIMELINE_DISPLAY_CONTEXT);
      const [result, assertionPage, eventPage, pendingEvents, pendingAssertions] =
        await Promise.all([
          reportGraphService.timeline({
            at: query.at,
            startAt: query.startAt,
            endAt: query.endAt,
            asOfSystemTime: query.asOfSystemTime,
            includeHistory: query.includeHistory,
            includeSuperseded: query.includeSuperseded,
            page: requestedTimelinePage,
            pageSize: TIMELINE_PAGE_SIZE,
            maxItems: TIMELINE_PAGE_SIZE,
          }),
          reportGraphService.listAssertions({
            page: requestedAssertionPage,
            pageSize: TIMELINE_ASSERTION_PAGE_SIZE,
            at: query.at,
            startAt: query.startAt,
            endAt: query.endAt,
            asOfSystemTime: query.asOfSystemTime,
            includeHistory: query.includeHistory,
            includeSuperseded: query.includeSuperseded,
          }),
          reportGraphService.listEvents({
            page: 1,
            pageSize: 100,
            at: query.at,
            startAt: query.startAt,
            endAt: query.endAt,
            asOfSystemTime: query.asOfSystemTime,
            includeHistory: query.includeHistory,
            includeSuperseded: query.includeSuperseded,
          }),
          reportGraphService
            .listEvents({
              page: 1,
              pageSize: 1,
              status: "pending",
            })
            .catch(() => ({ total: 0 })),
          reportGraphService
            .listAssertions({
              page: 1,
              pageSize: 1,
              status: "review",
            })
            .catch(() => ({ total: 0 })),
        ]);
      if (requestId !== timelineRequestIdRef.current) {
        return;
      }
      const serverPaginated =
        typeof result.page === "number" && typeof result.page_size === "number";
      const offset = (requestedTimelinePage - 1) * TIMELINE_PAGE_SIZE;
      const rawEntries = serverPaginated
        ? result.entries
        : result.entries.slice(offset, offset + TIMELINE_PAGE_SIZE);
      const eventsById = new Map(eventPage.entries.map((event) => [event.id, event]));
      const entries = rawEntries.map((item) => {
        if (item.kind !== "event") {
          return item;
        }
        const event = eventsById.get(item.id);
        if (!event) {
          return item;
        }
        return {
          ...item,
          event_type: event.event_type,
          location_name: event.location_name,
          participants: event.participants.map((participant) => participant.name),
          evidence_ids: event.evidence_ids?.length ? event.evidence_ids : item.evidence_ids,
          revision_id: event.revision_id || item.revision_id,
          revision_no: event.revision_no || item.revision_no,
          change_type: event.change_type || item.change_type,
          changed_fields: event.changed_fields || item.changed_fields,
          replacement_target_id: event.replacement_target_id || item.replacement_target_id,
          report_version_id: event.report_version_id || item.report_version_id,
        };
      });
      setTimeline(entries);
      setTimelineTotal(result.total);
      setTimelineTruncated(Boolean(result.window_truncated));
      setTimelineLimit(result.limit ?? null);
      setTimelineAssertions(assertionPage.entries);
      setTimelineAssertionTotal(assertionPage.total);
      setTimelinePendingTotal(pendingEvents.total + pendingAssertions.total);
    },
    [timelineAssertionPage, timelinePage],
  );

  const loadProjectionHistory = useCallback(async (page = 1) => {
    const result = await reportGraphService.getProjectionHistory({
      page,
      pageSize: 20,
    });
    setProjectionHistory({
      entries: result.items,
      total: result.total,
      page: result.page,
      page_size: result.page_size,
      next_cursor: null,
    });
    setProjectionHistoryPage(result.page || page);
  }, []);

  const loadSync = useCallback(
    async (drainQueue = false, includeDetails = true) => {
      let overview = await reportGraphService.getSync();
      if (drainQueue && shouldDrainProjection(overview)) {
        await reportGraphService.processSync();
        overview = await reportGraphService.getSync();
      }
      setSync(overview);
      if (!includeDetails) {
        return;
      }
      const [dead] = await Promise.all([
        reportGraphService.listDeadLetters({ page: deadLetterPage, pageSize: 20 }),
        loadProjectionHistory(projectionHistoryPage).catch(() => undefined),
      ]);
      setDeadLetters(dead);
    },
    [deadLetterPage, loadProjectionHistory, projectionHistoryPage],
  );

  useEffect(() => {
    if (!sync || (!shouldDrainProjection(sync) && sync.processing === 0)) {
      return;
    }
    const timer = window.setTimeout(() => {
      void loadSync(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [loadSync, sync]);

  const loadTerms = useCallback(async () => {
    setTerms(
      await reportGraphService.listTerms({
        q: termQuery,
        page: termPage,
        pageSize: 20,
      }),
    );
  }, [termPage, termQuery]);

  const loadHardCases = useCallback(async () => {
    setHardCases(
      await reportGraphService.listHardCases({
        page: hardCasePage,
        pageSize: 20,
      }),
    );
  }, [hardCasePage]);

  const loadReview = useCallback(
    async (
      overrides: {
        entityPage?: number;
        assertionPage?: number;
        eventPage?: number;
        entityAlignmentPage?: number;
        eventAlignmentPage?: number;
      } = {},
    ) => {
      const entityPageNumber = overrides.entityPage ?? reviewEntityPage;
      const assertionPageNumber = overrides.assertionPage ?? reviewAssertionPage;
      const eventPageNumber = overrides.eventPage ?? reviewEventPage;
      const entityAlignmentPageNumber = overrides.entityAlignmentPage ?? reviewEntityAlignmentPage;
      const eventAlignmentPageNumber = overrides.eventAlignmentPage ?? reviewEventAlignmentPage;
      const requestId = ++reviewLoadRequestIdRef.current;
      const [entityPage, assertionPage, eventPage, entityAlignmentPage, eventAlignmentPage] =
        await Promise.all([
          loadReviewPage(
            (page, pageSize) =>
              reportGraphService.listEntities({
                status: "review",
                excludeAligned: true,
                page,
                pageSize,
              }),
            entityPageNumber,
          ),
          loadReviewPage(
            (page, pageSize) =>
              reportGraphService.listAssertions({
                status: "review",
                page,
                pageSize,
              }),
            assertionPageNumber,
          ),
          loadReviewPage(
            (page, pageSize) =>
              reportGraphService.listEvents({
                status: "pending",
                page,
                pageSize,
              }),
            eventPageNumber,
          ),
          loadReviewPage(
            (page, pageSize) =>
              reportGraphService.listEntityAlignments({
                page,
                pageSize,
              }),
            entityAlignmentPageNumber,
          ),
          loadReviewPage(
            (page, pageSize) =>
              reportGraphService.listEventAlignments({
                page,
                pageSize,
              }),
            eventAlignmentPageNumber,
          ),
        ]);
      if (requestId !== reviewLoadRequestIdRef.current) {
        return;
      }
      setReviewEntityPage(entityPage.page);
      setReviewAssertionPage(assertionPage.page);
      setReviewEventPage(eventPage.page);
      setReviewEntityAlignmentPage(entityAlignmentPage.page);
      setReviewEventAlignmentPage(eventAlignmentPage.page);
      setReviewEntities(entityPage.entries);
      setReviewAssertions(assertionPage.entries);
      setReviewEvents(eventPage.entries);
      setReviewEntityTotal(entityPage.total);
      setReviewAssertionTotal(assertionPage.total);
      setReviewEventTotal(eventPage.total);
      setReviewEntityAlignments(entityAlignmentPage);
      setReviewEventAlignments(eventAlignmentPage);
    },
    [
      reviewAssertionPage,
      reviewEntityAlignmentPage,
      reviewEntityPage,
      reviewEventAlignmentPage,
      reviewEventPage,
    ],
  );

  const changeReviewPage = (overrides: Parameters<typeof loadReview>[0]) => {
    void loadReview(overrides).catch((error) => {
      showError("reportGraph.errors.load", error);
    });
  };

  const loadDerivedStates = useCallback(async () => {
    const requestId = ++derivedStatesRequestIdRef.current;
    if (!spaceId || !graphId) {
      setDerivedStates([]);
      return;
    }
    reportGraphService.setActiveSpace(spaceId);
    reportGraphService.setActiveGraph(graphId);
    const result = await reportGraphService.listDerivedStates({
      status: derivedStatusFilter,
    });
    if (requestId === derivedStatesRequestIdRef.current && spaceId && graphId) {
      setDerivedStates(result.items);
    }
  }, [derivedStatusFilter, graphId, spaceId]);

  useEffect(() => {
    if (lastDerivedStatusFilterRef.current === derivedStatusFilter) {
      return;
    }
    lastDerivedStatusFilterRef.current = derivedStatusFilter;
    if (activeTab === "graph" && spaceId && graphId) {
      void loadDerivedStates().catch((error) => {
        showError("reportGraph.errors.load", error);
      });
    }
  }, [activeTab, derivedStatusFilter, graphId, loadDerivedStates, showError, spaceId]);

  const triggerGraphAutoRefresh = useCallback(() => {
    if (autoRefreshInFlightRef.current) {
      autoRefreshPendingRef.current = true;
      return;
    }
    if (autoRefreshTimerRef.current !== null) {
      window.clearTimeout(autoRefreshTimerRef.current);
    }
    autoRefreshTimerRef.current = window.setTimeout(() => {
      autoRefreshTimerRef.current = null;
      if (document.hidden) {
        autoRefreshPendingRef.current = true;
        return;
      }
      if (autoRefreshInFlightRef.current) {
        autoRefreshPendingRef.current = true;
        return;
      }
      autoRefreshInFlightRef.current = true;
      const requests: Array<Promise<unknown>> = [];
      if (activeTab === "graph") {
        setGraphRefreshToken((current) => current + 1);
        requests.push(loadEntities(), loadTimeline(), loadSync(true), loadDerivedStates());
      } else if (activeTab === "timeline") {
        requests.push(loadTimeline(), loadSync(true));
      } else if (activeTab === "entities") {
        requests.push(loadEntities());
      } else if (activeTab === "assertions") {
        requests.push(loadAssertions());
      } else if (activeTab === "reports") {
        requests.push(loadReports(reports.page), loadSync(true));
      } else if (activeTab === "review") {
        requests.push(loadReview());
      } else {
        requests.push(loadSync(true));
      }
      void Promise.allSettled(requests).finally(() => {
        autoRefreshInFlightRef.current = false;
        if (autoRefreshPendingRef.current && !document.hidden) {
          autoRefreshPendingRef.current = false;
          triggerGraphAutoRefreshRef.current();
        }
      });
    }, 650);
  }, [
    activeTab,
    loadAssertions,
    loadDerivedStates,
    loadEntities,
    loadReports,
    loadReview,
    loadSync,
    loadTimeline,
    reports.page,
  ]);

  const triggerGraphAutoRefreshRef = useRef(triggerGraphAutoRefresh);
  useEffect(() => {
    triggerGraphAutoRefreshRef.current = triggerGraphAutoRefresh;
  }, [triggerGraphAutoRefresh]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const tabRequests =
        activeTab === "graph"
          ? [loadEntities(), loadDerivedStates()]
          : activeTab === "entities"
            ? [loadEntities()]
            : activeTab === "assertions"
              ? [loadAssertions(), loadEntities()]
              : activeTab === "timeline"
                ? [loadTimeline()]
                : activeTab === "review"
                  ? [loadReview()]
                  : activeTab === "lexicon"
                    ? [loadTerms()]
                    : activeTab === "hardCases"
                      ? [loadHardCases()]
                      : [];
      const results = await Promise.allSettled([
        reportGraphService.capabilities(),
        loadSync(true, activeTab === "sync"),
        ...(activeTab === "reports" ? [loadReports()] : []),
        ...tabRequests,
      ]);
      const [capabilityResult] = results;
      if (capabilityResult.status === "fulfilled") {
        setCapabilities(capabilityResult.value);
      }
      const failed = results.find((result) => result.status === "rejected");
      if (failed) {
        showError("reportGraph.errors.load", failed.reason);
      }
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    loadAssertions,
    loadDerivedStates,
    loadEntities,
    loadHardCases,
    loadReports,
    loadReview,
    loadSync,
    loadTerms,
    loadTimeline,
    showError,
  ]);
  const loadAllRef = useRef(loadAll);

  useEffect(() => {
    loadAllRef.current = loadAll;
  }, [loadAll]);

  useEffect(() => {
    if (activeTab !== "graph" || !spaceId || !graphId) {
      return;
    }
    void loadTimeline().catch(showTemporalQueryError);
  }, [activeTab, graphId, loadTimeline, showTemporalQueryError, spaceId]);

  const loadGraphCollections = useCallback(async () => {
    const requestId = ++graphCollectionsRequestIdRef.current;
    const items = await reportGraphService.listGraphCollections();
    if (requestId !== graphCollectionsRequestIdRef.current) {
      return "";
    }
    const remembered = reportGraphService.rememberedGraphId();
    const candidate =
      items.find((item) => item.id === remembered)?.id ||
      items.find((item) => item.is_default)?.id ||
      items[0]?.id ||
      "";
    setGraphCollections(items);
    setGraphId(candidate);
    reportGraphService.setActiveGraph(candidate);
    return candidate;
  }, []);

  const refreshGraphWorkspace = useCallback(async () => {
    const results = await Promise.allSettled([
      loadReports(reports.page),
      loadEntities(),
      loadAssertions(),
      loadTimeline(),
      loadReview(),
      loadSync(true),
      loadDerivedStates(),
      loadGraphCollections(),
    ]);
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    setGraphRefreshToken((current) => current + 1);
    if (failed) {
      showError("reportGraph.errors.load", failed.reason);
    }
  }, [
    loadAssertions,
    loadDerivedStates,
    loadEntities,
    loadGraphCollections,
    loadReports,
    loadReview,
    loadSync,
    loadTimeline,
    reports.page,
    showError,
  ]);

  useEffect(() => {
    let cancelled = false;
    void reportGraphService
      .listSpaces()
      .then((items) => {
        if (cancelled) {
          return;
        }
        setSpaces(items);
        const remembered =
          window.localStorage.getItem("report-graph.active-space") ||
          window.localStorage.getItem("data-ingestion.active-space");
        const candidate =
          items.find((item) => item.id === remembered)?.id ||
          items.find((item) => item.is_default)?.id ||
          items[0]?.id ||
          "";
        setSpaceId(candidate);
        if (candidate) {
          reportGraphService.setActiveSpace(candidate);
        }
      })
      .catch((error) => showError("reportGraph.errors.load", error));
    return () => {
      cancelled = true;
    };
  }, [showError]);

  useEffect(() => {
    if (!spaceId) {
      return;
    }
    reportGraphService.setActiveSpace(spaceId);
    let cancelled = false;
    void loadGraphCollections().catch((error) => {
      if (!cancelled) {
        showError("reportGraph.errors.load", error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadGraphCollections, showError, spaceId]);

  useEffect(() => {
    const reloadCollections = () => {
      void loadGraphCollections().catch((error) => showError("reportGraph.errors.load", error));
    };
    window.addEventListener(REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT, reloadCollections);
    return () => {
      window.removeEventListener(REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT, reloadCollections);
    };
  }, [loadGraphCollections, showError]);

  useEffect(() => {
    if (!spaceId || !graphId) {
      return;
    }
    reportGraphService.setActiveGraph(graphId);
    void loadAllRef.current();
  }, [graphId, spaceId]);

  useEffect(() => {
    if (!spaceId || !graphId) {
      setGraphStatus(null);
      graphStatusRef.current = null;
      setDerivedStates([]);
      return;
    }
    let cancelled = false;
    let timer: number | null = null;
    graphStatusRef.current = null;
    setGraphStatus(null);

    const poll = async () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      let interval = 10_000;
      if (!document.hidden) {
        const requestId = ++graphStatusRequestIdRef.current;
        try {
          const next = await reportGraphService.getGraphStatus();
          if (cancelled || requestId !== graphStatusRequestIdRef.current) {
            return;
          }
          const previous = graphStatusRef.current;
          graphStatusRef.current = next;
          setGraphStatus(next);
          const hasActiveWork = next.active_runs + next.queued_runs + next.pending_outbox > 0;
          interval = hasActiveWork ? 2500 : 10_000;
          const versionChanged =
            previous !== null && next.graph_version !== previous?.graph_version;
          const syncFinished = Boolean(previous?.syncing) && !next.syncing;
          const extractionFinished =
            (previous?.active_runs ?? 0) + (previous?.queued_runs ?? 0) > 0 &&
            next.active_runs === 0 &&
            next.queued_runs === 0;
          if (versionChanged || syncFinished || extractionFinished) {
            triggerGraphAutoRefreshRef.current();
          }
        } catch {
          interval = 10_000;
        }
      }
      if (!cancelled) {
        timer = window.setTimeout(() => void poll(), interval);
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && !cancelled) {
        if (autoRefreshPendingRef.current) {
          autoRefreshPendingRef.current = false;
          triggerGraphAutoRefreshRef.current();
        }
        void poll();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    void poll();
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, [graphId, spaceId]);

  useEffect(
    () => () => {
      if (autoRefreshTimerRef.current !== null) {
        window.clearTimeout(autoRefreshTimerRef.current);
        autoRefreshTimerRef.current = null;
      }
    },
    [],
  );

  const resetReviewScope = () => {
    reviewLoadRequestIdRef.current += 1;
    setSelectedReviewItems([]);
    setBatchReviewFailureState(null);
    setReviewEntityPage(1);
    setReviewAssertionPage(1);
    setReviewEventPage(1);
    setReviewEntityAlignmentPage(1);
    setReviewEventAlignmentPage(1);
  };

  const resetPagination = () => {
    setTimelinePage(1);
    setTimelineAssertionPage(1);
    setTermPage(1);
    setHardCasePage(1);
    setDeadLetterPage(1);
    setProjectionHistoryPage(1);
  };

  const changeSpace = (value: string) => {
    reportsRequestIdRef.current += 1;
    entitiesRequestIdRef.current += 1;
    assertionsRequestIdRef.current += 1;
    timelineRequestIdRef.current += 1;
    graphCollectionsRequestIdRef.current += 1;
    sourceClaimsRequestIdRef.current += 1;
    reportDetailRequestIdRef.current += 1;
    selectedReportIdRef.current = "";
    resetReviewScope();
    resetPagination();
    setSpaceId(value);
    reportGraphService.setActiveSpace(value);
    setGraphId("");
    setGraphCollections([]);
    setGraph(null);
    graphEdgeUniverseRef.current.clear();
    setTemporalContext(createDefaultTemporalContext());
    setGraphRootId("");
    setGraphOptions([]);
    setSelectedGraphEntity(null);
    setSelectedGraphAssertion(null);
    setSelectedGraphAssertionIds([]);
    setSelectedGraphEvent(null);
  };

  const changeGraph = (value: string) => {
    reportsRequestIdRef.current += 1;
    entitiesRequestIdRef.current += 1;
    assertionsRequestIdRef.current += 1;
    timelineRequestIdRef.current += 1;
    reportDetailRequestIdRef.current += 1;
    selectedReportIdRef.current = "";
    resetReviewScope();
    resetPagination();
    setGraphId(value);
    reportGraphService.setActiveGraph(value);
    setGraph(null);
    graphEdgeUniverseRef.current.clear();
    setTemporalContext(createDefaultTemporalContext());
    setGraphRootId("");
    setGraphOptions([]);
    setSelectedGraphEntity(null);
    setSelectedEntity(null);
    setSelectedReport(null);
    setSelectedGraphAssertion(null);
    setSelectedGraphAssertionIds([]);
    setSelectedGraphEvent(null);
  };

  const openReport = useCallback(
    async (reportId: string) => {
      const requestId = ++reportDetailRequestIdRef.current;
      selectedReportIdRef.current = reportId;
      setSelectedReport(null);
      try {
        const detail = await reportGraphService.getReport(reportId);
        if (
          requestId !== reportDetailRequestIdRef.current ||
          selectedReportIdRef.current !== reportId
        ) {
          return;
        }
        setSelectedReport(detail);
        setReportChunkPage(1);
        setReportMentionPage(1);
        setReportAssertionPage(1);
        setReportEventPage(1);
        setCompareLeft(detail.runs[0]?.id ?? "");
        setCompareRight(detail.runs[1]?.id ?? "");
        setComparison(null);
      } catch (error) {
        if (requestId === reportDetailRequestIdRef.current) {
          selectedReportIdRef.current = "";
          showError("reportGraph.errors.load", error);
        }
      }
    },
    [showError],
  );

  useEffect(() => {
    const state = location.state as {
      graphId?: string;
      reportId?: string;
      spaceId?: string;
    } | null;
    if (
      !state?.reportId ||
      !spaceId ||
      !graphId ||
      (state.spaceId && state.spaceId !== spaceId) ||
      (state.graphId && state.graphId !== graphId)
    ) {
      return;
    }
    const navigationKey = `${state.spaceId || spaceId}:${state.graphId || graphId}:${state.reportId}`;
    if (handledReportNavigationRef.current === navigationKey) {
      return;
    }
    handledReportNavigationRef.current = navigationKey;
    setActiveTab("reports");
    void openReport(state.reportId);
    void navigate(location.pathname, { replace: true, state: null });
  }, [graphId, location.pathname, location.state, navigate, openReport, spaceId]);

  const openReportSourceFile = async (reportId: string, versionId = "") => {
    try {
      const blob = await reportGraphService.getReportSourceBlob(reportId, versionId);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      showError("reportGraph.errors.load", error);
    }
  };

  const loadReportSection = async (
    reportId: string,
    section: "chunks" | "mentions" | "assertions" | "events",
    page: number,
  ) => {
    const requestKey = `${reportId}:${section}`;
    const requestId = (reportSectionRequestIdsRef.current[requestKey] ?? 0) + 1;
    reportSectionRequestIdsRef.current[requestKey] = requestId;
    try {
      if (section === "chunks") {
        const result = await reportGraphService.getReportChunks(reportId, { page });
        if (
          reportSectionRequestIdsRef.current[requestKey] !== requestId ||
          selectedReportIdRef.current !== reportId
        ) {
          return;
        }
        setReportChunkPage(page);
        setSelectedReport((current) =>
          current ? { ...current, chunks: result.entries } : current,
        );
      } else if (section === "mentions") {
        const result = await reportGraphService.getReportMentions(reportId, { page });
        if (
          reportSectionRequestIdsRef.current[requestKey] !== requestId ||
          selectedReportIdRef.current !== reportId
        ) {
          return;
        }
        setReportMentionPage(page);
        setSelectedReport((current) =>
          current ? { ...current, mentions: result.entries } : current,
        );
      } else if (section === "assertions") {
        const result = await reportGraphService.getReportAssertions(reportId, { page });
        if (
          reportSectionRequestIdsRef.current[requestKey] !== requestId ||
          selectedReportIdRef.current !== reportId
        ) {
          return;
        }
        setReportAssertionPage(page);
        setSelectedReport((current) =>
          current ? { ...current, assertions: result.entries } : current,
        );
      } else {
        const result = await reportGraphService.getReportEvents(reportId, { page });
        if (
          reportSectionRequestIdsRef.current[requestKey] !== requestId ||
          selectedReportIdRef.current !== reportId
        ) {
          return;
        }
        setReportEventPage(page);
        setSelectedReport((current) =>
          current ? { ...current, events: result.entries } : current,
        );
      }
    } catch (error) {
      showError("reportGraph.errors.load", error);
    }
  };

  const openSourceText = async (reportId: string) => {
    try {
      setSourceTextLoading(true);
      setSourceTextReport(
        await reportGraphService.getReportText(reportId, {
          chunkStart: 0,
          chunkLimit: SOURCE_TEXT_CHUNK_LIMIT,
          maxChars: SOURCE_TEXT_DEFAULT_MAX_CHARS,
        }),
      );
      setSourceTextOpen(true);
    } catch (error) {
      showError("reportGraph.errors.load", error);
    } finally {
      setSourceTextLoading(false);
    }
  };

  const loadMoreSourceText = async () => {
    if (!sourceTextReport) {
      return;
    }
    const chunkStart =
      (sourceTextReport.char_truncated
        ? sourceTextReport.chunk_start
        : sourceTextReport.next_chunk_start) ??
      sourceTextReport.chunk_start ??
      0;
    const charOffset = sourceTextReport.next_char_offset ?? 0;
    const maxChars =
      sourceTextReport.char_truncated && sourceTextReport.next_char_offset == null
        ? SOURCE_TEXT_EXPANDED_MAX_CHARS
        : SOURCE_TEXT_DEFAULT_MAX_CHARS;
    try {
      setSourceTextLoading(true);
      const next = await reportGraphService.getReportText(sourceTextReport.report_id, {
        chunkStart,
        charOffset,
        chunkLimit: SOURCE_TEXT_CHUNK_LIMIT,
        maxChars,
      });
      setSourceTextReport((current) =>
        current
          ? {
              ...next,
              text: mergeSourceText(current.text, next.text),
            }
          : next,
      );
    } catch (error) {
      showError("reportGraph.errors.load", error);
    } finally {
      setSourceTextLoading(false);
    }
  };

  const openEntity = async (entityId: string) => {
    try {
      setSelectedEntity(await reportGraphService.getEntity(entityId));
    } catch (error) {
      showError("reportGraph.errors.load", error);
    }
  };

  const openGraphEntity = async (entityId: string, requestId: number) => {
    try {
      const entity = await reportGraphService.getEntity(entityId);
      if (requestId !== graphDetailRequestIdRef.current) {
        return;
      }
      setSelectedGraphEntity(entity);
      setSelectedGraphAssertion(null);
      setSelectedGraphAssertionIds([]);
      setSelectedGraphEdge(null);
      setSelectedGraphEvent(null);
    } catch (error) {
      if (requestId === graphDetailRequestIdRef.current) {
        showError("reportGraph.errors.load", error);
      }
    }
  };

  const openEvidence = async (evidenceId: string) => {
    try {
      setEvidenceDetail(await reportGraphService.getEvidence(evidenceId));
    } catch (error) {
      showError("reportGraph.errors.load", error);
    }
  };

  const openGraph = (entityId: string) => {
    setGraphRootId(entityId);
    setGraphScope("entity");
    setGraphEmptyReason("");
    setActiveTab("graph");
  };

  const selectTimelineTarget = (
    kind: TimelineItem["kind"],
    id: string,
    revisionId = "",
    revisionNo?: number,
  ) => {
    const item =
      timeline.find(
        (candidate) =>
          candidate.kind === kind &&
          candidate.id === id &&
          (!revisionId || candidate.revision_id === revisionId) &&
          (revisionNo === undefined || candidate.revision_no === revisionNo),
      ) ?? null;
    setSelectedTimelineItem(item);
    setSelectedTimelineKey(item ? timelineItemIdentity(item) : "");
    return item;
  };

  const contextForFocusInSelectedRange = (
    start: Date | null,
    end: Date | null,
    current: SharedTemporalContext,
  ): SharedTemporalContext | null => {
    const point = start ?? end;
    if (!point || current.mode !== "range") {
      return null;
    }
    const rangeStart = current.startAt ? new Date(current.startAt) : null;
    const rangeEnd = current.endAt ? new Date(current.endAt) : null;
    const withinStart = !rangeStart || point.valueOf() >= rangeStart.valueOf();
    const withinEnd = !rangeEnd || point.valueOf() < rangeEnd.valueOf();
    if (!withinStart || !withinEnd) {
      return null;
    }
    return {
      ...current,
      at: null,
      playheadAt: point.toISOString(),
    };
  };

  const inspectAssertionOnGraph = (assertion: AssertionView) => {
    showAssertionDetail(assertion);
    selectTimelineTarget("assertion", assertion.id, assertion.revision_id, assertion.revision_no);
    setTemporalContext((current) => {
      const interval = assertionInterval(assertion);
      return (
        contextForFocusInSelectedRange(interval.start, interval.end, current) ??
        contextForInterval(interval, current)
      );
    });
    setActiveTab("graph");
  };

  const focusTimelineItem = (item: TimelineItem) => {
    const key = timelineItemIdentity(item);
    setSelectedTimelineKey(key);
    setSelectedTimelineItem(item);
    setTemporalContext((current) => {
      const interval = itemInterval(item);
      return (
        contextForFocusInSelectedRange(interval.start, interval.end, current) ??
        contextForTimelineItem(item, current)
      );
    });
    if (isHistoricalTimelineItem(item, temporalContext) && item.revision_id) {
      setHistoricalFact({
        targetType: item.kind,
        targetId: item.id,
        revisionId: item.revision_id,
        title: item.title,
      });
      setSelectedGraphAssertion(null);
      setSelectedGraphEvent(null);
      setActiveTab("graph");
      return;
    }
    if (item.kind === "assertion") {
      void reportGraphService
        .getAssertion(item.id)
        .then((assertion) => {
          showAssertionDetail(assertion);
          setActiveTab("graph");
        })
        .catch((error) => showError("reportGraph.errors.load", error));
      return;
    }
    void reportGraphService
      .getEvent(item.id)
      .then((event) => {
        setSelectedGraphEvent(event);
        setSelectedGraphAssertion(null);
        setActiveTab("graph");
      })
      .catch((error) => showError("reportGraph.errors.load", error));
  };

  const openReportGraph = async (report: ReportSummary) => {
    try {
      const result = await reportGraphService.listEntities({
        reportId: report.id,
        page: 1,
        pageSize: 200,
      });
      const root = [...result.entries].sort(
        (left, right) =>
          right.relation_count - left.relation_count || right.confidence - left.confidence,
      )[0];
      if (!root) {
        setGraph(null);
        setGraphRootId("");
        setGraphEmptyReason(t("reportGraph.graph.noReportEntities"));
        setActiveTab("graph");
        message.warning(t("reportGraph.graph.noReportEntities"));
        return;
      }
      openGraph(root.id);
    } catch (error) {
      showError("reportGraph.errors.load", error);
    }
  };

  const retryReport = async (report: ReportSummary) => {
    const latestRun = report.latest_run;
    if (!latestRun || retryingReportIds.includes(report.id)) {
      return;
    }
    setRetryingReportIds((current) => [...current, report.id]);
    try {
      const result = await reportGraphService.retryRun(latestRun.id);
      const status = t(`reportGraph.status.${result.status}`, {
        defaultValue: result.status,
      });
      message.success(t("reportGraph.reports.retrySubmitted", { status }));
      await loadReports(reports.page);
      await openReport(report.id);
    } catch (error) {
      showError("reportGraph.errors.action", error);
    } finally {
      setRetryingReportIds((current) => current.filter((id) => id !== report.id));
    }
  };

  const refreshGraph = () => {
    if (graphScope === "entity" && !graphRootId) {
      return;
    }
    setGraphLoading(true);
    setGraphEmptyReason("");
    setGraphRefreshToken((current) => current + 1);
    void Promise.allSettled([
      loadTimeline(),
      loadSync(true),
      loadEntities(),
      loadDerivedStates(),
    ]).then((results) => {
      const failed = results.find(
        (result): result is PromiseRejectedResult => result.status === "rejected",
      );
      if (failed) {
        showError("reportGraph.errors.load", failed.reason);
      }
    });
  };

  const {
    asOfSystemTime: temporalAsOfSystemTime,
    at: temporalAt,
    cognition: temporalCognition,
    endAt: temporalEndAt,
    includeHistory: temporalIncludeHistory,
    includeSuperseded: temporalIncludeSuperseded,
    mode: temporalMode,
    startAt: temporalStartAt,
  } = temporalContext;
  const pointModePlayhead = temporalMode === "point" ? temporalContext.playheadAt : null;
  const graphHistoryQuery = useMemo(
    () =>
      graphHistoryQueryFromContext({
        asOfSystemTime: temporalAsOfSystemTime,
        at: temporalAt,
        cognition: temporalCognition,
        endAt: temporalEndAt,
        includeHistory: temporalIncludeHistory,
        includeSuperseded: temporalIncludeSuperseded,
        mode: temporalMode,
        playheadAt: pointModePlayhead,
        startAt: temporalStartAt,
      }),
    [
      pointModePlayhead,
      temporalAsOfSystemTime,
      temporalAt,
      temporalCognition,
      temporalEndAt,
      temporalIncludeHistory,
      temporalIncludeSuperseded,
      temporalMode,
      temporalStartAt,
    ],
  );
  const timelineTemporalBounds = useMemo(
    () =>
      rangeBoundsFromIntervals([
        ...timeline.map(itemInterval),
        ...timelineAssertions.map(assertionInterval),
        ...(graph?.edges ?? []).map(edgeInterval),
      ]),
    [graph?.edges, timeline, timelineAssertions],
  );

  useEffect(() => {
    setGraphPage(1);
  }, [
    graphEvidenceDepth,
    graphPageSize,
    graphIncludeUnreviewed,
    graphMode,
    graphHistoryQuery,
    graphRelationTypes,
    graphRootId,
    graphScope,
  ]);

  useEffect(() => {
    if (activeTab !== "graph" || !spaceId || !graphId) {
      return;
    }
    if (graphScope === "entity" && !graphRootId) {
      setGraph(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setGraphLoading(true);
      const request =
        graphScope === "overview"
          ? reportGraphService.getGraphOverview({
              page: graphPage,
              pageSize: graphPageSize,
              maxNodes: GRAPH_MAX_NODES,
              mode: graphMode,
              evidenceDepth: graphEvidenceDepth,
              includeUnreviewed: graphIncludeUnreviewed,
              relationTypes: graphRelationTypes,
              at: graphHistoryQuery.at,
              startAt: graphHistoryQuery.startAt,
              endAt: graphHistoryQuery.endAt,
              asOfSystemTime: graphHistoryQuery.asOfSystemTime,
              includeHistory: graphHistoryQuery.includeHistory,
              includeSuperseded: graphHistoryQuery.includeSuperseded,
              includeEvents: graphMode === "evidence",
            })
          : reportGraphService.getSubgraph(graphRootId, {
              hops: graphHops,
              maxNodes: GRAPH_MAX_NODES,
              page: graphPage,
              pageSize: graphPageSize,
              mode: graphMode,
              evidenceDepth: graphEvidenceDepth,
              includeUnreviewed: graphIncludeUnreviewed,
              relationTypes: graphRelationTypes,
              at: graphHistoryQuery.at,
              startAt: graphHistoryQuery.startAt,
              endAt: graphHistoryQuery.endAt,
              asOfSystemTime: graphHistoryQuery.asOfSystemTime,
              includeHistory: graphHistoryQuery.includeHistory,
              includeSuperseded: graphHistoryQuery.includeSuperseded,
            });
      void request
        .then((result) => {
          if (!cancelled) {
            if (result.total_pages && graphPage > result.total_pages) {
              setGraphPage(result.total_pages);
              return;
            }
            if (
              !graphHistoryQuery.at &&
              !graphHistoryQuery.startAt &&
              !graphHistoryQuery.endAt &&
              !graphHistoryQuery.asOfSystemTime
            ) {
              graphEdgeUniverseRef.current.clear();
            }
            for (const edge of result.edges ?? []) {
              graphEdgeUniverseRef.current.set(edge.id, edge);
            }
            setGraph(result);
            setGraphEmptyReason("");
          }
        })
        .catch((error) => {
          if (!cancelled) {
            if (graphScope === "entity" && isRequestNotFound(error)) {
              setGraphRootId("");
              setGraphScope("overview");
              setGraph(null);
              setSelectedGraphAssertion(null);
              setSelectedGraphEvent(null);
              return;
            }
            showTemporalQueryError(error);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setGraphLoading(false);
          }
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    graphId,
    graphHops,
    graphEvidenceDepth,
    graphIncludeUnreviewed,
    graphHistoryQuery,
    graphPage,
    graphPageSize,
    graphMode,
    graphRefreshToken,
    graphRelationTypes,
    graphRootId,
    graphScope,
    spaceId,
    activeTab,
    showTemporalQueryError,
  ]);

  const displayedGraph = useMemo(() => {
    if (!graph) {
      return null;
    }
    if (graphMode === "canonical") {
      const versioned = buildCanonicalGraphVersion(graph.nodes, graph.edges, temporalContext);
      const visibleEdges =
        graphScope === "overview"
          ? collapseOverviewGraph(graph.nodes, versioned.edges).edges
          : versioned.edges;
      return { ...graph, nodes: graph.nodes, edges: visibleEdges };
    }
    const projected =
      graphMode === "evidence" && graphEvidenceDepth === "summary"
        ? { ...graph, ...compactEvidenceGraph(graph.nodes, graph.edges) }
        : graph;
    const carriedEdges = carryForwardStatefulEdges(projected.edges);
    const visibleEdges = filterGraphEdges(carriedEdges, temporalContext);
    return {
      ...projected,
      nodes: projected.nodes,
      edges: visibleEdges,
    };
  }, [graph, graphEvidenceDepth, graphMode, graphScope, temporalContext]);
  const alwaysVisibleNodeIds = useMemo(() => {
    const connectedNodeIds = new Set<string>();
    const alwaysVisible = new Set<string>();
    for (const edge of graphEdgeUniverseRef.current.values()) {
      connectedNodeIds.add(edge.source);
      if (edge.target) {
        connectedNodeIds.add(edge.target);
      }
      if (!edge.valid_from && !edge.valid_to) {
        alwaysVisible.add(edge.source);
        if (edge.target) {
          alwaysVisible.add(edge.target);
        }
      }
    }
    for (const node of graph?.nodes ?? []) {
      if (node.is_manual && !connectedNodeIds.has(node.id)) {
        alwaysVisible.add(node.id);
      }
    }
    return alwaysVisible;
  }, [graph]);
  const displayedDerivedStates = useMemo(() => {
    if (!showDerivedStates) {
      return [];
    }
    return graph?.derived_states?.length ? graph.derived_states : derivedStates;
  }, [derivedStates, graph?.derived_states, showDerivedStates]);
  const graphFilteredEmpty =
    Boolean(graph) && (graph?.total_nodes ?? 0) > 0 && (displayedGraph?.nodes.length ?? 0) === 0;
  const selectedGraphEdgeStart =
    selectedGraphEdge?.valid_from ??
    selectedGraphEdge?.occurred_at ??
    selectedGraphAssertion?.valid_from ??
    selectedGraphAssertion?.occurred_at;
  const selectedGraphEdgeEnd = selectedGraphEdge
    ? selectedGraphEdge.valid_to
    : selectedGraphAssertion?.valid_to;
  const selectedGraphEdgeSourceLabel =
    displayedGraph?.nodes.find((node) => node.id === selectedGraphEdge?.source)?.label ??
    selectedGraphAssertion?.subject_name ??
    "";
  const selectedGraphEdgeTargetLabel =
    displayedGraph?.nodes.find((node) => node.id === selectedGraphEdge?.target)?.label ??
    selectedGraphAssertion?.object_name ??
    selectedGraphAssertion?.event_title ??
    "";
  const selectedGraphEdgeId =
    displayedGraph?.edges.find(
      (edge) =>
        edge.id === selectedGraphEdge?.id ||
        edge.assertion_id === selectedGraphAssertion?.id ||
        Boolean(
          selectedGraphAssertion?.id && edge.assertion_ids?.includes(selectedGraphAssertion.id),
        ),
    )?.id ??
    selectedGraphEdge?.id ??
    "";
  const correctionEntityOptions = useMemo(() => {
    const options = new Map(
      [...relationEntityChoices, ...entities.entries].map((item) => [
        item.id,
        {
          value: item.id,
          label: `${item.canonical_name} · ${entityTypeLabel(item.entity_type, displayLocale)}`,
        },
      ]),
    );
    const assertion = correctionAssertion ?? selectedGraphAssertion;
    for (const [entityId, entityName] of [
      [assertion?.subject_entity_id, assertion?.subject_name],
      [assertion?.object_entity_id, assertion?.object_name],
    ] as const) {
      if (!entityId || options.has(entityId)) {
        continue;
      }
      const node = displayedGraph?.nodes.find((item) => item.id === entityId);
      options.set(entityId, {
        value: entityId,
        label: node
          ? `${entityName || node.label} · ${entityTypeLabel(node.entity_type, displayLocale)}`
          : entityName || entityId,
      });
    }
    return [...options.values()];
  }, [
    correctionAssertion,
    displayLocale,
    displayedGraph?.nodes,
    entities.entries,
    relationEntityChoices,
    selectedGraphAssertion,
  ]);

  const selectedReportWarnings = useMemo(
    () =>
      mergeReportWarnings(
        selectedReport?.version?.parse_warnings,
        selectedReport?.latest_run?.warnings ?? selectedReport?.runs[0]?.warnings,
      ),
    [selectedReport],
  );
  const selectedReportRun = useMemo(
    () => selectedReport?.latest_run ?? selectedReport?.runs[0] ?? null,
    [selectedReport],
  );

  const graphMoments = useMemo(
    () =>
      graphChangeMoments(Array.from(graphEdgeUniverseRef.current.values()), {
        initialAt: timelineTemporalBounds.start?.toISOString() ?? null,
        rangeStart: temporalContext.mode === "range" ? (graphHistoryQuery.startAt ?? null) : null,
        rangeEnd: temporalContext.mode === "range" ? (graphHistoryQuery.endAt ?? null) : null,
      }),
    [
      graph,
      graphHistoryQuery.endAt,
      graphHistoryQuery.startAt,
      temporalContext.mode,
      timelineTemporalBounds.start,
    ],
  );
  const graphPlaybackMoments = useMemo(() => {
    return graphMoments
      .map((moment) => moment.at)
      .filter((value): value is string => Boolean(value));
  }, [graphMoments]);

  const removeReviewSelection = (
    targetType: ReviewTargetType,
    targetId: string,
    candidateId = "",
  ) => {
    setSelectedReviewItems((current) =>
      current.filter(
        (item) =>
          item.targetType !== targetType ||
          item.targetId !== targetId ||
          Boolean(candidateId && item.candidateId !== candidateId),
      ),
    );
  };

  const submitReview = async (
    targetType: "entity" | "assertion" | "event",
    targetId: string,
    decision: "approve" | "publish" | "reject" | "withdraw",
  ) => {
    try {
      const result = await reportGraphService.review({
        targetType,
        targetId,
        decision,
      });
      message.success(t("reportGraph.review.reviewed"));
      if (result.sync?.error || (result.sync?.failed ?? 0) > 0) {
        message.warning(t("reportGraph.review.savedSyncPending"));
      }
      removeReviewSelection(targetType, targetId);
      await refreshGraphWorkspace();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const submitEntityAlignment = async (
    item: EntityAlignmentView,
    candidateEntityId: string,
    decision: "approve" | "reject",
  ) => {
    const sourceId = item.source_entity.id;
    if (entityAlignmentSubmittingRef.current.has(sourceId)) {
      return;
    }
    entityAlignmentSubmittingRef.current.add(sourceId);
    setEntityAlignmentSubmittingIds((current) => new Set(current).add(sourceId));
    try {
      await reportGraphService.reviewEntityAlignment({
        sourceEntityId: sourceId,
        candidateEntityId,
        decision,
        reason: t("reportGraph.review.alignmentReason"),
      });
      message.success(t("reportGraph.review.reviewed"));
      removeReviewSelection("entity_alignment", sourceId, candidateEntityId);
      await refreshGraphWorkspace();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    } finally {
      entityAlignmentSubmittingRef.current.delete(sourceId);
      setEntityAlignmentSubmittingIds((current) => {
        const next = new Set(current);
        next.delete(sourceId);
        return next;
      });
    }
  };

  const submitEventAlignment = async (item: EventAlignmentView, decision: "approve" | "reject") => {
    try {
      await reportGraphService.reviewEventAlignment({
        alignmentId: item.id,
        decision,
        reason: t("reportGraph.review.alignmentReason"),
      });
      message.success(t("reportGraph.review.reviewed"));
      removeReviewSelection("event_alignment", item.id);
      await refreshGraphWorkspace();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const reviewTotalByType: Record<ReviewTargetType, number> = {
    entity: reviewEntityTotal,
    assertion: reviewAssertionTotal,
    event: reviewEventTotal,
    entity_alignment: reviewEntityAlignments.total,
    event_alignment: reviewEventAlignments.total,
  };
  const totalApprovalItems = reviewEntityTotal + reviewAssertionTotal + reviewEventTotal;
  const totalAlignmentItems = reviewEntityAlignments.total + reviewEventAlignments.total;
  const selectedApprovalItems = selectedReviewItems.filter(
    (item) =>
      item.targetType === "entity" ||
      item.targetType === "assertion" ||
      item.targetType === "event",
  );
  const selectedAlignmentItems = selectedReviewItems.filter(
    (item) => item.targetType === "entity_alignment" || item.targetType === "event_alignment",
  );
  const selectedReviewKeys = new Set(
    selectedReviewItems.map((item) => reviewSelectionKey(item.targetType, item.targetId)),
  );
  const allApprovalSelected =
    totalApprovalItems > 0 && selectedApprovalItems.length === totalApprovalItems;
  const allAlignmentSelected =
    totalAlignmentItems > 0 && selectedAlignmentItems.length === totalAlignmentItems;
  const allSelectedForType = (targetType: ReviewTargetType) => {
    const total = reviewTotalByType[targetType];
    return (
      total > 0 &&
      selectedReviewItems.filter((item) => item.targetType === targetType).length === total
    );
  };
  const partiallySelectedForType = (targetType: ReviewTargetType) => {
    const total = reviewTotalByType[targetType];
    const selected = selectedReviewItems.filter((item) => item.targetType === targetType).length;
    return selected > 0 && selected < total;
  };

  const toggleReviewSelection = (item: ReviewSelectionItem, checked: boolean) => {
    const key = reviewSelectionKey(item.targetType, item.targetId);
    setSelectedReviewItems((current) => {
      if (!checked) {
        return current.filter(
          (entry) => reviewSelectionKey(entry.targetType, entry.targetId) !== key,
        );
      }
      if (current.some((entry) => reviewSelectionKey(entry.targetType, entry.targetId) === key)) {
        return current;
      }
      return [...current, item];
    });
  };

  const applyReviewSelection = (items: ReviewSelectionItem[], checked: boolean) => {
    const keys = new Set(items.map((item) => reviewSelectionKey(item.targetType, item.targetId)));
    setSelectedReviewItems((current) => {
      if (!checked) {
        return current.filter(
          (item) => !keys.has(reviewSelectionKey(item.targetType, item.targetId)),
        );
      }
      const byKey = new Map(
        current.map((item) => [reviewSelectionKey(item.targetType, item.targetId), item]),
      );
      for (const item of items) {
        byKey.set(reviewSelectionKey(item.targetType, item.targetId), item);
      }
      return [...byKey.values()];
    });
  };

  const selectAllReviewItems = async (targetTypes: ReviewTargetType[], checked: boolean) => {
    if (!checked) {
      applyReviewSelection(
        selectedReviewItems.filter((item) => targetTypes.includes(item.targetType)),
        false,
      );
      return;
    }
    const expectedTotal = targetTypes.reduce(
      (total, targetType) => total + reviewTotalByType[targetType],
      0,
    );
    if (expectedTotal > MAX_REVIEW_SELECTION_ITEMS) {
      message.warning(
        t("reportGraph.review.selectAllTruncated", {
          limit: MAX_REVIEW_SELECTION_ITEMS,
        }),
      );
    }
    setReviewSelectionLoading(true);
    try {
      const [entityItems, assertionItems, eventItems, entityAlignmentItems, eventAlignmentItems] =
        await Promise.all([
          targetTypes.includes("entity")
            ? collectAllPages((page, pageSize) =>
                reportGraphService.listEntities({
                  status: "review",
                  excludeAligned: true,
                  page,
                  pageSize,
                }),
              )
            : Promise.resolve([]),
          targetTypes.includes("assertion")
            ? collectAllPages((page, pageSize) =>
                reportGraphService.listAssertions({
                  status: "review",
                  page,
                  pageSize,
                }),
              )
            : Promise.resolve([]),
          targetTypes.includes("event")
            ? collectAllPages((page, pageSize) =>
                reportGraphService.listEvents({
                  status: "pending",
                  page,
                  pageSize,
                }),
              )
            : Promise.resolve([]),
          targetTypes.includes("entity_alignment")
            ? collectAllPages((page, pageSize) =>
                reportGraphService.listEntityAlignments({ page, pageSize }),
              )
            : Promise.resolve([]),
          targetTypes.includes("event_alignment")
            ? collectAllPages((page, pageSize) =>
                reportGraphService.listEventAlignments({ page, pageSize }),
              )
            : Promise.resolve([]),
        ]);
      const selectedAlignmentItems = targetTypes.includes("entity_alignment")
        ? entityAlignmentItems
            .map(entityAlignmentBatchSelection)
            .filter((item): item is ReviewSelectionItem => item !== null)
        : [];
      applyReviewSelection(
        [
          ...selectedAlignmentItems,
          ...eventAlignmentItems.map((item) => ({
            targetType: "event_alignment" as const,
            targetId: item.id,
          })),
          ...entityItems.map((item) => ({
            targetType: "entity" as const,
            targetId: item.id,
          })),
          ...assertionItems.map((item) => ({
            targetType: "assertion" as const,
            targetId: item.id,
          })),
          ...eventItems.map((item) => ({
            targetType: "event" as const,
            targetId: item.id,
          })),
        ],
        true,
      );
    } catch (error) {
      showError("reportGraph.errors.load", error);
    } finally {
      setReviewSelectionLoading(false);
    }
  };

  const reviewTargetLabel = (item: ReviewSelectionItem) => {
    if (item.targetType === "entity") {
      return (
        reviewEntities.find((entry) => entry.id === item.targetId)?.canonical_name || item.targetId
      );
    }
    if (item.targetType === "assertion") {
      const assertion = reviewAssertions.find((entry) => entry.id === item.targetId);
      return assertion
        ? `${assertion.subject_name} ${assertion.predicate} ${assertion.object_name}`
        : item.targetId;
    }
    if (item.targetType === "event") {
      return reviewEvents.find((entry) => entry.id === item.targetId)?.title || item.targetId;
    }
    if (item.targetType === "entity_alignment") {
      const alignment = reviewEntityAlignments.entries.find(
        (entry) => entry.source_entity.id === item.targetId,
      );
      const candidate = alignment?.candidates.find(
        (entry) => !item.candidateId || entry.candidate_entity_id === item.candidateId,
      );
      return alignment
        ? `${alignment.source_entity.name} → ${
            candidate?.candidate_name || item.candidateId || item.targetId
          }`
        : item.targetId;
    }
    const alignment = reviewEventAlignments.entries.find((entry) => entry.id === item.targetId);
    return alignment
      ? `${alignment.source_event?.title || alignment.id} → ${alignment.target_event?.title || "—"}`
      : item.targetId;
  };

  const targetTypeLabel = (targetType: ReviewTargetType) =>
    t(`reportGraph.review.targetTypes.${targetType}`);

  const submitBatchReview = async (
    decision: "approve" | "reject",
    items: ReviewSelectionItem[],
  ) => {
    if (items.length === 0) {
      return;
    }
    const attemptedItems = [...items];
    const attemptedKeys = new Set(
      attemptedItems.map((item) => reviewSelectionKey(item.targetType, item.targetId)),
    );
    setBatchReviewSubmitting(true);
    setBatchReviewFailureState(null);
    try {
      const result = await reportGraphService.batchReview({
        items: attemptedItems,
        decision,
        reason: t("reportGraph.review.batchReason"),
      });
      if (result.sync?.error || result.sync.failed > 0) {
        message.warning(t("reportGraph.review.savedSyncPending"));
      }
      const failures = pairBatchReviewFailures(attemptedItems, result.errors);
      const retryableFailures = failures.filter(
        (failure) => !failure.error.includes("审核目标不存在"),
      );
      if (retryableFailures.length > 0) {
        setBatchReviewFailureState({ decision, failures: retryableFailures });
        setSelectedReviewItems((current) => [
          ...current.filter(
            (item) => !attemptedKeys.has(reviewSelectionKey(item.targetType, item.targetId)),
          ),
          ...retryableFailures.map((failure) => failure.item),
        ]);
        message.warning(
          t("reportGraph.review.batchReviewedPartial", {
            succeeded: result.processed,
            failed: retryableFailures.length,
          }),
        );
      } else {
        setBatchReviewFailureState(null);
        setSelectedReviewItems((current) =>
          current.filter(
            (item) => !attemptedKeys.has(reviewSelectionKey(item.targetType, item.targetId)),
          ),
        );
        message.success(
          t("reportGraph.review.batchReviewed", {
            count: result.processed,
          }),
        );
      }
      await refreshGraphWorkspace();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    } finally {
      setBatchReviewSubmitting(false);
    }
  };

  const requestBatchReview = (
    decision: "approve" | "reject",
    items: ReviewSelectionItem[],
    alignmentOnly = false,
  ) => {
    if (items.length === 0) {
      return;
    }
    const entityCount = items.filter((item) => item.targetType === "entity").length;
    const assertionCount = items.filter((item) => item.targetType === "assertion").length;
    const eventCount = items.filter((item) => item.targetType === "event").length;
    const entityAlignmentCount = items.filter(
      (item) => item.targetType === "entity_alignment",
    ).length;
    const eventAlignmentCount = items.filter(
      (item) => item.targetType === "event_alignment",
    ).length;
    const breakdown = t("reportGraph.review.batchBreakdown", {
      entities: entityCount,
      assertions: assertionCount,
      events: eventCount,
      entityAlignments: entityAlignmentCount,
      eventAlignments: eventAlignmentCount,
    });
    const approving = decision === "approve";
    const titleKey = alignmentOnly
      ? approving
        ? "reportGraph.review.alignmentBatchApproveTitle"
        : "reportGraph.review.alignmentBatchRejectTitle"
      : approving
        ? "reportGraph.review.batchApproveTitle"
        : "reportGraph.review.batchRejectTitle";
    const confirmKey = alignmentOnly
      ? approving
        ? "reportGraph.review.alignmentBatchApproveConfirm"
        : "reportGraph.review.alignmentBatchRejectConfirm"
      : approving
        ? "reportGraph.review.batchApproveConfirm"
        : "reportGraph.review.batchRejectConfirm";
    const actionKey = alignmentOnly
      ? approving
        ? "reportGraph.review.alignmentBatchApprove"
        : "reportGraph.review.alignmentBatchReject"
      : approving
        ? "reportGraph.review.batchApprove"
        : "reportGraph.review.batchReject";
    modal.confirm({
      title: t(titleKey),
      content: `${t(confirmKey, { count: items.length })} ${breakdown}`,
      okText: t(actionKey),
      okButtonProps: { danger: !approving },
      cancelText: t("reportGraph.actions.cancel"),
      onOk: () => submitBatchReview(decision, items),
    });
  };

  const selectedEntityAttributeRows = selectedEntity
    ? buildEntityAttributeRows(
        selectedEntity.attributes,
        selectedEntity.attribute_evidence,
        displayLocale,
      )
    : [];
  const selectedGraphEntityAttributeRows = selectedGraphEntity
    ? buildEntityAttributeRows(
        selectedGraphEntity.attributes,
        selectedGraphEntity.attribute_evidence,
        displayLocale,
      )
    : [];
  const selectedEntityMentionGroups = selectedEntity
    ? groupEntityMentions(selectedEntity.mentions)
    : [];
  const selectedEntityAlignmentCandidates = selectedEntity
    ? [...(selectedEntity.resolution_candidates ?? [])].sort(
        (left, right) => right.total_score - left.total_score || left.rank - right.rank,
      )
    : [];
  const selectedEntityAlignmentReviewItem: EntityAlignmentView | null = selectedEntity
    ? {
        source_entity: {
          id: selectedEntity.id,
          name: selectedEntity.canonical_name,
          entity_type: selectedEntity.entity_type,
          status: selectedEntity.status,
          confidence: selectedEntity.confidence,
        },
        decision: null,
        candidates: selectedEntity.resolution_candidates ?? [],
      }
    : null;
  const showEntityAlignmentReview = Boolean(
    selectedEntity &&
    selectedEntity.review_status === "pending" &&
    ["review", "candidate"].includes(selectedEntity.status),
  );

  const openAssertionCreator = async () => {
    try {
      const result = await reportGraphService.listEntities({
        page: 1,
        pageSize: 200,
      });
      const choices = result.entries;
      setRelationEntityChoices(choices);
      const subjectId = selectedEntity?.id || choices[0]?.id || entities.entries[0]?.id || "";
      const objectId = choices.find((item) => item.id !== subjectId)?.id || null;
      setCorrectionMode("create");
      setCorrectionAssertion(null);
      correctionForm.setFieldsValue({
        confidence: 1,
        modality: "actual",
        objectEntityId: objectId,
        occurredAt: null,
        predicate: "",
        reason: "",
        sourceStance: "unconfirmed",
        subjectEntityId: subjectId || undefined,
        swapDirection: false,
        validFrom: null,
        validTo: null,
      });
      setCorrectionOpen(true);
    } catch (error) {
      showError("reportGraph.errors.load", error);
    }
  };

  const openCorrection = (assertion: AssertionView) => {
    setCorrectionMode("edit");
    setCorrectionAssertion(assertion);
    correctionForm.setFieldsValue({
      confidence: assertion.confidence,
      modality: assertion.modality,
      objectEntityId: assertion.object_entity_id || null,
      occurredAt: assertion.occurred_at ? dayjs(assertion.occurred_at) : null,
      predicate: assertion.predicate,
      reason: "",
      sourceStance: assertion.source_stance,
      subjectEntityId: assertion.subject_entity_id,
      swapDirection: false,
      validFrom: assertion.valid_from ? dayjs(assertion.valid_from) : null,
      validTo: assertion.valid_to ? dayjs(assertion.valid_to) : null,
    });
    setCorrectionOpen(true);
  };

  const submitCorrection = async () => {
    const values = await correctionForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    try {
      let subjectEntityId = values.subjectEntityId || "";
      let objectEntityId = values.objectEntityId || null;
      if (values.swapDirection) {
        if (!subjectEntityId || !objectEntityId) {
          throw new Error("双向关系交换需要同时选择起点和终点");
        }
        [subjectEntityId, objectEntityId] = [objectEntityId, subjectEntityId];
      }
      const payload = {
        confidence: values.confidence,
        modality: values.modality,
        objectEntityId,
        occurredAt: isoOrUndefined(values.occurredAt) ?? null,
        predicate: values.predicate || "",
        reason: values.reason || "",
        sourceStance: values.sourceStance,
        subjectEntityId,
        validFrom: isoOrUndefined(values.validFrom) ?? null,
        validTo: isoOrUndefined(values.validTo) ?? null,
      };
      const saved =
        correctionMode === "create"
          ? await reportGraphService.createAssertion(payload)
          : await reportGraphService.updateAssertion(correctionAssertion?.id || "", payload);
      setAssertions((current) => {
        const exists = current.entries.some((item) => item.id === saved.id);
        if (exists) {
          return {
            ...current,
            entries: current.entries.map((item) => (item.id === saved.id ? saved : item)),
          };
        }
        return current.page === 1
          ? {
              ...current,
              entries: [saved, ...current.entries],
              total: current.total + 1,
            }
          : current;
      });
      message.success(t("reportGraph.assertions.correctionSaved"));
      setCorrectionOpen(false);
      setCorrectionAssertion(null);
      setSelectedGraphAssertion(saved);
      setSelectedGraphAssertionIds([saved.id]);
      setSelectedGraphEdge(null);
      await refreshGraphWorkspace();
      void reportGraphService
        .capabilities()
        .then(setCapabilities)
        .catch(() => undefined);
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const statusTag = (status: string) => {
    const descriptor = statusDescriptor(status);
    return <Tag color={descriptor.color}>{t(descriptor.labelKey, { defaultValue: status })}</Tag>;
  };

  const temporalStateTag = (state: TemporalValidityState) => {
    const color =
      state === "withdrawn"
        ? "red"
        : state === "superseded"
          ? "purple"
          : state === "unknown" || state === "upcoming"
            ? "gold"
            : state === "expired"
              ? "default"
              : "green";
    return <Tag color={color}>{t(`reportGraph.temporal.states.${state}`)}</Tag>;
  };

  const graphSyncStatusTag = (status: string) => {
    const descriptor = graphSyncStatusDescriptor(status);
    return <Tag color={descriptor.color}>{t(descriptor.labelKey, { defaultValue: status })}</Tag>;
  };

  const reportProcessTag = (record: ReportSummary) => {
    const warnings = record.latest_run?.warnings ?? [];
    const modelFallback = warnings.some(
      (warning) =>
        warning.code === "model_rule_fallback" || warning.code === "model_extraction_fallback",
    );
    const warningText = warnings.map((warning) => warning.message).join("\n");
    return (
      <Space direction="vertical" size={2}>
        <Space size={4} wrap>
          {statusTag(record.parse_status)}
          {modelFallback ? (
            <Tag color="orange" title={warningText}>
              {t("reportGraph.reports.modelFallback")}
            </Tag>
          ) : null}
          {record.pending_review_count > 0 ? (
            <Tag color="gold" title={warningText}>
              {t("reportGraph.reports.pendingReviewCount", {
                count: record.pending_review_count,
              })}
            </Tag>
          ) : null}
        </Space>
        {warnings.length ? (
          <Button onClick={() => void openReport(record.id)} size="small" type="link">
            {t(warningTitleKey(warnings[0].code, record.pending_review_count))} ·{" "}
            {t("reportGraph.warnings.openDetails", { count: warnings.length })}
          </Button>
        ) : null}
      </Space>
    );
  };

  const requestDeleteReport = (record: ReportSummary) => {
    modal.confirm({
      title: t("reportGraph.reports.deleteTitle"),
      content: t("reportGraph.reports.deleteConfirm", { title: record.title }),
      okText: t("reportGraph.actions.delete"),
      okButtonProps: { danger: true },
      cancelText: t("reportGraph.actions.cancel"),
      onOk: async () => {
        try {
          const result = await reportGraphService.deleteReport(record.id);
          if (selectedReport?.id === record.id) {
            setSelectedReport(null);
          }
          await refreshGraphWorkspace();
          message.success(t("reportGraph.reports.deleted"));
          if (result.storage_errors.length || result.sync?.failed) {
            message.warning(t("reportGraph.reports.deletePartial"));
          }
        } catch (error) {
          showError("reportGraph.errors.action", error);
        }
      },
    });
  };

  const reportColumns: TableColumnsType<ReportSummary> = [
    {
      title: t("reportGraph.reports.columns.title"),
      dataIndex: "title",
      key: "title",
      render: (value: string, record) => (
        <Button type="link" onClick={() => void openReport(record.id)}>
          {value}
        </Button>
      ),
    },
    {
      title: t("reportGraph.reports.columns.type"),
      dataIndex: "report_type",
      width: 120,
      render: (value: string) =>
        t(`reportGraph.reportTypes.${value}`, { defaultValue: value || "-" }),
    },
    {
      title: t("reportGraph.reports.columns.issued"),
      dataIndex: "issued_at",
      width: 180,
      render: (value: string | null) => businessTime(value),
    },
    {
      title: t("reportGraph.reports.columns.parse"),
      dataIndex: "parse_status",
      width: 150,
      render: (value: string, record) =>
        record.latest_run ? reportProcessTag(record) : statusTag(value),
    },
    {
      title: t("reportGraph.reports.columns.entities"),
      dataIndex: "entity_count",
      width: 90,
    },
    {
      title: t("reportGraph.reports.columns.relations"),
      dataIndex: "relation_count",
      width: 90,
    },
    {
      title: t("reportGraph.reports.columns.events"),
      dataIndex: "event_count",
      width: 90,
    },
    {
      title: t("reportGraph.reports.columns.sync"),
      dataIndex: "graph_sync_status",
      width: 130,
      render: (value: string) => graphSyncStatusTag(value),
    },
    {
      title: "",
      key: "actions",
      width: 360,
      render: (_, record) => {
        const modelFallback = record.latest_run?.warnings.some(
          (warning) =>
            warning.code === "model_rule_fallback" || warning.code === "model_extraction_fallback",
        );
        return (
          <Space wrap>
            <Button onClick={() => void openReportGraph(record)}>
              {t("reportGraph.actions.graph")}
            </Button>
            <Button onClick={() => void openSourceText(record.id)}>
              {t("reportGraph.actions.openText")}
            </Button>
            {record.latest_run?.warnings.length ? (
              <Button onClick={() => void openReport(record.id)}>
                {t("reportGraph.warnings.openDetails", {
                  count: record.latest_run.warnings.length,
                })}
              </Button>
            ) : null}
            {record.latest_run?.status === "failed" ||
            record.latest_run?.status === "cancelled" ||
            modelFallback ? (
              <Button
                loading={retryingReportIds.includes(record.id)}
                onClick={() => void retryReport(record)}
              >
                {modelFallback
                  ? t("reportGraph.actions.retryWithModel")
                  : t("reportGraph.actions.retry")}
              </Button>
            ) : null}
            <Button danger onClick={() => requestDeleteReport(record)}>
              {t("reportGraph.actions.delete")}
            </Button>
          </Space>
        );
      },
    },
  ];

  const entityColumns: TableColumnsType<EntityView> = [
    {
      title: t("reportGraph.entities.columns.name"),
      dataIndex: "canonical_name",
      render: (value: string, record) => (
        <Button type="link" onClick={() => void openEntity(record.id)}>
          {value}
        </Button>
      ),
    },
    {
      title: t("reportGraph.entities.type"),
      dataIndex: "entity_type",
      width: 130,
      render: (value: string) => <Tag>{entityTypeLabel(value, displayLocale)}</Tag>,
    },
    {
      title: t("reportGraph.entities.columns.aliases"),
      dataIndex: "aliases",
      render: (value: string[]) => value.slice(0, 3).join("、") || "—",
    },
    {
      title: t("reportGraph.entities.columns.reports"),
      dataIndex: "source_report_count",
      width: 100,
    },
    {
      title: t("reportGraph.entities.columns.relations"),
      dataIndex: "relation_count",
      width: 90,
    },
    {
      title: t("reportGraph.entities.columns.confidence"),
      dataIndex: "confidence",
      width: 110,
      render: (value: number) => value.toFixed(2),
    },
    {
      title: t("reportGraph.entities.status"),
      dataIndex: "status",
      width: 120,
      render: (value: string) => statusTag(value),
    },
    {
      title: t("reportGraph.entities.columns.sync"),
      dataIndex: "graph_sync_status",
      width: 120,
      render: (value: string) => graphSyncStatusTag(value),
    },
    {
      title: "",
      key: "actions",
      fixed: "right",
      width: 260,
      render: (_, record) => (
        <Space size={2}>
          <Button onClick={() => void openGraph(record.id)} type="link">
            {t("reportGraph.actions.graph")}
          </Button>
          <Button onClick={() => void openEntityForEdit(record.id)} type="link">
            {t("reportGraph.entities.editTitle")}
          </Button>
          <Button danger onClick={() => void openEntityForDelete(record.id)} type="link">
            {t("reportGraph.actions.delete")}
          </Button>
        </Space>
      ),
    },
  ];

  const assertionColumns: TableColumnsType<AssertionView> = [
    {
      title: t("reportGraph.assertions.columns.relation"),
      key: "relation",
      render: (_, record) => (
        <Space wrap>
          <Typography.Text strong>{record.subject_name}</Typography.Text>
          <Tag color="blue">{record.predicate}</Tag>
          <Typography.Text strong>{record.object_name || record.event_title}</Typography.Text>
        </Space>
      ),
    },
    {
      title: t("reportGraph.assertions.columns.time"),
      key: "time",
      width: 220,
      render: (_, record) => (
        <Space direction="vertical" size={0}>
          <span>
            {businessTime(record.valid_from ?? record.occurred_at)} –{" "}
            {record.valid_to
              ? formatDateTimeYmdHms(record.valid_to)
              : t("reportGraph.temporal.unknownOpenEnd")}
          </span>
          <Typography.Text type="secondary">
            {t("reportGraph.assertions.timeFields.occurred")}: {businessTime(record.occurred_at)}
          </Typography.Text>
          <Typography.Text type="secondary">
            {t("reportGraph.assertions.timeFields.observed")}: {businessTime(record.observed_at)}
          </Typography.Text>
          <Typography.Text type="secondary">
            {t("reportGraph.assertions.timeFields.reported")}: {businessTime(record.reported_at)}
          </Typography.Text>
          <Typography.Text type="secondary">
            {t("reportGraph.assertions.timeFields.processed")}: {businessTime(record.processed_at)}
          </Typography.Text>
          <Typography.Text type="secondary">
            {record.time_raw_text || record.time_granularity}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t("reportGraph.assertions.columns.stance"),
      key: "stance",
      width: 180,
      render: (_, record) => (
        <Space direction="vertical" size={0}>
          <Tag>{modalityLabel(record.modality, displayLocale)}</Tag>
          <Typography.Text type="secondary">
            {sourceStanceLabel(record.source_stance, displayLocale)}
          </Typography.Text>
          <Typography.Text type="secondary">
            {t("reportGraph.assertions.supportConflict", {
              support: record.support_count,
              contradict: record.contradict_count,
            })}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t("reportGraph.assertions.columns.confidence"),
      key: "confidence",
      width: 150,
      render: (_, record) => (
        <Space direction="vertical" size={0}>
          <span>{record.confidence.toFixed(2)}</span>
          <Typography.Text type="secondary">{record.credibility.toFixed(2)}</Typography.Text>
        </Space>
      ),
    },
    {
      title: t("reportGraph.assertions.columns.evidence"),
      key: "evidence",
      width: 170,
      render: (_, record) => (
        <Button
          disabled={record.evidence.length === 0}
          onClick={() => {
            const evidenceId = record.evidence[0]?.id;
            if (evidenceId) {
              void openEvidence(evidenceId);
            }
          }}
        >
          {t("reportGraph.actions.evidence")}
        </Button>
      ),
    },
    {
      title: t("reportGraph.assertions.columns.sync"),
      dataIndex: "graph_sync_status",
      width: 130,
      render: (value: string) => graphSyncStatusTag(value),
    },
    {
      title: "",
      key: "actions",
      width: 190,
      render: (_, record) => (
        <Space size={2}>
          <Button onClick={() => openCorrection(record)} type="link">
            {t("reportGraph.assertions.editTitle")}
          </Button>
          <Button
            danger
            onClick={() => {
              setAssertionDeleteTarget(record);
              setAssertionDeleteIds([record.id]);
              setAssertionDeleteReason("");
              setAssertionDeleteAcknowledged(false);
            }}
            type="link"
          >
            {t("reportGraph.actions.delete")}
          </Button>
        </Space>
      ),
    },
  ];

  const timelineColumns: TableColumnsType<TimelineItem> = [
    {
      title: t("reportGraph.timeline.columns.time"),
      key: "time",
      width: 220,
      render: (_, record) => {
        const interval = itemInterval(record);
        return (
          <Space direction="vertical" size={0}>
            <span>{interval.start ? formatDateTimeYmdHms(interval.start) : "—"}</span>
            {interval.end &&
            interval.start &&
            interval.end.valueOf() !== interval.start.valueOf() ? (
              <Typography.Text type="secondary">
                {t("reportGraph.timeline.until")}: {formatDateTimeYmdHms(interval.end)}
              </Typography.Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: t("reportGraph.timeline.columns.item"),
      key: "item",
      render: (_, record) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{record.title}</Typography.Text>
          <Space size={4} wrap>
            <Tag color={record.kind === "event" ? "green" : "blue"}>
              {record.kind === "event"
                ? t("reportGraph.timeline.event")
                : t("reportGraph.timeline.stateInterval")}
            </Tag>
            {temporalStateTag(temporalStateForItem(record, temporalContext))}
          </Space>
        </Space>
      ),
    },
    {
      title: t("reportGraph.timeline.columns.granularity"),
      dataIndex: "granularity",
      width: 140,
    },
    {
      title: t("reportGraph.timeline.columns.modality"),
      dataIndex: "modality",
      width: 120,
      render: (value: string | undefined, record) =>
        value ? modalityLabel(value, displayLocale) : record.status || "—",
    },
    {
      title: t("reportGraph.timeline.columns.source"),
      dataIndex: "source_stance",
      width: 170,
      render: (value: string | undefined) =>
        value ? sourceStanceLabel(value, displayLocale) : "—",
    },
  ];

  const termColumns: TableColumnsType<LexiconTermView> = [
    {
      title: t("reportGraph.lexicon.columns.surface"),
      dataIndex: "surface_form",
    },
    {
      title: t("reportGraph.lexicon.columns.meaning"),
      dataIndex: "canonical_meaning",
    },
    {
      title: t("reportGraph.lexicon.columns.type"),
      dataIndex: "entity_type",
      width: 130,
      render: (value: string) => entityTypeLabel(value, displayLocale),
    },
    {
      title: t("reportGraph.lexicon.columns.aliases"),
      dataIndex: "aliases",
      render: (value: string[]) => value.join("、") || "—",
    },
    {
      title: t("reportGraph.lexicon.columns.scope"),
      dataIndex: "scope",
      width: 120,
      render: (value: string) =>
        value === "default" ? t("reportGraph.lexicon.defaultScope") : value || "-",
    },
    {
      title: t("reportGraph.lexicon.columns.validity"),
      key: "validity",
      width: 210,
      render: (_, record) =>
        `${record.valid_from ? formatDateTimeYmdHms(record.valid_from) : "…"} – ${
          record.valid_to ? formatDateTimeYmdHms(record.valid_to) : "…"
        }`,
    },
    {
      title: t("reportGraph.lexicon.columns.version"),
      dataIndex: "version",
      width: 90,
    },
  ];

  const hardCaseColumns: TableColumnsType<HardCaseView> = [
    {
      title: t("reportGraph.hardCase.targetType"),
      dataIndex: "target_type",
      width: 120,
      render: (value: string) =>
        t(`reportGraph.hardCase.targetTypes.${value}`, {
          defaultValue: value || "-",
        }),
    },
    {
      title: t("reportGraph.hardCase.targetId"),
      dataIndex: "target_id",
      width: 180,
    },
    {
      title: t("reportGraph.hardCase.reason"),
      dataIndex: "reason",
      ellipsis: true,
    },
    {
      title: t("reportGraph.hardCase.tags"),
      dataIndex: "tags",
      render: (value: string[]) => value.map((item) => <Tag key={item}>{item}</Tag>),
    },
    {
      title: t("reportGraph.entities.status"),
      dataIndex: "status",
      width: 110,
      render: (value: string) => statusTag(value),
    },
    {
      title: "",
      key: "actions",
      width: 130,
      render: (_, record) => (
        <Button
          disabled={record.status === "resolved"}
          onClick={() => {
            void reportGraphService
              .resolveHardCase(record.id)
              .then(() => {
                message.success(t("reportGraph.hardCase.resolved"));
                return loadHardCases();
              })
              .catch((error) => showError("reportGraph.errors.action", error));
          }}
        >
          {t("reportGraph.actions.resolve")}
        </Button>
      ),
    },
  ];

  const deadLetterColumns: TableColumnsType<DeadLetterView> = [
    {
      title: t("reportGraph.sync.aggregate"),
      key: "aggregate",
      render: (_, record) => `${record.aggregate_type} / ${record.aggregate_id}`,
    },
    {
      title: t("reportGraph.sync.projectionVersion"),
      dataIndex: "projection_version",
      width: 180,
    },
    {
      title: t("reportGraph.sync.version"),
      dataIndex: "version",
      width: 100,
    },
    {
      title: t("reportGraph.sync.retryCount"),
      dataIndex: "retry_count",
      width: 120,
    },
    {
      title: t("reportGraph.sync.error"),
      dataIndex: "error",
      ellipsis: true,
    },
    {
      title: t("reportGraph.sync.actions"),
      key: "actions",
      width: 100,
      render: (_, record) => (
        <Button
          onClick={() => {
            void reportGraphService
              .replayDeadLetter(record.id)
              .then(() => {
                message.success(t("reportGraph.sync.replayed"));
                return loadSync();
              })
              .catch((error) => showError("reportGraph.errors.action", error));
          }}
        >
          {t("reportGraph.actions.replay")}
        </Button>
      ),
    },
  ];

  const retryModelFallbacks = async () => {
    const candidates = reports.entries.filter((record) =>
      record.latest_run?.warnings.some(
        (warning) =>
          warning.code === "model_rule_fallback" || warning.code === "model_extraction_fallback",
      ),
    );
    if (!candidates.length) {
      return;
    }
    setRetryingFallbacks(true);
    let succeeded = 0;
    let failed = 0;
    for (const report of candidates) {
      if (!report.latest_run) {
        continue;
      }
      try {
        await reportGraphService.retryRun(report.latest_run.id);
        succeeded += 1;
      } catch {
        failed += 1;
      }
    }
    setRetryingFallbacks(false);
    if (succeeded) {
      message.success(
        t("reportGraph.reports.fallbackRetried", {
          count: succeeded,
        }),
      );
    }
    if (failed) {
      message.warning(
        t("reportGraph.reports.fallbackRetryFailed", {
          count: failed,
        }),
      );
    }
    await refreshGraphWorkspace();
  };

  const submitGraphCollection = async () => {
    const values = await graphCollectionForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    try {
      const created = await reportGraphService.createGraphCollection({
        name: values.name ?? "",
        description: values.description,
      });
      message.success(t("reportGraph.graphCollection.created"));
      setGraphCollectionOpen(false);
      graphCollectionForm.resetFields();
      const items = await reportGraphService.listGraphCollections();
      setGraphCollections(items);
      changeGraph(created.id);
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const submitTerm = async () => {
    const values = await termForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    try {
      await reportGraphService.createTerm({
        surfaceForm: values.surfaceForm ?? "",
        canonicalMeaning: values.canonicalMeaning ?? "",
        entityType: values.entityType ?? "Other",
        aliases: splitCsv(values.aliases),
        abbreviations: splitCsv(values.abbreviations),
        scope: values.scope || "default",
        confidence: values.confidence ?? 1,
        reviewStatus: values.reviewStatus || "approved",
      });
      message.success(t("reportGraph.lexicon.created"));
      setTermOpen(false);
      termForm.resetFields();
      await loadTerms();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const submitHardCase = async () => {
    const values = await hardCaseForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    try {
      await reportGraphService.createHardCase({
        reportId: values.reportId,
        targetType: values.targetType ?? "entity",
        targetId: values.targetId ?? "",
        reason: values.reason ?? "",
        notes: values.notes,
        tags: splitCsv(values.tags),
      });
      message.success(t("reportGraph.hardCase.created"));
      setHardCaseOpen(false);
      hardCaseForm.resetFields();
      await loadHardCases();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const submitMerge = async () => {
    const values = await mergeForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    if (!selectedEntity) {
      return;
    }
    try {
      await reportGraphService.mergeEntity({
        sourceEntityId: selectedEntity.id,
        targetEntityId: values.targetEntityId ?? "",
        reason: values.reason,
      });
      message.success(t("reportGraph.entities.merged"));
      setMergeOpen(false);
      setSelectedEntity(null);
      await refreshGraphWorkspace();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const submitSplit = async () => {
    const values = await splitForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    if (!selectedEntity) {
      return;
    }
    try {
      await reportGraphService.splitEntity({
        sourceEntityId: selectedEntity.id,
        mentionIds: splitCsv(values.mentionIds),
        canonicalName: values.canonicalName ?? "",
        entityType: values.entityType ?? "Other",
        reason: values.reason,
      });
      message.success(t("reportGraph.entities.splitDone"));
      setSplitOpen(false);
      setSelectedEntity(null);
      await refreshGraphWorkspace();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const prepareEntityCorrection = (entity: EntityView) => {
    const editorData = splitEntityAttributesForEditor(entity.attributes, displayLocale);
    entityCorrectionPreservedAttributesRef.current = editorData.preserved;
    setEntityEditTargetId(entity.id);
    entityCorrectionForm.setFieldsValue({
      attributes: editorData.attributes,
      canonicalName: entity.canonical_name,
      entityType: entityTypeLabel(entity.entity_type, displayLocale),
      reason: "",
    });
    setEntityCorrectionTypeOpen(false);
    setEntityCorrectionOpen(true);
  };

  const submitEntityCorrection = async () => {
    const values = await entityCorrectionForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    const entityId = entityEditTargetId || selectedEntity?.id;
    if (!entityId) {
      return;
    }
    try {
      const saved = await reportGraphService.updateEntity(entityId, {
        attributes: buildEntityAttributesFromEditorRows(
          entityCorrectionPreservedAttributesRef.current,
          values.attributes,
        ),
        canonicalName: values.canonicalName || selectedEntity?.canonical_name || "",
        entityType: entityTypeValueFromInput(values.entityType, entityTypeOptions, displayLocale),
        reason: values.reason || "",
      });
      setEntities((current) => ({
        ...current,
        entries: current.entries.map((item) => (item.id === saved.id ? saved : item)),
      }));
      registerEntityType(saved.entity_type);
      message.success(t("reportGraph.entities.typeCorrected"));
      setEntityCorrectionOpen(false);
      setEntityEditTargetId("");
      setSelectedEntity(saved);
      await refreshGraphWorkspace();
      void reportGraphService
        .capabilities()
        .then(setCapabilities)
        .catch(() => undefined);
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const openEntityCreator = () => {
    entityCreateForm.setFieldsValue({
      attributes: [],
      canonicalName: "",
      entityType: entityTypeLabel(entityTypeOptions[0] || "Other", displayLocale),
      reason: "",
    });
    setEntityCreateTypeOpen(false);
    setEntityCreateOpen(true);
  };

  const openEntityForEdit = async (entityId: string) => {
    try {
      const detail = await reportGraphService.getEntity(entityId);
      prepareEntityCorrection(detail);
    } catch (error) {
      showError("reportGraph.errors.load", error);
    }
  };

  const openEntityForDelete = async (entityId: string) => {
    try {
      setEntityDeleteTarget(await reportGraphService.getEntity(entityId));
      setEntityDeleteReason("");
      setEntityDeleteOpen(true);
    } catch (error) {
      showError("reportGraph.errors.load", error);
    }
  };

  const submitEntityCreate = async () => {
    const values = await entityCreateForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    try {
      const created = await reportGraphService.createEntity({
        attributes: buildEntityAttributesFromEditorRows({}, values.attributes),
        canonicalName: values.canonicalName || "",
        entityType:
          entityTypeValueFromInput(values.entityType, entityTypeOptions, displayLocale) || "Other",
        reason: values.reason || "",
      });
      setEntities((current) =>
        current.page === 1
          ? {
              ...current,
              entries: [created, ...current.entries.filter((item) => item.id !== created.id)],
              total: current.total + 1,
            }
          : current,
      );
      registerEntityType(created.entity_type);
      message.success(t("reportGraph.entities.created"));
      setEntityCreateOpen(false);
      setSelectedEntity(created);
      await refreshGraphWorkspace();
      void reportGraphService
        .capabilities()
        .then(setCapabilities)
        .catch(() => undefined);
    } catch (error) {
      showError("reportGraph.errors.action", error);
    }
  };

  const submitEntityDelete = async () => {
    if (!entityDeleteTarget || !entityDeleteReason.trim()) {
      return;
    }
    setDeletingEntity(true);
    try {
      const result = await reportGraphService.deleteEntity(
        entityDeleteTarget.id,
        entityDeleteReason.trim(),
      );
      message.success(
        t("reportGraph.entities.deleted", {
          relations: result.removed_relations,
        }),
      );
      setEntityDeleteOpen(false);
      setEntityDeleteTarget(null);
      setEntityDeleteReason("");
      setSelectedEntity(null);
      setEntities((current) => ({
        ...current,
        entries: current.entries.filter((item) => item.id !== entityDeleteTarget.id),
        total: Math.max(0, current.total - 1),
      }));
      await refreshGraphWorkspace();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    } finally {
      setDeletingEntity(false);
    }
  };

  const submitAssertionDelete = async () => {
    if (!assertionDeleteTarget || !assertionDeleteReason.trim()) {
      return;
    }
    const deleteIds = assertionDeleteIds.length ? assertionDeleteIds : [assertionDeleteTarget.id];
    if (deleteIds.length > 1 && !assertionDeleteAcknowledged) {
      return;
    }
    setDeletingAssertion(true);
    try {
      if (deleteIds.length > 1) {
        await reportGraphService.deleteAssertions(deleteIds, assertionDeleteReason.trim());
        message.success(
          t("reportGraph.assertions.deletedMany", {
            count: deleteIds.length,
          }),
        );
      } else {
        await reportGraphService.deleteAssertion(
          assertionDeleteTarget.id,
          assertionDeleteReason.trim(),
        );
        message.success(t("reportGraph.assertions.deleted"));
      }
      setAssertionDeleteTarget(null);
      setAssertionDeleteIds([]);
      setAssertionDeleteReason("");
      setAssertionDeleteAcknowledged(false);
      setSelectedGraphAssertion(null);
      setSelectedGraphAssertionIds([]);
      setSelectedGraphEdge(null);
      const deletedIds = new Set(deleteIds);
      setAssertions((current) => {
        const entries = current.entries.filter((item) => !deletedIds.has(item.id));
        return {
          ...current,
          entries,
          total: Math.max(0, current.total - (current.entries.length - entries.length)),
        };
      });
      if (selectedEntity) {
        await openEntity(selectedEntity.id);
      }
      await refreshGraphWorkspace();
    } catch (error) {
      showError("reportGraph.errors.action", error);
    } finally {
      setDeletingAssertion(false);
    }
  };

  const visibleTimeline = filterTimelineItems(timeline, TIMELINE_DISPLAY_CONTEXT);
  const visibleTimelineAssertions = filterAssertions(timelineAssertions, TIMELINE_DISPLAY_CONTEXT);
  const graphStatusText = !graphStatus
    ? ""
    : graphStatus.active_runs + graphStatus.queued_runs > 0
      ? t("reportGraph.graph.statusExtracting")
      : graphStatus.syncing || graphStatus.pending_outbox > 0
        ? t("reportGraph.graph.statusSyncing")
        : t("reportGraph.graph.statusLatest");
  const graphStatusColor = !graphStatus
    ? "default"
    : graphStatus.active_runs + graphStatus.queued_runs > 0
      ? "processing"
      : graphStatus.syncing || graphStatus.pending_outbox > 0
        ? "blue"
        : "success";

  const tabs = [
    {
      key: "reports",
      label: t("reportGraph.tabs.reports"),
      children: (
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          <Space wrap>
            <Input.Search
              allowClear
              enterButton={t("reportGraph.actions.refresh")}
              placeholder={t("reportGraph.reports.columns.title")}
              value={reportQuery}
              onChange={(event) => setReportQuery(event.target.value)}
              onSearch={() => void loadReports()}
            />
            <Select
              allowClear
              style={{ minWidth: 150 }}
              popupMatchSelectWidth={false}
              placeholder={t("reportGraph.reports.columns.parse")}
              value={reportStatus || undefined}
              onChange={(value) => setReportStatus(value ?? "")}
              options={["queued", "parsing", "warning", "success", "failed"].map((value) => ({
                value,
                label: t(`reportGraph.status.${value}`),
              }))}
            />
            <Button type="primary" onClick={() => void navigate("/report-graph/agent")}>
              {t("reportGraph.reports.goToIngestAgent")}
            </Button>
            <Button
              onClick={() => {
                setReportExportInitialIds(selectedReportIds);
                setReportExportInitialReports([]);
                setReportExportOpen(true);
              }}
            >
              {selectedReportIds.length
                ? t("reportGraph.export.batchAction", {
                    count: selectedReportIds.length,
                  })
                : t("reportGraph.export.action")}
            </Button>
            {reports.entries.some((record) =>
              record.latest_run?.warnings.some(
                (warning) =>
                  warning.code === "model_rule_fallback" ||
                  warning.code === "model_extraction_fallback",
              ),
            ) ? (
              <Button loading={retryingFallbacks} onClick={() => void retryModelFallbacks()}>
                {t("reportGraph.actions.retryAllFallbacks")}
              </Button>
            ) : null}
          </Space>
          <Table
            columns={reportColumns}
            dataSource={reports.entries}
            loading={loading}
            pagination={{
              current: reports.page,
              pageSize: reports.page_size,
              total: reports.total,
              onChange: (page) => void loadReports(page),
            }}
            rowKey="id"
            rowSelection={{
              selectedRowKeys: selectedReportIds,
              onChange: (keys) => setSelectedReportIds(keys.map(String)),
            }}
            scroll={{ x: 1100 }}
          />
        </Space>
      ),
    },
    {
      key: "entities",
      label: t("reportGraph.tabs.entities"),
      children: (
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          <Space wrap>
            <Input.Search
              allowClear
              placeholder={t("reportGraph.entities.search")}
              value={entityQuery}
              onChange={(event) => setEntityQuery(event.target.value)}
              onSearch={() => void loadEntities()}
            />
            <Select
              allowClear
              optionFilterProp="label"
              placeholder={t("reportGraph.entities.type")}
              showSearch
              value={entityType || undefined}
              onChange={(value) => setEntityType(value ?? "")}
              options={entityTypeOptions.map((value) => ({
                value,
                label: entityTypeLabel(value, displayLocale),
              }))}
            />
            <Select
              allowClear
              placeholder={t("reportGraph.entities.status")}
              value={entityStatus || undefined}
              onChange={(value) => setEntityStatus(value ?? "")}
              options={["active", "candidate", "review", "merged", "rejected"].map((value) => ({
                value,
                label: t(`reportGraph.status.${value}`),
              }))}
            />
            <Button onClick={() => void loadEntities()}>{t("reportGraph.actions.refresh")}</Button>
            <Button onClick={openEntityCreator}>{t("reportGraph.entities.createTitle")}</Button>
          </Space>
          {!entityStatus ? (
            <Alert message={t("reportGraph.entities.defaultFilterHint")} showIcon type="info" />
          ) : null}
          <Table
            columns={entityColumns}
            dataSource={entities.entries}
            loading={loading}
            pagination={{
              current: entities.page,
              pageSize: entities.page_size,
              total: entities.total,
              onChange: (page) => void loadEntities(page),
            }}
            rowKey="id"
            scroll={{ x: 1320 }}
          />
        </Space>
      ),
    },
    {
      key: "assertions",
      label: t("reportGraph.tabs.assertions"),
      children: (
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          <Space wrap>
            <Select
              allowClear
              showSearch
              placeholder={t("reportGraph.assertions.predicate")}
              value={predicateFilter || undefined}
              onChange={(value) => {
                const predicate = value ?? "";
                const next = applyAssertionFilterChange(
                  { predicate: predicateFilter, status: assertionStatus },
                  { predicate },
                  loadAssertions,
                  (error) => showError("reportGraph.errors.load", error),
                );
                setPredicateFilter(next.predicate);
              }}
              options={capabilities?.predicates.map((item) => ({
                value: item.name,
                label: item.name,
              }))}
            />
            <Select
              allowClear
              placeholder={t("reportGraph.assertions.status")}
              value={assertionStatus || undefined}
              onChange={(value) => {
                const status = value ?? "";
                const next = applyAssertionFilterChange(
                  { predicate: predicateFilter, status: assertionStatus },
                  { status },
                  loadAssertions,
                  (error) => showError("reportGraph.errors.load", error),
                );
                setAssertionStatus(next.status);
              }}
              options={["published", "review", "candidate", "rejected", "withdrawn"].map(
                (value) => ({
                  value,
                  label: t(`reportGraph.status.${value}`),
                }),
              )}
            />
            <Button
              onClick={() =>
                void loadAssertions().catch((error) => showError("reportGraph.errors.load", error))
              }
            >
              {t("reportGraph.actions.refresh")}
            </Button>
            <Button disabled={!entities.entries.length} onClick={() => void openAssertionCreator()}>
              {t("reportGraph.assertions.createTitle")}
            </Button>
          </Space>
          {!assertionStatus ? (
            <Alert message={t("reportGraph.assertions.defaultFilterHint")} showIcon type="info" />
          ) : null}
          <Table
            columns={assertionColumns}
            dataSource={assertions.entries}
            loading={loading}
            pagination={{
              current: assertions.page,
              pageSize: assertions.page_size,
              total: assertions.total,
              onChange: (page) => void loadAssertions(page),
            }}
            rowKey="id"
            scroll={{ x: 1200 }}
          />
        </Space>
      ),
    },
    {
      key: "timeline",
      label: t("reportGraph.tabs.timeline"),
      children: (
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          {timelineTruncated ? (
            <Alert
              showIcon
              message={t("reportGraph.timeline.windowTruncatedTitle")}
              description={t("reportGraph.timeline.windowTruncatedHint", {
                page: timelinePage,
                pageSize: TIMELINE_PAGE_SIZE,
                total: timelineTotal,
                limit: timelineLimit ?? TIMELINE_PAGE_SIZE,
              })}
              type="warning"
            />
          ) : null}
          {visibleTimeline.length === 0 ? (
            <Alert
              action={
                timelinePendingTotal > 0 ? (
                  <Button
                    onClick={() => {
                      setActiveTab("review");
                      void loadReview();
                    }}
                    type="primary"
                  >
                    {t("reportGraph.timeline.goReview")}
                  </Button>
                ) : undefined
              }
              message={t("reportGraph.timeline.emptyTitle")}
              description={
                timelinePendingTotal > 0
                  ? t("reportGraph.timeline.emptyPending", {
                      count: timelinePendingTotal,
                    })
                  : t("reportGraph.timeline.emptyApproved")
              }
              showIcon
              type="info"
            />
          ) : (
            <TemporalTimeline
              context={TIMELINE_DISPLAY_CONTEXT}
              items={timeline}
              selectedKey={selectedTimelineKey}
              onFocusItem={focusTimelineItem}
            />
          )}
          <div className={styles.sectionPagination}>
            <Typography.Text strong>{t("reportGraph.timeline.timelinePagerLabel")}</Typography.Text>
            <Pagination
              current={timelinePage}
              pageSize={TIMELINE_PAGE_SIZE}
              showSizeChanger={false}
              total={timelineTotal}
              onChange={(page) => {
                const next = applyPagedReload(
                  {
                    timelinePage,
                    timelineAssertionPage,
                  },
                  { timelinePage: page },
                  loadTimeline,
                  showTemporalQueryError,
                );
                setTimelinePage(next.timelinePage);
              }}
            />
            <Typography.Text type="secondary">
              {t("reportGraph.timeline.timelinePage", {
                count: visibleTimeline.length,
                total: timelineTotal,
              })}
            </Typography.Text>
          </div>
          <RelationIntervalPanel
            assertions={visibleTimelineAssertions}
            context={TIMELINE_DISPLAY_CONTEXT}
            onSelectAssertion={inspectAssertionOnGraph}
          />
          {timelineAssertionTotal > 0 ? (
            <div className={styles.sectionPagination}>
              <Typography.Text strong>
                {t("reportGraph.timeline.relationPagerLabel")}
              </Typography.Text>
              <Pagination
                current={timelineAssertionPage}
                pageSize={TIMELINE_ASSERTION_PAGE_SIZE}
                showSizeChanger={false}
                total={timelineAssertionTotal}
                onChange={(page) => {
                  const next = applyPagedReload(
                    {
                      timelinePage,
                      timelineAssertionPage,
                    },
                    { timelineAssertionPage: page },
                    loadTimeline,
                    showTemporalQueryError,
                  );
                  setTimelineAssertionPage(next.timelineAssertionPage);
                }}
              />
              <Typography.Text type="secondary">
                {t("reportGraph.timeline.relationPage", {
                  count: timelineAssertions.length,
                  total: timelineAssertionTotal,
                })}
              </Typography.Text>
            </div>
          ) : null}
          <Space>
            <Button
              onClick={() => {
                void loadTimeline().catch(showTemporalQueryError);
              }}
            >
              {t("reportGraph.actions.refresh")}
            </Button>
          </Space>
          <Table
            columns={timelineColumns}
            dataSource={visibleTimeline}
            key={`timeline-table-${timelinePage}`}
            locale={{ emptyText: t("reportGraph.timeline.empty") }}
            pagination={CLIENT_TABLE_PAGINATION}
            rowKey={timelineItemIdentity}
          />
        </Space>
      ),
    },
    {
      key: "graph",
      label: t("reportGraph.tabs.graph"),
      children: (
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          {graphStatus ? (
            <Space wrap>
              <Tag color={graphStatusColor}>{graphStatusText}</Tag>
              {graphStatus.latest_completed_at ? (
                <Typography.Text type="secondary">
                  {t("reportGraph.graph.lastCompletedAt", {
                    time: formatDateTimeYmdHms(graphStatus.latest_completed_at),
                  })}
                </Typography.Text>
              ) : null}
            </Space>
          ) : null}
          {graphFilteredEmpty ? (
            <Alert showIcon message={t("reportGraph.graph.filteredEmpty")} type="info" />
          ) : graphEmptyReason ? (
            <Alert showIcon message={graphEmptyReason} type="warning" />
          ) : graphScope === "entity" && !graphRootId ? (
            <Alert showIcon message={t("reportGraph.graph.selectHint")} type="info" />
          ) : null}
          <Space wrap>
            <Segmented
              options={[
                { label: t("reportGraph.graph.overview"), value: "overview" },
                { label: t("reportGraph.graph.entityScope"), value: "entity" },
              ]}
              value={graphScope}
              onChange={(value) => {
                const next = value as GraphScope;
                setGraphScope(next);
                setGraph(null);
                if (next === "overview") {
                  setGraphRootId("");
                }
                setGraphRefreshToken((current) => current + 1);
              }}
            />
            <Select
              showSearch
              filterOption={false}
              placeholder={t("reportGraph.graph.rootPlaceholder")}
              style={{ minWidth: 300 }}
              value={graphRootId || undefined}
              disabled={graphScope === "overview"}
              onSearch={(value) => {
                void reportGraphService
                  .listEntities({ q: value, pageSize: 50 })
                  .then((result) => setGraphOptions(result.entries))
                  .catch(() => undefined);
              }}
              onChange={(value) => void openGraph(value)}
              options={graphOptions.map((item) => ({
                value: item.id,
                label: `${item.canonical_name} · ${entityTypeLabel(
                  item.entity_type,
                  displayLocale,
                )}`,
              }))}
            />
            <Segmented
              options={[
                { label: t("reportGraph.graph.canonical"), value: "canonical" },
                { label: t("reportGraph.graph.evidence"), value: "evidence" },
              ]}
              value={graphMode}
              onChange={(value) => {
                const next = value as "canonical" | "evidence";
                setGraphMode(next);
                if (next === "canonical") {
                  setGraphEvidenceDepth("summary");
                }
              }}
            />
            <Button loading={graphLoading} type="primary" onClick={refreshGraph}>
              {t("reportGraph.actions.refresh")}
            </Button>
          </Space>
          <Card size="small" title={t("reportGraph.graph.filters")}>
            <Space direction="vertical" size="small" className={styles.fullWidth}>
              {graphScope === "overview" && graphMode === "canonical" ? (
                <Typography.Text type="secondary">
                  {t("reportGraph.graph.canonicalOverviewHint")}
                </Typography.Text>
              ) : null}
              <Space wrap>
                <Space>
                  <span>{t("reportGraph.graph.hops")}</span>
                  <Slider
                    max={3}
                    min={1}
                    style={{ width: 120 }}
                    value={graphHops}
                    disabled={graphScope === "overview"}
                    onChange={setGraphHops}
                  />
                  <span>{graphHops}</span>
                </Space>
                <Select
                  allowClear
                  mode="multiple"
                  placeholder={t("reportGraph.assertions.predicate")}
                  style={{ minWidth: 220 }}
                  value={graphRelationTypes}
                  onChange={setGraphRelationTypes}
                  options={capabilities?.predicates.map((item) => ({
                    value: item.name,
                    label: item.name,
                  }))}
                />
                {graphMode === "evidence" ? (
                  <Space>
                    <Switch
                      checked={graphEvidenceDepth === "evidence"}
                      onChange={(checked) =>
                        setGraphEvidenceDepth(checked ? "evidence" : "summary")
                      }
                    />
                    <span>{t("reportGraph.graph.expandEvidence")}</span>
                  </Space>
                ) : null}
                <Space>
                  <Switch checked={graphIncludeUnreviewed} onChange={setGraphIncludeUnreviewed} />
                  <span>{t("reportGraph.graph.includeUnreviewed")}</span>
                </Space>
                <Space>
                  <Switch checked={showDerivedStates} onChange={setShowDerivedStates} />
                  <span>{t("reportGraph.graph.showDerivedStates")}</span>
                </Space>
                {temporalContext.mode === "range" ? (
                  <Tag color="blue">
                    {temporalContext.startAt || temporalContext.endAt
                      ? t("reportGraph.graph.rangeContext", {
                          start: temporalContext.startAt
                            ? formatDateTimeYmdHms(temporalContext.startAt)
                            : "…",
                          end: temporalContext.endAt
                            ? formatDateTimeYmdHms(temporalContext.endAt)
                            : "…",
                        })
                      : t("reportGraph.temporal.allTime")}
                  </Tag>
                ) : null}
                {temporalContext.mode === "point" || temporalContext.playheadAt ? (
                  <Tag color={temporalContext.cognition === "history" ? "purple" : "geekblue"}>
                    {t("reportGraph.graph.pointContext", {
                      time:
                        temporalContext.playheadAt || temporalContext.at
                          ? formatDateTimeYmdHms(
                              temporalContext.playheadAt || temporalContext.at || "",
                            )
                          : "—",
                    })}
                  </Tag>
                ) : null}
                <Button onClick={() => setActiveTab("timeline")}>
                  {t("reportGraph.graph.adjustTime")}
                </Button>
                <Typography.Text type="secondary">
                  {t("reportGraph.graph.autoRefreshHint")}
                </Typography.Text>
              </Space>
              {graph ? (
                <Space split={<Divider type="vertical" />} wrap>
                  <Tag color="green">{t("reportGraph.graph.direct")}</Tag>
                  <Tag color="cyan">{t("reportGraph.graph.event")}</Tag>
                  <Tag color="gold">{t("reportGraph.graph.inferred")}</Tag>
                  <Tag>
                    {t("reportGraph.graph.nodeCount", {
                      count: displayedGraph?.nodes.length ?? 0,
                    })}
                  </Tag>
                  <Tag>
                    {t("reportGraph.graph.edgeCount", {
                      count: displayedGraph?.edges.length ?? 0,
                    })}
                  </Tag>
                  <Typography.Text type="secondary">
                    {t("reportGraph.graph.projectionLag", {
                      seconds: graph.projection.lag_seconds,
                    })}
                  </Typography.Text>
                  {graph.total_nodes !== undefined ? (
                    <Typography.Text type="secondary">
                      {t("reportGraph.graph.paginationSummary", {
                        page: graph.page ?? graphPage,
                        pages: graph.total_pages ?? 0,
                        total: graph.total_nodes,
                      })}
                    </Typography.Text>
                  ) : null}
                </Space>
              ) : null}
            </Space>
          </Card>
          {graph?.projection.degraded ? (
            <Alert showIcon message={t("reportGraph.graph.projectionDegraded")} type="warning" />
          ) : null}
          {graph && (graph.truncated || graph.scan_limit_hit) ? (
            <Alert
              showIcon
              message={t("reportGraph.graph.truncatedTitle")}
              description={t("reportGraph.graph.truncatedHint", {
                nodes: displayedGraph?.nodes.length ?? 0,
                edges: displayedGraph?.edges.length ?? 0,
                limit: GRAPH_MAX_NODES,
              })}
              type="warning"
            />
          ) : null}
          {graph || graphMoments.length ? (
            <Card
              extra={
                <Space size="small">
                  {temporalContext.mode === "range" && temporalContext.playheadAt ? (
                    <Button
                      onClick={() => {
                        setSelectedGraphEdge(null);
                        setSelectedGraphAssertion(null);
                        setSelectedGraphAssertionIds([]);
                        setTemporalContext((current) => ({
                          ...current,
                          at: null,
                          playheadAt: null,
                        }));
                      }}
                      size="small"
                    >
                      {t("reportGraph.graph.backToRange")}
                    </Button>
                  ) : null}
                  <Typography.Text type="secondary">
                    {graphMoments.length
                      ? t("reportGraph.graph.changeMomentsHint")
                      : t("reportGraph.graph.changeMomentsEmptyHint")}
                  </Typography.Text>
                </Space>
              }
              size="small"
              title={t("reportGraph.graph.changeMomentsTitle")}
            >
              {graphMoments.length ? (
                <div className={styles.changeMoments}>
                  {graphMoments.map((moment) => {
                    const momentAt = moment.at;
                    const selected = momentAt
                      ? temporalContext.mode === "point"
                        ? temporalContext.at === momentAt
                        : temporalContext.playheadAt === momentAt
                      : false;
                    return (
                      <Button
                        className={selected ? styles.changeMomentSelected : ""}
                        disabled={!momentAt}
                        key={momentAt ?? "initial-version"}
                        onClick={() => {
                          if (!momentAt) {
                            return;
                          }
                          setSelectedGraphEdge(null);
                          setSelectedGraphAssertion(null);
                          setSelectedGraphAssertionIds([]);
                          setTemporalContext((current) => {
                            if (current.mode === "point") {
                              return {
                                ...current,
                                at: momentAt,
                                playheadAt: null,
                              };
                            }
                            return {
                              ...current,
                              at: null,
                              playheadAt: current.playheadAt === momentAt ? null : momentAt,
                            };
                          });
                        }}
                        size="small"
                      >
                        <span>
                          {momentAt
                            ? formatDateTimeYmdHms(momentAt)
                            : t("reportGraph.graph.changeMomentUndated")}
                        </span>
                        <span>
                          {moment.initial
                            ? t("reportGraph.graph.changeMomentInitial", {
                                count: moment.active,
                              })
                            : moment.starts > 0 && moment.ends > 0
                              ? t("reportGraph.graph.changeMomentChanged", {
                                  active: moment.active,
                                  starts: moment.starts,
                                  ends: moment.ends,
                                })
                              : moment.starts > 0
                                ? t("reportGraph.graph.changeMomentStarted", {
                                    active: moment.active,
                                    starts: moment.starts,
                                  })
                                : t("reportGraph.graph.changeMomentEnded", {
                                    active: moment.active,
                                    ends: moment.ends,
                                  })}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              ) : (
                <div className={styles.changeMomentsEmpty}>
                  {t("reportGraph.graph.changeMomentsEmpty")}
                </div>
              )}
            </Card>
          ) : null}
          <TemporalContextBar
            bounds={timelineTemporalBounds}
            compact
            playbackMoments={graphPlaybackMoments}
            value={temporalContext}
            onChange={(next) => {
              setSelectedGraphEdge(null);
              setSelectedGraphAssertion(null);
              setSelectedGraphAssertionIds([]);
              setTemporalContext(next);
            }}
          />
          <div
            className={`${styles.graphCanvasWrap} ${
              selectedGraphEntity ? styles.graphWorkspaceWithPanel : ""
            }`}
          >
            <Space className={styles.graphCreateActions} size="small">
              <Button onClick={openEntityCreator}>{t("reportGraph.entities.createTitle")}</Button>
              <Button
                disabled={!entities.entries.length}
                onClick={() => void openAssertionCreator()}
              >
                {t("reportGraph.assertions.createTitle")}
              </Button>
            </Space>
            {selectedGraphEdge ? (
              <div
                aria-label={t("reportGraph.graph.selectedRelation")}
                className={styles.selectedRelationPanel}
                data-testid="selected-relation-panel"
                role="region"
              >
                <div className={styles.selectedRelationMain}>
                  <Tag color="blue">{selectedGraphEdge.label}</Tag>
                  <Typography.Text strong className={styles.selectedRelationText}>
                    {selectedGraphEdgeSourceLabel} → {selectedGraphEdgeTargetLabel}
                  </Typography.Text>
                  <Typography.Text className={styles.selectedRelationTime} type="secondary">
                    {selectedGraphEdgeStart
                      ? t("reportGraph.graph.relationTimeRange", {
                          start: businessTime(selectedGraphEdgeStart),
                          end: selectedGraphEdgeEnd
                            ? formatDateTimeYmdHms(selectedGraphEdgeEnd)
                            : t("reportGraph.temporal.unknownOpenEnd"),
                        })
                      : t("reportGraph.graph.relationTimeUnknown")}
                  </Typography.Text>
                </div>
                <Space size={4}>
                  <Button
                    disabled={!selectedGraphAssertion}
                    onClick={() => {
                      if (selectedGraphAssertion) {
                        openCorrection(selectedGraphAssertion);
                      }
                    }}
                    size="small"
                  >
                    {t("reportGraph.assertions.editTitle")}
                  </Button>
                  <Button
                    danger
                    disabled={!selectedGraphAssertion}
                    onClick={() => {
                      if (!selectedGraphAssertion) {
                        return;
                      }
                      setAssertionDeleteTarget(selectedGraphAssertion);
                      setAssertionDeleteIds(
                        selectedGraphEdge.assertion_ids?.length
                          ? selectedGraphEdge.assertion_ids
                          : selectedGraphAssertionIds.length
                            ? selectedGraphAssertionIds
                            : [selectedGraphAssertion.id],
                      );
                      setAssertionDeleteReason("");
                      setAssertionDeleteAcknowledged(false);
                    }}
                    size="small"
                  >
                    {t("reportGraph.actions.delete")}
                  </Button>
                  <Button
                    onClick={() => {
                      setSelectedGraphAssertion(null);
                      setSelectedGraphAssertionIds([]);
                      setSelectedGraphEdge(null);
                    }}
                    size="small"
                    type="text"
                  >
                    {t("reportGraph.actions.close")}
                  </Button>
                </Space>
              </div>
            ) : null}
            {graphLoading && graph ? (
              <div className={styles.graphRefreshing}>
                <Spin size="small" />
                <span>{t("reportGraph.graph.autoUpdating")}</span>
              </div>
            ) : null}
            {graphLoading && !graph ? (
              <div className={styles.graphInitialLoading}>
                <Spin size="small" />
                <span>{t("reportGraph.graph.initialLoading")}</span>
              </div>
            ) : (
              <ReportGraphGraph
                key={[spaceId, graphId, graphScope, graphRootId, graphMode].join("|")}
                layoutKey={[
                  spaceId,
                  graphId,
                  graphScope,
                  graphRootId,
                  graphMode,
                  graphEvidenceDepth,
                  graphPage,
                  graphPageSize,
                  graphIncludeUnreviewed ? "unreviewed" : "published",
                  graphRelationTypes.join(","),
                ].join("|")}
                alwaysVisibleNodeIds={alwaysVisibleNodeIds}
                derivedStates={displayedDerivedStates}
                edges={displayedGraph?.edges ?? []}
                emptyText={t(
                  graphFilteredEmpty
                    ? "reportGraph.graph.emptyByFilter"
                    : graphScope === "overview"
                      ? "reportGraph.graph.emptyOverview"
                      : "reportGraph.graph.empty",
                )}
                nodes={displayedGraph?.nodes ?? []}
                rootEntityId={graphScope === "entity" ? graphRootId : ""}
                selectedEdgeId={selectedGraphEdgeId}
                showAllNodes={false}
                temporalContext={temporalContext}
                temporalHint={t("reportGraph.graph.temporalEdgeHint")}
                onEdgeSelect={(edge) => {
                  if (!edge.assertion_id) {
                    return;
                  }
                  const requestId = ++graphDetailRequestIdRef.current;
                  setSelectedGraphEntity(null);
                  setSelectedGraphEdge(edge);
                  selectTimelineTarget(
                    "assertion",
                    edge.assertion_id,
                    edge.revision_id,
                    edge.revision_no,
                  );
                  const edgeIsHistorical =
                    temporalContext.cognition === "history" ||
                    Boolean(edge.superseded_at) ||
                    ["withdrawn", "rejected", "superseded", "replaced"].includes(edge.status);
                  if (edge.revision_id && edgeIsHistorical) {
                    setHistoricalFact({
                      targetType: "assertion",
                      targetId: edge.assertion_id,
                      revisionId: edge.revision_id,
                      title: edge.label,
                    });
                    setSelectedGraphAssertion(null);
                    setSelectedGraphEdge(null);
                    setSelectedGraphEvent(null);
                    return;
                  }
                  void reportGraphService
                    .getAssertion(edge.assertion_id)
                    .then((assertion) => {
                      if (requestId !== graphDetailRequestIdRef.current) {
                        return;
                      }
                      showAssertionDetail(
                        assertion,
                        edge.assertion_ids?.length ? edge.assertion_ids : [edge.assertion_id],
                      );
                    })
                    .catch((error) => {
                      if (requestId === graphDetailRequestIdRef.current) {
                        setSelectedGraphEdge(null);
                        showError("reportGraph.errors.load", error);
                      }
                    });
                }}
                onNodeSelect={(node) => {
                  const requestId = ++graphDetailRequestIdRef.current;
                  setSelectedGraphEdge(null);
                  setSelectedGraphAssertion(null);
                  setSelectedGraphAssertionIds([]);
                  setSelectedGraphEvent(null);
                  if (
                    (node.kind === "event" || node.kind === "assertion") &&
                    node.revision_id &&
                    isHistoricalGraphNode(node, temporalContext)
                  ) {
                    setHistoricalFact({
                      targetType: node.kind,
                      targetId: node.id,
                      revisionId: node.revision_id,
                      title: node.label,
                    });
                    setSelectedGraphEntity(null);
                    setSelectedGraphAssertion(null);
                    setSelectedGraphEdge(null);
                    setSelectedGraphEvent(null);
                    return;
                  }
                  if (node.kind === "entity") {
                    void openGraphEntity(node.id, requestId);
                  } else if (node.kind === "evidence") {
                    setSelectedGraphEntity(null);
                    void openEvidence(node.id);
                  } else if (node.kind === "event") {
                    const timelineItem = selectTimelineTarget("event", node.id);
                    if (
                      timelineItem?.revision_id &&
                      isHistoricalTimelineItem(timelineItem, temporalContext)
                    ) {
                      setHistoricalFact({
                        targetType: "event",
                        targetId: node.id,
                        revisionId: timelineItem.revision_id,
                        title: timelineItem.title,
                      });
                      setSelectedGraphEntity(null);
                      setSelectedGraphAssertion(null);
                      setSelectedGraphEdge(null);
                      setSelectedGraphEvent(null);
                      return;
                    }
                    void reportGraphService
                      .getEvent(node.id)
                      .then((event) => {
                        if (requestId !== graphDetailRequestIdRef.current) {
                          return;
                        }
                        setSelectedGraphEntity(null);
                        setSelectedGraphEvent(event);
                        setSelectedGraphAssertion(null);
                        selectTimelineTarget(
                          "event",
                          event.id,
                          event.revision_id,
                          event.revision_no,
                        );
                      })
                      .catch((error) => {
                        if (requestId === graphDetailRequestIdRef.current) {
                          showError("reportGraph.errors.load", error);
                        }
                      });
                  } else if (node.kind === "report") {
                    setSelectedGraphEntity(null);
                    void openReport(node.id);
                  } else if (node.kind === "assertion") {
                    const timelineItem = selectTimelineTarget("assertion", node.id);
                    if (
                      timelineItem?.revision_id &&
                      isHistoricalTimelineItem(timelineItem, temporalContext)
                    ) {
                      setHistoricalFact({
                        targetType: "assertion",
                        targetId: node.id,
                        revisionId: timelineItem.revision_id,
                        title: timelineItem.title,
                      });
                      setSelectedGraphEntity(null);
                      setSelectedGraphAssertion(null);
                      setSelectedGraphEdge(null);
                      setSelectedGraphEvent(null);
                      return;
                    }
                    void reportGraphService
                      .getAssertion(node.id)
                      .then((assertion) => {
                        if (requestId !== graphDetailRequestIdRef.current) {
                          return;
                        }
                        setSelectedGraphEntity(null);
                        showAssertionDetail(assertion);
                        selectTimelineTarget(
                          "assertion",
                          assertion.id,
                          assertion.revision_id,
                          assertion.revision_no,
                        );
                      })
                      .catch((error) => {
                        if (requestId === graphDetailRequestIdRef.current) {
                          showError("reportGraph.errors.load", error);
                        }
                      });
                  }
                }}
              />
            )}
            {selectedGraphEntity ? (
              <aside
                aria-label={t("reportGraph.entities.detailTitle")}
                className={styles.graphEntityPanel}
                data-testid="graph-entity-panel"
                role="region"
              >
                <div className={styles.graphEntityPanelHeader}>
                  <Typography.Text
                    ellipsis={{ tooltip: selectedGraphEntity.canonical_name }}
                    strong
                  >
                    {selectedGraphEntity.canonical_name}
                  </Typography.Text>
                  <Space size={4}>
                    <Button onClick={() => void openEntity(selectedGraphEntity.id)} size="small">
                      {t("reportGraph.actions.openFullDetails")}
                    </Button>
                    <Button onClick={() => setSelectedGraphEntity(null)} size="small" type="text">
                      {t("reportGraph.actions.close")}
                    </Button>
                  </Space>
                </div>
                <Space direction="vertical" size="middle" className={styles.fullWidth}>
                  <Descriptions bordered column={1} size="small">
                    <Descriptions.Item label={t("reportGraph.entities.type")}>
                      {entityTypeLabel(selectedGraphEntity.entity_type, displayLocale)}
                    </Descriptions.Item>
                    <Descriptions.Item label={t("reportGraph.entities.status")}>
                      {statusTag(selectedGraphEntity.status)}
                    </Descriptions.Item>
                    <Descriptions.Item label={t("reportGraph.entities.columns.confidence")}>
                      {selectedGraphEntity.confidence.toFixed(2)}
                    </Descriptions.Item>
                  </Descriptions>
                  <Card size="small" title={t("reportGraph.entities.attributes")}>
                    {selectedGraphEntityAttributeRows.length === 0 ? (
                      <Typography.Text type="secondary">
                        {t("reportGraph.entities.noAttributes")}
                      </Typography.Text>
                    ) : (
                      <Descriptions bordered column={1} size="small">
                        {selectedGraphEntityAttributeRows.slice(0, 12).map((row) => (
                          <Descriptions.Item key={row.key} label={row.name}>
                            <Typography.Text className={styles.entityAttributeValue}>
                              {row.value}
                            </Typography.Text>
                          </Descriptions.Item>
                        ))}
                      </Descriptions>
                    )}
                  </Card>
                  <Card size="small" title={t("reportGraph.reports.assertions")}>
                    {selectedGraphEntity.assertions.length === 0 ? (
                      <Typography.Text type="secondary">—</Typography.Text>
                    ) : (
                      <Space direction="vertical" size={6} className={styles.fullWidth}>
                        {selectedGraphEntity.assertions.slice(0, 8).map((assertion) => (
                          <Typography.Text
                            className={styles.graphEntityRelation}
                            key={assertion.id}
                          >
                            {assertion.subject_name} {assertion.predicate} {assertion.object_name}
                          </Typography.Text>
                        ))}
                      </Space>
                    )}
                  </Card>
                </Space>
              </aside>
            ) : null}
          </div>
          {graph && (graph.total_nodes ?? 0) > 0 ? (
            <Space className={styles.graphPagination}>
              <Pagination
                current={graph.page ?? graphPage}
                pageSize={graph.page_size ?? graphPageSize}
                pageSizeOptions={
                  graphScope === "overview" ? GRAPH_OVERVIEW_PAGE_SIZE_OPTIONS : [50, 100]
                }
                showSizeChanger
                total={graph.total_nodes ?? 0}
                onChange={setGraphPage}
                onShowSizeChange={(_, pageSize) => setGraphPageSize(pageSize)}
              />
              {(graph.context_node_ids?.length ?? 0) > 0 ? (
                <Typography.Text type="secondary">
                  {t("reportGraph.graph.contextPaginationHint", {
                    related: graph.context_node_ids?.length ?? 0,
                    rendered: graph.rendered_node_count ?? graph.nodes.length,
                    seed:
                      graph.seed_node_count ??
                      Math.min(graph.page_size ?? graphPageSize, graph.total_nodes ?? 0),
                  })}
                </Typography.Text>
              ) : !graph.has_next ? (
                <Typography.Text type="secondary">
                  {t("reportGraph.graph.allViewed")}
                </Typography.Text>
              ) : null}
            </Space>
          ) : null}
          <Card
            size="small"
            title={t("reportGraph.graph.derivedStates")}
            extra={
              <Space>
                <Select
                  aria-label={t("reportGraph.graph.derivedStateFilter")}
                  onChange={setDerivedStatusFilter}
                  options={[
                    {
                      label: t("reportGraph.graph.derivedStateAll"),
                      value: "",
                    },
                    {
                      label: t("reportGraph.graph.derivedStateInferred"),
                      value: "inferred",
                    },
                    {
                      label: t("reportGraph.graph.derivedStateExpired"),
                      value: "expired",
                    },
                    {
                      label: t("reportGraph.graph.derivedStateWithdrawn"),
                      value: "withdrawn",
                    },
                  ]}
                  size="small"
                  style={{ width: 128 }}
                  value={derivedStatusFilter}
                />
                <Tag color="gold">{derivedStates.length}</Tag>
              </Space>
            }
          >
            {derivedStates.length === 0 ? (
              <Typography.Text type="secondary">
                {t("reportGraph.graph.derivedStatesEmpty")}
              </Typography.Text>
            ) : (
              <Space direction="vertical" size={6} className={styles.fullWidth}>
                {derivedStates.slice(0, 12).map((state) => (
                  <div key={state.id}>
                    <Tag color="gold">{state.title}</Tag>
                    <Typography.Text type="secondary">
                      {state.explanation}
                      {state.rule_version ? ` · ${state.rule_version}` : ""}
                      {state.rule_checksum ? ` · ${state.rule_checksum.slice(0, 10)}` : ""}
                    </Typography.Text>
                  </div>
                ))}
                {derivedStates.length > 12 ? (
                  <Typography.Text type="secondary">+{derivedStates.length - 12}</Typography.Text>
                ) : null}
              </Space>
            )}
          </Card>
          {selectedGraphAssertion ? (
            <Card
              extra={
                <Space>
                  <Button
                    onClick={() =>
                      setRevisionDrawer({
                        targetType: "assertion",
                        targetId: selectedGraphAssertion.id,
                        title: `${selectedGraphAssertion.subject_name} ${selectedGraphAssertion.predicate} ${selectedGraphAssertion.object_name}`,
                      })
                    }
                  >
                    {t("reportGraph.revisions.open")}
                  </Button>
                  <Button
                    onClick={() => {
                      selectTimelineTarget(
                        "assertion",
                        selectedGraphAssertion.id,
                        selectedGraphAssertion.revision_id,
                        selectedGraphAssertion.revision_no,
                      );
                      setActiveTab("timeline");
                    }}
                  >
                    {t("reportGraph.graph.openInTimeline")}
                  </Button>
                  <Button onClick={() => openCorrection(selectedGraphAssertion)}>
                    {t("reportGraph.assertions.editTitle")}
                  </Button>
                  <Button
                    danger
                    onClick={() => {
                      setAssertionDeleteTarget(selectedGraphAssertion);
                      setAssertionDeleteIds(
                        selectedGraphAssertionIds.length
                          ? selectedGraphAssertionIds
                          : [selectedGraphAssertion.id],
                      );
                      setAssertionDeleteReason("");
                      setAssertionDeleteAcknowledged(false);
                    }}
                  >
                    {t("reportGraph.actions.delete")}
                  </Button>
                  <Button
                    onClick={() => {
                      setSelectedGraphAssertion(null);
                      setSelectedGraphAssertionIds([]);
                      setSelectedGraphEdge(null);
                    }}
                  >
                    {t("reportGraph.actions.close")}
                  </Button>
                </Space>
              }
              title={t("reportGraph.assertions.columns.relation")}
            >
              <Space direction="vertical" size="middle" className={styles.fullWidth}>
                {selectedGraphAssertionIds.length > 1 ? (
                  <Alert
                    message={t("reportGraph.assertions.aggregatedHint", {
                      count: selectedGraphAssertionIds.length,
                    })}
                    showIcon
                    type="info"
                  />
                ) : null}
                <Descriptions column={2} size="small">
                  <Descriptions.Item label={t("reportGraph.assertions.direction")} span={2}>
                    {selectedGraphAssertion.subject_name} {selectedGraphAssertion.predicate}{" "}
                    {selectedGraphAssertion.object_name}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.assertions.validFrom")}>
                    {businessTime(selectedGraphEdgeStart)}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.assertions.validTo")}>
                    {selectedGraphEdgeEnd
                      ? formatDateTimeYmdHms(selectedGraphEdgeEnd)
                      : t("reportGraph.temporal.unknownOpenEnd")}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.temporal.validityState")}>
                    {temporalStateTag(
                      assertionTemporalState(selectedGraphAssertion, temporalContext),
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.temporal.timePrecision")}>
                    {selectedGraphAssertion.time_precision ||
                      selectedGraphAssertion.time_granularity ||
                      "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.assertions.timeFields.occurred")}>
                    {businessTime(selectedGraphAssertion.occurred_at)}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.assertions.timeFields.observed")}>
                    {businessTime(selectedGraphAssertion.observed_at)}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.assertions.timeFields.reported")}>
                    {businessTime(selectedGraphAssertion.reported_at)}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.assertions.timeFields.processed")}>
                    {businessTime(selectedGraphAssertion.processed_at)}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.assertions.columns.confidence")}>
                    {selectedGraphAssertion.confidence.toFixed(2)} /{" "}
                    {selectedGraphAssertion.credibility.toFixed(2)}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.assertions.columns.stance")}>
                    {modalityLabel(selectedGraphAssertion.modality, displayLocale)} /{" "}
                    {sourceStanceLabel(selectedGraphAssertion.source_stance, displayLocale)}
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={t("reportGraph.assertions.supportConflict", {
                      support: selectedGraphAssertion.support_count,
                      contradict: selectedGraphAssertion.contradict_count,
                    })}
                  >
                    {selectedGraphAssertion.evidence_count}
                  </Descriptions.Item>
                  <Descriptions.Item label={t("reportGraph.temporal.sourceText")} span={2}>
                    {selectedGraphAssertion.time_raw_text || "—"}
                  </Descriptions.Item>
                  {selectedGraphAssertion.revision_no ? (
                    <Descriptions.Item label={t("reportGraph.temporal.revision")}>
                      #{selectedGraphAssertion.revision_no}
                    </Descriptions.Item>
                  ) : null}
                  {selectedGraphAssertion.change_type ? (
                    <Descriptions.Item label={t("reportGraph.temporal.changeType")}>
                      {selectedGraphAssertion.change_type}
                    </Descriptions.Item>
                  ) : null}
                  {selectedGraphAssertion.change_reason ? (
                    <Descriptions.Item label={t("reportGraph.temporal.changeReason")} span={2}>
                      {selectedGraphAssertion.change_reason}
                    </Descriptions.Item>
                  ) : null}
                  {selectedGraphAssertion.asserted_at ? (
                    <Descriptions.Item label={t("reportGraph.temporal.assertedAt")}>
                      {formatDateTimeYmdHms(selectedGraphAssertion.asserted_at)}
                    </Descriptions.Item>
                  ) : null}
                  {selectedGraphAssertion.superseded_at ? (
                    <Descriptions.Item label={t("reportGraph.temporal.supersededAt")}>
                      {formatDateTimeYmdHms(selectedGraphAssertion.superseded_at)}
                    </Descriptions.Item>
                  ) : null}
                </Descriptions>
                <Space wrap>
                  {selectedGraphAssertion.evidence.slice(0, 5).map((evidence, index) =>
                    evidence?.id ? (
                      <Button key={evidence.id} onClick={() => void openEvidence(evidence.id)}>
                        {t("reportGraph.actions.evidence")} {index + 1}
                      </Button>
                    ) : null,
                  )}
                  {selectedGraphAssertion.evidence.length > 5 ? (
                    <Typography.Text type="secondary">
                      {t("reportGraph.temporal.moreEvidence", {
                        count: selectedGraphAssertion.evidence.length - 5,
                      })}
                    </Typography.Text>
                  ) : null}
                </Space>
              </Space>
            </Card>
          ) : null}
          {selectedGraphAssertion ? (
            <SourceClaimsPanel
              claims={sourceClaims}
              current={selectedGraphAssertion}
              loading={sourceClaimsLoading}
              page={sourceClaimsPage}
              total={sourceClaimsTotal}
              onPageChange={(page) => loadSourceClaims(selectedGraphAssertion, page)}
            />
          ) : null}
          {selectedGraphEvent ? (
            <Card
              extra={
                <Space>
                  <Button
                    onClick={() =>
                      setRevisionDrawer({
                        targetType: "event",
                        targetId: selectedGraphEvent.id,
                        title: selectedGraphEvent.title,
                      })
                    }
                  >
                    {t("reportGraph.revisions.open")}
                  </Button>
                  <Button
                    disabled={["superseded", "withdrawn", "rejected"].includes(
                      selectedGraphEvent.status,
                    )}
                    onClick={() => setEventReplacementOpen(true)}
                  >
                    {t("reportGraph.revisions.replaceEvent")}
                  </Button>
                  <Button onClick={() => setSelectedGraphEvent(null)}>
                    {t("reportGraph.actions.close")}
                  </Button>
                </Space>
              }
              title={t("reportGraph.reports.events")}
            >
              <Descriptions column={2} size="small">
                <Descriptions.Item label={t("reportGraph.reports.columns.title")} span={2}>
                  {selectedGraphEvent.title}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.columns.type")}>
                  {selectedGraphEvent.event_type}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.entities.status")}>
                  {statusTag(selectedGraphEvent.review_status)}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.temporal.validityState")}>
                  {temporalStateTag(
                    temporalStateFor(
                      {
                        start: selectedGraphEvent.time_start
                          ? new Date(selectedGraphEvent.time_start)
                          : null,
                        end: selectedGraphEvent.time_end
                          ? new Date(selectedGraphEvent.time_end)
                          : null,
                      },
                      selectedGraphEvent.review_status,
                      selectedGraphEvent.validity_state,
                      temporalContext,
                    ),
                  )}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.assertions.start")}>
                  {businessTime(selectedGraphEvent.time_start)}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.assertions.end")}>
                  {businessTime(selectedGraphEvent.time_end)}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.temporal.timePrecision")}>
                  {selectedGraphEvent.time_precision || selectedGraphEvent.time_granularity || "—"}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.temporal.location")}>
                  {selectedGraphEvent.location_name || "—"}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.temporal.participants")} span={2}>
                  {selectedGraphEvent.participants.length
                    ? selectedGraphEvent.participants
                        .map((participant) => participant.name)
                        .join("、")
                    : "—"}
                </Descriptions.Item>
                {selectedGraphEvent.revision_no ? (
                  <Descriptions.Item label={t("reportGraph.temporal.revision")}>
                    #{selectedGraphEvent.revision_no}
                  </Descriptions.Item>
                ) : null}
                {selectedGraphEvent.change_type ? (
                  <Descriptions.Item label={t("reportGraph.temporal.changeType")}>
                    {selectedGraphEvent.change_type}
                  </Descriptions.Item>
                ) : null}
                {selectedGraphEvent.change_reason ? (
                  <Descriptions.Item label={t("reportGraph.temporal.changeReason")} span={2}>
                    {selectedGraphEvent.change_reason}
                  </Descriptions.Item>
                ) : null}
                <Descriptions.Item label={t("reportGraph.revisions.revision")}>
                  {selectedGraphEvent.revision_id || selectedTimelineItem?.revision_id || "—"}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.revisions.reportVersion")}>
                  {selectedGraphEvent.report_version_id ||
                    selectedTimelineItem?.report_version_id ||
                    "—"}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.revisions.extractionRun")} span={2}>
                  {selectedGraphEvent.extraction_run_id || "—"}
                </Descriptions.Item>
                {Object.keys(selectedGraphEvent.attributes || {}).length ? (
                  <Descriptions.Item label={t("reportGraph.entities.attributes")} span={2}>
                    <pre className={styles.codePanel}>
                      {JSON.stringify(selectedGraphEvent.attributes, null, 2)}
                    </pre>
                  </Descriptions.Item>
                ) : null}
              </Descriptions>
              <Space wrap style={{ marginTop: 12 }}>
                {[
                  ...(selectedGraphEvent.evidence_ids ?? []),
                  ...(selectedTimelineItem?.evidence_ids ?? []),
                ]
                  .filter((evidenceId, index, values) => values.indexOf(evidenceId) === index)
                  .slice(0, 5)
                  .map((evidenceId) => (
                    <Button
                      key={evidenceId}
                      size="small"
                      onClick={() => void openEvidence(evidenceId)}
                    >
                      {t("reportGraph.actions.evidence")} {evidenceId.slice(0, 8)}
                    </Button>
                  ))}
              </Space>
            </Card>
          ) : null}
        </Space>
      ),
    },
    {
      key: "review",
      label: t("reportGraph.tabs.review"),
      children: (
        <div className={styles.reviewWorkspace}>
          <Alert
            showIcon
            description={
              <Space direction="vertical" size={4}>
                <span>{t("reportGraph.review.policyEntity")}</span>
                <span>{t("reportGraph.review.policyAssertion")}</span>
                <span>{t("reportGraph.review.policyEvent")}</span>
                <Typography.Text type="secondary">
                  {t("reportGraph.review.policyNote")}
                </Typography.Text>
              </Space>
            }
            message={t("reportGraph.review.policyTitle")}
            type="info"
          />
          {batchReviewFailureState?.failures.length ? (
            <Alert
              showIcon
              action={
                <Space direction="vertical">
                  <Button
                    disabled={batchReviewSubmitting}
                    loading={batchReviewSubmitting}
                    type="primary"
                    onClick={() => {
                      setSelectedReviewItems(
                        batchReviewFailureState.failures.map((failure) => failure.item),
                      );
                      void submitBatchReview(
                        batchReviewFailureState.decision,
                        batchReviewFailureState.failures.map((failure) => failure.item),
                      );
                    }}
                  >
                    {t(
                      batchReviewFailureState.decision === "approve"
                        ? "reportGraph.review.batchRetryFailed"
                        : "reportGraph.review.batchRetryFailedReject",
                    )}
                  </Button>
                  <Button
                    disabled={batchReviewSubmitting}
                    type="text"
                    onClick={() => setBatchReviewFailureState(null)}
                  >
                    {t("reportGraph.actions.close")}
                  </Button>
                </Space>
              }
              description={
                <Space direction="vertical" size={6}>
                  <span>{t("reportGraph.review.batchFailedHint")}</span>
                  <div className={styles.batchReviewFailures}>
                    {batchReviewFailureState.failures.map((failure) => (
                      <Typography.Text
                        key={reviewSelectionKey(failure.item.targetType, failure.item.targetId)}
                      >
                        <Tag>{targetTypeLabel(failure.item.targetType)}</Tag>
                        {reviewTargetLabel(failure.item)}
                        <Typography.Text type="secondary"> · {failure.error}</Typography.Text>
                      </Typography.Text>
                    ))}
                  </div>
                </Space>
              }
              message={t("reportGraph.review.batchFailedTitle", {
                count: batchReviewFailureState.failures.length,
              })}
              type="warning"
            />
          ) : null}
          <Card
            className={`${styles.reviewApprovalPane} ${styles.reviewSectionStart}`}
            title={t("reportGraph.review.approvalBatchTitle")}
          >
            <Space wrap>
              <Checkbox
                checked={allApprovalSelected}
                disabled={
                  totalApprovalItems === 0 || reviewSelectionLoading || batchReviewSubmitting
                }
                indeterminate={selectedApprovalItems.length > 0 && !allApprovalSelected}
                onChange={(event) =>
                  void selectAllReviewItems(["entity", "assertion", "event"], event.target.checked)
                }
              >
                {t("reportGraph.review.selectAllApprovals")}
              </Checkbox>
              <Typography.Text type="secondary">
                {t("reportGraph.review.selectedCount", {
                  selected: selectedApprovalItems.length,
                  total: totalApprovalItems,
                })}
              </Typography.Text>
              <Button
                disabled={
                  selectedApprovalItems.length === 0 ||
                  reviewSelectionLoading ||
                  batchReviewSubmitting
                }
                loading={batchReviewSubmitting}
                type="primary"
                onClick={() => requestBatchReview("approve", selectedApprovalItems)}
              >
                {t("reportGraph.review.batchApprove")}
              </Button>
              <Button
                danger
                disabled={
                  selectedApprovalItems.length === 0 ||
                  reviewSelectionLoading ||
                  batchReviewSubmitting
                }
                onClick={() => requestBatchReview("reject", selectedApprovalItems)}
              >
                {t("reportGraph.review.batchReject")}
              </Button>
            </Space>
          </Card>
          <Card
            className={`${styles.reviewAlignmentPane} ${styles.reviewSectionStart}`}
            title={t("reportGraph.review.alignmentBatchTitle")}
          >
            <Space wrap>
              <Checkbox
                checked={allAlignmentSelected}
                disabled={
                  totalAlignmentItems === 0 || reviewSelectionLoading || batchReviewSubmitting
                }
                indeterminate={selectedAlignmentItems.length > 0 && !allAlignmentSelected}
                onChange={(event) =>
                  void selectAllReviewItems(
                    ["entity_alignment", "event_alignment"],
                    event.target.checked,
                  )
                }
              >
                {t("reportGraph.review.selectAllAlignments")}
              </Checkbox>
              <Typography.Text type="secondary">
                {t("reportGraph.review.selectedCount", {
                  selected: selectedAlignmentItems.length,
                  total: totalAlignmentItems,
                })}
              </Typography.Text>
              <Button
                disabled={
                  selectedAlignmentItems.length === 0 ||
                  reviewSelectionLoading ||
                  batchReviewSubmitting
                }
                loading={batchReviewSubmitting}
                type="primary"
                onClick={() => requestBatchReview("approve", selectedAlignmentItems, true)}
              >
                {t("reportGraph.review.alignmentBatchApprove")}
              </Button>
              <Button
                danger
                disabled={
                  selectedAlignmentItems.length === 0 ||
                  reviewSelectionLoading ||
                  batchReviewSubmitting
                }
                onClick={() => requestBatchReview("reject", selectedAlignmentItems, true)}
              >
                {t("reportGraph.review.alignmentBatchReject")}
              </Button>
            </Space>
          </Card>
          <Card
            className={styles.reviewApprovalPane}
            extra={
              <Checkbox
                checked={allSelectedForType("entity")}
                disabled={reviewEntityTotal === 0 || reviewSelectionLoading}
                indeterminate={partiallySelectedForType("entity")}
                onChange={(event) => void selectAllReviewItems(["entity"], event.target.checked)}
              >
                {t("reportGraph.review.selectAllCategory")}
              </Checkbox>
            }
            title={t("reportGraph.review.pendingEntities")}
          >
            <Space direction="vertical" className={styles.fullWidth}>
              {reviewEntities.length === 0 ? (
                <Typography.Text type="secondary">{t("reportGraph.review.empty")}</Typography.Text>
              ) : null}
              {reviewEntities.map((item) => (
                <Space key={item.id} wrap>
                  <Checkbox
                    checked={selectedReviewKeys.has(reviewSelectionKey("entity", item.id))}
                    onChange={(event) =>
                      toggleReviewSelection(
                        { targetType: "entity", targetId: item.id },
                        event.target.checked,
                      )
                    }
                  />
                  <Button type="link" onClick={() => void openEntity(item.id)}>
                    {item.canonical_name}
                  </Button>
                  <Tag>{entityTypeLabel(item.entity_type, displayLocale)}</Tag>
                  <Tag>{item.confidence.toFixed(2)}</Tag>
                  <Button onClick={() => void submitReview("entity", item.id, "approve")}>
                    {t("reportGraph.actions.approve")}
                  </Button>
                  <Button danger onClick={() => void submitReview("entity", item.id, "reject")}>
                    {t("reportGraph.actions.reject")}
                  </Button>
                </Space>
              ))}
              <Pagination
                current={reviewEntityPage}
                pageSize={20}
                showSizeChanger={false}
                total={reviewEntityTotal}
                onChange={(page) => {
                  setReviewEntityPage(page);
                  changeReviewPage({ entityPage: page });
                }}
              />
            </Space>
          </Card>
          <Card
            className={styles.reviewAlignmentPane}
            extra={
              <Space>
                <Checkbox
                  checked={allSelectedForType("entity_alignment")}
                  disabled={reviewEntityAlignments.total === 0 || reviewSelectionLoading}
                  indeterminate={partiallySelectedForType("entity_alignment")}
                  onChange={(event) =>
                    void selectAllReviewItems(["entity_alignment"], event.target.checked)
                  }
                >
                  {t("reportGraph.review.selectAllCategory")}
                </Checkbox>
                <Pagination
                  current={reviewEntityAlignmentPage}
                  pageSize={20}
                  showSizeChanger={false}
                  total={reviewEntityAlignments.total}
                  onChange={(page) => {
                    setReviewEntityAlignmentPage(page);
                    changeReviewPage({ entityAlignmentPage: page });
                  }}
                />
              </Space>
            }
            title={t("reportGraph.review.entityAlignments")}
          >
            {reviewEntityAlignments.entries.length === 0 ? (
              <Typography.Text type="secondary">{t("reportGraph.review.empty")}</Typography.Text>
            ) : (
              <EntityAlignmentReviewList
                entries={reviewEntityAlignments.entries}
                onKeepSeparate={(item) => {
                  const candidate = item.candidates.find(
                    (entry) => entry.candidate_entity_id !== item.source_entity.id,
                  );
                  if (candidate) {
                    void submitEntityAlignment(item, candidate.candidate_entity_id, "reject");
                  } else {
                    void submitReview("entity", item.source_entity.id, "approve");
                  }
                }}
                onMerge={(item, candidateEntityId) =>
                  void submitEntityAlignment(item, candidateEntityId, "approve")
                }
                onOpenEntity={(entityId) => void openEntity(entityId)}
                submittingIds={entityAlignmentSubmittingIds}
              />
            )}
          </Card>
          <Card
            className={styles.reviewApprovalPane}
            extra={
              <Checkbox
                checked={allSelectedForType("assertion")}
                disabled={reviewAssertionTotal === 0 || reviewSelectionLoading}
                indeterminate={partiallySelectedForType("assertion")}
                onChange={(event) => void selectAllReviewItems(["assertion"], event.target.checked)}
              >
                {t("reportGraph.review.selectAllCategory")}
              </Checkbox>
            }
            title={t("reportGraph.review.pendingAssertions")}
          >
            <Space direction="vertical" className={styles.fullWidth}>
              {reviewAssertions.length === 0 ? (
                <Typography.Text type="secondary">{t("reportGraph.review.empty")}</Typography.Text>
              ) : null}
              {reviewAssertions.map((item) => (
                <div key={item.id}>
                  <Space wrap>
                    <Checkbox
                      checked={selectedReviewKeys.has(reviewSelectionKey("assertion", item.id))}
                      onChange={(event) =>
                        toggleReviewSelection(
                          { targetType: "assertion", targetId: item.id },
                          event.target.checked,
                        )
                      }
                    />
                    <Typography.Text>
                      {item.subject_name} {item.predicate} {item.object_name}
                    </Typography.Text>
                    <Tag>{item.confidence.toFixed(3)}</Tag>
                    <Button onClick={() => void submitReview("assertion", item.id, "publish")}>
                      {t("reportGraph.actions.publish")}
                    </Button>
                    <Button
                      danger
                      onClick={() => void submitReview("assertion", item.id, "reject")}
                    >
                      {t("reportGraph.actions.reject")}
                    </Button>
                  </Space>
                  {item.review_policy ? (
                    <Space direction="vertical" size={2} style={{ marginTop: 4 }}>
                      <Typography.Text type="secondary">
                        {item.review_policy.primary_reason}
                      </Typography.Text>
                      {(item.review_policy.checks ?? []).map((check) => (
                        <Typography.Text
                          key={check.code}
                          type={check.passed ? "success" : "danger"}
                        >
                          {check.passed ? "✓" : "✕"} {check.label}：{check.message}
                        </Typography.Text>
                      ))}
                    </Space>
                  ) : null}
                </div>
              ))}
              <Pagination
                current={reviewAssertionPage}
                pageSize={20}
                showSizeChanger={false}
                total={reviewAssertionTotal}
                onChange={(page) => {
                  setReviewAssertionPage(page);
                  changeReviewPage({ assertionPage: page });
                }}
              />
            </Space>
          </Card>
          <Card
            className={`${styles.reviewApprovalPane} ${styles.reviewSectionEnd}`}
            extra={
              <Checkbox
                checked={allSelectedForType("event")}
                disabled={reviewEventTotal === 0 || reviewSelectionLoading}
                indeterminate={partiallySelectedForType("event")}
                onChange={(event) => void selectAllReviewItems(["event"], event.target.checked)}
              >
                {t("reportGraph.review.selectAllCategory")}
              </Checkbox>
            }
            title={t("reportGraph.review.pendingEvents")}
          >
            <Space direction="vertical" className={styles.fullWidth}>
              {reviewEvents.length === 0 ? (
                <Typography.Text type="secondary">{t("reportGraph.review.empty")}</Typography.Text>
              ) : null}
              {reviewEvents.map((item) => (
                <Space key={item.id} wrap>
                  <Checkbox
                    checked={selectedReviewKeys.has(reviewSelectionKey("event", item.id))}
                    onChange={(event) =>
                      toggleReviewSelection(
                        { targetType: "event", targetId: item.id },
                        event.target.checked,
                      )
                    }
                  />
                  <Typography.Text>{item.title}</Typography.Text>
                  <Tag>{item.event_type}</Tag>
                  <Typography.Text type="secondary">{reviewEventTime(item)}</Typography.Text>
                  <Button onClick={() => void submitReview("event", item.id, "approve")}>
                    {t("reportGraph.actions.approve")}
                  </Button>
                  <Button danger onClick={() => void submitReview("event", item.id, "reject")}>
                    {t("reportGraph.actions.reject")}
                  </Button>
                </Space>
              ))}
              <Pagination
                current={reviewEventPage}
                pageSize={20}
                showSizeChanger={false}
                total={reviewEventTotal}
                onChange={(page) => {
                  setReviewEventPage(page);
                  changeReviewPage({ eventPage: page });
                }}
              />
            </Space>
          </Card>
          <Card
            className={`${styles.reviewAlignmentPane} ${styles.reviewSectionEnd}`}
            extra={
              <Space>
                <Checkbox
                  checked={allSelectedForType("event_alignment")}
                  disabled={reviewEventAlignments.total === 0 || reviewSelectionLoading}
                  indeterminate={partiallySelectedForType("event_alignment")}
                  onChange={(event) =>
                    void selectAllReviewItems(["event_alignment"], event.target.checked)
                  }
                >
                  {t("reportGraph.review.selectAllCategory")}
                </Checkbox>
                <Pagination
                  current={reviewEventAlignmentPage}
                  pageSize={20}
                  showSizeChanger={false}
                  total={reviewEventAlignments.total}
                  onChange={(page) => {
                    setReviewEventAlignmentPage(page);
                    changeReviewPage({ eventAlignmentPage: page });
                  }}
                />
              </Space>
            }
            title={t("reportGraph.review.eventAlignments")}
          >
            <Space direction="vertical" className={styles.fullWidth}>
              {reviewEventAlignments.entries.length === 0 ? (
                <Typography.Text type="secondary">{t("reportGraph.review.empty")}</Typography.Text>
              ) : null}
              {reviewEventAlignments.entries.map((item) => (
                <Space key={item.id} wrap>
                  <Typography.Text>{item.source_event?.title ?? item.id}</Typography.Text>
                  <Typography.Text type="secondary">→</Typography.Text>
                  <Typography.Text>{item.target_event?.title ?? "—"}</Typography.Text>
                  <Tag color="blue">{item.score.toFixed(3)}</Tag>
                  <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
                    {item.rationale}
                  </Typography.Paragraph>
                  <Button onClick={() => void submitEventAlignment(item, "approve")}>
                    {t("reportGraph.actions.approve")}
                  </Button>
                  <Button danger onClick={() => void submitEventAlignment(item, "reject")}>
                    {t("reportGraph.actions.reject")}
                  </Button>
                </Space>
              ))}
            </Space>
          </Card>
        </div>
      ),
    },
    {
      key: "rules",
      label: t("reportGraph.tabs.rules"),
      children: (
        <ReportExtractionRulesPanel
          mode="agent"
          onChanged={() => void loadAll()}
          showModeTabs={false}
        />
      ),
    },
    {
      key: "lexicon",
      label: t("reportGraph.tabs.lexicon"),
      children: (
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          <Space>
            <Input.Search
              allowClear
              placeholder={t("reportGraph.lexicon.search")}
              value={termQuery}
              onChange={(event) => setTermQuery(event.target.value)}
              onSearch={() => {
                setTermPage(1);
                void reportGraphService
                  .listTerms({ q: termQuery, page: 1, pageSize: 20 })
                  .then(setTerms)
                  .catch((error) => showError("reportGraph.errors.load", error));
              }}
            />
            <Button type="primary" onClick={() => setTermOpen(true)}>
              {t("reportGraph.actions.createTerm")}
            </Button>
          </Space>
          <Table
            columns={termColumns}
            dataSource={terms.entries}
            pagination={{
              current: termPage,
              pageSize: 20,
              showSizeChanger: false,
              total: terms.total,
              onChange: (page) => {
                setTermPage(page);
                void reportGraphService
                  .listTerms({ q: termQuery, page, pageSize: 20 })
                  .then(setTerms)
                  .catch((error) => showError("reportGraph.errors.load", error));
              },
            }}
            rowKey="id"
            scroll={{ x: 1000 }}
          />
        </Space>
      ),
    },
    {
      key: "hardCases",
      label: t("reportGraph.tabs.hardCases"),
      children: (
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          <Button type="primary" onClick={() => setHardCaseOpen(true)}>
            {t("reportGraph.actions.addHardCase")}
          </Button>
          <Table
            columns={hardCaseColumns}
            dataSource={hardCases.entries}
            locale={{ emptyText: t("reportGraph.hardCase.empty") }}
            pagination={{
              current: hardCasePage,
              pageSize: 20,
              showSizeChanger: false,
              total: hardCases.total,
              onChange: (page) => {
                setHardCasePage(page);
                void reportGraphService
                  .listHardCases({ page, pageSize: 20 })
                  .then(setHardCases)
                  .catch((error) => showError("reportGraph.errors.load", error));
              },
            }}
            rowKey="id"
          />
        </Space>
      ),
    },
    {
      key: "sync",
      label: t("reportGraph.tabs.sync"),
      children: (
        <Space direction="vertical" size="large" className={styles.fullWidth}>
          <Alert showIcon message={t("reportGraph.sync.autoHint")} type="info" />
          <Row gutter={[12, 12]}>
            {(
              [
                ["pending", sync?.pending ?? 0],
                ["processing", sync?.processing ?? 0],
                ["failed", sync?.failed ?? 0],
                ["deadLetter", sync?.dead_letter ?? 0],
                ["synced", sync?.synced ?? 0],
                ["lag", sync?.lag_seconds ?? 0],
              ] satisfies Array<[string, number]>
            ).map(([key, value]) => (
              <Col key={key} xs={12} md={8} xl={4}>
                <Card>
                  <Statistic title={t(`reportGraph.sync.${key}`)} value={value} />
                </Card>
              </Col>
            ))}
          </Row>
          <Space wrap>
            <Button
              type="primary"
              onClick={() => {
                void reportGraphService
                  .processSync()
                  .then(() => {
                    message.success(t("reportGraph.sync.processed"));
                    return loadSync();
                  })
                  .catch((error) => showError("reportGraph.errors.action", error));
              }}
            >
              {t("reportGraph.actions.process")}
            </Button>
            <Button
              onClick={() => {
                void reportGraphService
                  .reconcile()
                  .then((result) =>
                    message.success(
                      result.consistent
                        ? t("reportGraph.sync.reconcileConsistent")
                        : t("reportGraph.sync.reconcileDrift", {
                            count: result.drift_count,
                          }),
                    ),
                  )
                  .catch((error) => showError("reportGraph.errors.action", error));
              }}
            >
              {t("reportGraph.actions.reconcile")}
            </Button>
            <Input
              addonBefore={t("reportGraph.sync.rebuildVersion")}
              value={projectionVersion}
              onChange={(event) => setProjectionVersion(event.target.value)}
            />
            <Button
              onClick={() => {
                void reportGraphService
                  .rebuild(projectionVersion)
                  .then(() => {
                    message.success(t("reportGraph.sync.rebuildDone"));
                    return loadSync();
                  })
                  .catch((error) => showError("reportGraph.errors.action", error));
              }}
            >
              {t("reportGraph.actions.rebuild")}
            </Button>
          </Space>
          <Card title={t("reportGraph.sync.projectionVersions")}>
            <Table
              columns={[
                {
                  title: t("reportGraph.sync.version"),
                  dataIndex: "version",
                },
                {
                  title: t("reportGraph.sync.storageVersion"),
                  dataIndex: "storage_version",
                  render: (value: string, record) => (
                    <Typography.Text code>
                      {value || String(record.summary?.storage_version || "—")}
                    </Typography.Text>
                  ),
                },
                {
                  title: t("reportGraph.sync.status"),
                  dataIndex: "status",
                  render: (value: string) => statusTag(value),
                },
                {
                  title: t("reportGraph.sync.resource"),
                  dataIndex: "resource_id",
                  render: (value: string) =>
                    value ? (
                      <Typography.Text code title={value}>
                        {value}
                      </Typography.Text>
                    ) : (
                      "-"
                    ),
                },
                {
                  title: t("reportGraph.sync.summary"),
                  dataIndex: "summary",
                  render: (value: Record<string, number>) =>
                    Object.entries(value ?? {})
                      .map(([key, count]) => `${key}: ${count}`)
                      .join(" · "),
                },
                {
                  title: t("reportGraph.sync.actions"),
                  key: "actions",
                  width: 240,
                  render: (_, record) => (
                    <Space>
                      <Button
                        disabled={!["ready", "inactive", "rolled_back"].includes(record.status)}
                        onClick={() => {
                          void reportGraphService
                            .activateProjectionVersion(record.id)
                            .then(() => loadSync())
                            .catch((error) => showError("reportGraph.errors.action", error));
                        }}
                      >
                        {t("reportGraph.actions.activate")}
                      </Button>
                      <Button
                        disabled={!["ready", "inactive", "rolled_back"].includes(record.status)}
                        onClick={() => {
                          void reportGraphService
                            .rollbackProjectionVersion(record.id)
                            .then(() => loadSync())
                            .catch((error) => showError("reportGraph.errors.action", error));
                        }}
                      >
                        {t("reportGraph.actions.rollback")}
                      </Button>
                    </Space>
                  ),
                },
              ]}
              dataSource={sync?.projection_versions ?? []}
              pagination={CLIENT_TABLE_PAGINATION}
              rowKey="id"
              size="small"
            />
          </Card>
          <Card title={t("reportGraph.sync.historyTitle")}>
            <Table
              columns={[
                {
                  title: t("reportGraph.sync.historyKind"),
                  dataIndex: "kind",
                  width: 110,
                  render: (value: string) => (
                    <Tag color={value === "rebuild" ? "purple" : "blue"}>
                      {t(`reportGraph.sync.historyKinds.${value}`, {
                        defaultValue: value,
                      })}
                    </Tag>
                  ),
                },
                {
                  title: t("reportGraph.sync.trigger"),
                  dataIndex: "trigger",
                  width: 150,
                  render: (value: string) =>
                    t(`reportGraph.sync.triggers.${value}`, {
                      defaultValue: value || "-",
                    }),
                },
                {
                  title: t("reportGraph.sync.status"),
                  dataIndex: "status",
                  width: 110,
                  render: (value: string) => statusTag(value),
                },
                {
                  title: t("reportGraph.sync.historyCounts"),
                  key: "counts",
                  render: (_, item) => (
                    <Space wrap size={4}>
                      <Tag>P {item.processed}</Tag>
                      <Tag color="green">S {item.succeeded}</Tag>
                      <Tag>K {item.skipped}</Tag>
                      {item.failed ? <Tag color="red">F {item.failed}</Tag> : null}
                      {item.deferred ? <Tag color="orange">D {item.deferred}</Tag> : null}
                    </Space>
                  ),
                },
                {
                  title: t("reportGraph.sync.startedAt"),
                  dataIndex: "started_at",
                  width: 180,
                  render: (value: string | null) => formatDateTimeYmdHms(value),
                },
                {
                  title: t("reportGraph.sync.finishedAt"),
                  dataIndex: "finished_at",
                  width: 180,
                  render: (value: string | null) => formatDateTimeYmdHms(value),
                },
                {
                  title: t("reportGraph.sync.error"),
                  dataIndex: "error",
                  ellipsis: true,
                },
              ]}
              dataSource={projectionHistory.entries}
              locale={{ emptyText: t("reportGraph.sync.noHistory") }}
              pagination={{
                current: projectionHistoryPage,
                pageSize: 20,
                showSizeChanger: false,
                total: projectionHistory.total,
                onChange: (page) => {
                  void loadProjectionHistory(page).catch((error) =>
                    showError("reportGraph.errors.load", error),
                  );
                },
              }}
              rowKey={(item) => `${item.kind}:${item.id}`}
              scroll={{ x: 1050 }}
              size="small"
            />
          </Card>
          <Card title={t("reportGraph.sync.failureReasons")}>
            <Table
              columns={[
                {
                  title: t("reportGraph.sync.failureType"),
                  dataIndex: "aggregate_type",
                  width: 130,
                },
                {
                  title: t("reportGraph.sync.failureOperation"),
                  dataIndex: "operation",
                  width: 110,
                },
                {
                  title: t("reportGraph.sync.failureError"),
                  dataIndex: "error",
                  render: (value: string) => (
                    <Typography.Text type="danger">{value}</Typography.Text>
                  ),
                },
                {
                  title: t("reportGraph.sync.failureCount"),
                  dataIndex: "count",
                  width: 90,
                },
                {
                  title: t("reportGraph.sync.failureLatest"),
                  dataIndex: "latest_at",
                  width: 180,
                  render: (value: string | null) => formatDateTimeYmdHms(value),
                },
              ]}
              dataSource={sync?.failure_details ?? []}
              locale={{ emptyText: t("reportGraph.sync.noFailures") }}
              pagination={CLIENT_TABLE_PAGINATION}
              rowKey={(record) => `${record.aggregate_type}:${record.operation}:${record.error}`}
              scroll={{ x: 860 }}
              size="small"
            />
          </Card>
          <Card title={t("reportGraph.sync.deadLetters")}>
            <Table
              columns={deadLetterColumns}
              dataSource={deadLetters.entries}
              pagination={{
                current: deadLetterPage,
                pageSize: 20,
                showSizeChanger: false,
                total: deadLetters.total,
                onChange: (page) => {
                  setDeadLetterPage(page);
                  void reportGraphService
                    .listDeadLetters({ page, pageSize: 20 })
                    .then(setDeadLetters)
                    .catch((error) => showError("reportGraph.errors.load", error));
                },
              }}
              rowKey="id"
              scroll={{ x: 850 }}
            />
          </Card>
        </Space>
      ),
    },
  ];

  if (spaces.length === 0 && !loading) {
    return <EmptyStatePanel title={t("reportGraph.space.required")} />;
  }

  const sourceTextContent = sourceTextReport?.text || t("reportGraph.sourcePreview.noText");
  const sourceUsesOcr = Boolean(sourceTextReport?.ocr_used);
  const sourceTextHasMore = Boolean(
    sourceTextReport?.truncated ||
    sourceTextReport?.char_truncated ||
    sourceTextReport?.next_chunk_start != null,
  );

  return (
    <section className={styles.page}>
      <div className={styles.intro}>
        <div>
          <Typography.Title level={2}>{t("reportGraph.title")}</Typography.Title>
          <Typography.Paragraph type="secondary">
            {t("reportGraph.description")}
          </Typography.Paragraph>
        </div>
        <Space wrap>
          <Typography.Text strong>{t("reportGraph.space.label")}</Typography.Text>
          <Select
            style={{ minWidth: 220 }}
            value={spaceId || undefined}
            placeholder={t("reportGraph.space.placeholder")}
            onChange={changeSpace}
            options={spaces.map((item) => ({ value: item.id, label: item.name }))}
          />
          <Typography.Text strong>{t("reportGraph.graphCollection.label")}</Typography.Text>
          <Select
            style={{ minWidth: 240 }}
            value={graphId || undefined}
            placeholder={t("reportGraph.graphCollection.placeholder")}
            onChange={changeGraph}
            options={graphCollections.map((item) => ({
              value: item.id,
              label: `${item.name} · v${item.current_version_number ?? 1} · ${item.report_count}`,
            }))}
          />
          <Button onClick={() => setGraphCollectionOpen(true)}>
            {t("reportGraph.graphCollection.create")}
          </Button>
          <Button
            disabled={!graphId}
            onClick={() =>
              void navigate(
                `/version-management?type=report_graph&graph=${encodeURIComponent(graphId)}`,
              )
            }
          >
            {t("reportGraph.graphCollection.versionManagement")}
          </Button>
          <Button onClick={() => void loadAll()}>{t("reportGraph.actions.refresh")}</Button>
        </Space>
      </div>
      {sync && sync.failed > 0 ? (
        <Alert
          action={
            <Space>
              <Button
                onClick={() => {
                  setActiveTab("sync");
                  void loadSync();
                }}
                size="small"
              >
                {t("reportGraph.sync.viewFailures")}
              </Button>
              <Button
                danger
                size="small"
                onClick={() => {
                  void reportGraphService
                    .processSync()
                    .then(() => {
                      message.success(t("reportGraph.sync.processed"));
                      return loadAll();
                    })
                    .catch((error) => showError("reportGraph.errors.action", error));
                }}
              >
                {t("reportGraph.sync.retryNow")}
              </Button>
            </Space>
          }
          description={t("reportGraph.sync.failureHint")}
          showIcon
          message={t("reportGraph.sync.needsAttention", {
            count: sync.failed,
            failed: sync.failed,
          })}
          type="error"
        />
      ) : sync && sync.pending + sync.processing > 0 ? (
        <Alert
          showIcon
          message={t("reportGraph.sync.inProgress", {
            count: sync.pending + sync.processing,
            pending: sync.pending + sync.processing,
          })}
          type="info"
        />
      ) : null}
      {loading && !capabilities ? (
        <Skeleton active />
      ) : (
        <Tabs
          activeKey={activeTab}
          items={tabs}
          onChange={(key) => {
            const tab = key as TabKey;
            setActiveTab(tab);
            if (tab === "reports") {
              void loadReports().catch((error) => showError("reportGraph.errors.load", error));
            }
            if (tab === "entities" || tab === "graph") {
              void loadEntities().catch((error) => showError("reportGraph.errors.load", error));
            }
            if (tab === "assertions") {
              void loadAssertions().catch((error) => showError("reportGraph.errors.load", error));
            }
            if (tab === "timeline") {
              void loadTimeline().catch((error) => showTemporalQueryError(error));
            }
            if (tab === "review") {
              void loadReview();
            }
            if (tab === "sync") {
              void loadSync();
            }
            if (tab === "lexicon") {
              void loadTerms();
            }
            if (tab === "hardCases") {
              void loadHardCases();
            }
          }}
        />
      )}

      <RevisionHistoryDrawer
        open={Boolean(revisionDrawer)}
        targetId={revisionDrawer?.targetId ?? ""}
        targetType={revisionDrawer?.targetType ?? "assertion"}
        title={revisionDrawer?.title ?? ""}
        onClose={() => setRevisionDrawer(null)}
        onEvidence={(evidenceId) => void openEvidence(evidenceId)}
      />

      <HistoricalFactDetailDrawer
        open={Boolean(historicalFact)}
        revisionId={historicalFact?.revisionId ?? ""}
        targetId={historicalFact?.targetId ?? ""}
        targetType={historicalFact?.targetType ?? "assertion"}
        title={historicalFact?.title ?? ""}
        onClose={() => setHistoricalFact(null)}
        onEvidence={(evidenceId) => void openEvidence(evidenceId)}
      />

      <EventReplacementModal
        event={selectedGraphEvent}
        open={eventReplacementOpen}
        onClose={() => setEventReplacementOpen(false)}
        onReplaced={() => {
          setSelectedGraphEvent(null);
          void refreshGraphWorkspace();
        }}
      />

      <Modal
        destroyOnHidden
        okText={t("reportGraph.graphCollection.create")}
        open={graphCollectionOpen}
        title={t("reportGraph.graphCollection.createTitle")}
        onCancel={() => setGraphCollectionOpen(false)}
        onOk={() => void submitGraphCollection()}
      >
        <Form form={graphCollectionForm} layout="vertical">
          <Form.Item
            label={t("reportGraph.graphCollection.name")}
            name="name"
            rules={[
              {
                required: true,
                message: t("reportGraph.graphCollection.nameRequired"),
              },
            ]}
          >
            <Input maxLength={160} placeholder={t("reportGraph.graphCollection.namePlaceholder")} />
          </Form.Item>
          <Form.Item label={t("reportGraph.graphCollection.description")} name="description">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Alert
            showIcon
            message={t("reportGraph.graphCollection.storageHint", {
              space: spaces.find((item) => item.id === spaceId)?.name ?? spaceId,
              database: spaces.find((item) => item.id === spaceId)?.database_label ?? "—",
            })}
            type="info"
          />
        </Form>
      </Modal>

      <Modal
        destroyOnHidden
        footer={
          <Space>
            <Button
              onClick={() =>
                sourceTextReport && void openReportSourceFile(sourceTextReport.report_id)
              }
            >
              {t("reportGraph.actions.openSource")}
            </Button>
            {sourceTextHasMore ? (
              <Button loading={sourceTextLoading} onClick={() => void loadMoreSourceText()}>
                {t("reportGraph.sourcePreview.loadMore")}
              </Button>
            ) : null}
            <Button type="primary" onClick={() => setSourceTextOpen(false)}>
              {t("reportGraph.actions.close")}
            </Button>
          </Space>
        }
        open={sourceTextOpen}
        title={t("reportGraph.sourcePreview.title", {
          title: sourceTextReport?.title || "",
        })}
        width={980}
        onCancel={() => setSourceTextOpen(false)}
      >
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          {sourceUsesOcr ? (
            <Alert message={t("reportGraph.sourcePreview.ocrApplied")} showIcon type="info" />
          ) : null}
          {sourceTextReport?.truncated || sourceTextReport?.char_truncated ? (
            <Alert
              showIcon
              description={t("reportGraph.sourcePreview.truncatedHint", {
                chunks: sourceTextReport.returned_chunks ?? 0,
                total: sourceTextReport.total_chunks ?? 0,
                chars: sourceTextReport.max_chars ?? SOURCE_TEXT_DEFAULT_MAX_CHARS,
              })}
              message={t("reportGraph.sourcePreview.truncated")}
              type="warning"
            />
          ) : null}
          <pre className={styles.sourceText}>{sourceTextContent}</pre>
        </Space>
      </Modal>

      <Drawer
        destroyOnHidden
        extra={
          selectedReport ? (
            <Button
              onClick={() => {
                setReportExportInitialIds([selectedReport.id]);
                setReportExportInitialReports([
                  {
                    id: selectedReport.id,
                    title: selectedReport.title,
                    versions: selectedReport.versions,
                  },
                ]);
                setReportExportOpen(true);
              }}
            >
              {t("reportGraph.export.action")}
            </Button>
          ) : null
        }
        open={Boolean(selectedReport)}
        title={t("reportGraph.reports.detailTitle")}
        width={960}
        onClose={() => setSelectedReport(null)}
      >
        {selectedReport ? (
          <Space direction="vertical" size="large" className={styles.fullWidth}>
            <ReportWarningDetails
              onOpenRules={() => setActiveTab("rules")}
              onRetry={() => {
                void retryReport(selectedReport);
              }}
              onReview={() => {
                setSelectedReport(null);
                setActiveTab("review");
                void loadReview();
              }}
              pendingReviewCount={selectedReport.pending_review_count}
              warnings={selectedReportWarnings}
            />
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label={t("reportGraph.reports.columns.title")}>
                {selectedReport.title}
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.reports.issuedAt")}>
                {businessTime(selectedReport.issued_at)}
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.reports.source")}>
                <Space>
                  <span>{selectedReport.source_uri || "—"}</span>
                  <Button onClick={() => void openReportSourceFile(selectedReport.id)}>
                    {t("reportGraph.actions.openSource")}
                  </Button>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.reports.classification")}>
                <Tag>
                  {t(
                    `reportGraph.reports.classifications.${
                      selectedReport.classification || "internal"
                    }`,
                    { defaultValue: selectedReport.classification || "-" },
                  )}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.reports.trace")} span={2}>
                {selectedReport.version
                  ? `${selectedReport.version.model_version} · ${selectedReport.version.prompt_version} · ${selectedReport.version.lexicon_version} · ${selectedReport.version.ontology_version}`
                  : "—"}
              </Descriptions.Item>
            </Descriptions>
            <Card title={t("reportGraph.reports.taskDetail")}>
              <Descriptions bordered column={2} size="small">
                <Descriptions.Item label={t("reportGraph.reports.initiator")}>
                  {selectedReport.owner_subject ||
                    selectedReport.issuer_or_owner ||
                    selectedReport.issuer ||
                    "—"}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.taskStatus")}>
                  {statusTag(selectedReport.parse_status)}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.currentStage")}>
                  {selectedReportRun?.stage
                    ? t(`reportGraph.reports.stages.${selectedReportRun.stage}`, {
                        defaultValue: selectedReportRun.stage,
                      })
                    : "—"}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.syncStatus")}>
                  {graphSyncStatusTag(selectedReport.graph_sync_status)}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.ruleSource")}>
                  {metadataText(
                    selectedReport.version?.parse_metadata?.rule_source ||
                      selectedReport.version?.parse_metadata?.rule_profile_id ||
                      selectedReport.version?.parse_metadata?.rule_selection ||
                      "—",
                  )}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.taskModel")}>
                  {selectedReportRun?.model_version || selectedReport.version?.model_version || "—"}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.pipeline")}>
                  {selectedReportRun?.pipeline_version ||
                    selectedReport.version?.pipeline_version ||
                    "—"}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.retryCount")}>
                  {selectedReportRun?.retry_count ?? 0}
                </Descriptions.Item>
                <Descriptions.Item label={t("reportGraph.reports.error")} span={2}>
                  {selectedReport.parse_error || selectedReportRun?.error_message || "—"}
                </Descriptions.Item>
              </Descriptions>
              {selectedReportRun && Object.keys(selectedReportRun.stage_status).length ? (
                <Table
                  columns={[
                    {
                      title: t("reportGraph.reports.currentStage"),
                      dataIndex: "stage",
                      render: (stage: string) =>
                        t(`reportGraph.reports.stages.${stage}`, {
                          defaultValue: stage,
                        }),
                    },
                    {
                      title: t("reportGraph.reports.taskStatus"),
                      dataIndex: "status",
                      render: (status: string) => statusTag(status),
                    },
                    { title: t("reportGraph.reports.error"), dataIndex: "error" },
                  ]}
                  dataSource={Object.entries(selectedReportRun.stage_status).map(
                    ([stage, state]) => ({
                      key: stage,
                      stage,
                      status: state.status || "—",
                      error: state.error || "—",
                    }),
                  )}
                  pagination={false}
                  size="small"
                  style={{ marginTop: 12 }}
                />
              ) : null}
            </Card>
            <Card title={t("reportGraph.reports.documentVersions")}>
              <Space direction="vertical" size="middle" className={styles.fullWidth}>
                <Table
                  columns={[
                    {
                      title: t("reportGraph.reports.versionNumber"),
                      dataIndex: "version_number",
                      render: (value: number, record) => (
                        <Space wrap>
                          <Tag color={record.is_current ? "green" : "default"}>v{value}</Tag>
                          <Tag color={record.status === "failed" ? "red" : undefined}>
                            {record.is_current
                              ? t("reportGraph.reports.currentVersion")
                              : record.status === "failed"
                                ? record.status
                                : record.status === "ready"
                                  ? t("reportGraph.reports.versionPendingActivation")
                                  : t("reportGraph.reports.supersededVersion")}
                          </Tag>
                        </Space>
                      ),
                    },
                    {
                      title: t("reportGraph.reports.versionFile"),
                      dataIndex: "original_name",
                      render: (value: string, record) => (
                        <Space direction="vertical" size={0}>
                          <Typography.Text>{value || "—"}</Typography.Text>
                          <Typography.Text code type="secondary">
                            {record.file_fingerprint.slice(0, 12)}
                          </Typography.Text>
                        </Space>
                      ),
                    },
                    {
                      title: t("reportGraph.reports.versionRelations"),
                      dataIndex: "relation_count",
                    },
                    {
                      title: t("reportGraph.reports.versionRuns"),
                      dataIndex: "run_count",
                    },
                    {
                      title: t("reportGraph.reports.versionCreated"),
                      dataIndex: "created_at",
                      render: (value: string) => formatDateTimeYmdHms(value),
                    },
                    {
                      title: t("reportGraph.sync.actions"),
                      key: "actions",
                      render: (_, record) => (
                        <Button
                          onClick={() => void openReportSourceFile(selectedReport.id, record.id)}
                          size="small"
                          type="link"
                        >
                          {t("reportGraph.actions.openSource")}
                        </Button>
                      ),
                    },
                  ]}
                  dataSource={selectedReport.versions}
                  pagination={CLIENT_TABLE_PAGINATION}
                  rowKey="id"
                  size="small"
                />
                <Divider style={{ margin: "4px 0" }} />
                <Typography.Title level={5} style={{ margin: 0 }}>
                  {t("reportGraph.reports.versionChanges")}
                </Typography.Title>
                {!selectedReport.version_changes.from_version_id ? (
                  <Typography.Text type="secondary">
                    {t("reportGraph.reports.firstVersionHint")}
                  </Typography.Text>
                ) : (
                  <>
                    <Space wrap>
                      <Tag color="green">
                        {t("reportGraph.reports.addedRelations")}：
                        {selectedReport.version_changes.added.length}
                      </Tag>
                      <Tag color="red">
                        {t("reportGraph.reports.removedRelations")}：
                        {selectedReport.version_changes.removed.length}
                      </Tag>
                      <Tag>
                        {t("reportGraph.reports.unchangedRelations", {
                          count: selectedReport.version_changes.unchanged_count,
                        })}
                      </Tag>
                    </Space>
                    <Row gutter={[16, 16]}>
                      <Col xs={24} lg={12}>
                        <Card size="small" title={t("reportGraph.reports.addedRelations")}>
                          {selectedReport.version_changes.added.length ? (
                            <Space direction="vertical" size={4}>
                              {selectedReport.version_changes.added.slice(0, 20).map((item) => (
                                <Typography.Text key={item.key}>
                                  {t("reportGraph.reports.relationChangeLine", {
                                    subject: item.subject,
                                    predicate: item.predicate,
                                    object: item.object,
                                  })}
                                </Typography.Text>
                              ))}
                            </Space>
                          ) : (
                            <Typography.Text type="secondary">—</Typography.Text>
                          )}
                        </Card>
                      </Col>
                      <Col xs={24} lg={12}>
                        <Card size="small" title={t("reportGraph.reports.removedRelations")}>
                          {selectedReport.version_changes.removed.length ? (
                            <Space direction="vertical" size={4}>
                              {selectedReport.version_changes.removed.slice(0, 20).map((item) => (
                                <Typography.Text key={item.key}>
                                  {t("reportGraph.reports.relationChangeLine", {
                                    subject: item.subject,
                                    predicate: item.predicate,
                                    object: item.object,
                                  })}
                                </Typography.Text>
                              ))}
                            </Space>
                          ) : (
                            <Typography.Text type="secondary">—</Typography.Text>
                          )}
                        </Card>
                      </Col>
                    </Row>
                  </>
                )}
              </Space>
            </Card>
            <Card title={t("reportGraph.reports.version")}>
              <Space direction="vertical" size="middle" className={styles.fullWidth}>
                {selectedReport.runs.length > 1 ? (
                  <Space wrap>
                    <Select
                      style={{ minWidth: 180 }}
                      value={compareLeft || undefined}
                      onChange={setCompareLeft}
                      options={selectedReport.runs.map((run) => ({
                        value: run.id,
                        label: `${formatDateTimeYmdHms(run.created_at)} · ${t(
                          `reportGraph.status.${run.status}`,
                          { defaultValue: run.status },
                        )}`,
                      }))}
                    />
                    <Select
                      style={{ minWidth: 180 }}
                      value={compareRight || undefined}
                      onChange={setCompareRight}
                      options={selectedReport.runs.map((run) => ({
                        value: run.id,
                        label: `${formatDateTimeYmdHms(run.created_at)} · ${t(
                          `reportGraph.status.${run.status}`,
                          { defaultValue: run.status },
                        )}`,
                      }))}
                    />
                    <Button
                      disabled={!compareLeft || !compareRight || compareLeft === compareRight}
                      onClick={() => {
                        void reportGraphService
                          .compareRuns(selectedReport.id, compareLeft, compareRight)
                          .then((result) =>
                            setComparison({
                              counts_delta: result.counts_delta,
                              differences: result.differences,
                            }),
                          )
                          .catch((error) => showError("reportGraph.errors.load", error));
                      }}
                    >
                      {t("reportGraph.actions.compare")}
                    </Button>
                  </Space>
                ) : null}
                <Table
                  columns={[
                    {
                      title: t("reportGraph.reports.runColumns.status"),
                      dataIndex: "status",
                      render: statusTag,
                    },
                    {
                      title: t("reportGraph.reports.runColumns.stage"),
                      dataIndex: "stage",
                      render: (stage: string) =>
                        stage
                          ? t(`reportGraph.reports.stages.${stage}`, {
                              defaultValue: stage,
                            })
                          : "—",
                    },
                    {
                      title: t("reportGraph.reports.runColumns.model"),
                      dataIndex: "model_version",
                    },
                    {
                      title: t("reportGraph.reports.runColumns.created"),
                      dataIndex: "created_at",
                      render: (value: string) => formatDateTimeYmdHms(value),
                    },
                  ]}
                  dataSource={selectedReport.runs}
                  pagination={CLIENT_TABLE_PAGINATION}
                  rowKey="id"
                  size="small"
                />
                {comparison ? (
                  <Space wrap>
                    {Object.entries(comparison.counts_delta).map(([key, value]) => (
                      <Tag color={value === 0 ? "default" : value > 0 ? "green" : "red"} key={key}>
                        {t(`reportGraph.reports.comparisonCounts.${key}`, {
                          defaultValue: key,
                        })}
                        : {value > 0 ? `+${value}` : value}
                      </Tag>
                    ))}
                    <Tag>
                      {t("reportGraph.reports.comparisonAssertions", {
                        added: comparison.differences.assertions_added.length,
                        removed: comparison.differences.assertions_removed.length,
                      })}
                    </Tag>
                  </Space>
                ) : null}
              </Space>
            </Card>
            <Card title={t("reportGraph.reports.chunks")}>
              <Space direction="vertical" className={styles.fullWidth}>
                {selectedReport.chunks.map((chunk) => (
                  <Card key={chunk.id} size="small" type="inner">
                    <Typography.Text type="secondary">
                      #{chunk.chunk_index} · {chunk.char_start}-{chunk.char_end} · p.
                      {chunk.page_start ?? "?"}
                    </Typography.Text>
                    <Typography.Paragraph ellipsis={{ rows: 6, expandable: true }}>
                      {chunk.text}
                    </Typography.Paragraph>
                  </Card>
                ))}
                <Pagination
                  current={reportChunkPage}
                  pageSize={selectedReport.section_page_size}
                  showSizeChanger={false}
                  total={selectedReport.section_totals.chunks}
                  onChange={(page) => void loadReportSection(selectedReport.id, "chunks", page)}
                />
              </Space>
            </Card>
            <Card title={t("reportGraph.reports.mentions")}>
              <Table
                columns={[
                  {
                    title: t("reportGraph.lexicon.surface"),
                    dataIndex: "surface_form",
                  },
                  { title: t("reportGraph.tabs.entities"), dataIndex: "entity_name" },
                  {
                    title: t("reportGraph.entities.type"),
                    dataIndex: "candidate_types",
                    render: (value: string[]) => value.join(" / "),
                  },
                  {
                    title: t("reportGraph.entities.columns.confidence"),
                    dataIndex: "confidence",
                    render: (value: number) => value.toFixed(2),
                  },
                  {
                    title: t("reportGraph.actions.evidence"),
                    key: "evidence",
                    render: (_: unknown, record) => (
                      <Button
                        disabled={!record.evidence}
                        onClick={() => record.evidence && void openEvidence(record.evidence.id)}
                      >
                        {t("reportGraph.actions.evidence")}
                      </Button>
                    ),
                  },
                ]}
                dataSource={selectedReport.mentions}
                pagination={{
                  current: reportMentionPage,
                  pageSize: selectedReport.section_page_size,
                  showSizeChanger: false,
                  total: selectedReport.section_totals.mentions,
                  onChange: (page) => void loadReportSection(selectedReport.id, "mentions", page),
                }}
                rowKey="id"
                size="small"
              />
            </Card>
            <Card title={t("reportGraph.reports.assertions")}>
              <Table
                columns={assertionColumns}
                dataSource={selectedReport.assertions}
                pagination={{
                  current: reportAssertionPage,
                  pageSize: selectedReport.section_page_size,
                  showSizeChanger: false,
                  total: selectedReport.section_totals.assertions,
                  onChange: (page) => void loadReportSection(selectedReport.id, "assertions", page),
                }}
                rowKey="id"
                scroll={{ x: 1000 }}
                size="small"
              />
            </Card>
            <Card title={t("reportGraph.reports.events")}>
              <Table
                columns={[
                  {
                    title: t("reportGraph.reports.eventColumns.title"),
                    dataIndex: "title",
                  },
                  {
                    title: t("reportGraph.reports.eventColumns.type"),
                    dataIndex: "event_type",
                  },
                  {
                    title: t("reportGraph.reports.eventColumns.time"),
                    dataIndex: "time_start",
                    render: (value: string | null) => businessTime(value),
                  },
                  {
                    title: t("reportGraph.reports.eventColumns.status"),
                    dataIndex: "review_status",
                    render: statusTag,
                  },
                ]}
                dataSource={selectedReport.events}
                pagination={{
                  current: reportEventPage,
                  pageSize: selectedReport.section_page_size,
                  showSizeChanger: false,
                  total: selectedReport.section_totals.events,
                  onChange: (page) => void loadReportSection(selectedReport.id, "events", page),
                }}
                rowKey="id"
                size="small"
              />
            </Card>
          </Space>
        ) : null}
      </Drawer>

      <Drawer
        destroyOnHidden
        extra={
          selectedEntity ? (
            <Space>
              <Button onClick={() => prepareEntityCorrection(selectedEntity)}>
                {t("reportGraph.actions.correctType")}
              </Button>
              <Button onClick={() => setMergeOpen(true)}>{t("reportGraph.actions.merge")}</Button>
              <Button onClick={() => setSplitOpen(true)}>{t("reportGraph.actions.split")}</Button>
              <Button
                danger
                onClick={() => {
                  setEntityDeleteTarget(selectedEntity);
                  setEntityDeleteReason("");
                  setEntityDeleteOpen(true);
                }}
              >
                {t("reportGraph.actions.delete")}
              </Button>
            </Space>
          ) : null
        }
        open={Boolean(selectedEntity)}
        title={t("reportGraph.entities.detailTitle")}
        width={820}
        onClose={() => setSelectedEntity(null)}
      >
        {selectedEntity ? (
          <Space direction="vertical" size="large" className={styles.fullWidth}>
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label={t("reportGraph.entities.columns.name")}>
                <Typography.Text
                  className={styles.entityCanonicalName}
                  copyable={{ text: selectedEntity.canonical_name }}
                  strong
                >
                  {selectedEntity.canonical_name}
                </Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.entities.type")}>
                <Tag>{entityTypeLabel(selectedEntity.entity_type, displayLocale)}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.entities.columns.aliases")} span={2}>
                <span className={styles.entityAliases}>
                  {selectedEntity.aliases.join("、") || "—"}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.entities.status")}>
                {statusTag(selectedEntity.status)}
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.entities.columns.confidence")}>
                {selectedEntity.confidence.toFixed(2)}
              </Descriptions.Item>
            </Descriptions>
            <Card title={t("reportGraph.entities.attributes")}>
              {selectedEntityAttributeRows.length === 0 ? (
                <Typography.Text type="secondary">
                  {t("reportGraph.entities.noAttributes")}
                </Typography.Text>
              ) : (
                <Table
                  columns={[
                    {
                      title: t("reportGraph.entities.attributeName"),
                      dataIndex: "name",
                      width: 180,
                      render: (value: string) => <Typography.Text code>{value}</Typography.Text>,
                    },
                    {
                      title: t("reportGraph.entities.attributeValue"),
                      dataIndex: "value",
                      render: (value: string) => (
                        <Typography.Paragraph
                          className={styles.attributeValue}
                          ellipsis={{ rows: 4, expandable: true }}
                        >
                          {value}
                        </Typography.Paragraph>
                      ),
                    },
                    {
                      title: t("reportGraph.actions.evidence"),
                      key: "evidence",
                      width: 260,
                      render: (_: unknown, record: EntityAttributeRow) =>
                        record.evidenceId ? (
                          <Space direction="vertical" size={0}>
                            <Button
                              size="small"
                              onClick={() => void openEvidence(record.evidenceId)}
                            >
                              {t("reportGraph.actions.evidence")}
                            </Button>
                            <Typography.Text type="secondary">{record.range}</Typography.Text>
                          </Space>
                        ) : record.evidence ? (
                          <Space direction="vertical" size={0}>
                            <Typography.Text>{record.evidence}</Typography.Text>
                            {record.range ? (
                              <Typography.Text type="secondary">{record.range}</Typography.Text>
                            ) : null}
                          </Space>
                        ) : (
                          "—"
                        ),
                    },
                  ]}
                  dataSource={selectedEntityAttributeRows}
                  pagination={CLIENT_TABLE_PAGINATION}
                  rowKey="key"
                  scroll={{ x: 760 }}
                  size="small"
                />
              )}
            </Card>
            <Card title={t("reportGraph.reports.mentions")}>
              <Table
                columns={[
                  {
                    title: t("reportGraph.lexicon.surface"),
                    dataIndex: "surface_form",
                  },
                  {
                    title: t("reportGraph.entities.mentionReport"),
                    dataIndex: "report_title",
                  },
                  {
                    title: t("reportGraph.entities.mentionCount"),
                    dataIndex: "mention_count",
                  },
                  {
                    title: t("reportGraph.entities.status"),
                    dataIndex: "status",
                    render: statusTag,
                  },
                  {
                    title: t("reportGraph.entities.columns.confidence"),
                    dataIndex: "confidence",
                    render: (value: number) => value.toFixed(2),
                  },
                  {
                    title: t("reportGraph.actions.evidence"),
                    key: "evidence",
                    render: (_: unknown, record) => (
                      <Space wrap>
                        {record.evidence.map((item: EvidenceView, index: number) => (
                          <Button
                            key={item.id}
                            size="small"
                            onClick={() => void openEvidence(item.id)}
                          >
                            {record.evidence.length > 1
                              ? `${t("reportGraph.actions.evidence")} ${index + 1}`
                              : t("reportGraph.actions.evidence")}
                          </Button>
                        ))}
                      </Space>
                    ),
                  },
                ]}
                dataSource={selectedEntityMentionGroups.map((item) => ({
                  confidence: item.confidence,
                  evidence: item.evidence,
                  key: item.key,
                  mention_count: item.mentionCount,
                  report_title: item.reportTitle,
                  status: item.status,
                  surface_form: item.surfaceForm,
                }))}
                pagination={CLIENT_TABLE_PAGINATION}
                rowKey="key"
                size="small"
              />
            </Card>
            {showEntityAlignmentReview ? (
              <Card title={t("reportGraph.review.entityAlignments")}>
                <Space direction="vertical" className={styles.fullWidth}>
                  <Alert
                    showIcon
                    description={t("reportGraph.entities.alignmentHelp")}
                    type="info"
                  />
                  <Table
                    columns={[
                      {
                        title: t("reportGraph.reports.alignmentColumns.candidate"),
                        dataIndex: "candidate_name",
                      },
                      {
                        title: t("reportGraph.reports.alignmentColumns.type"),
                        dataIndex: "candidate_type",
                      },
                      {
                        title: t("reportGraph.reports.alignmentColumns.score"),
                        dataIndex: "total_score",
                        render: (value: number) => value.toFixed(2),
                      },
                      {
                        title: t("reportGraph.reports.alignmentColumns.recall"),
                        dataIndex: "recall_source",
                      },
                      {
                        title: t("reportGraph.reports.alignmentColumns.actions"),
                        key: "actions",
                        render: (_: unknown, candidate) => (
                          <Button
                            disabled={entityAlignmentSubmittingIds.has(selectedEntity.id)}
                            loading={entityAlignmentSubmittingIds.has(selectedEntity.id)}
                            onClick={() => {
                              if (!selectedEntityAlignmentReviewItem) {
                                return;
                              }
                              void submitEntityAlignment(
                                selectedEntityAlignmentReviewItem,
                                candidate.candidate_entity_id,
                                "approve",
                              );
                            }}
                          >
                            {t("reportGraph.review.entityAlignmentMergeInto")}
                          </Button>
                        ),
                      },
                    ]}
                    dataSource={selectedEntityAlignmentCandidates}
                    pagination={CLIENT_TABLE_PAGINATION}
                    rowKey="id"
                    size="small"
                  />
                  <Button
                    danger
                    disabled={
                      !selectedEntityAlignmentReviewItem ||
                      selectedEntityAlignmentCandidates.length === 0 ||
                      entityAlignmentSubmittingIds.has(selectedEntity.id)
                    }
                    loading={entityAlignmentSubmittingIds.has(selectedEntity.id)}
                    onClick={() => {
                      if (
                        !selectedEntityAlignmentReviewItem ||
                        !selectedEntityAlignmentCandidates[0]
                      ) {
                        return;
                      }
                      void submitEntityAlignment(
                        selectedEntityAlignmentReviewItem,
                        selectedEntityAlignmentCandidates[0].candidate_entity_id,
                        "reject",
                      );
                    }}
                  >
                    {t("reportGraph.review.entityAlignmentKeepSeparate")}
                  </Button>
                </Space>
              </Card>
            ) : null}
            <Card title={t("reportGraph.reports.assertions")}>
              <Table
                columns={assertionColumns}
                dataSource={selectedEntity.assertions}
                pagination={{ pageSize: 10 }}
                rowKey="id"
                scroll={{ x: 1000 }}
                size="small"
              />
            </Card>
          </Space>
        ) : null}
      </Drawer>

      <Drawer
        destroyOnHidden
        open={Boolean(evidenceDetail)}
        title={t("reportGraph.actions.evidence")}
        width={680}
        onClose={() => setEvidenceDetail(null)}
      >
        {evidenceDetail ? (
          <Space direction="vertical" size="middle" className={styles.fullWidth}>
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label={t("reportGraph.evidence.report")}>
                {evidenceDetail.report.title}
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.evidence.page")}>
                {evidenceDetail.evidence.page_number ?? "—"}
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.evidence.paragraph")}>
                {evidenceDetail.evidence.paragraph_number ?? "—"}
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.evidence.characters")}>
                {evidenceDetail.evidence.char_start}-{evidenceDetail.evidence.char_end}
              </Descriptions.Item>
              <Descriptions.Item label={t("reportGraph.evidence.model")} span={2}>
                {evidenceDetail.evidence.extraction_model} ·{" "}
                {evidenceDetail.evidence.prompt_version}
              </Descriptions.Item>
            </Descriptions>
            <EvidenceSourceActions
              reportId={evidenceDetail.report.id}
              onOpenFile={(reportId) => void openReportSourceFile(reportId)}
              onOpenText={(reportId) => void openSourceText(reportId)}
            />
            <Card title={t("reportGraph.evidence.quote")}>
              <Typography.Paragraph>
                {evidenceDetail.evidence.quote.slice(0, TEXT_PREVIEW_MAX_CHARS)}
              </Typography.Paragraph>
            </Card>
            <Card title={t("reportGraph.evidence.sourceChunk")}>
              <Typography.Paragraph>
                {(evidenceDetail.chunk?.text ?? evidenceDetail.evidence.quote).slice(
                  0,
                  TEXT_PREVIEW_MAX_CHARS,
                )}
              </Typography.Paragraph>
            </Card>
          </Space>
        ) : null}
      </Drawer>

      <Modal
        destroyOnHidden
        open={mergeOpen}
        title={t("reportGraph.entities.mergeTitle")}
        onCancel={() => setMergeOpen(false)}
        onOk={() => void submitMerge()}
      >
        <Form form={mergeForm} layout="vertical">
          <Form.Item
            label={t("reportGraph.entities.targetEntityId")}
            name="targetEntityId"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label={t("reportGraph.entities.mergeReason")} name="reason">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        destroyOnHidden
        open={splitOpen}
        title={t("reportGraph.entities.splitTitle")}
        onCancel={() => setSplitOpen(false)}
        onOk={() => void submitSplit()}
      >
        <Form
          form={splitForm}
          initialValues={{ entityType: selectedEntity?.entity_type ?? "Other" }}
          layout="vertical"
        >
          <Form.Item
            label={t("reportGraph.entities.splitName")}
            name="canonicalName"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label={t("reportGraph.entities.splitType")}
            name="entityType"
            rules={[{ required: true }]}
          >
            <Select
              options={entityTypeOptions.map((value) => ({
                value,
                label: entityTypeLabel(value, displayLocale),
              }))}
            />
          </Form.Item>
          <Form.Item
            label={t("reportGraph.entities.mentionIds")}
            name="mentionIds"
            rules={[{ required: true }]}
          >
            <Input.TextArea rows={4} />
          </Form.Item>
          <Form.Item label={t("reportGraph.entities.splitReason")} name="reason">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        centered
        forceRender
        open={entityCorrectionOpen}
        styles={{ body: { maxHeight: "72vh", overflowY: "auto", paddingRight: 8 } }}
        title={t(
          entityEditTargetId
            ? "reportGraph.entities.editTitle"
            : "reportGraph.entities.correctTypeTitle",
        )}
        width={720}
        zIndex={1200}
        onCancel={() => {
          setEntityCorrectionOpen(false);
          setEntityEditTargetId("");
        }}
        onOk={() => void submitEntityCorrection()}
      >
        <Form form={entityCorrectionForm} layout="vertical">
          <Form.Item
            label={t("reportGraph.entities.entityName")}
            name="canonicalName"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input placeholder={t("reportGraph.entities.entityNamePlaceholder")} />
          </Form.Item>
          <Form.Item
            extra={t("reportGraph.entities.entityTypeHint")}
            label={t("reportGraph.entities.type")}
            name="entityType"
            rules={[{ required: true }]}
          >
            <AutoComplete
              filterOption={false}
              onBlur={() => setEntityCorrectionTypeOpen(false)}
              onFocus={() => setEntityCorrectionTypeOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === "Escape") {
                  setEntityCorrectionTypeOpen(false);
                }
              }}
              onSearch={(value) => setEntityCorrectionTypeOpen(entityTypeMatchesInput(value))}
              onSelect={() => setEntityCorrectionTypeOpen(false)}
              open={entityCorrectionTypeOpen}
              options={entityTypeOptions.map((value) => ({
                value: entityTypeLabel(value, displayLocale),
                label: entityTypeLabel(value, displayLocale),
              }))}
              placeholder={t("reportGraph.entities.entityTypePlaceholder")}
            />
          </Form.Item>
          <EntityAttributeEditor
            form={entityCorrectionForm}
            preservedCount={Object.keys(entityCorrectionPreservedAttributesRef.current).length}
          />
          <Form.Item label={t("reportGraph.entities.editReason")} name="reason">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        centered
        forceRender
        open={entityCreateOpen}
        styles={{ body: { maxHeight: "72vh", overflowY: "auto", paddingRight: 8 } }}
        title={t("reportGraph.entities.createTitle")}
        width={720}
        zIndex={1200}
        onCancel={() => setEntityCreateOpen(false)}
        onOk={() => void submitEntityCreate()}
      >
        <Form form={entityCreateForm} layout="vertical">
          <Form.Item
            label={t("reportGraph.entities.entityName")}
            name="canonicalName"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input placeholder={t("reportGraph.entities.entityNamePlaceholder")} />
          </Form.Item>
          <Form.Item
            extra={t("reportGraph.entities.entityTypeHint")}
            label={t("reportGraph.entities.type")}
            name="entityType"
            rules={[{ required: true }]}
          >
            <AutoComplete
              filterOption={false}
              onBlur={() => setEntityCreateTypeOpen(false)}
              onFocus={() => setEntityCreateTypeOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === "Escape") {
                  setEntityCreateTypeOpen(false);
                }
              }}
              onSearch={(value) => setEntityCreateTypeOpen(entityTypeMatchesInput(value))}
              onSelect={() => setEntityCreateTypeOpen(false)}
              open={entityCreateTypeOpen}
              options={entityTypeOptions.map((value) => ({
                value: entityTypeLabel(value, displayLocale),
                label: entityTypeLabel(value, displayLocale),
              }))}
              placeholder={t("reportGraph.entities.entityTypePlaceholder")}
            />
          </Form.Item>
          <EntityAttributeEditor form={entityCreateForm} />
          <Form.Item label={t("reportGraph.entities.createReason")} name="reason">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        confirmLoading={deletingEntity}
        okButtonProps={{
          danger: true,
          disabled: !entityDeleteReason.trim(),
        }}
        okText={t("reportGraph.actions.delete")}
        open={entityDeleteOpen}
        title={t("reportGraph.entities.deleteTitle", {
          name: entityDeleteTarget?.canonical_name || "",
        })}
        onCancel={() => {
          if (!deletingEntity) {
            setEntityDeleteOpen(false);
            setEntityDeleteTarget(null);
            setEntityDeleteReason("");
          }
        }}
        onOk={() => void submitEntityDelete()}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert message={t("reportGraph.entities.deleteHint")} showIcon type="warning" />
          <Input.TextArea
            onChange={(event) => setEntityDeleteReason(event.target.value)}
            placeholder={t("reportGraph.entities.deleteReason")}
            rows={3}
            value={entityDeleteReason}
          />
        </Space>
      </Modal>

      <Modal
        destroyOnHidden
        open={termOpen}
        title={t("reportGraph.lexicon.createTitle")}
        onCancel={() => setTermOpen(false)}
        onOk={() => void submitTerm()}
      >
        <Form
          form={termForm}
          initialValues={{
            entityType: "Other",
            scope: "default",
            confidence: 1,
            reviewStatus: "approved",
          }}
          layout="vertical"
        >
          <Form.Item
            label={t("reportGraph.lexicon.surface")}
            name="surfaceForm"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label={t("reportGraph.lexicon.meaning")}
            name="canonicalMeaning"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label={t("reportGraph.lexicon.entityType")} name="entityType">
            <Select
              options={(entityTypeOptions.length ? entityTypeOptions : ["Other"]).map((value) => ({
                value,
                label: entityTypeLabel(value, displayLocale),
              }))}
            />
          </Form.Item>
          <Form.Item label={t("reportGraph.lexicon.aliases")} name="aliases">
            <Input />
          </Form.Item>
          <Form.Item label={t("reportGraph.lexicon.abbreviations")} name="abbreviations">
            <Input />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label={t("reportGraph.lexicon.scope")} name="scope">
                <Input />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label={t("reportGraph.lexicon.confidence")} name="confidence">
                <InputNumber max={1} min={0} step={0.1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        destroyOnHidden
        open={hardCaseOpen}
        title={t("reportGraph.hardCase.title")}
        onCancel={() => setHardCaseOpen(false)}
        onOk={() => void submitHardCase()}
      >
        <Form form={hardCaseForm} initialValues={{ targetType: "entity" }} layout="vertical">
          <Form.Item
            label={t("reportGraph.hardCase.targetType")}
            name="targetType"
            rules={[{ required: true }]}
          >
            <Select
              options={["entity", "assertion", "event", "time", "lexicon"].map((value) => ({
                value,
                label: t(`reportGraph.hardCase.targetTypes.${value}`, {
                  defaultValue: value,
                }),
              }))}
            />
          </Form.Item>
          <Form.Item
            label={t("reportGraph.hardCase.targetId")}
            name="targetId"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label={t("reportGraph.hardCase.reportId")} name="reportId">
            <Input />
          </Form.Item>
          <Form.Item
            label={t("reportGraph.hardCase.reason")}
            name="reason"
            rules={[{ required: true }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item label={t("reportGraph.hardCase.notes")} name="notes">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item label={t("reportGraph.hardCase.tags")} name="tags">
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        centered
        forceRender
        open={correctionOpen}
        styles={{ body: { maxHeight: "72vh", overflowY: "auto", paddingRight: 8 } }}
        title={t(
          correctionMode === "create"
            ? "reportGraph.assertions.createTitle"
            : "reportGraph.assertions.editTitle",
        )}
        width={760}
        zIndex={1200}
        onCancel={() => setCorrectionOpen(false)}
        onOk={() => void submitCorrection()}
      >
        <Form form={correctionForm} layout="vertical">
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                label={t("reportGraph.assertions.subjectEntity")}
                name="subjectEntityId"
                rules={[{ required: true }]}
              >
                <Select
                  optionFilterProp="label"
                  options={correctionEntityOptions}
                  placeholder={t("reportGraph.assertions.subjectEntityPlaceholder")}
                  showSearch
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label={t("reportGraph.assertions.objectEntity")} name="objectEntityId">
                <Select
                  allowClear
                  optionFilterProp="label"
                  options={correctionEntityOptions}
                  placeholder={t("reportGraph.assertions.objectEntityPlaceholder")}
                  showSearch
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item
            label={t("reportGraph.assertions.predicate")}
            name="predicate"
            rules={[{ required: true }]}
          >
            <AutoComplete
              options={capabilities?.predicates.map((item) => ({
                value: item.name,
                label: item.name,
              }))}
              placeholder={t("reportGraph.assertions.predicatePlaceholder")}
            />
          </Form.Item>
          <Form.Item label={t("reportGraph.assertions.timeFields.occurred")} name="occurredAt">
            <DatePicker showTime style={{ width: "100%" }} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label={t("reportGraph.assertions.validFrom")} name="validFrom">
                <DatePicker showTime style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label={t("reportGraph.assertions.validTo")} name="validTo">
                <DatePicker showTime style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label={t("reportGraph.assertions.columns.stance")} name="modality">
                <Select
                  options={["actual", "planned", "possible", "reported", "denied", "negated"].map(
                    (value) => ({
                      value,
                      label: modalityLabel(value, displayLocale),
                    }),
                  )}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label={t("reportGraph.assertions.sourceStance")} name="sourceStance">
                <Select
                  options={[
                    "own_assessment",
                    "reported_by_other",
                    "claimed_by_opponent",
                    "historical_reference",
                    "unconfirmed",
                    "denied",
                  ].map((value) => ({
                    value,
                    label: sourceStanceLabel(value, displayLocale),
                  }))}
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label={t("reportGraph.assertions.confidence")} name="confidence">
            <InputNumber max={1} min={0} step={0.05} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            label={t(
              correctionMode === "create"
                ? "reportGraph.assertions.createReason"
                : "reportGraph.assertions.editReason",
            )}
            name="reason"
          >
            <Input.TextArea rows={2} />
          </Form.Item>
          {correctionMode === "edit" ? (
            <Form.Item name="swapDirection" valuePropName="checked">
              <Space>
                <Switch />
                <span>{t("reportGraph.assertions.swapDirection")}</span>
              </Space>
            </Form.Item>
          ) : null}
        </Form>
      </Modal>

      <Modal
        confirmLoading={deletingAssertion}
        okButtonProps={{
          danger: true,
          disabled:
            !assertionDeleteReason.trim() ||
            (assertionDeleteIds.length > 1 && !assertionDeleteAcknowledged),
        }}
        okText={t("reportGraph.actions.delete")}
        open={Boolean(assertionDeleteTarget)}
        title={t(
          assertionDeleteIds.length > 1
            ? "reportGraph.assertions.batchDeleteTitle"
            : "reportGraph.assertions.deleteTitle",
        )}
        onCancel={() => {
          if (!deletingAssertion) {
            setAssertionDeleteTarget(null);
            setAssertionDeleteIds([]);
            setAssertionDeleteReason("");
            setAssertionDeleteAcknowledged(false);
          }
        }}
        onOk={() => void submitAssertionDelete()}
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Alert
            message={t(
              assertionDeleteIds.length > 1
                ? "reportGraph.assertions.batchDeleteHint"
                : "reportGraph.assertions.deleteHint",
              { count: assertionDeleteIds.length || 1 },
            )}
            showIcon
            type="warning"
          />
          {assertionDeleteIds.length > 1 ? (
            <Checkbox
              checked={assertionDeleteAcknowledged}
              onChange={(event) => setAssertionDeleteAcknowledged(event.target.checked)}
            >
              {t("reportGraph.assertions.aggregateAcknowledge", {
                count: assertionDeleteIds.length,
              })}
            </Checkbox>
          ) : null}
          <Input.TextArea
            onChange={(event) => setAssertionDeleteReason(event.target.value)}
            placeholder={t("reportGraph.assertions.deleteReason")}
            rows={3}
            value={assertionDeleteReason}
          />
        </Space>
      </Modal>
      <ReportExportModal
        graphId={graphId || "default"}
        initialReports={reportExportInitialReports}
        initialReportIds={reportExportInitialIds}
        onClose={() => setReportExportOpen(false)}
        open={reportExportOpen}
      />
    </section>
  );
}

function splitCsv(value: unknown): string[] {
  if (typeof value !== "string") {
    return [];
  }
  return value
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
}
