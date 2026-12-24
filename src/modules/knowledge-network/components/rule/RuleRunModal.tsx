/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { fixedActionLabel } from "../../lib/fixed-action";
import {
  Alert,
  Button,
  Checkbox,
  Descriptions,
  Empty,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { RuleActionPreview } from "@/modules/knowledge-network/components/rule/RuleActionPreview";
import { RuleExecutionResult } from "@/modules/knowledge-network/components/rule/RuleExecutionResult";
import { ruleBranchSubjects } from "@/modules/knowledge-network/lib/rule-action";
import {
  getKnowledgeNetworkObjectType,
  getKnowledgeNetworkObjectTypeDetail,
  getObjectTypeSampleData,
} from "@/modules/knowledge-network/services/object-type.service";
import {
  executeKnowledgeNetworkRule,
  runKnowledgeNetworkRule,
} from "@/modules/knowledge-network/services/rule.service";
import type {
  ObjectTypeDetail,
  ObjectTypeResourcePreview,
} from "@/modules/knowledge-network/types/object-type";
import type {
  KnowledgeNetworkRule,
  RuleActionPreview as RuleActionPreviewValue,
  RuleExecuteResult,
  RuleInstanceIdentity,
  RuleRunResult,
  RuleRunTraceEntry,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleRunModal.module.css";

/** Trial mode is read-only; execute mode applies every matched branch action for real. */
export type RuleRunMode = "trial" | "execute";

type RuleRunModalProps = {
  mode: RuleRunMode;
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

/** One-line action preview for the trace table; the full preview is shown for single runs. */
function traceActionSummary(
  action: RuleActionPreviewValue | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
) {
  if (!action) {
    return t("knowledgeNetwork.ruleRunNoAction");
  }
  switch (action.kind) {
    case "text":
      return action.text || "—";
    case "create_object":
      return action.objectTypeId || "—";
    case "execute_operation":
      return action.targetType === "function"
        ? action.function?.toolName || action.function?.toolId || "—"
        : fixedActionLabel(action.actionTypeId, t);
    case "update_property":
      return `${t("knowledgeNetwork.ruleActionKindUpdateProperty")} × ${
        action.updateTotal ?? action.updates?.length ?? 0
      }`;
    default:
      return "—";
  }
}

export function RuleRunModal({ mode, networkId, open, rule, onClose }: RuleRunModalProps) {
  const { t } = useTranslation();
  const { message, modal } = useAppServices();
  const executeMode = mode === "execute";
  const objectTypeIds = useMemo(() => ruleBranchSubjects(rule.branches), [rule.branches]);
  const [objectTypeNames, setObjectTypeNames] = useState<Record<string, string>>({});
  const [selectedObjectTypeId, setSelectedObjectTypeId] = useState("");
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
  const [executeResult, setExecuteResult] = useState<RuleExecuteResult>();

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
    setSelectedObjectTypeId(objectTypeIds.length === 1 ? objectTypeIds[0] : "");
    setObjectType(null);
    setSample(null);
    setSampleFailed(false);
    setSelectedRowKeys([]);
    setManualValues({});
    setManualIdentities([]);
    setTraceLimit(null);
    setIncludeSource(false);
    setResult(undefined);
    setExecuteResult(undefined);
  }, [objectTypeIds, open, rule.id, mode]);

  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    for (const objectTypeId of objectTypeIds) {
      if (objectTypeNames[objectTypeId]) {
        continue;
      }
      void getKnowledgeNetworkObjectType(networkId, objectTypeId)
        .then((record) => {
          if (!cancelled && record) {
            setObjectTypeNames((current) => ({ ...current, [objectTypeId]: record.name }));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [networkId, objectTypeIds, objectTypeNames, open]);

  useEffect(() => {
    if (!open || !selectedObjectTypeId) {
      return;
    }
    let cancelled = false;

    setSelectedRowKeys([]);
    setManualValues({});
    setManualIdentities([]);
    setResult(undefined);
    setExecuteResult(undefined);
    setObjectType(null);

    setObjectTypeLoading(true);
    void getKnowledgeNetworkObjectTypeDetail(networkId, selectedObjectTypeId)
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
    void getObjectTypeSampleData(networkId, selectedObjectTypeId)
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
  }, [message, networkId, open, selectedObjectTypeId]);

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
            objectTypeId: selectedObjectTypeId,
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
  }, [identities, includeSource, message, networkId, rule.id, selectedObjectTypeId, traceLimit]);

  const executeRule = useCallback(async () => {
    setRunning(true);
    setExecuteResult(undefined);
    try {
      const next = await executeKnowledgeNetworkRule(
        networkId,
        rule.id,
        {
          instanceIdentities: identities,
          objectTypeId: selectedObjectTypeId,
        },
        { skipErrorToast: true },
      );
      setExecuteResult(next);
      void message.success(t("knowledgeNetwork.ruleExecuteSubmitted"));
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setRunning(false);
    }
  }, [identities, message, networkId, rule.id, selectedObjectTypeId, t]);

  const submitRule = useCallback(() => {
    if (!selectedObjectTypeId) {
      void message.error(t("knowledgeNetwork.ruleRunObjectTypeRequired"));
      return;
    }
    if (identities.length === 0) {
      void message.error(t("knowledgeNetwork.ruleRunEmpty"));
      return;
    }
    if (executeMode) {
      modal.confirm({
        content: t("knowledgeNetwork.ruleExecuteConfirmDescription", {
          count: identities.length,
          name: rule.name,
        }),
        okButtonProps: { danger: true },
        okText: t("knowledgeNetwork.ruleExecuteConfirmOk"),
        onOk: () => executeRule(),
        title: t("knowledgeNetwork.ruleExecuteConfirmTitle"),
      });
      return;
    }
    void runRule();
  }, [
    executeMode,
    executeRule,
    identities.length,
    message,
    modal,
    rule.name,
    runRule,
    selectedObjectTypeId,
    t,
  ]);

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

  const objectTypeOptions = useMemo(
    () =>
      objectTypeIds.map((objectTypeId) => ({
        label: objectTypeNames[objectTypeId] || objectTypeId,
        value: objectTypeId,
      })),
    [objectTypeIds, objectTypeNames],
  );

  const disabled = rule.status !== "enabled";

  const renderActionColumn = (_value: unknown, record: RuleRunTraceEntry) =>
    (record.actions ?? [record.action])
      .map((action) => traceActionSummary(action, (key, options) => t(key, options)))
      .join(" → ");

  return (
    <Modal
      destroyOnHidden
      footer={
        <Space>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            danger={executeMode}
            disabled={disabled || !selectedObjectTypeId}
            loading={running}
            onClick={submitRule}
            type="primary"
          >
            {executeMode
              ? t("knowledgeNetwork.ruleRunExecuteAction")
              : t("knowledgeNetwork.ruleRunSubmit")}
          </Button>
        </Space>
      }
      onCancel={onClose}
      open={open}
      title={
        executeMode ? t("knowledgeNetwork.ruleExecuteTitle") : t("knowledgeNetwork.ruleRunTitle")
      }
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

      {objectTypeIds.length === 0 ? (
        <Alert message={t("knowledgeNetwork.ruleBranchesRequired")} showIcon type="warning" />
      ) : (
        <div className={styles.section}>
          <label className={styles.primaryKeyField}>
            <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleRunObjectTypeLabel")}</span>
            <Select
              onChange={(value) => setSelectedObjectTypeId(value)}
              options={objectTypeOptions}
              placeholder={t("knowledgeNetwork.ruleRunObjectTypePlaceholder")}
              value={selectedObjectTypeId || undefined}
            />
          </label>
          {objectTypeIds.length > 1 && !selectedObjectTypeId ? (
            <Alert
              message={t("knowledgeNetwork.ruleRunObjectTypeAmbiguous")}
              showIcon
              type="info"
            />
          ) : null}
        </div>
      )}

      {selectedObjectTypeId ? (
        objectTypeLoading ? (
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

            {executeMode ? null : (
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
            )}
          </div>
        )
      ) : null}

      {!executeMode && result ? (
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
              <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleRunUnmatched")}</span>
              <span className={styles.summaryValue}>{result.unmatched}</span>
            </div>
          </div>

          {result.instance ? (
            <>
              <Descriptions
                column={2}
                items={[
                  {
                    key: "instance",
                    label: t("knowledgeNetwork.ruleRunInstance"),
                    children: result.instance.instanceDisplay || result.instance.instanceId || "—",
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
                        : t("knowledgeNetwork.ruleRunUnmatched"),
                  },
                  {
                    key: "action",
                    label: t("knowledgeNetwork.ruleActionLabel"),
                    children:
                      result.instance.action || result.instance.actions?.length
                        ? null
                        : t("knowledgeNetwork.ruleRunNoAction"),
                  },
                ]}
                size="small"
              />
              {(result.instance.actions ?? [result.instance.action]).map(
                (action, index) =>
                  action && (
                    <div key={index}>
                      {result.instance?.actions && <Tag>#{index + 1}</Tag>}
                      <RuleActionPreview action={action} />
                    </div>
                  ),
              )}
            </>
          ) : null}

          <div className={styles.distribution}>
            {Object.entries(result.branchCounts).map(([branch, count]) => (
              <Tag color="blue" key={`branch-${branch}`}>
                {`#${Number(branch) + 1} × ${count}`}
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
                  render: (value: string, record: RuleRunTraceEntry) => value || record.instanceId,
                },
                {
                  dataIndex: "matched",
                  key: "matched",
                  title: t("knowledgeNetwork.ruleRunMatched"),
                  render: (value: boolean) => (value ? "✓" : "—"),
                  width: 90,
                },
                {
                  dataIndex: "branchIndex",
                  key: "branchIndex",
                  title: t("knowledgeNetwork.ruleBranchColumn"),
                  render: (value: number) =>
                    value >= 0 ? value + 1 : t("knowledgeNetwork.ruleRunUnmatched"),
                  width: 100,
                },
                {
                  key: "action",
                  title: t("knowledgeNetwork.ruleActionLabel"),
                  render: renderActionColumn,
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

      {executeMode && executeResult ? <RuleExecutionResult result={executeResult} /> : null}
    </Modal>
  );
}
