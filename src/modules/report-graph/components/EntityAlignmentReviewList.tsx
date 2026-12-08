/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Button, Space, Tag, Typography } from "antd";
import { useTranslation } from "react-i18next";

import styles from "@/modules/report-graph/components/EntityAlignmentReviewList.module.css";
import type { EntityAlignmentView } from "@/modules/report-graph/types/report-graph";

type EntityAlignmentReviewListProps = {
  entries: EntityAlignmentView[];
  submittingIds: Set<string>;
  onKeepSeparate: (item: EntityAlignmentView) => void;
  onMerge: (item: EntityAlignmentView, candidateEntityId: string) => void;
  onOpenEntity: (entityId: string) => void;
};

export function EntityAlignmentReviewList({
  entries,
  submittingIds,
  onKeepSeparate,
  onMerge,
  onOpenEntity,
}: EntityAlignmentReviewListProps) {
  const { t } = useTranslation();

  return (
    <Space direction="vertical" className={styles.list}>
      <Typography.Text type="secondary">
        {t("reportGraph.review.entityAlignmentHint")}
      </Typography.Text>
      {entries.map((item) => {
        const candidates = item.candidates.filter(
          (candidate) => candidate.candidate_entity_id !== item.source_entity.id,
        );
        const submitting = submittingIds.has(item.source_entity.id);
        return candidates.length === 0 ? (
          <Space key={item.source_entity.id} wrap>
            <Typography.Text>{item.source_entity.name}</Typography.Text>
            <Typography.Text type="secondary">
              {t("reportGraph.review.entityAlignmentNoCandidates")}
            </Typography.Text>
            <Button disabled={submitting} loading={submitting} onClick={() => onKeepSeparate(item)}>
              {t("reportGraph.review.entityAlignmentKeepSeparate")}
            </Button>
          </Space>
        ) : (
          <div key={item.source_entity.id} className={styles.group}>
            <div className={styles.groupHeader}>
              <Space wrap>
                <Typography.Text strong>{item.source_entity.name}</Typography.Text>
                <Tag>{item.source_entity.entity_type}</Tag>
                <Typography.Text type="secondary">
                  {t("reportGraph.review.entityAlignmentCandidateCount", {
                    count: candidates.length,
                  })}
                </Typography.Text>
              </Space>
              <Button
                danger
                disabled={submitting}
                loading={submitting}
                onClick={() => onKeepSeparate(item)}
              >
                {t("reportGraph.review.entityAlignmentKeepSeparate")}
              </Button>
            </div>
            <div className={styles.candidates}>
              {candidates.map((candidate) => (
                <Space key={candidate.id} wrap>
                  <Button type="link" onClick={() => onOpenEntity(candidate.candidate_entity_id)}>
                    {candidate.candidate_name}
                  </Button>
                  <Tag>{candidate.candidate_type}</Tag>
                  <Tag color="blue">{candidate.total_score.toFixed(2)}</Tag>
                  {item.decision?.selected_entity_id === candidate.candidate_entity_id ? (
                    <Tag color="green">{t("reportGraph.review.entityAlignmentRecommended")}</Tag>
                  ) : null}
                  <Typography.Text type="secondary" ellipsis>
                    {candidate.recall_source}
                  </Typography.Text>
                  <Button
                    disabled={submitting}
                    loading={submitting}
                    onClick={() => onMerge(item, candidate.candidate_entity_id)}
                  >
                    {t("reportGraph.review.entityAlignmentMergeInto")}
                  </Button>
                </Space>
              ))}
            </div>
          </div>
        );
      })}
    </Space>
  );
}
