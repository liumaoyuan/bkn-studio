/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  Alert,
  Button,
  Checkbox,
  Descriptions,
  Empty,
  Input,
  InputNumber,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  getKnowledgeNetworkObjectTypeDetail,
  getObjectTypeSampleData,
} from "@/modules/knowledge-network/services/object-type.service";
import { runKnowledgeNetworkRule } from "@/modules/knowledge-network/services/rule.service";
import type {
  ObjectTypeDetail,
  ObjectTypeResourcePreview,
} from "@/modules/knowledge-network/types/object-type";
import type {
  KnowledgeNetworkRule,
  RuleInstanceIdentity,
  RuleRunResult,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleRunModal.module.css";

type RuleRunModalProps = {
  networkId: string;
  open: boolean;
  rule: KnowledgeNetworkRule;
  onClose: () => void;
};

/** Stable key of one identity, used to drop repeated selections. */
function identityKey(identity: RuleInstanceIdentity) {
  return Object.keys(identity)
    .sort()
    .map((key) => `${key}=${String(identity[key])}`)
    .join("|");
}

function formatIdentity(identity: RuleInstanceIdentity) {
  return Object.entries(identity)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(", ");
}

export function RuleRunModal({ networkId, open, rule, onClose }: RuleRunModalProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [objectType, setObjectType] = useState<ObjectTypeDetail | null>(null);
  const [objectTypeLoading, setObjectTypeLoading] = useState(false);
  const [sample, setSample] = useState<ObjectTypeResourcePreview | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [sampleFailed, setSampleFailed] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [manualValues, setManualValues] = useState<Record<string, string>>({});
  const [manualIdentities, setManualIdentities] = useState<RuleInstanceIdentity[]>([]);
  const [traceLimit, setTraceLimit] = useState<number | null>(null);
  const [includeSource, setIncludeSource] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RuleRunResult>();

  const primaryKeys = useMemo(() => objectType?.primaryKeys ?? [], [objectType?.primaryKeys]);

  const identityFromRow = useCallback(
    (row: Record<string, unknown>): RuleInstanceIdentity | null => {
      const identity: RuleInstanceIdentity = {};
      for (const key of primaryKeys) {
        const value = row[key];
        if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
          return null;
        }
        if (value === "") {
          return null;
        }
        identity[key] = value;
      }
      return identity;
    },
    [primaryKeys],
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    setObjectType(null);
    setSample(null);
    setSampleFailed(false);
    setSelectedRowKeys([]);
    setManualValues({});
    setManualIdentities([]);
    setTraceLimit(null);
    setIncludeSource(false);
    setResult(undefined);
  }, [open, rule.id]);

  useEffect(() => {
    if (!open || !rule.objectTypeId) {
      return;
    }
    let cancelled = false;
    setObjectTypeLoading(true);
    void getKnowledgeNetworkObjectTypeDetail(networkId, rule.objectTypeId)
      .then((detail) => {
        if (!cancelled) {
          setObjectType(detail);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          void message.error(extractRequestErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) setObjectTypeLoading(false);
      });

    setSampleLoading(true);
    void getObjectTypeSampleData(networkId, rule.objectTypeId)
      .then((preview) => {
        if (!cancelled) {
          setSample(preview);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSample(null);
          setSampleFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setSampleLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [message, networkId, open, rule.objectTypeId]);

  const identities = useMemo(() => {
    const seen = new Set<string>();
    const collected: RuleInstanceIdentity[] = [];
    const push = (identity: RuleInstanceIdentity | null) => {
      if (!identity) {
        return;
      }
      const key = identityKey(identity);
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      collected.push(identity);
    };
    for (const rowKey of selectedRowKeys) {
      push(identityFromRow(sample?.rows[Number(rowKey)] ?? {}));
    }
    for (const identity of manualIdentities) {
      push(identity);
    }
    return collected;
  }, [identityFromRow, manualIdentities, sample?.rows, selectedRowKeys]);

  const canAddManual = primaryKeys.every((key) => manualValues[key]?.trim());

  const addManualIdentity = useCallback(() => {
    if (!canAddManual) {
      void message.error(t("knowledgeNetwork.ruleRunPrimaryKeyRequired"));
      return;
    }
    const identity: RuleInstanceIdentity = {};
    for (const key of primaryKeys) {
      identity[key] = manualValues[key].trim();
    }
    setManualIdentities((current) => {
      const known = new Set(current.map(identityKey));
      return known.has(identityKey(identity)) ? current : [...current, identity];
    });
    setManualValues({});
  }, [canAddManual, manualValues, message, primaryKeys, t]);

  const runRule = useCallback(async () => {
    if (identities.length === 0) {
      void message.error(t("knowledgeNetwork.ruleRunEmpty"));
      return;
    }
    setRunning(true);
    setResult(undefined);
    try {
      setResult(
        await runKnowledgeNetworkRule(
          networkId,
          rule.id,
          {
            includeSource: identities.length === 1 ? includeSource : undefined,
            instanceIdentities: identities,
            traceLimit: traceLimit ?? undefined,
          },
          { skipErrorToast: true },
        ),
      );
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setRunning(false);
    }
  }, [identities, includeSource, message, networkId, rule.id, t, traceLimit]);

  const sampleColumns = useMemo(() => {
    const columns = sample?.columns ?? [];
    const ordered = [
      ...columns.filter((column) => primaryKeys.includes(column.dataIndex)),
      ...columns.filter((column) => !primaryKeys.includes(column.dataIndex)),
    ];
    return ordered.map((column) => ({
      dataIndex: column.dataIndex,
      ellipsis: true,
      key: column.dataIndex,
      title: column.title || column.dataIndex,
    }));
  }, [primaryKeys, sample?.columns]);

  const disabled = rule.status !== "enabled";

  return (
    <Modal
      destroyOnHidden
      footer={
        <Space>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            disabled={disabled}
            loading={running}
            onClick={() => void runRule()}
            type="primary"
          >
            {t("knowledgeNetwork.ruleRunSubmit")}
          </Button>
        </Space>
      }
      onCancel={onClose}
      open={open}
      title={t("knowledgeNetwork.ruleRunTitle")}
      width={900}
    >
      {disabled ? (
        <Alert
          message={t("knowledgeNetwork.ruleRunNotEnabled")}
          showIcon
          style={{ marginBottom: 16 }}
          type="warning"
        />
      ) : null}

      {objectTypeLoading ? (
        <Spin />
      ) : primaryKeys.length === 0 ? (
        <Alert message={t("knowledgeNetwork.ruleRunNoPrimaryKey")} showIcon type="info" />
      ) : (
        <div className={styles.section}>
          <h4 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleRunSampleTitle")}</h4>
          {sampleLoading ? (
            <Spin />
          ) : sampleColumns.length === 0 || (sample?.rows.length ?? 0) === 0 ? (
            <Empty
              description={
                sampleFailed
                  ? t("knowledgeNetwork.ruleRunSampleLoadFailed")
                  : t("knowledgeNetwork.ruleRunSampleEmpty")
              }
            />
          ) : (
            <Table
              columns={sampleColumns}
              dataSource={sample?.rows ?? []}
              pagination={false}
              rowKey={(_row, index) => String(index)}
              rowSelection={{
                getCheckboxProps: (row) => ({ disabled: identityFromRow(row) === null }),
                onChange: (keys) => setSelectedRowKeys(keys.map(String)),
                selectedRowKeys,
              }}
              scroll={{ x: "max-content", y: 220 }}
              size="small"
            />
          )}

          <h4 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleRunManualTitle")}</h4>
          <div className={styles.primaryKeyRow}>
            {primaryKeys.map((key) => (
              <label className={styles.primaryKeyField} key={key}>
                <span className={styles.modeLabel}>
                  {t("knowledgeNetwork.ruleRunPrimaryKeyLabel", { key })}
                </span>
                <Input
                  onChange={(event) =>
                    setManualValues((current) => ({ ...current, [key]: event.target.value }))
                  }
                  value={manualValues[key] ?? ""}
                />
              </label>
            ))}
            <Button disabled={!canAddManual} onClick={addManualIdentity}>
              {t("knowledgeNetwork.ruleRunAddInstance")}
            </Button>
          </div>

          <div className={styles.identityRow}>
            <span className={styles.modeLabel}>
              {t("knowledgeNetwork.ruleRunSelectedInstances", { count: identities.length })}
            </span>
            <div className={styles.distribution}>
              {identities.map((identity) => (
                <Tag key={identityKey(identity)}>{formatIdentity(identity)}</Tag>
              ))}
            </div>
          </div>

          <div className={styles.primaryKeyRow}>
            <label className={styles.primaryKeyField}>
              <span className={styles.modeLabel}>
                {t("knowledgeNetwork.ruleRunTraceLimitLabel")}
              </span>
              <InputNumber
                min={0}
                onChange={(value) => setTraceLimit(value)}
                placeholder="20"
                value={traceLimit}
              />
            </label>
            {identities.length <= 1 ? (
              <Checkbox
                checked={includeSource}
                onChange={(event) => setIncludeSource(event.target.checked)}
              >
                {t("knowledgeNetwork.ruleRunIncludeSource")}
              </Checkbox>
            ) : null}
          </div>
        </div>
      )}

      {result ? (
        <div className={styles.resultSection}>
          <h4 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleRunResultTitle")}</h4>
          <div className={styles.summary}>
            <div className={styles.summaryItem}>
              <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleRunScanned")}</span>
              <span className={styles.summaryValue}>{result.scanned}</span>
            </div>
            <div className={styles.summaryItem}>
              <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleRunMatched")}</span>
              <span className={styles.summaryValue}>{result.matched}</span>
            </div>
            <div className={styles.summaryItem}>
              <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleRunDefaultValue")}</span>
              <span className={styles.summaryValue}>{result.defaultResult || "—"}</span>
            </div>
          </div>

          {result.instance ? (
            <Descriptions
              column={2}
              items={[
                {
                  key: "instance",
                  label: t("knowledgeNetwork.ruleRunInstance"),
                  children: result.instance.instanceDisplay || result.instance.instanceId || "—",
                },
                {
                  key: "conclusion",
                  label: t("knowledgeNetwork.ruleRunInstanceResult"),
                  children: (
                    <Tag>{result.instance.resultLabel || result.instance.result || "—"}</Tag>
                  ),
                },
                {
                  key: "matched",
                  label: t("knowledgeNetwork.ruleRunMatched"),
                  children: result.instance.matched ? "✓" : "—",
                },
                {
                  key: "branch",
                  label: t("knowledgeNetwork.ruleBranchColumn"),
                  children:
                    result.instance.branchIndex >= 0
                      ? result.instance.branchIndex + 1
                      : t("knowledgeNetwork.ruleRunDefaultBranch"),
                },
              ]}
              size="small"
            />
          ) : null}

          <div className={styles.distribution}>
            {Object.entries(result.resultCounts).map(([value, count]) => (
              <Tag key={`result-${value}`}>{`${value} × ${count}`}</Tag>
            ))}
            {Object.entries(result.branchCounts).map(([branch, count]) => (
              <Tag color="blue" key={`branch-${branch}`}>
                {`${branch === "-1" ? t("knowledgeNetwork.ruleRunDefaultBranch") : `#${Number(branch) + 1}`} × ${count}`}
              </Tag>
            ))}
          </div>

          {result.traceTruncated ? (
            <div className={styles.traceHint}>
              {t("knowledgeNetwork.ruleRunTraceTruncated", { shown: result.trace.length })}
            </div>
          ) : null}
          <div className={styles.traceHint}>
            {t("knowledgeNetwork.ruleRunTraceTotal", { total: result.traceTotal })}
          </div>

          {result.trace.length === 0 ? (
            <Empty description={t("knowledgeNetwork.ruleRunTraceEmpty")} />
          ) : (
            <Table
              columns={[
                {
                  dataIndex: "instanceDisplay",
                  key: "instanceDisplay",
                  title: t("knowledgeNetwork.ruleRunInstance"),
                  render: (value: string, record) => value || record.instanceId,
                },
                {
                  dataIndex: "matched",
                  key: "matched",
                  title: t("knowledgeNetwork.ruleRunMatched"),
                  render: (value: boolean) => (value ? "✓" : "—"),
                  width: 90,
                },
                {
                  key: "result",
                  title: t("knowledgeNetwork.ruleResultColumn"),
                  render: (_value, record) => record.resultLabel || record.result || "—",
                  width: 140,
                },
                {
                  dataIndex: "branchIndex",
                  key: "branchIndex",
                  title: t("knowledgeNetwork.ruleBranchColumn"),
                  render: (value: number) =>
                    value >= 0 ? value + 1 : t("knowledgeNetwork.ruleRunDefaultBranch"),
                  width: 100,
                },
              ]}
              dataSource={result.trace}
              pagination={{ pageSize: 10 }}
              rowKey="instanceId"
              size="small"
            />
          )}
        </div>
      ) : null}
    </Modal>
  );
}
