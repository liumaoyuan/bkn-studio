/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { SearchOutlined, LinkOutlined } from "@ant-design/icons";
import { Alert, App, Empty, Input, Modal, Spin, Tag, Typography } from "antd";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AppButton } from "@/framework/ui/common/AppButton";
import { editorError } from "../../components/instance-editor/instance-editor-error";
import type { InstanceGraphNode } from "../../services/instance-graph.service";
import {
  linkInstanceRelation,
  loadRelationTargets,
  saveRelation,
  type RelationCandidate,
  type RelationLinkTarget,
} from "../../services/instance-edit.service";
import styles from "./WorkspaceRelationEditor.module.css";

type Props = {
  networkId: string;
  relation: { relationTypeId: string; node: InstanceGraphNode; reverse?: boolean };
  nodes?: InstanceGraphNode[];
  onClose: () => void;
  onSaved: () => void;
};

function caption(name: string, code: string) {
  return name && name !== code ? `${name} · ${code}` : code || name;
}

export function WorkspaceRelationEditor({ networkId, relation, nodes, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const { node, relationTypeId, reverse } = relation;
  const [plan, setPlan] = useState<RelationLinkTarget>();
  const [rows, setRows] = useState<RelationCandidate[]>([]);
  const [selection, setSelection] = useState<RelationCandidate[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");

  const failure = useCallback((cause: unknown) => {
    const status = (cause as { response?: { status?: number } })?.response?.status;
    if (status === 403) return t("knowledgeNetwork.linkForbidden");
    if (status === 409) return t("knowledgeNetwork.linkStale");
    const text = editorError(cause);
    if (text.includes("RelationLinkUnsafeTable")) return t("knowledgeNetwork.linkUnsafe");
    if (text.includes("RelationLinkInvalidMapping")) return t("knowledgeNetwork.instanceEditorLinkUnmapped");
    if (text.includes("RelationLinkWriteRejected")) return t("knowledgeNetwork.linkRejected");
    if (text.includes("RelationLinkInvalidEndpoint")) return t("knowledgeNetwork.linkStale");
    return text;
  }, [t]);

  useEffect(() => {
    let active = true;
    void linkInstanceRelation(networkId, relationTypeId, node, reverse)
      .then((next) => { if (active) setPlan(next); })
      .catch((cause: unknown) => {
        if (active) {
          setError(failure(cause));
          setBusy(false);
        }
      });
    return () => { active = false; };
  }, [networkId, relationTypeId, node, reverse, failure]);

  useEffect(() => {
    if (!plan) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void loadRelationTargets(plan, node, query.trim(), page)
        .then((result) => {
          if (!active) return;
          setRows(result.rows);
          setMore(result.more);
        })
        .catch((cause: unknown) => {
          if (active) {
            setRows([]);
            setMore(false);
            setError(failure(cause));
          }
        })
        .finally(() => { if (active) setBusy(false); });
    }, query ? 250 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [plan, node, page, query, failure]);

  function browse(next: number, keyword = query) {
    if (page === next && keyword === query) return;
    setBusy(true);
    setError("");
    setQuery(keyword);
    setPage(next);
  }

  const local = plan?.write === "local";
  const bridge = plan?.write === "bridge";
  const multiple = !local && !plan?.unique;
  const unlink = !!selection[0]?.linked;
  const origin = plan ? caption(node.label, plan.local.primaryKeys.map((key) => node.row[key]).join(" / ")) : node.label;
  const identifier = (item: RelationCandidate) => caption(item.label, item.code);
  const reference = local ? plan?.target : plan?.local;
  const refFields = local ? plan?.remoteFields : plan?.localFields;
  const current = local ? plan?.localFields.map((key) => node.row[key]).filter((v) => v != null && v !== "").join(" / ") : "";
  function owner(code: string) {
    if (!code) return t("knowledgeNetwork.linkVacant");
    const found = nodes?.find((item) => item.objectTypeId === reference?.id &&
      refFields?.map((key) => item.row[key]).join(" / ") === code);
    return caption(found?.label ?? "", code);
  }

  function choose(item: RelationCandidate, checked: boolean) {
    setError("");
    if (saving) return;
    setSelection((selected) => {
      const remaining = selected.filter((entry) => entry.id !== item.id);
      return !checked ? remaining : multiple ? [...remaining, item] : [item];
    });
  }

  async function submit() {
    if (!plan || !selection.length || saving || busy) return;
    if (!review && (unlink || selection.length > 1 || selection.some((entry) => entry.previous))) {
      setReview(true);
      return;
    }
    setSaving(true);
    setError("");
    let completed = 0;
    try {
      for (const item of selection) {
        const result = await saveRelation(plan, node, item, unlink);
        completed++;
        if (result?.eventWarning) void message.warning(t("knowledgeNetwork.instanceEditorEventWarning"));
      }
      void message.success(t(unlink ? "knowledgeNetwork.linkRemoved" : "knowledgeNetwork.linkSaved", { count: completed }));
    } catch (cause) {
      const detail = failure(cause);
      if (!completed) {
        setSaving(false);
        setError(detail);
        return;
      }
      void message.error(t("knowledgeNetwork.linkPartial", {
        done: completed, total: selection.length, failed: identifier(selection[completed]), detail,
      }), 10);
    }
    onSaved();
    onClose();
  }

  const action = unlink ? "knowledgeNetwork.linkUnlink" : "knowledgeNetwork.instanceEditorLinkAdd";
  const changing = selection.some((item) => item.previous) && !unlink;
  return (
    <Modal
      open
      centered
      width={700}
      title={t("knowledgeNetwork.instanceEditorLinkTitle", { name: node.label })}
      closable={!saving}
      maskClosable={!saving}
      keyboard={!saving}
      onCancel={onClose}
      footer={
        <div className={styles.footer}>
          <Typography.Text type="secondary">
            {t("knowledgeNetwork.linkSelected", { count: selection.length })}
          </Typography.Text>
          <AppButton disabled={saving} onClick={() => review ? setReview(false) : onClose()}>
            {review ? t("knowledgeNetwork.linkBack") : t("common.cancel")}
          </AppButton>
          <AppButton type="primary" danger={unlink} loading={saving}
            disabled={busy || !selection.length || !plan} onClick={() => void submit()}>
            {review ? t("knowledgeNetwork.linkConfirm", { action: t(action) }) : t(action)}
          </AppButton>
        </div>
      }
    >
      <div className={styles.content}>
        {error && <Alert type="error" showIcon message={error} />}
        {!plan && busy && <Spin className={styles.loader} />}
        {plan && (
          <>
            <div className={styles.context}>
              <Tag color="blue" icon={<LinkOutlined />}>{plan.relationName}</Tag>
              <strong>{origin}</strong>
              <span>{plan.currentNodeIsSource ? "→" : "←"}</span>
              <span>{plan.target.name}</span>
              {!bridge && plan.schema && (
                <Typography.Text type="secondary" className={styles.writes}>
                  {t("knowledgeNetwork.linkWrites", {
                    name: plan.schema.objectTypeName,
                    fields: (local ? plan.localFields : plan.remoteFields)
                      .map((key) => plan.schema?.fields.find((field) => field.name === key)?.displayName || key)
                      .join(" / "),
                  })}
                </Typography.Text>
              )}
            </div>
            {review ? (
              <>
                <Alert showIcon type={unlink || changing ? "warning" : "info"}
                  message={t(unlink ? "knowledgeNetwork.linkRemoveWarning" : changing
                    ? "knowledgeNetwork.linkChangeWarning" : "knowledgeNetwork.linkReview")} />
                <div className={styles.list}>
                  {selection.map((item) => (
                    <div key={item.id} className={styles.change}>
                      <strong>{bridge ? plan.relationName : local ? origin : identifier(item)}</strong>
                      <span>{bridge ? origin : owner(item.previous)} {bridge ? "↔" : "→"}{" "}
                        {bridge ? identifier(item) : unlink ? t("knowledgeNetwork.linkVacant") : local ? identifier(item) : origin}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <Typography.Text type="secondary">
                  {bridge ? t("knowledgeNetwork.linkBridgeHint") :
                    local ? t("knowledgeNetwork.linkCurrent", { name: plan.target.name, value: owner(current ?? "") }) :
                      t("knowledgeNetwork.linkReverseHint", { name: plan.target.name, value: origin })}
                </Typography.Text>
                <Input allowClear disabled={saving} prefix={<SearchOutlined />} value={query}
                  placeholder={t("knowledgeNetwork.linkSearch", { name: plan.target.name })}
                  onChange={(e) => browse(1, e.target.value)} />
                <Spin spinning={busy}>
                  <div className={styles.list}>
                    {!rows.length && !busy && !error && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={t("knowledgeNetwork.linkEmpty")} />}
                    {rows.map((item, index) => {
                      const picked = selection.some((entry) => entry.id === item.id);
                      const disabled = busy || saving || item.unavailable || (item.linked && plan.required) ||
                        (multiple && !!selection.length && item.linked !== unlink);
                      return (
                        <label className={styles.row} key={item.id || index}
                          data-picked={picked} aria-disabled={disabled}>
                          <input type={multiple ? "checkbox" : "radio"} name="relation-candidate"
                            disabled={disabled} checked={picked}
                            onChange={(event) => choose(item, event.target.checked)} />
                          <span className={styles.identity}>
                            <strong>{item.label || item.code}</strong>
                            {item.code !== item.label && <Typography.Text type="secondary">{item.code}</Typography.Text>}
                          </span>
                          {item.unavailable ? <Tag>{t("knowledgeNetwork.linkUnavailable")}</Tag> :
                            item.linked ? <Tag color="green">{t("knowledgeNetwork.linkExisting")}</Tag> :
                            !local && !bridge ? <Typography.Text type={item.previous ? "warning" : "secondary"}>
                              {item.previous ? t("knowledgeNetwork.linkOwner", { value: owner(item.previous) }) : owner("")}
                            </Typography.Text> : null}
                        </label>
                      );
                    })}
                  </div>
                </Spin>
                <div className={styles.pager}>
                  <Typography.Text type="secondary">
                    {t(plan.required ? "knowledgeNetwork.linkRequired" : "knowledgeNetwork.linkUnlinkHint")}
                  </Typography.Text>
                  <AppButton size="small" aria-label={t("knowledgeNetwork.linkPrev")} disabled={page === 1 || busy || saving} onClick={() => browse(page - 1)}>‹</AppButton>
                  <span>{page}</span>
                  <AppButton size="small" aria-label={t("knowledgeNetwork.linkNext")} disabled={!more || busy || saving} onClick={() => browse(page + 1)}>›</AppButton>
                </div>
                {!!selection.length && (
                  <div className={styles.picks}>
                    {selection.map((item) => <Tag key={item.id} closable={!saving} onClose={() => choose(item, false)}>
                      {identifier(item)}
                    </Tag>)}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
