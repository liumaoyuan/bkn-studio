/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  evidenceBoxPercent,
  type InstanceEvidence,
} from "@/modules/knowledge-network/services/instance-evidence";

import styles from "./InstanceEvidenceCard.module.css";

type InstanceEvidenceCardProps = {
  evidence: InstanceEvidence;
  locationLabel: string;
  nodeLabel: string;
};

function displayTime(value: string): string {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : value;
}

export function InstanceEvidenceCard({
  evidence,
  locationLabel,
  nodeLabel,
}: InstanceEvidenceCardProps) {
  const { t } = useTranslation();
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [evidence.imageUrl]);

  return (
    <div className={styles.card}>
      <div className={styles.head}>
        <span className={styles.title}>{t("knowledgeNetwork.instanceGraphEvidenceTitle")}</span>
        <span className={styles.frame}>{evidence.frameId || "-"}</span>
      </div>

      <dl className={styles.meta}>
        <div>
          <dt>{t("knowledgeNetwork.instanceGraphEvidenceActivity")}</dt>
          <dd>{evidence.activity || "-"}</dd>
        </div>
        <div>
          <dt>{t("knowledgeNetwork.instanceGraphEvidenceMovement")}</dt>
          <dd>{evidence.movementState || "-"}</dd>
        </div>
        <div>
          <dt>{t("knowledgeNetwork.instanceGraphEvidenceLocation")}</dt>
          <dd>{evidence.subLocation || locationLabel || "-"}</dd>
        </div>
        <div>
          <dt>{t("knowledgeNetwork.instanceGraphEvidenceObservedAt")}</dt>
          <dd>{displayTime(evidence.observedAt)}</dd>
        </div>
        <div>
          <dt>{t("knowledgeNetwork.instanceGraphEvidenceConfidence")}</dt>
          <dd>{evidence.confidence === null ? "-" : evidence.confidence.toFixed(2)}</dd>
        </div>
      </dl>

      <div className={styles.viewport}>
        {imageFailed ? (
          <div className={styles.noImage}>
            {t("knowledgeNetwork.instanceGraphEvidenceImageFailed")}
          </div>
        ) : (
          <img
            alt={t("knowledgeNetwork.instanceGraphEvidenceTitle")}
            className={styles.image}
            onError={() => setImageFailed(true)}
            src={evidence.imageUrl}
          />
        )}
        {evidence.bbox && !imageFailed ? (
          <div
            className={styles.bbox}
            data-testid="instance-evidence-bbox"
            style={evidenceBoxPercent(evidence.bbox)}
          >
            <span>{nodeLabel}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
