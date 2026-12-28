/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Form, Input, InputNumber, Select, Typography, type FormInstance } from "antd";
import { useTranslation } from "react-i18next";

import {
  defaultValueForEntityAttributeType,
  type EntityAttributeEditorRow,
  type EntityAttributeInputType,
} from "@/modules/report-graph/scenes/entity-editor";

import styles from "./EntityAttributeEditor.module.css";

type EntityAttributeEditorProps = {
  form: FormInstance;
  name?: string;
  preservedCount?: number;
};

const ATTRIBUTE_TYPES: EntityAttributeInputType[] = ["text", "number", "boolean", "json"];

export function EntityAttributeEditor({
  form,
  name = "attributes",
  preservedCount = 0,
}: EntityAttributeEditorProps) {
  const { t } = useTranslation();

  return (
    <div className={styles.editor}>
      <div className={styles.heading}>
        <div>
          <Typography.Text strong>
            {t("reportGraph.entities.attributeEditor.title")}
          </Typography.Text>
          <Typography.Text className={styles.hint} type="secondary">
            {t("reportGraph.entities.attributeEditor.hint")}
          </Typography.Text>
          <Typography.Text className={styles.example} type="secondary">
            {t("reportGraph.entities.attributeEditor.example")}
          </Typography.Text>
        </div>
      </div>

      <Form.List name={name}>
        {(fields, { add, remove }) => (
          <>
            {fields.length === 0 ? (
              <div className={styles.empty}>{t("reportGraph.entities.attributeEditor.empty")}</div>
            ) : (
              <div className={styles.rows}>
                <div aria-hidden className={styles.columns}>
                  <span>{t("reportGraph.entities.attributeName")}</span>
                  <span>{t("reportGraph.entities.attributeEditor.attributeType")}</span>
                  <span>{t("reportGraph.entities.attributeValue")}</span>
                  <span />
                </div>
                {fields.map((field) => (
                  <div className={styles.row} key={field.key}>
                    <Form.Item
                      className={styles.nameField}
                      name={[field.name, "name"]}
                      rules={[
                        {
                          required: true,
                          whitespace: true,
                          message: t("reportGraph.entities.attributeEditor.requiredName"),
                        },
                        {
                          validator: async (_: unknown, value: string | undefined) => {
                            const trimmed = value?.trim() ?? "";
                            if (!trimmed) {
                              return;
                            }
                            if (trimmed.startsWith("_") || trimmed === "extracted_attributes") {
                              throw new Error(
                                t("reportGraph.entities.attributeEditor.reservedName"),
                              );
                            }
                            const rows = form.getFieldValue(name) as
                              EntityAttributeEditorRow[] | undefined;
                            const duplicateCount = (rows ?? []).filter(
                              (row) => row?.name?.trim() === trimmed,
                            ).length;
                            if (duplicateCount > 1) {
                              throw new Error(
                                t("reportGraph.entities.attributeEditor.duplicateName"),
                              );
                            }
                          },
                        },
                      ]}
                    >
                      <Input
                        placeholder={t("reportGraph.entities.attributeEditor.namePlaceholder")}
                      />
                    </Form.Item>

                    <Form.Item
                      className={styles.typeField}
                      name={[field.name, "type"]}
                      rules={[{ required: true }]}
                    >
                      <Select
                        onChange={(type: EntityAttributeInputType) => {
                          form.setFieldValue(
                            [name, field.name, "value"],
                            defaultValueForEntityAttributeType(type),
                          );
                        }}
                        options={ATTRIBUTE_TYPES.map((type) => ({
                          value: type,
                          label: t(`reportGraph.entities.attributeEditor.types.${type}`),
                        }))}
                      />
                    </Form.Item>

                    <Form.Item noStyle shouldUpdate>
                      {({ getFieldValue }) => {
                        const type: EntityAttributeInputType =
                          getFieldValue([name, field.name, "type"]) ?? "text";
                        return (
                          <Form.Item
                            className={styles.valueField}
                            name={[field.name, "value"]}
                            rules={[
                              {
                                required: true,
                                message: t("reportGraph.entities.attributeEditor.requiredValue"),
                              },
                              ...(type === "json"
                                ? [
                                    {
                                      validator: async (_: unknown, value: unknown) => {
                                        if (typeof value !== "string" || !value.trim()) {
                                          return;
                                        }
                                        try {
                                          JSON.parse(value);
                                        } catch {
                                          throw new Error(
                                            t("reportGraph.entities.attributeEditor.invalidJson"),
                                          );
                                        }
                                      },
                                    },
                                  ]
                                : []),
                            ]}
                          >
                            {type === "number" ? (
                              <InputNumber
                                className={styles.fullWidth}
                                placeholder={t(
                                  "reportGraph.entities.attributeEditor.numberPlaceholder",
                                )}
                              />
                            ) : type === "boolean" ? (
                              <Select
                                className={styles.fullWidth}
                                placeholder={t(
                                  "reportGraph.entities.attributeEditor.booleanPlaceholder",
                                )}
                                options={[
                                  {
                                    value: true,
                                    label: t("reportGraph.entities.attributeEditor.booleanTrue"),
                                  },
                                  {
                                    value: false,
                                    label: t("reportGraph.entities.attributeEditor.booleanFalse"),
                                  },
                                ]}
                              />
                            ) : type === "json" ? (
                              <Input.TextArea
                                autoSize={{ minRows: 2, maxRows: 6 }}
                                placeholder={t(
                                  "reportGraph.entities.attributeEditor.jsonPlaceholder",
                                )}
                              />
                            ) : (
                              <Input
                                placeholder={t(
                                  "reportGraph.entities.attributeEditor.textPlaceholder",
                                )}
                              />
                            )}
                          </Form.Item>
                        );
                      }}
                    </Form.Item>

                    <Button
                      aria-label={t("reportGraph.entities.attributeEditor.remove")}
                      className={styles.removeButton}
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => remove(field.name)}
                      title={t("reportGraph.entities.attributeEditor.remove")}
                      type="text"
                    />
                  </div>
                ))}
              </div>
            )}

            <div>
              <Button
                icon={<PlusOutlined />}
                onClick={() => add({ name: "", type: "text", value: "" })}
                type="dashed"
              >
                {t("reportGraph.entities.attributeEditor.add")}
              </Button>
            </div>
          </>
        )}
      </Form.List>
      {preservedCount > 0 ? (
        <Typography.Text type="secondary">
          {t("reportGraph.entities.attributeEditor.technicalPreserved", {
            count: preservedCount,
          })}
        </Typography.Text>
      ) : null}
    </div>
  );
}
