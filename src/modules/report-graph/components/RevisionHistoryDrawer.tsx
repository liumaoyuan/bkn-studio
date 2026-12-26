/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  Alert,
  Button,
  Collapse,
  Drawer,
  Pagination,
  Space,
  Spin,
  Tag,
  Timeline,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { FactRevisionPage, FactRevisionView } from "@/modules/report-graph/types/report-graph";

const REVISION_PAGE_SIZE = 50;

type RevisionHistoryDrawerProps = {
  onClose: () => void;
  onEvidence: (evidenceId: string) => void;
  open: boolean;
  targetId: string;
  targetType: "assertion" | "event";
  title: string;
};

function revisionColor(revision: FactRevisionView) {
  if (revision.status === "withdrawn" || revision.change_type === "withdraw") {
    return "red";
  }
  if (revision.status === "superseded" || revision.change_type.includes("replacement")) {
    return "purple";
  }
  if (revision.change_type.includes("correct")) {
    return "orange";
  }
  return "blue";
}

export function RevisionHistoryDrawer({
  onClose,
  onEvidence,
  open,
  targetId,
  targetType,
  title,
}: RevisionHistoryDrawerProps) {
  const { t } = useTranslation();
  const [result, setResult] = useState<FactRevisionPage | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !targetId) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    const request =
      targetType === "assertion"
        ? reportGraphService.getAssertionRevisions(targetId, {
            page,
            pageSize: REVISION_PAGE_SIZE,
          })
        : reportGraphService.getEventRevisions(targetId, {
            page,
            pageSize: REVISION_PAGE_SIZE,
          });
    void request
      .then((next) => {
        if (!cancelled) {
          setResult(next);
        }
      })
      .catch((requestError: unknown) => {
        if (!cancelled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : t("reportGraph.revisions.loadFailed"),
          );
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
  }, [open, page, t, targetId, targetType]);

  useEffect(() => {
    setPage(1);
    setResult(null);
  }, [targetId, targetType]);

  return (
    <Drawer
      destroyOnHidden
      open={open}
      title={t("reportGraph.revisions.title", { name: title })}
      width={760}
      onClose={onClose}
    >
      <Spin spinning={loading}>
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <Typography.Paragraph type="secondary">
            {t("reportGraph.revisions.description")}
          </Typography.Paragraph>
          {error ? <Alert showIcon message={error} type="error" /> : null}
          {result && result.revisions.length === 0 ? (
            <Alert showIcon message={t("reportGraph.revisions.empty")} type="info" />
          ) : null}
          {result?.revisions.length ? (
            <Timeline
              items={result.revisions.map((revision) => ({
                color: revisionColor(revision),
                children: (
                  <Space direction="vertical" size={6} style={{ width: "100%" }}>
                    <Space wrap>
                      <Tag color={revisionColor(revision)}>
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
                      <Typography.Text type="secondary">
                        {dayjs(revision.asserted_at).format("YYYY-MM-DD HH:mm")}
                      </Typography.Text>
                    </Space>
                    {revision.changed_fields.length ? (
                      <Space wrap>
                        {revision.changed_fields.map((field) => (
                          <Tag key={field}>{field}</Tag>
                        ))}
                      </Space>
                    ) : null}
                    {revision.change_reason ? (
                      <Typography.Text>
                        {t("reportGraph.temporal.changeReason")}: {revision.change_reason}
                      </Typography.Text>
                    ) : null}
                    <Space wrap>
                      {revision.evidence_ids.slice(0, 5).map((evidenceId) => (
                        <Button
                          key={evidenceId}
                          size="small"
                          onClick={() => onEvidence(evidenceId)}
                        >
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
                      ghost
                      size="small"
                      items={[
                        {
                          key: "before",
                          label: t("reportGraph.revisions.before"),
                          children: (
                            <pre style={{ margin: 0, maxHeight: 260, overflow: "auto" }}>
                              {JSON.stringify(revision.before_snapshot, null, 2)}
                            </pre>
                          ),
                        },
                        {
                          key: "after",
                          label: t("reportGraph.revisions.after"),
                          children: (
                            <pre style={{ margin: 0, maxHeight: 260, overflow: "auto" }}>
                              {JSON.stringify(revision.after_snapshot, null, 2)}
                            </pre>
                          ),
                        },
                      ]}
                    />
                  </Space>
                ),
              }))}
            />
          ) : null}
          {result && result.total > REVISION_PAGE_SIZE ? (
            <Pagination
              current={result.page}
              pageSize={result.page_size}
              showSizeChanger={false}
              total={result.total}
              onChange={setPage}
            />
          ) : null}
        </Space>
      </Spin>
    </Drawer>
  );
}
