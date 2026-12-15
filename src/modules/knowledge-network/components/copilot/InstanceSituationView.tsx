/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  evidenceCenterPercent,
  type EvidenceBbox,
} from "@/modules/knowledge-network/services/instance-evidence";

import styles from "./InstanceSituationView.module.css";

export type SituationMarker = {
  activity: string;
  bbox: EvidenceBbox;
  currentFrame: boolean;
  id: string;
  label: string;
  nodeId: string;
};

type InstanceSituationViewProps = {
  backgroundImageUrl: string;
  frameLabel: string;
  markers: readonly SituationMarker[];
  observedShipCount: number;
  onSelectNode: (nodeId: string) => void;
  selectedNodeId?: string;
  totalShipCount: number;
};

export function InstanceSituationView({
  backgroundImageUrl,
  frameLabel,
  markers,
  observedShipCount,
  onSelectNode,
  selectedNodeId,
  totalShipCount,
}: InstanceSituationViewProps) {
  const { t } = useTranslation();
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [backgroundImageUrl]);

  return (
    <div className={styles.wrap}>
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
      </div>

      <div className={styles.viewport}>
        <div className={styles.stage}>
          {imageFailed ? (
            <div className={styles.noImage}>
              {t("knowledgeNetwork.instanceGraphEvidenceImageFailed")}
            </div>
          ) : (
            <img
              alt={frameLabel}
              className={styles.image}
              onError={() => setImageFailed(true)}
              src={backgroundImageUrl}
            />
          )}
          {markers.map((marker) => {
            const position = evidenceCenterPercent(marker.bbox);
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
    </div>
  );
}
