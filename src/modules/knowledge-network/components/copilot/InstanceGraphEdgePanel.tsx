/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { CloseOutlined, DeleteOutlined, EditOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import type {
  InstanceGraphEdge,
  InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";

import styles from "./InstanceGraphEdgePanel.module.css";

type InstanceGraphEdgePanelProps = {
  edge: InstanceGraphEdge;
  nodes: readonly InstanceGraphNode[];
  onClose: () => void;
  onDelete: (edgeId: string) => void;
  onEdit: (edgeId: string) => void;
};

export function InstanceGraphEdgePanel({
  edge,
  nodes,
  onClose,
  onDelete,
  onEdit,
}: InstanceGraphEdgePanelProps) {
  const { t } = useTranslation();
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const sourceLabel = nodeById.get(edge.source)?.label ?? edge.source;
  const targetLabel = nodeById.get(edge.target)?.label ?? edge.target;
  const manual = Boolean(edge.manual || edge.id.startsWith("manual:"));
  const statusClass = edge.manualEdited
    ? styles.manualEdited
    : manual
      ? styles.manual
      : styles.mapped;
  const statusText = edge.manualEdited
    ? t("knowledgeNetwork.instanceGraphRelationManualEdited")
    : manual
      ? t("knowledgeNetwork.instanceGraphRelationManual")
      : t("knowledgeNetwork.instanceGraphRelationMapped");

  return (
    <aside className={styles.panel}>
      <header className={styles.head}>
        <div className={styles.title}>{t("knowledgeNetwork.instanceGraphRelationDetails")}</div>
        <button
          aria-label={t("knowledgeNetwork.instanceGraphClose")}
          className={styles.close}
          onClick={onClose}
          type="button"
        >
          <CloseOutlined />
        </button>
      </header>

      <div className={styles.name}>{edge.name}</div>
      <div className={styles.route}>
        {sourceLabel} <span>→</span> {targetLabel}
      </div>
      <span className={statusClass}>{statusText}</span>

      <dl className={styles.meta}>
        <div>
          <dt>{t("knowledgeNetwork.instanceRelationPropsTitle")}</dt>
          <dd>{edge.relationTypeId}</dd>
        </div>
        <div>
          <dt>{t("knowledgeNetwork.instanceGraphValidity")}</dt>
          <dd>
            {edge.validFrom || edge.validTo
              ? `${edge.validFrom ?? "…"} → ${edge.validTo ?? "…"}`
              : t("knowledgeNetwork.instanceGraphNoValidity")}
          </dd>
        </div>
        <div>
          <dt>{t("knowledgeNetwork.instanceGraphEdgeId")}</dt>
          <dd className={styles.id}>{edge.id}</dd>
        </div>
      </dl>

      {manual ? (
        <div className={styles.actions}>
          <AppButton
            aria-label={t("knowledgeNetwork.instanceRelationEdit")}
            icon={<EditOutlined />}
            onClick={() => onEdit(edge.id)}
            size="small"
          >
            {t("knowledgeNetwork.instanceRelationEdit")}
          </AppButton>
          <AppButton
            aria-label={t("knowledgeNetwork.instanceRelationDelete")}
            danger
            icon={<DeleteOutlined />}
            onClick={() => onDelete(edge.id)}
            size="small"
          >
            {t("knowledgeNetwork.instanceRelationDelete")}
          </AppButton>
        </div>
      ) : (
        <p className={styles.hint}>{t("knowledgeNetwork.instanceGraphMappedReadOnly")}</p>
      )}
    </aside>
  );
}
