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
  Segmented,
  Space,
  Spin,
  Table,
  Tag,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { RuleConditionBuilder } from "@/modules/knowledge-network/components/rule/RuleConditionBuilder";
import {
  getKnowledgeNetworkObjectTypeDetail,
  getObjectTypeSampleData,
} from "@/modules/knowledge-network/services/object-type.service";
import { testKnowledgeNetworkRule } from "@/modules/knowledge-network/services/rule.service";
import type {
  ObjectTypeDetail,
  ObjectTypeResourcePreview,
} from "@/modules/knowledge-network/types/object-type";
import type {
  KnowledgeNetworkRule,
  RuleCondition,
  RulePropertyOption,
  RuleTestMode,
  RuleTestResult,
} from "@/modules/knowledge-network/types/rule";

import styles from "./RuleTestModal.module.css";

type RuleTestModalProps = {
  networkId: string;
  open: boolean;
  rule: KnowledgeNetworkRule;
  onClose: () => void;
};

function isConditionEmpty(condition?: RuleCondition) {
  if (!condition) {
    return true;
  }
  return !condition.field && (condition.sub_conditions?.length ?? 0) === 0;
}

export function RuleTestModal({ networkId, open, rule, onClose }: RuleTestModalProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [mode, setMode] = useState<RuleTestMode>("single");
  const [objectType, setObjectType] = useState<ObjectTypeDetail | null>(null);
  const [objectTypeLoading, setObjectTypeLoading] = useState(false);
  const [sample, setSample] = useState<ObjectTypeResourcePreview | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [sampleFailed, setSampleFailed] = useState(false);
  const [selectedRow, setSelectedRow] = useState<number>();
  const [primaryKeyValues, setPrimaryKeyValues] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<RuleCondition>();
  const [limit, setLimit] = useState<number | null>(null);
  const [traceLimit, setTraceLimit] = useState<number | null>(null);
  const [includeSource, setIncludeSource] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<RuleTestResult>();

  const primaryKeys = useMemo(() => objectType?.primaryKeys ?? [], [objectType?.primaryKeys]);
  const properties = useMemo<RulePropertyOption[]>(
    () =>
      (objectType?.dataProperties ?? []).map((property) => ({
        name: property.name,
        displayName: property.displayName || property.name,
        type: property.type,
      })),
    [objectType?.dataProperties],
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    setMode("single");
    setObjectType(null);
    setSample(null);
    setSampleFailed(false);
    setSelectedRow(undefined);
    setPrimaryKeyValues({});
    setFilter(undefined);
    setLimit(null);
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

  const selectSampleRow = useCallback(
    (index: number) => {
      setSelectedRow(index);
      const row = sample?.rows[index];
      if (!row) {
        return;
      }
      const values: Record<string, string> = {};
      for (const key of primaryKeys) {
        const value = row[key];
        values[key] = value === undefined || value === null ? "" : String(value);
      }
      setPrimaryKeyValues(values);
    },
    [primaryKeys, sample?.rows],
  );

  const runTest = useCallback(async () => {
    if (mode === "single") {
      if (primaryKeys.length === 0) {
        void message.error(t("knowledgeNetwork.ruleTestNoPrimaryKey"));
        return;
      }
      if (primaryKeys.some((key) => !primaryKeyValues[key]?.trim())) {
        void message.error(t("knowledgeNetwork.ruleTestPrimaryKeyRequired"));
        return;
      }
    }
    setTesting(true);
    setResult(undefined);
    try {
      setResult(
        await testKnowledgeNetworkRule(
          networkId,
          rule.id,
          mode === "single"
            ? {
                includeSource,
                primaryKeyValues,
                traceLimit: traceLimit ?? undefined,
              }
            : {
                filter: isConditionEmpty(filter) ? undefined : filter,
                limit: limit ?? undefined,
                traceLimit: traceLimit ?? undefined,
              },
          { skipErrorToast: true },
        ),
      );
    } catch (error) {
      void message.error(extractRequestErrorMessage(error));
    } finally {
      setTesting(false);
    }
  }, [
    filter,
    includeSource,
    limit,
    message,
    mode,
    networkId,
    primaryKeyValues,
    primaryKeys,
    rule.id,
    t,
    traceLimit,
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

  const disabled = rule.status !== "enabled";

  return (
    <Modal
      destroyOnHidden
      footer={
        <Space>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            disabled={disabled}
            loading={testing}
            onClick={() => void runTest()}
            type="primary"
          >
            {t("knowledgeNetwork.ruleTestRun")}
          </Button>
        </Space>
      }
      onCancel={onClose}
      open={open}
      title={t("knowledgeNetwork.ruleTestTitle")}
      width={900}
    >
      {disabled ? (
        <Alert
          message={t("knowledgeNetwork.ruleTestNotEnabled")}
          showIcon
          style={{ marginBottom: 16 }}
          type="warning"
        />
      ) : null}
      <div className={styles.modeRow}>
        <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleTestModeLabel")}</span>
        <Segmented
          onChange={(value) => {
            setMode(value as RuleTestMode);
            setResult(undefined);
          }}
          options={[
            { label: t("knowledgeNetwork.ruleTestModeSingle"), value: "single" },
            { label: t("knowledgeNetwork.ruleTestModeBatch"), value: "batch" },
          ]}
          value={mode}
        />
      </div>

      {objectTypeLoading ? (
        <Spin />
      ) : mode === "single" ? (
        <div className={styles.section}>
          {primaryKeys.length === 0 ? (
            <Alert message={t("knowledgeNetwork.ruleTestNoPrimaryKey")} showIcon type="info" />
          ) : (
            <>
              <h4 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleTestSampleTitle")}</h4>
              {sampleLoading ? (
                <Spin />
              ) : sampleColumns.length === 0 || (sample?.rows.length ?? 0) === 0 ? (
                <Empty
                  description={
                    sampleFailed
                      ? t("knowledgeNetwork.ruleTestSampleLoadFailed")
                      : t("knowledgeNetwork.ruleTestSampleEmpty")
                  }
                />
              ) : (
                <Table
                  columns={sampleColumns}
                  dataSource={sample?.rows ?? []}
                  pagination={false}
                  rowKey={(_row, index) => String(index)}
                  rowSelection={{
                    onChange: (_keys, rows) => {
                      const selected = rows[0];
                      const index = selected ? (sample?.rows.indexOf(selected) ?? -1) : -1;
                      if (index >= 0) selectSampleRow(index);
                    },
                    selectedRowKeys: selectedRow === undefined ? [] : [String(selectedRow)],
                    type: "radio",
                  }}
                  scroll={{ x: "max-content", y: 220 }}
                  size="small"
                />
              )}
              <div className={styles.primaryKeyRow}>
                {primaryKeys.map((key) => (
                  <label className={styles.primaryKeyField} key={key}>
                    <span className={styles.modeLabel}>
                      {t("knowledgeNetwork.ruleTestPrimaryKeyLabel", { key })}
                    </span>
                    <Input
                      onChange={(event) =>
                        setPrimaryKeyValues((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                      value={primaryKeyValues[key] ?? ""}
                    />
                  </label>
                ))}
                <Checkbox
                  checked={includeSource}
                  onChange={(event) => setIncludeSource(event.target.checked)}
                >
                  {t("knowledgeNetwork.ruleTestIncludeSource")}
                </Checkbox>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={styles.section}>
          {properties.length === 0 ? (
            <Alert message={t("knowledgeNetwork.rulePropertyMissing")} showIcon type="info" />
          ) : (
            <>
              <h4 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleTestFilterLabel")}</h4>
              <RuleConditionBuilder onChange={setFilter} properties={properties} value={filter} />
            </>
          )}
          <div className={styles.primaryKeyRow}>
            <label className={styles.primaryKeyField}>
              <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleTestLimitLabel")}</span>
              <InputNumber
                min={1}
                onChange={(value) => setLimit(value)}
                placeholder="1000"
                value={limit}
              />
            </label>
            <label className={styles.primaryKeyField}>
              <span className={styles.modeLabel}>
                {t("knowledgeNetwork.ruleTestTraceLimitLabel")}
              </span>
              <InputNumber
                min={0}
                onChange={(value) => setTraceLimit(value)}
                placeholder="20"
                value={traceLimit}
              />
            </label>
          </div>
        </div>
      )}

      {result ? (
        <div className={styles.resultSection}>
          <h4 className={styles.sectionTitle}>{t("knowledgeNetwork.ruleTestResultTitle")}</h4>
          <div className={styles.summary}>
            <div className={styles.summaryItem}>
              <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleTestScanned")}</span>
              <span className={styles.summaryValue}>{result.scanned}</span>
            </div>
            <div className={styles.summaryItem}>
              <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleTestMatched")}</span>
              <span className={styles.summaryValue}>{result.matched}</span>
            </div>
            <div className={styles.summaryItem}>
              <span className={styles.modeLabel}>{t("knowledgeNetwork.ruleTestDefaultValue")}</span>
              <span className={styles.summaryValue}>{result.defaultResult || "—"}</span>
            </div>
          </div>

          {result.instance ? (
            <Descriptions
              column={2}
              items={[
                {
                  key: "instance",
                  label: t("knowledgeNetwork.ruleTestInstance"),
                  children: result.instance.instanceDisplay || result.instance.instanceId || "—",
                },
                {
                  key: "conclusion",
                  label: t("knowledgeNetwork.ruleTestInstanceResult"),
                  children: (
                    <Tag>{result.instance.resultLabel || result.instance.result || "—"}</Tag>
                  ),
                },
                {
                  key: "matched",
                  label: t("knowledgeNetwork.ruleTestMatched"),
                  children: result.instance.matched ? "✓" : "—",
                },
                {
                  key: "branch",
                  label: t("knowledgeNetwork.ruleBranchColumn"),
                  children:
                    result.instance.branchIndex >= 0
                      ? result.instance.branchIndex + 1
                      : t("knowledgeNetwork.ruleTestDefaultBranch"),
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
                {`${branch === "-1" ? t("knowledgeNetwork.ruleTestDefaultBranch") : `#${Number(branch) + 1}`} × ${count}`}
              </Tag>
            ))}
          </div>

          {result.traceTruncated ? (
            <div className={styles.traceHint}>
              {t("knowledgeNetwork.ruleTestTraceTruncated", { shown: result.trace.length })}
            </div>
          ) : null}
          <div className={styles.traceHint}>
            {t("knowledgeNetwork.ruleTestTraceTotal", { total: result.traceTotal })}
          </div>

          {result.trace.length === 0 ? (
            <Empty description={t("knowledgeNetwork.ruleTestTraceEmpty")} />
          ) : (
            <Table
              columns={[
                {
                  dataIndex: "instanceDisplay",
                  key: "instanceDisplay",
                  title: t("knowledgeNetwork.ruleTestInstance"),
                  render: (value: string, record) => value || record.instanceId,
                },
                {
                  dataIndex: "matched",
                  key: "matched",
                  title: t("knowledgeNetwork.ruleTestMatched"),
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
                    value >= 0 ? value + 1 : t("knowledgeNetwork.ruleTestDefaultBranch"),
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
