/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from "react";

import {
  clearDataIngestionSpace,
  setDataIngestionGraph,
  setDataIngestionSpace,
} from "@/modules/data-ingestion/services/data-ingestion.service";
import {
  REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT,
  reportGraphService,
} from "@/modules/report-graph/services/report-graph.service";
import type {
  ReportGraphCollection,
  ReportGraphSpace,
} from "@/modules/report-graph/types/report-graph";
import {
  WorkspaceScopeContext,
  type WorkspaceScopeValue,
} from "@/modules/report-graph/context/workspace-scope-context";

function rememberedSpaceId() {
  if (typeof window === "undefined") {
    return "";
  }
  return (
    window.localStorage.getItem("report-graph.active-space") ||
    window.localStorage.getItem("data-ingestion.active-space") ||
    ""
  );
}

export function WorkspaceScopeProvider({ children }: PropsWithChildren) {
  const [spaces, setSpaces] = useState<ReportGraphSpace[]>([]);
  const [graphCollections, setGraphCollections] = useState<ReportGraphCollection[]>([]);
  const [spaceId, setSpaceId] = useState(rememberedSpaceId);
  const [graphId, setGraphId] = useState("");
  const [loadingSpaces, setLoadingSpaces] = useState(true);
  const [loadingGraphs, setLoadingGraphs] = useState(false);
  const [spacesReloadToken, setSpacesReloadToken] = useState(0);
  const [graphsReloadToken, setGraphsReloadToken] = useState(0);
  const [error, setError] = useState("");

  const selectSpace = useCallback((next: string) => {
    reportGraphService.setActiveSpace(next);
    setDataIngestionSpace(next);
    setSpaceId(next);
    setGraphId("");
    setGraphCollections([]);
    setDataIngestionGraph("");
  }, []);

  const selectGraph = useCallback((next: string) => {
    reportGraphService.setActiveGraph(next);
    setDataIngestionGraph(next);
    setGraphId(next);
  }, []);

  const addGraphCollection = useCallback(
    (collection: ReportGraphCollection) => {
      setGraphCollections((current) => [
        ...current.filter((item) => item.id !== collection.id),
        collection,
      ]);
      selectGraph(collection.id);
    },
    [selectGraph],
  );

  const refreshSpaces = useCallback(() => {
    setSpacesReloadToken((current) => current + 1);
  }, []);

  const refreshGraphs = useCallback(() => {
    setGraphsReloadToken((current) => current + 1);
  }, []);

  useEffect(() => {
    const handleCollectionsChanged = () => refreshGraphs();
    const handleWindowFocus = () => refreshGraphs();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshGraphs();
      }
    };
    window.addEventListener(
      REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT,
      handleCollectionsChanged,
    );
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener(
        REPORT_GRAPH_COLLECTIONS_CHANGED_EVENT,
        handleCollectionsChanged,
      );
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange,
      );
    };
  }, [refreshGraphs]);

  useEffect(() => {
    let cancelled = false;
    const remembered = rememberedSpaceId();
    if (remembered) {
      reportGraphService.setActiveSpace(remembered);
      setDataIngestionSpace(remembered);
      setSpaceId(remembered);
    }
    setLoadingSpaces(true);
    setError("");
    void reportGraphService
      .listSpaces()
      .then((items) => {
        if (cancelled) {
          return;
        }
        setSpaces(items);
        const saved = rememberedSpaceId();
        const next = items.some((item) => item.id === saved) ? saved : items[0]?.id || "";
        setSpaceId(next);
        if (next) {
          reportGraphService.setActiveSpace(next);
          setDataIngestionSpace(next);
        } else {
          reportGraphService.setActiveSpace("");
          clearDataIngestionSpace();
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingSpaces(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [spacesReloadToken]);

  useEffect(() => {
    if (!spaceId || loadingSpaces) {
      return;
    }
    let cancelled = false;
    setLoadingGraphs(true);
    void reportGraphService
      .listGraphCollections()
      .then((items) => {
        if (cancelled) {
          return;
        }
        const remembered = reportGraphService.rememberedGraphId();
        const next =
          items.find((item) => item.id === remembered)?.id ||
          items.find((item) => item.is_default)?.id ||
          items[0]?.id ||
          "";
        setGraphCollections(items);
        selectGraph(next);
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingGraphs(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [graphsReloadToken, loadingSpaces, selectGraph, spaceId]);

  const value = useMemo<WorkspaceScopeValue>(
    () => ({
      spaces,
      graphCollections,
      spaceId,
      graphId,
      loadingSpaces,
      loadingGraphs,
      error,
      selectSpace,
      selectGraph,
      addGraphCollection,
      refreshSpaces,
      refreshGraphs,
    }),
    [
      addGraphCollection,
      error,
      graphCollections,
      graphId,
      loadingGraphs,
      loadingSpaces,
      refreshGraphs,
      refreshSpaces,
      selectGraph,
      selectSpace,
      spaceId,
      spaces,
    ],
  );

  return <WorkspaceScopeContext.Provider value={value}>{children}</WorkspaceScopeContext.Provider>;
}
