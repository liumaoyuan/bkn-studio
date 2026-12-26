/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert, Button, Collapse, Drawer, Space, Spin, Tag, Typography } from "antd";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { FactRevisionView } from "@/modules/report-graph/types/report-graph";

type HistoricalFactDetailDrawerProps = {
  onClose: () => void;
  onEvidence: (evidenceId: string) => void;
  open: boolean;
  revisionId: string;
  targetId: string;
  targetType: "assertion" | "event";
  title: string;
};

export function HistoricalFactDetailDrawer({
  onClose,
  onEvidence,
  open,
  revisionId,
  targetId,
  targetType,
  title,
}: HistoricalFactDetailDrawerProps) {
  const { t } = useTranslation();
  const [revision, setRevision] = useState<FactRevisionView | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const loadFailedMessage = t("reportGraph.revisions.loadFailed");
  const snapshotNotFoundMessage = t("reportGraph.revisions.snapshotNotFound");

  useEffect(() => {
    if (!open || !targetId || !revisionId) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    setRevision(null);
    void reportGraphService
      .getFactRevision(targetType, targetId, revisionId)
      .then((result) => {
        if (!cancelled) {
          if (result) {
            setRevision(result);
          } else {
            setError(snapshotNotFoundMessage);
          }
        }
      })
      .catch((requestError: unknown) => {
        if (!cancelled) {
          setError(requestError instanceof Error ? requestError.message : loadFailedMessage);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadFailedMessage, open, revisionId, snapshotNotFoundMessage, targetId, targetType]);

  return (
    <Drawer
      destroyOnHidden
      open={open}
      title={t("reportGraph.revisions.snapshotTitle", { name: title })}
      width={720}
      onClose={onClose}
    >
      <Spin spinning={loading}>
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          {error ? <Alert showIcon message={error} type="error" /> : null}
          {revision ? (
            <>
              <Space wrap>
                <Tag color="purple">
                  {t("reportGraph.revisions.version", {
                    number: revision.revision_no,
                  })}
                </Tag>
                <Tag>
                  {revision.change_type
                    ? t(`reportGraph.revisions.changeTypes.${revision.change_type}`, {
                        defaultValue: revision.change_type,
                      })
                    : "—"}
                </Tag>
                <Tag>
                  {revision.status
                    ? t(`reportGraph.revisions.statuses.${revision.status}`, {
                        defaultValue: revision.status,
                      })
                    : "—"}
                </Tag>
              </Space>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 10,
                }}
              >
                {[
                  [t("reportGraph.revisions.revision"), revision.id],
                  [t("reportGraph.revisions.reportVersion"), revision.report_version_id || "—"],
                  [
                    t("reportGraph.temporal.assertedAt"),
                    dayjs(revision.asserted_at).format("YYYY-MM-DD HH:mm"),
                  ],
                  [
                    t("reportGraph.temporal.supersededAt"),
                    revision.superseded_at
                      ? dayjs(revision.superseded_at).format("YYYY-MM-DD HH:mm")
                      : "—",
                  ],
                  [t("reportGraph.temporal.changeReason"), revision.change_reason || "—"],
                ].map(([label, value]) => (
                  <div key={label}>
                    <Typography.Text type="secondary">{label}</Typography.Text>
                    <Typography.Paragraph style={{ margin: 0 }}>{value}</Typography.Paragraph>
                  </div>
                ))}
              </div>
              <Space wrap>
                <Typography.Text type="secondary">
                  {t("reportGraph.revisions.changedFields")}
                </Typography.Text>
                {revision.changed_fields.length
                  ? revision.changed_fields.map((field) => <Tag key={field}>{field}</Tag>)
                  : "—"}
              </Space>
              <Space wrap>
                {revision.evidence_ids.slice(0, 5).map((evidenceId) => (
                  <Button key={evidenceId} size="small" onClick={() => onEvidence(evidenceId)}>
                    {t("reportGraph.actions.evidence")} {evidenceId.slice(0, 8)}
                  </Button>
                ))}
                {revision.evidence_ids.length > 5 ? (
                  <Typography.Text type="secondary">
                    {t("reportGraph.temporal.moreEvidence", {
                      count: revision.evidence_ids.length - 5,
                    })}
                  </Typography.Text>
                ) : null}
              </Space>
              <Collapse
                items={[
                  {
                    key: "before",
                    label: t("reportGraph.revisions.before"),
                    children: (
                      <pre style={{ margin: 0, maxHeight: 280, overflow: "auto" }}>
                        {JSON.stringify(revision.before_snapshot, null, 2)}
                      </pre>
                    ),
                  },
                  {
                    key: "after",
                    label: t("reportGraph.revisions.after"),
                    children: (
                      <pre style={{ margin: 0, maxHeight: 280, overflow: "auto" }}>
                        {JSON.stringify(revision.after_snapshot, null, 2)}
                      </pre>
                    ),
                  },
                ]}
              />
            </>
          ) : null}
        </Space>
      </Spin>
    </Drawer>
  );
}
