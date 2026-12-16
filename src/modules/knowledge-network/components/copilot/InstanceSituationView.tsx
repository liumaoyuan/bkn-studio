/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import { useTranslation } from "react-i18next";

import {
  ANNOTATION_CANVAS_HEIGHT,
  ANNOTATION_CANVAS_WIDTH,
  evidenceCenterPercent,
  type EvidenceBbox,
} from "@/modules/knowledge-network/services/instance-evidence";

import styles from "./InstanceSituationView.module.css";

export type SituationMarker = {
  activity: string;
  annotationHeight: number;
  annotationWidth: number;
  bbox: EvidenceBbox;
  currentFrame: boolean;
  id: string;
  label: string;
  nodeId: string;
};

type InstanceSituationViewProps = {
  annotationHeight?: number;
  annotationWidth?: number;
  backgroundImageUrl: string;
  canGoNext?: boolean;
  canGoPrevious?: boolean;
  frameLabel: string;
  imageHeight?: number;
  imageWidth?: number;
  markers: readonly SituationMarker[];
  observedShipCount: number;
  onNext?: () => void;
  onPlayPause?: () => void;
  onPrevious?: () => void;
  onSelectNode: (nodeId: string) => void;
  playing?: boolean;
  selectedNodeId?: string;
  totalShipCount: number;
};

const STAGE_RATIO = 1852 / 1760;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

export function InstanceSituationView({
  annotationHeight = ANNOTATION_CANVAS_HEIGHT,
  annotationWidth = ANNOTATION_CANVAS_WIDTH,
  backgroundImageUrl,
  canGoNext = false,
  canGoPrevious = false,
  frameLabel,
  imageHeight,
  imageWidth,
  markers,
  observedShipCount,
  onNext,
  onPlayPause,
  onPrevious,
  onSelectNode,
  playing = false,
  selectedNodeId,
  totalShipCount,
}: InstanceSituationViewProps) {
  const { t } = useTranslation();
  const [imageFailed, setImageFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [viewportSize, setViewportSize] = useState({ height: 0, width: 0 });
  const [view, setView] = useState({
    pan: { x: 0, y: 0 },
    zoom: 1,
  });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    panX: number;
    panY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const initializedRef = useRef(false);
  const hasKnownImageSize = imageWidth !== undefined && imageHeight !== undefined;

  useEffect(() => {
    setImageFailed(false);
  }, [backgroundImageUrl]);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return undefined;
    const update = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ height: rect.height, width: rect.width });
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (initializedRef.current || viewportSize.height === 0) return;
    initializedRef.current = true;
    const baseWidth = viewportSize.height * STAGE_RATIO;
    setView({
      pan: { x: 0, y: 0 },
      zoom: clampZoom(viewportSize.width / baseWidth),
    });
  }, [viewportSize]);

  useEffect(() => {
    if (!expanded) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpanded(false);
      } else if (event.key === " ") {
        event.preventDefault();
        onPlayPause?.();
      } else if (event.key === "ArrowLeft" && canGoPrevious) {
        event.preventDefault();
        onPrevious?.();
      } else if (event.key === "ArrowRight" && canGoNext) {
        event.preventDefault();
        onNext?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canGoNext, canGoPrevious, expanded, onNext, onPlayPause, onPrevious]);

  const clampPan = (pan: { x: number; y: number }, zoom: number): { x: number; y: number } => {
    if (viewportSize.height === 0) return pan;
    const scaledWidth = viewportSize.height * STAGE_RATIO * zoom;
    const scaledHeight = viewportSize.height * zoom;
    const maxX = Math.max(0, (scaledWidth - viewportSize.width) / 2);
    const maxY = Math.max(0, (scaledHeight - viewportSize.height) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, pan.x)),
      y: Math.max(-maxY, Math.min(maxY, pan.y)),
    };
  };

  const zoomBy = (delta: number, clientX?: number, clientY?: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const anchorX = clientX === undefined ? 0 : clientX - rect.left - rect.width / 2;
    const anchorY = clientY === undefined ? 0 : clientY - rect.top - rect.height / 2;
    setView((current) => {
      const zoom = clampZoom(current.zoom + delta);
      const worldX = (anchorX - current.pan.x) / current.zoom;
      const worldY = (anchorY - current.pan.y) / current.zoom;
      return {
        pan: clampPan(
          {
            x: anchorX - worldX * zoom,
            y: anchorY - worldY * zoom,
          },
          zoom,
        ),
        zoom,
      };
    });
  };

  const fitWidthZoom = () => {
    if (viewportSize.height === 0) return 1;
    return clampZoom(viewportSize.width / (viewportSize.height * STAGE_RATIO));
  };

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 0.2 : -0.2, event.clientX, event.clientY);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      panX: view.pan.x,
      panY: view.pan.y,
      startX: event.clientX,
      startY: event.clientY,
    };
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setView((current) => ({
      ...current,
      pan: clampPan(
        {
          x: drag.panX + event.clientX - drag.startX,
          y: drag.panY + event.clientY - drag.startY,
        },
        current.zoom,
      ),
    }));
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  return (
    <div className={`${styles.wrap} ${expanded ? styles.expanded : ""}`}>
      <div className={styles.legend}>
        <strong>{frameLabel}</strong>
        <span>
          {t("knowledgeNetwork.instanceGraphSituationObserved", {
            count: observedShipCount,
            total: totalShipCount,
          })}
        </span>
        <span className={styles.legendItem}>
          <i className={styles.currentDot} />
          {t("knowledgeNetwork.instanceGraphSituationLegendCurrent")}
        </span>
        <span className={styles.legendItem}>
          <i className={styles.persistedDot} />
          {t("knowledgeNetwork.instanceGraphSituationLegendPersisted")}
        </span>
        {expanded ? (
          <div className={styles.playbackControls}>
            <button disabled={!canGoPrevious} onClick={() => onPrevious?.()} type="button">
              {t("knowledgeNetwork.instanceGraphPreviousFrame")}
            </button>
            <button
              className={styles.playbackPrimary}
              onClick={() => onPlayPause?.()}
              type="button"
            >
              {playing
                ? t("knowledgeNetwork.instanceGraphTimePause")
                : t("knowledgeNetwork.instanceGraphTimePlay")}
            </button>
            <button disabled={!canGoNext} onClick={() => onNext?.()} type="button">
              {t("knowledgeNetwork.instanceGraphNextFrame")}
            </button>
          </div>
        ) : null}
      </div>

      <div
        className={`${styles.viewport} ${dragging ? styles.dragging : ""}`}
        data-testid="situation-viewport"
        onPointerCancel={endDrag}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onWheel={onWheel}
        ref={viewportRef}
      >
        <div
          className={styles.stageLayer}
          style={{
            transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.zoom})`,
          }}
        >
          <div
            className={styles.stage}
            style={{ aspectRatio: `${annotationWidth} / ${annotationHeight}` }}
          >
            {imageFailed ? (
              <div className={styles.noImage}>
                {t("knowledgeNetwork.instanceGraphEvidenceImageFailed")}
              </div>
            ) : (
              <img
                alt={frameLabel}
                className={styles.image}
                draggable={false}
                onError={() => setImageFailed(true)}
                src={backgroundImageUrl}
                style={
                  hasKnownImageSize
                    ? {
                        height: `${((imageHeight ?? annotationHeight) / annotationHeight) * 100}%`,
                        width: `${((imageWidth ?? annotationWidth) / annotationWidth) * 100}%`,
                      }
                    : undefined
                }
              />
            )}
            {markers.map((marker) => {
              const position = evidenceCenterPercent(marker.bbox, {
                height: marker.annotationHeight,
                width: marker.annotationWidth,
              });
              const selected = marker.nodeId === selectedNodeId;
              return (
                <button
                  aria-label={`${marker.label} · ${marker.activity}`}
                  className={`${styles.marker} ${
                    marker.currentFrame ? styles.currentMarker : styles.persistedMarker
                  } ${selected ? styles.selectedMarker : ""}`}
                  data-current-frame={marker.currentFrame || undefined}
                  key={marker.id}
                  onClick={() => onSelectNode(marker.nodeId)}
                  onPointerDown={(event) => event.stopPropagation()}
                  style={position}
                  title={`${marker.label} · ${marker.activity}`}
                  type="button"
                >
                  <span className={styles.markerDot} />
                  <span className={styles.markerLabel}>{marker.label}</span>
                  <span className={styles.markerActivity}>{marker.activity}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={styles.zoomControls}
          onPointerDown={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        >
          <button
            aria-label={t("knowledgeNetwork.instanceGraphSituationZoomOut")}
            onClick={() => zoomBy(-0.2)}
            type="button"
          >
            −
          </button>
          <span>{Math.round(view.zoom * 100)}%</span>
          <button
            aria-label={t("knowledgeNetwork.instanceGraphSituationZoomIn")}
            onClick={() => zoomBy(0.2)}
            type="button"
          >
            +
          </button>
          <button
            onClick={() => setView({ pan: { x: 0, y: 0 }, zoom: fitWidthZoom() })}
            type="button"
          >
            {t("knowledgeNetwork.instanceGraphSituationFitWidth")}
          </button>
          <button onClick={() => setView({ pan: { x: 0, y: 0 }, zoom: 1 })} type="button">
            {t("knowledgeNetwork.instanceGraphSituationFitAll")}
          </button>
          <button
            onClick={() => {
              initializedRef.current = false;
              setExpanded((current) => !current);
            }}
            type="button"
          >
            {expanded
              ? t("knowledgeNetwork.instanceGraphSituationCollapse")
              : t("knowledgeNetwork.instanceGraphSituationExpand")}
          </button>
        </div>
        <span className={styles.dragHint}>
          {expanded
            ? t("knowledgeNetwork.instanceGraphSituationKeyboardHint")
            : t("knowledgeNetwork.instanceGraphSituationZoomHint")}
        </span>
      </div>
    </div>
  );
}
