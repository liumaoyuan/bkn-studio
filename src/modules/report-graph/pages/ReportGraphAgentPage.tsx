/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import {
  CheckCircleFilled,
  DatabaseOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { AgentWorkbenchScene } from "@/modules/data-ingestion";
import { REPORT_EXTRACTION_ACCEPTED_FILE_TYPES } from "@/modules/data-ingestion/lib/report-input-types";
import { ReportExtractionModeGuide } from "@/modules/report-graph/components/ReportExtractionModeGuide";
import { ReportExtractionRulesPanel } from "@/modules/report-graph/components/ReportExtractionRulesPanel";
import { useWorkspaceScope } from "@/modules/report-graph/context/useWorkspaceScope";
import {
  REPORT_RULE_CATEGORIES,
  reportRuleCategory,
  reportRuleCategoryFileTypes,
  reportRuleCategoryLabelKey,
  reportRuleProfilesForCategory,
  type ReportRuleAssignment,
  type ReportRuleCategory,
} from "@/modules/report-graph/lib/report-rule-categories";
import styles from "@/modules/report-graph/pages/ReportGraphAgentPage.module.css";
import { buildNoAgentImportPath } from "@/modules/report-graph/paths";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type {
  ReportGraphRuleProfile,
  ReportGraphRuleSelection,
} from "@/modules/report-graph/types/report-graph";

const { Paragraph, Title } = Typography;
const STORAGE_CONFIRMATION_PREFIX = "report-graph.storage-confirmation";
const AGENT_RULE_PREFIX = "report-graph.agent-rule";
const AGENT_RULES_PREFIX = "report-graph.agent-rules";
type SelectedAgentRules = Partial<Record<ReportRuleCategory, string>>;

function storageConfirmationKey(spaceId: string, graphId: string) {
  return `${STORAGE_CONFIRMATION_PREFIX}:${spaceId}:${graphId}`;
}

function isStorageConfirmed(spaceId: string, graphId: string) {
  return (
    Boolean(spaceId && graphId) &&
    window.localStorage.getItem(storageConfirmationKey(spaceId, graphId)) === "confirmed"
  );
}

function agentRuleKey(spaceId: string, graphId: string) {
  return `${AGENT_RULE_PREFIX}:${spaceId}:${graphId}`;
}

function agentRulesKey(spaceId: string, graphId: string) {
  return `${AGENT_RULES_PREFIX}:${spaceId}:${graphId}`;
}

function readStoredAgentRules(spaceId: string, graphId: string): SelectedAgentRules {
  if (!spaceId || !graphId) {
    return {};
  }
  const raw = window.localStorage.getItem(agentRulesKey(spaceId, graphId));
  if (!raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const next: SelectedAgentRules = {};
    for (const category of REPORT_RULE_CATEGORIES) {
      const value = parsed[category];
      if (typeof value === "string" && value.trim()) {
        next[category] = value.trim();
      }
    }
    return next;
  } catch {
    return {};
  }
}

function writeStoredAgentRules(spaceId: string, graphId: string, rules: SelectedAgentRules) {
  if (!spaceId || !graphId) {
    return;
  }
  window.localStorage.setItem(agentRulesKey(spaceId, graphId), JSON.stringify(rules));
}

export function ReportGraphAgentPage() {
  const { t } = useTranslation();
  const {
    spaces,
    graphCollections,
    spaceId,
    graphId,
    loadingSpaces,
    loadingGraphs,
    error: workspaceError,
    selectSpace,
    selectGraph,
    addGraphCollection,
    refreshGraphs,
    refreshSpaces,
  } = useWorkspaceScope();
  const [error, setError] = useState("");
  const [agentRuleProfiles, setAgentRuleProfiles] = useState<ReportGraphRuleProfile[]>([]);
  const [agentDefaultRule, setAgentDefaultRule] = useState<ReportGraphRuleSelection | null>(null);
  const [selectedAgentRuleIds, setSelectedAgentRuleIds] = useState<SelectedAgentRules>({});
  const selectedAgentRuleIdsRef = useRef<SelectedAgentRules>({});
  const [rulesDrawerOpen, setRulesDrawerOpen] = useState(false);
  const [loadingAgentRules, setLoadingAgentRules] = useState(false);
  const ruleRequestIdRef = useRef(0);
  const [storageConfirmed, setStorageConfirmed] = useState(false);
  const [graphCollectionOpen, setGraphCollectionOpen] = useState(false);
  const [graphCollectionForm] = Form.useForm<{
    name: string;
    description?: string;
  }>();

  function changeSpace(next: string) {
    ruleRequestIdRef.current += 1;
    selectSpace(next);
    setStorageConfirmed(false);
    setAgentRuleProfiles([]);
    setAgentDefaultRule(null);
    setLoadingAgentRules(false);
    setRulesDrawerOpen(false);
    selectedAgentRuleIdsRef.current = {};
    setSelectedAgentRuleIds({});
  }

  const handleRuleCatalogLoaded = useCallback(
    (catalog: Awaited<ReturnType<typeof reportGraphService.getRules>>) => {
      if (catalog.mode && catalog.mode !== "agent") {
        return;
      }
      const agentProfiles = catalog.user_profiles.filter(
        (profile) =>
          (profile.rule_mode === "agent" ||
            profile.rule_modes?.includes("agent") ||
            (!profile.rule_mode &&
              !profile.rule_modes &&
              (profile.rule_format === "natural_language" ||
                profile.rule_format === "agent-v1" ||
                (profile.rule_format === "adapter-v1" &&
                  profile.metadata?.confirmed_adapter_draft === true)))) &&
          reportRuleCategory(profile) !== "",
      );
      setAgentRuleProfiles(agentProfiles);
      setAgentDefaultRule(catalog.default);
      const next: SelectedAgentRules = { ...selectedAgentRuleIdsRef.current };
      for (const category of REPORT_RULE_CATEGORIES) {
        const selectedId = next[category];
        if (
          selectedId &&
          !agentProfiles.some(
            (profile) => profile.id === selectedId && reportRuleCategory(profile) === category,
          )
        ) {
          delete next[category];
        }
      }
      if (spaceId && graphId) {
        const newKey = agentRulesKey(spaceId, graphId);
        const hasStoredMap = window.localStorage.getItem(newKey) !== null;
        const legacyId = window.localStorage.getItem(agentRuleKey(spaceId, graphId)) || "";
        if (!hasStoredMap && !Object.keys(next).length && legacyId) {
          const legacyProfile = agentProfiles.find((profile) => profile.id === legacyId);
          const legacyCategory = legacyProfile ? reportRuleCategory(legacyProfile) : "";
          if (legacyCategory) {
            next[legacyCategory] = legacyId;
          }
        }
        if (legacyId) {
          window.localStorage.removeItem(agentRuleKey(spaceId, graphId));
        }
        writeStoredAgentRules(spaceId, graphId, next);
      }
      selectedAgentRuleIdsRef.current = next;
      setSelectedAgentRuleIds(next);
    },
    [graphId, spaceId],
  );

  const loadAgentRules = useCallback(async () => {
    if (!spaceId) {
      setAgentRuleProfiles([]);
      setAgentDefaultRule(null);
      return;
    }
    const requestId = ++ruleRequestIdRef.current;
    setLoadingAgentRules(true);
    try {
      reportGraphService.setActiveSpace(spaceId);
      const catalog = await reportGraphService.getRules("agent");
      if (requestId !== ruleRequestIdRef.current) {
        return;
      }
      handleRuleCatalogLoaded(catalog);
    } catch (cause) {
      if (requestId === ruleRequestIdRef.current) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      if (requestId === ruleRequestIdRef.current) {
        setLoadingAgentRules(false);
      }
    }
  }, [handleRuleCatalogLoaded, spaceId]);

  useEffect(() => {
    if (!storageConfirmed || !spaceId) {
      return;
    }
    void loadAgentRules();
  }, [loadAgentRules, spaceId, storageConfirmed]);

  useEffect(() => {
    setStorageConfirmed(isStorageConfirmed(spaceId, graphId));
    const stored = spaceId && graphId ? readStoredAgentRules(spaceId, graphId) : {};
    selectedAgentRuleIdsRef.current = stored;
    setSelectedAgentRuleIds(stored);
  }, [graphId, spaceId]);

  function changeGraph(next: string) {
    setRulesDrawerOpen(false);
    selectGraph(next);
  }

  function confirmStorageLocation() {
    if (!spaceId || !graphId) {
      return;
    }
    window.localStorage.setItem(storageConfirmationKey(spaceId, graphId), "confirmed");
    setStorageConfirmed(true);
  }

  function changeAgentRule(category: ReportRuleCategory, next: string) {
    const updated: SelectedAgentRules = { ...selectedAgentRuleIdsRef.current };
    if (next) {
      updated[category] = next;
    } else {
      delete updated[category];
    }
    selectedAgentRuleIdsRef.current = updated;
    setSelectedAgentRuleIds(updated);
    writeStoredAgentRules(spaceId, graphId, updated);
  }

  async function createGraphCollection() {
    const values = await graphCollectionForm.validateFields().catch(() => null);
    if (!values) {
      return;
    }
    try {
      const created = await reportGraphService.createGraphCollection({
        name: values.name,
        description: values.description,
      });
      addGraphCollection(created);
      setStorageConfirmed(false);
      window.localStorage.removeItem(storageConfirmationKey(spaceId, created.id));
      setGraphCollectionOpen(false);
      graphCollectionForm.resetFields();
      message.success(t("reportGraph.graphCollection.created"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const selectedSpace = spaces.find((item) => item.id === spaceId);
  const profilesByCategory = useMemo(
    () =>
      Object.fromEntries(
        REPORT_RULE_CATEGORIES.map((category) => [
          category,
          reportRuleProfilesForCategory(agentRuleProfiles, category),
        ]),
      ) as Record<ReportRuleCategory, ReportGraphRuleProfile[]>,
    [agentRuleProfiles],
  );
  const selectedRulesByCategory = useMemo(() => {
    const selected: Partial<Record<ReportRuleCategory, ReportGraphRuleProfile>> = {};
    for (const category of REPORT_RULE_CATEGORIES) {
      const selectedId = selectedAgentRuleIds[category];
      const profile = profilesByCategory[category].find((item) => item.id === selectedId);
      if (profile) {
        selected[category] = profile;
      }
    }
    return selected;
  }, [profilesByCategory, selectedAgentRuleIds]);
  const ruleAssignments = useMemo(() => {
    const assignments: Partial<Record<ReportRuleCategory, ReportRuleAssignment>> = {};
    for (const category of REPORT_RULE_CATEGORIES) {
      const profile = selectedRulesByCategory[category];
      if (profile) {
        assignments[category] = {
          profileId: profile.id,
          name: profile.name,
          version: profile.version,
          checksum: profile.checksum,
        };
      }
    }
    return assignments;
  }, [selectedRulesByCategory]);
  const messageContext = useMemo(() => {
    const lines = ["[系统注入的本次抽取模板配置]", "rule_mode=agent"];
    for (const category of REPORT_RULE_CATEGORIES) {
      const label = t(reportRuleCategoryLabelKey(category));
      const profile = selectedRulesByCategory[category];
      if (profile) {
        lines.push(
          `${label}: source=user; rule_profile_id=${profile.id}; name=${profile.name}; version=${profile.version}; checksum=${profile.checksum};`,
        );
      }
    }
    lines.push(
      "未在上方列出的类型使用当前类型平台默认规则；通用军事表格没有默认映射，必须显式选择映射规则。",
    );
    lines.push("必须按附件处理清单逐文件使用对应模板；不得跨类型复用或自行更换模板。");
    return lines.join("\n");
  }, [selectedRulesByCategory, t]);
  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <div className={styles.pageHeading}>
        <Title level={2}>{t("reportGraph.agent.title")}</Title>
        <Paragraph type="secondary">{t("reportGraph.agent.description")}</Paragraph>
      </div>
      <ReportExtractionModeGuide
        currentMode="agent"
        onSelect={(mode) => {
          if (mode === "no_agent") {
            window.location.assign(buildNoAgentImportPath(spaceId, graphId));
          }
        }}
        selectable
      />
      {error || workspaceError ? (
        <Alert message={error || workspaceError} showIcon type="error" />
      ) : null}
      {spaceId ? (
        <>
          <Card className={styles.storageCard}>
            <div className={styles.storageHeader}>
              <div className={styles.storageTitle}>
                <span className={styles.storageTitleIcon}>
                  <DatabaseOutlined />
                </span>
                <div>
                  <Typography.Text strong>{t("reportGraph.storageLocation.title")}</Typography.Text>
                  <Typography.Text className={styles.storageDescription} type="secondary">
                    {t("reportGraph.storageLocation.description")}
                  </Typography.Text>
                </div>
              </div>
              {storageConfirmed ? (
                <Tag color="success" icon={<CheckCircleFilled />}>
                  {t("reportGraph.storageLocation.confirmed")}
                </Tag>
              ) : (
                <Tag color="warning">{t("reportGraph.storageLocation.pending")}</Tag>
              )}
            </div>
            <div className={styles.storageControls}>
              <label className={styles.storageField}>
                <span>{t("reportGraph.space.label")}</span>
                <Select
                  data-testid="storage-space-select"
                  onChange={changeSpace}
                  options={spaces.map((item) => ({
                    label: item.name,
                    value: item.id,
                  }))}
                  placeholder={t("reportGraph.space.placeholder")}
                  loading={loadingSpaces}
                  value={spaceId || undefined}
                />
              </label>
              <label className={styles.storageField}>
                <span>{t("reportGraph.graphCollection.label")}</span>
                <Space.Compact block>
                  <Select
                    className={styles.graphSelect}
                    data-testid="storage-graph-select"
                    onChange={changeGraph}
                    options={graphCollections.map((item) => ({
                      label: (
                        <span className={styles.graphOption}>
                          <span>{item.name}</span>
                          <span>{item.report_count}</span>
                        </span>
                      ),
                      value: item.id,
                    }))}
                    loading={loadingGraphs}
                    placeholder={t("reportGraph.graphCollection.placeholder")}
                    value={graphId || undefined}
                  />
                  <Button icon={<PlusOutlined />} onClick={() => setGraphCollectionOpen(true)}>
                    {t("reportGraph.graphCollection.create")}
                  </Button>
                  <Button
                    aria-label={t("reportGraph.graphCollection.refresh")}
                    icon={<ReloadOutlined spin={loadingGraphs} />}
                    onClick={refreshGraphs}
                  />
                </Space.Compact>
              </label>
              <div className={styles.databaseBox}>
                <DatabaseOutlined />
                <div>
                  <span>{t("reportGraph.storageLocation.database")}</span>
                  <code>{selectedSpace?.database_label || "—"}</code>
                </div>
              </div>
            </div>
            <div className={styles.storageFooter}>
              <Typography.Text type="secondary">
                {storageConfirmed
                  ? t("reportGraph.storageLocation.changeHint")
                  : t("reportGraph.storageLocation.required")}
              </Typography.Text>
              {!storageConfirmed ? (
                <Button
                  data-testid="confirm-storage-location"
                  disabled={!graphId}
                  type="primary"
                  onClick={confirmStorageLocation}
                >
                  {t("reportGraph.storageLocation.confirm")}
                </Button>
              ) : null}
            </div>
            <Typography.Text className={styles.storageNote} type="secondary">
              {t("reportGraph.storageLocation.logicalIsolation")}
            </Typography.Text>
          </Card>
          {storageConfirmed ? (
            <Card
              extra={
                <Button
                  data-testid="manage-agent-rules"
                  loading={loadingAgentRules}
                  onClick={() => setRulesDrawerOpen(true)}
                  size="small"
                >
                  {t("reportGraph.rules.manageTemplates")}
                </Button>
              }
              size="small"
              title={t("reportGraph.rules.templateConfigTitle")}
            >
              <Space direction="vertical" size={10} style={{ width: "100%" }}>
                <Typography.Text type="secondary">
                  {t("reportGraph.rules.templateConfigHint")}
                </Typography.Text>
                {agentDefaultRule ? (
                  <Typography.Text type="secondary">
                    {t("reportGraph.rules.systemDefaultSummary", {
                      name: agentDefaultRule.name,
                      version: agentDefaultRule.version,
                      checksum: agentDefaultRule.checksum.slice(0, 12),
                    })}
                  </Typography.Text>
                ) : loadingAgentRules ? (
                  <Spin size="small" />
                ) : null}
                {REPORT_RULE_CATEGORIES.map((category) => {
                  const profiles = profilesByCategory[category];
                  const selected = selectedRulesByCategory[category];
                  const isSpreadsheet = category === "spreadsheet_table";
                  return (
                    <div
                      key={category}
                      style={{
                        alignItems: "center",
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 12,
                      }}
                    >
                      <div style={{ minWidth: 190 }}>
                        <Typography.Text strong>
                          {t(reportRuleCategoryLabelKey(category))}
                        </Typography.Text>
                        <br />
                        <Typography.Text style={{ fontSize: 12 }} type="secondary">
                          {t("reportGraph.rules.applicableTypes", {
                            types: reportRuleCategoryFileTypes(category).join(" / "),
                          })}
                        </Typography.Text>
                      </div>
                      <Select
                        allowClear
                        data-testid={
                          category === "document"
                            ? "agent-rule-select"
                            : `agent-rule-select-${category}`
                        }
                        optionFilterProp="label"
                        options={[
                          ...(isSpreadsheet
                            ? []
                            : [
                                {
                                  label: t("reportGraph.rules.templateDefaultOption"),
                                  value: "",
                                },
                              ]),
                          ...profiles.map((profile) => ({
                            label: `${profile.name} · ${profile.file_name}`,
                            value: profile.id,
                          })),
                        ]}
                        placeholder={
                          isSpreadsheet
                            ? t("reportGraph.rules.templateNoMappingPlaceholder")
                            : t("reportGraph.rules.templateDefaultOption")
                        }
                        showSearch
                        style={{ flex: 1, minWidth: 260 }}
                        value={selected ? selected.id : isSpreadsheet ? undefined : ""}
                        onChange={(value) => changeAgentRule(category, value ?? "")}
                      />
                      <Space size={6} wrap>
                        {selected ? (
                          <>
                            <Tag color="green">{t("reportGraph.rules.templateUserSource")}</Tag>
                            <Typography.Text type="secondary">
                              {selected.version || "-"}
                            </Typography.Text>
                            <Typography.Text code>
                              {(selected.checksum || "").slice(0, 12) || "-"}
                            </Typography.Text>
                          </>
                        ) : isSpreadsheet ? (
                          <>
                            <Tag color="orange">
                              {t("reportGraph.rules.templateDefaultNoMappingOption")}
                            </Tag>
                            <Typography.Text type="secondary">
                              {t("reportGraph.rules.templateScope")}
                            </Typography.Text>
                          </>
                        ) : (
                          <Tag color="blue">{t("reportGraph.rules.templateDefaultOption")}</Tag>
                        )}
                      </Space>
                    </div>
                  );
                })}
                <Typography.Text type="secondary">
                  {t("reportGraph.agent.ruleContextHint")}
                </Typography.Text>
              </Space>
            </Card>
          ) : null}
          <AgentWorkbenchScene
            acceptedFileTypes={REPORT_EXTRACTION_ACCEPTED_FILE_TYPES}
            agentKey="marine-message-graph-agent"
            interactionDisabled={!storageConfirmed}
            key={`${spaceId}:${graphId}`}
            messageContext={messageContext}
            ruleAssignments={ruleAssignments}
            sessionScopeKey={`${spaceId}:${graphId}`}
            showBatchPlans={false}
            showCapabilityManagers={false}
          />
        </>
      ) : loadingSpaces ? (
        <Card>
          <Space data-testid="space-loading">
            <Spin size="small" />
            <Typography.Text type="secondary">{t("reportGraph.space.loading")}</Typography.Text>
          </Space>
        </Card>
      ) : (
        <Alert
          action={<Button onClick={refreshSpaces}>{t("reportGraph.space.retry")}</Button>}
          message={t("reportGraph.space.required")}
          showIcon
          type="info"
        />
      )}
      <Drawer
        destroyOnHidden
        onClose={() => setRulesDrawerOpen(false)}
        open={rulesDrawerOpen}
        title={t("reportGraph.rules.manageTemplates")}
        width={960}
      >
        {storageConfirmed ? (
          <ReportExtractionRulesPanel
            mode="agent"
            onCatalogLoaded={handleRuleCatalogLoaded}
            onChanged={() => void loadAgentRules()}
            showModeTabs={false}
            spaceId={spaceId}
          />
        ) : null}
      </Drawer>
      <Modal
        destroyOnHidden
        okText={t("reportGraph.graphCollection.create")}
        open={graphCollectionOpen}
        title={t("reportGraph.graphCollection.createTitle")}
        onCancel={() => setGraphCollectionOpen(false)}
        onOk={() => void createGraphCollection()}
      >
        <Form form={graphCollectionForm} layout="vertical">
          <Form.Item
            label={t("reportGraph.graphCollection.name")}
            name="name"
            rules={[
              {
                required: true,
                message: t("reportGraph.graphCollection.nameRequired"),
              },
            ]}
          >
            <Input maxLength={160} placeholder={t("reportGraph.graphCollection.namePlaceholder")} />
          </Form.Item>
          <Form.Item label={t("reportGraph.graphCollection.description")} name="description">
            <Input.TextArea maxLength={1000} rows={3} />
          </Form.Item>
          <Alert
            showIcon
            type="info"
            message={t("reportGraph.graphCollection.storageHint", {
              space: selectedSpace?.name || spaceId,
              database: selectedSpace?.database_label || "—",
            })}
          />
        </Form>
      </Modal>
    </Space>
  );
}
