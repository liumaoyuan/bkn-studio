/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: MIT
 */

import {
  Alert,
  Button,
  Card,
  Divider,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Tag,
  Typography,
} from "antd";
import { DownloadOutlined, MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { stringify as stringifyYaml } from "yaml";

import { useAppServices } from "@/framework/context/use-app-services";
import { reportGraphService } from "@/modules/report-graph/services/report-graph.service";
import type { ReportExtractionRuleMode } from "@/modules/report-graph/types/report-graph";

type TargetCategory = "document" | "annotated_image" | "shooting_bulletin" | "spreadsheet_table";
type AgentRuleFormat = "markdown" | "yaml" | "json";

type BuilderProps = {
  open: boolean;
  mode: ReportExtractionRuleMode;
  canManage?: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
};

type GeneratedRule = {
  name: string;
  content: string;
  fileName: string;
  mediaType: string;
  format: AgentRuleFormat;
  targetCategory: TargetCategory;
  tableType?: "shooting_bulletin" | "spreadsheet_table";
};

const SHOOTING_FIELDS = [
  "announce",
  "announce_no",
  "unit",
  "date",
  "start",
  "end",
  "start_date",
  "end_date",
  "cause",
  "category",
  "central",
  "area",
  "crs",
  "height",
  "url",
  "phone",
  "lon_min",
  "lon_max",
  "lat_min",
  "lat_max",
];

function splitValues(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  return String(value ?? "")
    .split(/[\n,，]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function targetCategoryLabel(category: TargetCategory, t: (key: string) => string) {
  return t(`reportGraph.rules.builderCategories.${category}`);
}

function initialValues(category: TargetCategory): Record<string, unknown> {
  const common = {
    name: "业务场景_规则用途_v1",
    description: "说明规则适用的业务范围和预期结果。",
    applicationMode: "extend",
    instructions:
      "抽取原文中明确出现的实体、关系、事件、时间和原文证据；不得猜测缺失信息或关系方向。",
    guardrails: "所有结论必须保留原文证据\n不得静默改用其他模式或其他规则",
  };
  if (category === "document") {
    return {
      ...common,
      entityRules: [
        {
          id: "example-ship",
          entityType: "Equipment",
          canonical: "{value}",
          terms: "临海舰, 宁川舰",
        },
      ],
      relationRules: [
        {
          id: "example-transit",
          predicate: "驶往",
          pattern:
            "(?P<subject>临海舰|宁川舰)(?:驶往|前往)(?P<object>[\\u4e00-\\u9fff]{2,12}(?:军港|码头|港口))",
          subjectType: "Equipment",
          objectType: "Facility",
        },
      ],
      eventRules: [
        {
          id: "example-transit-event",
          eventType: "舰艇机动",
          triggers: "驶往, 前往",
        },
      ],
    };
  }
  if (category === "annotated_image") {
    return {
      ...common,
      hullPatterns: "(?<![A-Z0-9])(5-\\d{4})(?![A-Z0-9])",
      shipClasses: "驱逐=驱逐舰\n巡防=巡防舰",
      activities: "靠泊补给\n出港警戒\n航行",
      locations: "北湾内泊位\n主航道\n南部主码头",
      exclusions: "",
      rectangleMatchMinScore: 0.34,
      rectangleAmbiguityMargin: 0.05,
    };
  }
  if (category === "shooting_bulletin") {
    return {
      ...common,
      fieldAliases: [
        { field: "announce_no", aliases: "通告代号, 通报代号" },
        { field: "area", aliases: "限制海域, 警戒区" },
      ],
      requiredColumns: ["date", "area"],
      geometryTolerance: 0.0005,
      sameRegionPolicy: "merge",
    };
  }
  return {
    ...common,
    columns: [
      { key: "ship_no", aliases: "舷号, 舰号, ShipNo" },
      { key: "unit", aliases: "单位, 所属单位" },
      { key: "location", aliases: "地点, 所在海域, 位置" },
      { key: "start", aliases: "开始时间, 开始日期" },
      { key: "end", aliases: "结束时间, 结束日期" },
      { key: "activity", aliases: "活动, 状态, 任务" },
    ],
    entities: [
      {
        ref: "ship",
        type: "Equipment",
        name: "{ship_no}",
        identity: "ship_no",
      },
      {
        ref: "location",
        type: "Location",
        name: "{location}",
        identity: "location",
      },
    ],
    events: [
      {
        ref: "activity_event",
        type: "{activity}",
        title: "{ship_no}{activity}",
        start: "start",
        end: "end",
        participants: "ship",
        location: "location",
      },
    ],
    relations: [
      {
        subject: "ship",
        predicate: "位于",
        object: "location",
      },
    ],
  };
}

function buildAgentMarkdown(
  category: TargetCategory,
  values: Record<string, unknown>,
  t: (key: string) => string,
): string {
  const name = String(values.name || "").trim() || t("reportGraph.rules.builderUntitledRule");
  const instructions =
    String(values.instructions || "").trim() ||
    "抽取原文中明确出现的实体、关系、事件、时间和证据，不猜测缺失信息。";
  const guardrails = splitValues(values.guardrails);
  return [
    `# ${name}`,
    "",
    `> 目标文件类型：${targetCategoryLabel(category, t)}`,
    "> 上传后不会自动生效，必须在抽取页面明确选择。",
    "",
    "## 抽取要求",
    "",
    instructions,
    "",
    "## 安全与输出限制",
    "",
    ...(guardrails.length
      ? guardrails.map((item) => `- ${item}`)
      : ["- 不猜测原文没有明确给出的名称、时间、坐标或关系方向。", "- 所有结论必须保留原文证据。"]),
    "",
  ].join("\n");
}

function buildAgentPayload(
  category: TargetCategory,
  values: Record<string, unknown>,
  name: string,
) {
  return {
    schema_version: "2",
    kind: "report_extraction_rule",
    name,
    description: String(values.description || "").trim(),
    rule_mode: "agent",
    target_category: category,
    table_type:
      category === "shooting_bulletin" || category === "spreadsheet_table" ? category : null,
    agent: {
      instructions:
        String(values.instructions || "").trim() ||
        "抽取原文中明确出现的实体、关系、事件、时间和证据，不猜测缺失信息。",
      guardrails: splitValues(values.guardrails),
    },
  };
}

function buildNoAgentPayload(category: TargetCategory, values: Record<string, unknown>) {
  const common = {
    schema_version: "2",
    kind: "report_extraction_rule",
    name: String(values.name || "").trim(),
    description: String(values.description || "").trim(),
    rule_mode: "no_agent",
    target_category: category,
    table_type:
      category === "shooting_bulletin" || category === "spreadsheet_table" ? category : null,
  };
  if (category === "document") {
    const entityRules = Array.isArray(values.entityRules) ? values.entityRules : [];
    const relationRules = Array.isArray(values.relationRules) ? values.relationRules : [];
    const eventRules = Array.isArray(values.eventRules) ? values.eventRules : [];
    return {
      ...common,
      no_agent: {
        application_mode: values.applicationMode || "extend",
        entity_rules: entityRules
          .filter((item: Record<string, unknown>) => item?.id)
          .map((item: Record<string, unknown>) => ({
            id: String(item.id),
            entity_type: String(item.entityType || "Equipment"),
            canonical: String(item.canonical || "{value}"),
            terms: splitValues(item.terms),
            confidence: 0.82,
          })),
        relation_rules: relationRules
          .filter((item: Record<string, unknown>) => item?.id)
          .map((item: Record<string, unknown>) => ({
            id: String(item.id),
            predicate: String(item.predicate || ""),
            patterns: [String(item.pattern || "")].filter(Boolean),
            subject_types: [String(item.subjectType || "Equipment")],
            object_types: [String(item.objectType || "Facility")],
            modality: "actual",
            confidence: 0.8,
          })),
        event_rules: eventRules
          .filter((item: Record<string, unknown>) => item?.id)
          .map((item: Record<string, unknown>) => ({
            id: String(item.id),
            event_type: String(item.eventType || "事件"),
            triggers: splitValues(item.triggers),
            participant_types: ["Equipment"],
            location_types: ["Facility", "Location"],
            confidence: 0.76,
          })),
      },
    };
  }
  if (category === "annotated_image") {
    const shipClasses = Object.fromEntries(
      String(values.shipClasses || "")
        .split(/\r?\n/)
        .map((line) => line.split(/[=:：]/, 2).map((item) => item.trim()))
        .filter(([key, value]) => key && value),
    );
    return {
      ...common,
      no_agent: {
        application_mode: values.applicationMode || "extend",
        adapter: "annotated_image",
        hull_patterns: splitValues(values.hullPatterns),
        ship_classes: shipClasses,
        activities: splitValues(values.activities),
        locations: splitValues(values.locations),
        exclusions: splitValues(values.exclusions),
        thresholds: {
          rectangle_match_min_score: Number(values.rectangleMatchMinScore ?? 0.34),
          rectangle_ambiguity_margin: Number(values.rectangleAmbiguityMargin ?? 0.05),
        },
      },
    };
  }
  if (category === "shooting_bulletin") {
    const fieldAliases = Object.fromEntries(
      (Array.isArray(values.fieldAliases) ? values.fieldAliases : [])
        .filter((item: Record<string, unknown>) => item?.field)
        .map((item: Record<string, unknown>) => [String(item.field), splitValues(item.aliases)]),
    );
    return {
      ...common,
      no_agent: {
        application_mode: values.applicationMode || "extend",
        adapter: "shooting_bulletin",
        field_aliases: fieldAliases,
        required_columns: splitValues(values.requiredColumns),
        geometry_tolerance: Number(values.geometryTolerance ?? 0.0005),
        merge_policy: {
          same_region: String(values.sameRegionPolicy || "merge"),
        },
      },
    };
  }
  const columns = Object.fromEntries(
    (Array.isArray(values.columns) ? values.columns : [])
      .filter((item: Record<string, unknown>) => item?.key)
      .map((item: Record<string, unknown>) => [String(item.key), splitValues(item.aliases)]),
  );
  return {
    ...common,
    no_agent: {
      application_mode: values.applicationMode || "extend",
      adapter: "spreadsheet_table",
      source: {
        file_types: ["csv", "xlsx", "xlsm"],
        sheet_mode: "all",
        sheets: [],
        header_row: 1,
      },
      columns,
      entities: (Array.isArray(values.entities) ? values.entities : [])
        .filter((item: Record<string, unknown>) => item?.ref)
        .map((item: Record<string, unknown>) => ({
          ref: String(item.ref),
          type: String(item.type || "Equipment"),
          name: String(item.name || ""),
          identity: splitValues(item.identity),
          attributes: splitValues(item.identity),
        })),
      events: (Array.isArray(values.events) ? values.events : [])
        .filter((item: Record<string, unknown>) => item?.ref)
        .map((item: Record<string, unknown>) => ({
          ref: String(item.ref),
          type: String(item.type || "活动"),
          title: String(item.title || ""),
          start: String(item.start || ""),
          end: String(item.end || ""),
          participants: splitValues(item.participants),
          location: String(item.location || ""),
        })),
      relations: (Array.isArray(values.relations) ? values.relations : [])
        .filter((item: Record<string, unknown>) => item?.subject && item?.object)
        .map((item: Record<string, unknown>) => ({
          subject: String(item.subject),
          predicate: String(item.predicate || "位于"),
          object: String(item.object),
          modality: "actual",
          source_stance: "own_assessment",
        })),
      lookups: [],
    },
  };
}

function downloadFile(file: GeneratedRule) {
  const blob = new Blob([file.content], { type: file.mediaType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function ReportExtractionRuleBuilderModal({
  open,
  mode,
  canManage = true,
  onClose,
  onSaved,
}: BuilderProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [form] = Form.useForm();
  const [category, setCategory] = useState<TargetCategory>("document");
  const [agentFormat, setAgentFormat] = useState<AgentRuleFormat>("markdown");
  const [preview, setPreview] = useState<GeneratedRule | null>(null);
  const [saving, setSaving] = useState(false);

  const generate = useCallback(
    (
      currentCategory: TargetCategory,
      values: Record<string, unknown>,
      format: AgentRuleFormat,
    ): GeneratedRule => {
      const name = String(values.name || "").trim() || t("reportGraph.rules.builderUntitledRule");
      if (mode === "agent") {
        if (format === "yaml" || format === "json") {
          const payload = buildAgentPayload(currentCategory, values, name);
          return {
            name,
            content:
              format === "yaml"
                ? stringifyYaml(payload, { lineWidth: 0 })
                : JSON.stringify(payload, null, 2),
            fileName: `${name}.${format === "yaml" ? "yaml" : "json"}`,
            mediaType: format === "yaml" ? "application/yaml" : "application/json",
            format,
            targetCategory: currentCategory,
            tableType: payload.table_type ?? undefined,
          };
        }
        return {
          name,
          content: buildAgentMarkdown(currentCategory, values, t),
          fileName: `${name}.md`,
          mediaType: "text/markdown",
          format: "markdown",
          targetCategory: currentCategory,
        };
      }
      const payload = buildNoAgentPayload(currentCategory, values);
      return {
        name,
        content: stringifyYaml(payload, { lineWidth: 0 }),
        fileName: `${name}.yaml`,
        mediaType: "application/yaml",
        format: "yaml",
        targetCategory: currentCategory,
        tableType:
          currentCategory === "shooting_bulletin" || currentCategory === "spreadsheet_table"
            ? currentCategory
            : undefined,
      };
    },
    [mode, t],
  );

  function resetCategory(next: TargetCategory) {
    setCategory(next);
    form.resetFields();
    form.setFieldsValue(initialValues(next));
    setPreview(generate(next, initialValues(next), agentFormat));
  }

  useEffect(() => {
    if (!open) {
      return;
    }
    setCategory("document");
    setAgentFormat("markdown");
    const values = initialValues("document");
    form.resetFields();
    form.setFieldsValue(values);
    setPreview(generate("document", values, "markdown"));
  }, [form, generate, mode, open]);

  async function saveRule() {
    const values = await form.validateFields();
    const generated = generate(category, values, agentFormat);
    setSaving(true);
    try {
      const file = new File([generated.content], generated.fileName, {
        type: generated.mediaType,
      });
      await reportGraphService.uploadRule(file, generated.name, {
        ruleMode: mode,
        targetCategory: generated.targetCategory,
        tableType: generated.tableType ?? "",
      });
      message.success(t("reportGraph.rules.uploaded"));
      await onSaved();
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  const entityTypes = [
    "Person",
    "Organization",
    "Country",
    "Location",
    "Facility",
    "Equipment",
  ].map((value) => ({ value, label: value }));
  const categoryOptions = (
    ["document", "annotated_image", "shooting_bulletin", "spreadsheet_table"] as TargetCategory[]
  ).map((value) => ({ value, label: targetCategoryLabel(value, t) }));

  return (
    <Modal
      destroyOnHidden
      footer={
        <Space wrap>
          <Button onClick={onClose}>{t("reportGraph.actions.cancel")}</Button>
          {preview ? (
            <>
              <Button icon={<DownloadOutlined />} onClick={() => downloadFile(preview)}>
                {preview.format === "markdown"
                  ? t("reportGraph.rules.downloadNaturalTemplate")
                  : preview.format === "yaml"
                    ? t("reportGraph.rules.downloadYaml")
                    : t("reportGraph.rules.downloadJson")}
              </Button>
              {mode === "no_agent" ? (
                <Button
                  icon={<DownloadOutlined />}
                  onClick={() =>
                    downloadFile({
                      ...preview,
                      content: JSON.stringify(
                        buildNoAgentPayload(category, form.getFieldsValue(true)),
                        null,
                        2,
                      ),
                      fileName: preview.fileName.replace(/\.yaml$/, ".json"),
                      mediaType: "application/json",
                    })
                  }
                >
                  {t("reportGraph.rules.downloadJson")}
                </Button>
              ) : null}
            </>
          ) : null}
          <Button
            disabled={!canManage}
            loading={saving}
            onClick={() => void saveRule()}
            type="primary"
          >
            {t("reportGraph.rules.saveGeneratedRule")}
          </Button>
        </Space>
      }
      onCancel={onClose}
      open={open}
      title={t("reportGraph.rules.visualBuilderTitle")}
      width={980}
    >
      <Space direction="vertical" size={14} style={{ width: "100%" }}>
        <Alert
          description={
            mode === "agent"
              ? t("reportGraph.rules.visualBuilderAgentHint")
              : t("reportGraph.rules.visualBuilderNoAgentHint")
          }
          message={t("reportGraph.rules.visualBuilderHint")}
          showIcon
          type="info"
        />
        <Space wrap>
          <Typography.Text strong>{t("reportGraph.rules.selectRuleCategory")}</Typography.Text>
          <Select
            aria-label={t("reportGraph.rules.selectRuleCategory")}
            onChange={(value) => resetCategory(value as TargetCategory)}
            options={categoryOptions}
            style={{ width: 260 }}
            value={category}
          />
          <Tag color={mode === "agent" ? "geekblue" : "cyan"}>
            {mode === "agent"
              ? t("reportGraph.rules.agentRulesTab")
              : t("reportGraph.rules.noAgentRulesTab")}
          </Tag>
          {mode === "agent" ? (
            <>
              <Typography.Text strong>{t("reportGraph.rules.ruleFileFormat")}</Typography.Text>
              <Select
                aria-label={t("reportGraph.rules.ruleFileFormat")}
                onChange={(value) => {
                  const next = value as AgentRuleFormat;
                  setAgentFormat(next);
                  setPreview(generate(category, form.getFieldsValue(true), next));
                }}
                options={[
                  { value: "markdown", label: t("reportGraph.rules.formatMarkdown") },
                  { value: "yaml", label: t("reportGraph.rules.formatYaml") },
                  { value: "json", label: t("reportGraph.rules.formatJson") },
                ]}
                style={{ width: 240 }}
                value={agentFormat}
              />
            </>
          ) : null}
        </Space>
        <Form
          form={form}
          layout="vertical"
          onValuesChange={() =>
            setPreview(generate(category, form.getFieldsValue(true), agentFormat))
          }
        >
          <Form.Item
            label={t("reportGraph.rules.ruleName")}
            name="name"
            rules={[{ required: true, message: t("reportGraph.rules.builderNameRequired") }]}
          >
            <Input placeholder={t("reportGraph.rules.ruleNamePlaceholder")} />
          </Form.Item>
          <Form.Item label={t("reportGraph.rules.ruleDescription")} name="description">
            <Input.TextArea rows={2} />
          </Form.Item>

          {mode === "agent" ? (
            <>
              <Form.Item
                label={t("reportGraph.rules.agentInstructions")}
                name="instructions"
                rules={[
                  {
                    required: true,
                    message: t("reportGraph.rules.builderInstructionsRequired"),
                  },
                ]}
              >
                <Input.TextArea
                  placeholder={t("reportGraph.rules.agentInstructionsPlaceholder")}
                  rows={7}
                />
              </Form.Item>
              <Form.Item label={t("reportGraph.rules.agentGuardrails")} name="guardrails">
                <Input.TextArea
                  placeholder={t("reportGraph.rules.agentGuardrailsPlaceholder")}
                  rows={4}
                />
              </Form.Item>
            </>
          ) : (
            <Form.Item label={t("reportGraph.rules.applicationMode")} name="applicationMode">
              <Select
                options={[
                  { value: "extend", label: t("reportGraph.rules.applicationExtend") },
                  { value: "replace", label: t("reportGraph.rules.applicationReplace") },
                ]}
              />
            </Form.Item>
          )}

          {mode === "no_agent" && category === "document" ? (
            <>
              <Divider orientation="left">{t("reportGraph.rules.entityRules")}</Divider>
              <Form.List name="entityRules">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    {fields.map((field) => (
                      <Card key={field.key} size="small">
                        <Space align="start" wrap>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.entityRuleId")}
                            name={[field.name, "id"]}
                          >
                            <Input />
                          </Form.Item>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.entityType")}
                            name={[field.name, "entityType"]}
                          >
                            <Select options={entityTypes} style={{ width: 150 }} />
                          </Form.Item>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.canonical")}
                            name={[field.name, "canonical"]}
                          >
                            <Input placeholder="{value}" />
                          </Form.Item>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.terms")}
                            name={[field.name, "terms"]}
                          >
                            <Input
                              placeholder={t("reportGraph.rules.termsPlaceholder")}
                              style={{ width: 260 }}
                            />
                          </Form.Item>
                          <Button
                            danger
                            icon={<MinusCircleOutlined />}
                            onClick={() => remove(field.name)}
                          />
                        </Space>
                      </Card>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add()} type="dashed">
                      {t("reportGraph.rules.addEntityRule")}
                    </Button>
                  </Space>
                )}
              </Form.List>
              <Divider orientation="left">{t("reportGraph.rules.relationRules")}</Divider>
              <Form.List name="relationRules">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    {fields.map((field) => (
                      <Card key={field.key} size="small">
                        <Space align="start" wrap>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.relationId")}
                            name={[field.name, "id"]}
                          >
                            <Input />
                          </Form.Item>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.predicate")}
                            name={[field.name, "predicate"]}
                          >
                            <Input />
                          </Form.Item>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.pattern")}
                            name={[field.name, "pattern"]}
                          >
                            <Input.TextArea rows={2} style={{ width: 360 }} />
                          </Form.Item>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.subjectType")}
                            name={[field.name, "subjectType"]}
                          >
                            <Select options={entityTypes} style={{ width: 145 }} />
                          </Form.Item>
                          <Form.Item
                            {...field}
                            label={t("reportGraph.rules.objectType")}
                            name={[field.name, "objectType"]}
                          >
                            <Select options={entityTypes} style={{ width: 145 }} />
                          </Form.Item>
                          <Button
                            danger
                            icon={<MinusCircleOutlined />}
                            onClick={() => remove(field.name)}
                          />
                        </Space>
                      </Card>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add()} type="dashed">
                      {t("reportGraph.rules.addRelationRule")}
                    </Button>
                  </Space>
                )}
              </Form.List>
              <Divider orientation="left">{t("reportGraph.rules.eventRules")}</Divider>
              <Form.List name="eventRules">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    {fields.map((field) => (
                      <Space key={field.key} wrap>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.eventId")}
                          name={[field.name, "id"]}
                        >
                          <Input />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.eventType")}
                          name={[field.name, "eventType"]}
                        >
                          <Input />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.triggers")}
                          name={[field.name, "triggers"]}
                        >
                          <Input style={{ width: 260 }} />
                        </Form.Item>
                        <Button
                          danger
                          icon={<MinusCircleOutlined />}
                          onClick={() => remove(field.name)}
                        />
                      </Space>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add()} type="dashed">
                      {t("reportGraph.rules.addEventRule")}
                    </Button>
                  </Space>
                )}
              </Form.List>
            </>
          ) : null}

          {mode === "no_agent" && category === "annotated_image" ? (
            <>
              <Form.Item label={t("reportGraph.rules.hullPatterns")} name="hullPatterns">
                <Input.TextArea rows={2} />
              </Form.Item>
              <Form.Item label={t("reportGraph.rules.shipClasses")} name="shipClasses">
                <Input.TextArea
                  placeholder={t("reportGraph.rules.shipClassPlaceholder")}
                  rows={3}
                />
              </Form.Item>
              <Form.Item label={t("reportGraph.rules.activities")} name="activities">
                <Input.TextArea rows={3} />
              </Form.Item>
              <Form.Item label={t("reportGraph.rules.locations")} name="locations">
                <Input.TextArea rows={3} />
              </Form.Item>
              <Form.Item label={t("reportGraph.rules.exclusions")} name="exclusions">
                <Input.TextArea rows={2} />
              </Form.Item>
              <Space wrap>
                <Form.Item
                  label={t("reportGraph.rules.rectangleMatchMinScore")}
                  name="rectangleMatchMinScore"
                >
                  <InputNumber max={1} min={0} step={0.01} />
                </Form.Item>
                <Form.Item
                  label={t("reportGraph.rules.rectangleAmbiguityMargin")}
                  name="rectangleAmbiguityMargin"
                >
                  <InputNumber max={1} min={0} step={0.01} />
                </Form.Item>
              </Space>
            </>
          ) : null}

          {mode === "no_agent" && category === "shooting_bulletin" ? (
            <>
              <Divider orientation="left">{t("reportGraph.rules.fieldAliases")}</Divider>
              <Form.List name="fieldAliases">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    {fields.map((field) => (
                      <Space key={field.key} wrap>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.fieldName")}
                          name={[field.name, "field"]}
                        >
                          <Select
                            options={SHOOTING_FIELDS.map((value) => ({ value, label: value }))}
                            style={{ width: 180 }}
                          />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.aliases")}
                          name={[field.name, "aliases"]}
                        >
                          <Input style={{ width: 320 }} />
                        </Form.Item>
                        <Button
                          danger
                          icon={<MinusCircleOutlined />}
                          onClick={() => remove(field.name)}
                        />
                      </Space>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add()} type="dashed">
                      {t("reportGraph.rules.addFieldAlias")}
                    </Button>
                  </Space>
                )}
              </Form.List>
              <Form.Item label={t("reportGraph.rules.requiredColumns")} name="requiredColumns">
                <Select
                  mode="multiple"
                  options={SHOOTING_FIELDS.map((value) => ({ value, label: value }))}
                />
              </Form.Item>
              <Space wrap>
                <Form.Item
                  label={t("reportGraph.rules.geometryTolerance")}
                  name="geometryTolerance"
                >
                  <InputNumber max={1} min={0} step={0.0001} />
                </Form.Item>
                <Form.Item label={t("reportGraph.rules.mergePolicy")} name="sameRegionPolicy">
                  <Select
                    options={["merge", "skip", "review", "keep_separate"].map((value) => ({
                      value,
                      label: value,
                    }))}
                    style={{ width: 180 }}
                  />
                </Form.Item>
              </Space>
            </>
          ) : null}

          {mode === "no_agent" && category === "spreadsheet_table" ? (
            <>
              <Divider orientation="left">{t("reportGraph.rules.columnMapping")}</Divider>
              <Form.List name="columns">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    {fields.map((field) => (
                      <Space key={field.key} wrap>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.columnKey")}
                          name={[field.name, "key"]}
                        >
                          <Input style={{ width: 160 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.columnAliases")}
                          name={[field.name, "aliases"]}
                        >
                          <Input style={{ width: 360 }} />
                        </Form.Item>
                        <Button
                          danger
                          icon={<MinusCircleOutlined />}
                          onClick={() => remove(field.name)}
                        />
                      </Space>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add()} type="dashed">
                      {t("reportGraph.rules.addColumn")}
                    </Button>
                  </Space>
                )}
              </Form.List>
              <Divider orientation="left">{t("reportGraph.rules.entityMappings")}</Divider>
              <Form.List name="entities">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    {fields.map((field) => (
                      <Space key={field.key} wrap>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.entityRef")}
                          name={[field.name, "ref"]}
                        >
                          <Input style={{ width: 120 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.entityType")}
                          name={[field.name, "type"]}
                        >
                          <Select options={entityTypes} style={{ width: 145 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.entityNameTemplate")}
                          name={[field.name, "name"]}
                        >
                          <Input style={{ width: 170 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.identityColumns")}
                          name={[field.name, "identity"]}
                        >
                          <Input placeholder="ship_no" style={{ width: 180 }} />
                        </Form.Item>
                        <Button
                          danger
                          icon={<MinusCircleOutlined />}
                          onClick={() => remove(field.name)}
                        />
                      </Space>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add()} type="dashed">
                      {t("reportGraph.rules.addEntityMapping")}
                    </Button>
                  </Space>
                )}
              </Form.List>
              <Divider orientation="left">{t("reportGraph.rules.eventMappings")}</Divider>
              <Form.List name="events">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    {fields.map((field) => (
                      <Space key={field.key} wrap>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.eventRef")}
                          name={[field.name, "ref"]}
                        >
                          <Input style={{ width: 140 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.eventType")}
                          name={[field.name, "type"]}
                        >
                          <Input style={{ width: 140 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.eventTitleTemplate")}
                          name={[field.name, "title"]}
                        >
                          <Input style={{ width: 180 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.startColumn")}
                          name={[field.name, "start"]}
                        >
                          <Input style={{ width: 110 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.endColumn")}
                          name={[field.name, "end"]}
                        >
                          <Input style={{ width: 110 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.eventParticipants")}
                          name={[field.name, "participants"]}
                        >
                          <Input style={{ width: 120 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.locationEntity")}
                          name={[field.name, "location"]}
                        >
                          <Input style={{ width: 120 }} />
                        </Form.Item>
                        <Button
                          danger
                          icon={<MinusCircleOutlined />}
                          onClick={() => remove(field.name)}
                        />
                      </Space>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add()} type="dashed">
                      {t("reportGraph.rules.addEventMapping")}
                    </Button>
                  </Space>
                )}
              </Form.List>
              <Divider orientation="left">{t("reportGraph.rules.relationMappings")}</Divider>
              <Form.List name="relations">
                {(fields, { add, remove }) => (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    {fields.map((field) => (
                      <Space key={field.key} wrap>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.subjectEntity")}
                          name={[field.name, "subject"]}
                        >
                          <Input style={{ width: 140 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.predicate")}
                          name={[field.name, "predicate"]}
                        >
                          <Input style={{ width: 140 }} />
                        </Form.Item>
                        <Form.Item
                          {...field}
                          label={t("reportGraph.rules.objectEntity")}
                          name={[field.name, "object"]}
                        >
                          <Input style={{ width: 140 }} />
                        </Form.Item>
                        <Button
                          danger
                          icon={<MinusCircleOutlined />}
                          onClick={() => remove(field.name)}
                        />
                      </Space>
                    ))}
                    <Button icon={<PlusOutlined />} onClick={() => add()} type="dashed">
                      {t("reportGraph.rules.addRelationMapping")}
                    </Button>
                  </Space>
                )}
              </Form.List>
            </>
          ) : null}
        </Form>
        {preview ? (
          <Card size="small" title={t("reportGraph.rules.generatedRulePreview")}>
            <Space wrap style={{ marginBottom: 8 }}>
              <Tag color="blue">
                {preview.format === "json"
                  ? "JSON"
                  : preview.format === "yaml"
                    ? "YAML"
                    : t("reportGraph.rules.formatMarkdown")}
              </Tag>
              <Typography.Text>{preview.fileName}</Typography.Text>
            </Space>
            <pre
              style={{
                margin: 0,
                maxHeight: 320,
                overflow: "auto",
                whiteSpace: "pre-wrap",
              }}
            >
              {preview.content}
            </pre>
          </Card>
        ) : null}
      </Space>
    </Modal>
  );
}
