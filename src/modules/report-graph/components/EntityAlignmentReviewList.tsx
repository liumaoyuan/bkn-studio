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
              {candidates.map((candidate) => {
                const policy = candidate.evidence.policy;
                const blockers = policy?.candidate_blockers ?? [];
                return (
                  <div key={candidate.id} className={styles.candidate}>
                    <Space wrap>
                      <Button
                        type="link"
                        onClick={() => onOpenEntity(candidate.candidate_entity_id)}
                      >
                        {candidate.candidate_name}
                      </Button>
                      <Tag>{candidate.candidate_type}</Tag>
                      <Tag color="blue">{candidate.total_score.toFixed(3)}</Tag>
                      {item.decision?.selected_entity_id === candidate.candidate_entity_id ? (
                        <Tag color="green">
                          {t("reportGraph.review.entityAlignmentRecommended")}
                        </Tag>
                      ) : null}
                      {blockers.length ? (
                        <Tag color="red">{t("reportGraph.review.hardConflict")}</Tag>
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
                    {policy ? (
                      <details className={styles.policyDetails}>
                        <summary>{t("reportGraph.review.entityAlignmentWhy")}</summary>
                        <div className={styles.policyGrid}>
                          <div>
                            <Typography.Text strong>
                              {t("reportGraph.review.entityAlignmentThresholds")}
                            </Typography.Text>
                            <Typography.Paragraph>
                              {t("reportGraph.review.entityAlignmentThresholdValues", {
                                auto: Number(policy.thresholds.auto).toFixed(3),
                                review: Number(policy.thresholds.review).toFixed(3),
                                margin: Number(policy.thresholds.min_margin).toFixed(3),
                                actualMargin: Number(policy.candidate_margin ?? 0).toFixed(3),
                              })}
                            </Typography.Paragraph>
                          </div>
                          <div>
                            <Typography.Text strong>
                              {t("reportGraph.review.entityAlignmentScoreParts")}
                            </Typography.Text>
                            <Typography.Paragraph>
                              {t("reportGraph.review.entityAlignmentScoreValues", {
                                lexical: Number(policy.score_breakdown?.lexical ?? 0).toFixed(3),
                                bm25: Number(policy.score_breakdown?.bm25 ?? 0).toFixed(3),
                                vector: Number(
                                  policy.score_breakdown?.character_hash_vector ?? 0,
                                ).toFixed(3),
                                phonetic: Number(policy.score_breakdown?.phonetic ?? 0).toFixed(3),
                                model: Number(policy.score_breakdown?.model ?? 0).toFixed(3),
                              })}
                            </Typography.Paragraph>
                          </div>
                        </div>
                        <Space direction="vertical" size={2}>
                          {(policy.checks ?? []).map((check) => (
                            <Typography.Text
                              key={check.code}
                              type={
                                check.status === "conflict"
                                  ? "danger"
                                  : check.status === "unavailable"
                                    ? "secondary"
                                    : "success"
                              }
                            >
                              {check.status === "conflict"
                                ? "✕"
                                : check.status === "unavailable"
                                  ? "○"
                                  : "✓"}{" "}
                              {check.label}：{check.message}
                              {check.incoming?.length || check.existing?.length
                                ? t("reportGraph.review.entityAlignmentCheckValues", {
                                    incoming: check.incoming?.join("、") || "—",
                                    existing: check.existing?.join("、") || "—",
                                  })
                                : ""}
                            </Typography.Text>
                          ))}
                        </Space>
                      </details>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </Space>
  );
}
