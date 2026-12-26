/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Form, Input, Modal, Pagination, Select, Space, Typography, message } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { EventView } from "@/modules/report-graph/types/report-graph";

type ReplacementValues = {
  evidenceIds?: string[];
  reason: string;
  replacementEventId: string;
};

const EVENT_SEARCH_PAGE_SIZE = 20;

type EventReplacementModalProps = {
  event: EventView | null;
  onClose: () => void;
  onReplaced: () => void;
  open: boolean;
};

export function EventReplacementModal({
  event,
  onClose,
  onReplaced,
  open,
}: EventReplacementModalProps) {
  const { t } = useTranslation();
  const [form] = Form.useForm<ReplacementValues>();
  const [candidates, setCandidates] = useState<EventView[]>([]);
  const [candidatePage, setCandidatePage] = useState(1);
  const [candidateTotal, setCandidateTotal] = useState(0);
  const [candidateQuery, setCandidateQuery] = useState("");
  const [selectedCandidate, setSelectedCandidate] = useState<EventView | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const searchTimerRef = useRef<number | null>(null);
  const requestIdRef = useRef(0);

  const loadCandidates = useCallback(
    async (query: string, page: number) => {
      const requestId = ++requestIdRef.current;
      setLoading(true);
      try {
        const result = await reportGraphService.listEvents({
          q: query || undefined,
          page,
          pageSize: EVENT_SEARCH_PAGE_SIZE,
        });
        if (requestId !== requestIdRef.current) {
          return;
        }
        setCandidates(result.entries.filter((item) => item.id !== event?.id));
        setCandidatePage(result.page);
        setCandidateTotal(result.total);
      } catch (error) {
        if (requestId === requestIdRef.current) {
          setCandidates([]);
          setCandidateTotal(0);
          message.error(
            t("reportGraph.errors.load", {
              message: error instanceof Error ? error.message : String(error),
            }),
          );
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [event?.id, t],
  );

  useEffect(() => {
    if (!open) {
      requestIdRef.current += 1;
      return;
    }
    requestIdRef.current += 1;
    form.resetFields();
    setCandidateQuery("");
    setCandidatePage(1);
    setCandidateTotal(0);
    setSelectedCandidate(null);
    void loadCandidates("", 1);
  }, [event?.id, form, loadCandidates, open]);

  useEffect(
    () => () => {
      if (searchTimerRef.current !== null) {
        window.clearTimeout(searchTimerRef.current);
      }
    },
    [],
  );

  const submit = async () => {
    if (!event) {
      return;
    }
    const values = await form.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    setSubmitting(true);
    try {
      await reportGraphService.replaceEvent({
        eventId: event.id,
        replacementEventId: values.replacementEventId,
        reason: values.reason,
        evidenceIds: values.evidenceIds,
      });
      message.success(t("reportGraph.revisions.replaced"));
      onReplaced();
      onClose();
    } catch (error) {
      message.error(
        t("reportGraph.revisions.replaceFailed", {
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      destroyOnHidden
      confirmLoading={submitting}
      okText={t("reportGraph.revisions.replaceConfirm")}
      open={open}
      title={t("reportGraph.revisions.replaceTitle", { name: event?.title ?? "" })}
      onCancel={onClose}
      onOk={() => void submit()}
    >
      <Form form={form} layout="vertical">
        <Form.Item
          label={t("reportGraph.revisions.replacementEvent")}
          name="replacementEventId"
          rules={[{ required: true }]}
        >
          <Select
            loading={loading}
            optionFilterProp="label"
            options={[
              ...(selectedCandidate &&
              !candidates.some((candidate) => candidate.id === selectedCandidate.id)
                ? [selectedCandidate]
                : []),
              ...candidates,
            ].map((candidate) => ({
              value: candidate.id,
              label: `${candidate.title} · ${candidate.event_type}`,
            }))}
            placeholder={t("reportGraph.revisions.replacementEventPlaceholder")}
            showSearch
            filterOption={false}
            onSearch={(query) => {
              setCandidateQuery(query);
              if (searchTimerRef.current !== null) {
                window.clearTimeout(searchTimerRef.current);
              }
              searchTimerRef.current = window.setTimeout(() => {
                void loadCandidates(query, 1);
              }, 300);
            }}
            onSelect={(value) => {
              const candidate = candidates.find((item) => item.id === value);
              setSelectedCandidate(candidate ?? null);
            }}
          />
          <Space direction="vertical" size={4} style={{ width: "100%", marginTop: 8 }}>
            <Typography.Text type="secondary">
              {t("reportGraph.revisions.eventSearchSummary", {
                count: candidates.length,
                total: candidateTotal,
              })}
            </Typography.Text>
            <Pagination
              current={candidatePage}
              pageSize={EVENT_SEARCH_PAGE_SIZE}
              showSizeChanger={false}
              total={candidateTotal}
              onChange={(page) => {
                void loadCandidates(candidateQuery, page);
              }}
            />
          </Space>
        </Form.Item>
        <Form.Item
          label={t("reportGraph.revisions.reason")}
          name="reason"
          rules={[{ required: true }]}
        >
          <Input.TextArea
            maxLength={4000}
            placeholder={t("reportGraph.revisions.reasonPlaceholder")}
            rows={4}
          />
        </Form.Item>
        <Form.Item label={t("reportGraph.revisions.evidence")} name="evidenceIds">
          <Select
            mode="multiple"
            options={(event?.evidence_ids ?? []).map((evidenceId) => ({
              value: evidenceId,
              label: evidenceId,
            }))}
            placeholder={t("reportGraph.revisions.evidencePlaceholder")}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
