/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Form, Input, Spin, Alert } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import { useManagedStorage, storageError, newStorageRequest } from "../services/managed-storage";
import { getKnowledgeNetwork } from "../services/network.service";
import { ResourceFormStepsShell } from "@/modules/knowledge-network/components/shared/ResourceFormStepsShell";
import {
  ObjectTypeDataAttributeEditor,
  type ObjectTypeDataAttributeEditorHandle,
} from "@/modules/knowledge-network/components/object-type/data-attribute/ObjectTypeDataAttributeEditor";
import {
  areDataPropertiesEqual,
  areDataSourcesEqual,
  matchObjectResourceFields,
} from "@/modules/knowledge-network/components/object-type/data-attribute/object-type-data-attribute-editor.utils";
import { validateObjectTypeDataProperties } from "@/modules/knowledge-network/components/object-type/data-attribute/constants";
import {
  ObjectTypeLogicAttributeEditor,
  type ObjectTypeLogicAttributeExternalError,
  type ObjectTypeLogicAttributeEditorHandle,
} from "@/modules/knowledge-network/components/object-type/logic-attribute/ObjectTypeLogicAttributeEditor";
import {
  DEFAULT_RESOURCE_ICON,
  ResourceIconSelect,
} from "@/modules/knowledge-network/components/shared/ResourceIconSelect";
import {
  DEFAULT_RESOURCE_COLOR,
  ResourceColorSelect,
} from "@/modules/knowledge-network/components/shared/ResourceColorSelect";
import { knowledgeNetworkReturnPath } from "@/modules/knowledge-network/lib/knowledge-network-navigation";
import {
  createKnowledgeNetworkObjectType,
  createObjectResource,
  findObjectResource,
  getKnowledgeNetworkObjectTypeDetail,
  listWritableObjectResourceCatalogs,
  type ObjectResourceCatalog,
  updateKnowledgeNetworkObjectType,
  validateKnowledgeNetworkObjectType,
} from "@/modules/knowledge-network/services/knowledge-network.service";
import type {
  KnowledgeNetworkObjectTypeMutationPayload,
  ObjectTypeDataProperty,
  ObjectTypeDataSource,
  ObjectTypeDetail,
  ObjectTypeLogicProperty,
} from "@/modules/knowledge-network/types/knowledge-network";

import {
  canSyncObjectResource,
  planObjectEdit,
} from "@/modules/knowledge-network/components/object-type/data-attribute/object-resource-sync";
import styles from "./ObjectTypeFormScene.module.css";

const IDENTIFIER_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
const LOGIC_PROPERTY_ERROR_PATTERNS = [
  /\u903b\u8f91\u5c5e\u6027\[([^\]]+)\]/i,
  /logic property\[([^\]]+)\]/i,
];

type BasicFormValues = {
  color: string;
  description: string;
  icon?: string;
  id?: string;
  name: string;
};

type ObjectTypeFormSceneProps = {
  mode: "create" | "edit";
};

export function ObjectTypeFormScene({ mode }: ObjectTypeFormSceneProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { message, modal } = useAppServices();
  const { networkId = "", objectTypeId = "" } = useParams<{
    networkId: string;
    objectTypeId?: string;
  }>();
  const [basicForm] = Form.useForm<BasicFormValues>();
  const dataAttributeRef = useRef<ObjectTypeDataAttributeEditorHandle>(null);
  const logicAttributeRef = useRef<ObjectTypeLogicAttributeEditorHandle>(null);
  const storage = useManagedStorage(networkId);
  const [requestId] = useState(newStorageRequest);
  const [loading, setLoading] = useState(mode === "edit");
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [doneStep, setDoneStep] = useState(0);
  const [basicValue, setBasicValue] = useState<BasicFormValues | null>(null);
  const [dataProperties, setDataProperties] = useState<ObjectTypeDataProperty[]>([]);
  const [original, setOriginal] = useState<ObjectTypeDetail>();
  const [dataSource, setDataSource] = useState<ObjectTypeDataSource | undefined>();
  const [catalogs, setCatalogs] = useState<ObjectResourceCatalog[]>([]);
  const [destination, setDestination] = useState<{ catalogId?: string; schema?: string }>({});
  const { catalogId, schema: selectedSchema } = destination;
  const schemas = catalogs.find((catalog) => catalog.id === catalogId)?.schemas ?? [];
  const schema =
    schemas.length === 1 ? schemas[0] : schemas.find((name) => name === selectedSchema);
  const [checkingSource, setCheckingSource] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const detectedSourceId = useRef<string | undefined>(undefined);
  const [sourceRefresh, setSourceRefresh] = useState(0);
  const [logicProperties, setLogicProperties] = useState<ObjectTypeLogicProperty[]>([]);
  const [logicValidationError, setLogicValidationError] =
    useState<ObjectTypeLogicAttributeExternalError | null>(null);
  const [pageTitle, setPageTitle] = useState(
    mode === "edit"
      ? t("knowledgeNetwork.objectTypeEditTitle")
      : t("knowledgeNetwork.objectTypeCreateTitle"),
  );

  const listPath = `/knowledge-network/workspace/${networkId}/object-types`;
  const returnPath = knowledgeNetworkReturnPath(networkId, location.state, listPath);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const leaveMessage = t("knowledgeNetwork.objectTypeUnsavedLeaveDescription");
      event.preventDefault();
      event.returnValue = leaveMessage;
      return leaveMessage;
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [t]);

  useEffect(() => {
    const loadData = async () => {
      if (!networkId) {
        return;
      }

      try {
        if (mode === "edit" && objectTypeId) {
          setLoading(true);
          const detail = await getKnowledgeNetworkObjectTypeDetail(networkId, objectTypeId, true);
          if (!detail) {
            throw new Error(t("common.notFound"));
          }
          const nextBasic: BasicFormValues = {
            color: detail.color || DEFAULT_RESOURCE_COLOR,
            description: detail.description,
            icon: detail.icon || DEFAULT_RESOURCE_ICON,
            id: detail.id,
            name: detail.name,
          };
          setBasicValue(nextBasic);
          setPageTitle(detail.name);
          basicForm.setFieldsValue(nextBasic);
          setDataProperties(
            detail.dataProperties.length > 0
              ? detail.dataProperties.map((item) => ({ ...item }))
              : [],
          );
          setOriginal(detail);
          const source = detail.dataSource?.id ? detail.dataSource : undefined;
          const binding = source
            ? await findObjectResource(networkId, source.id).catch(() => null)
            : null;
          setDataSource(binding?.source ?? source);
          setLogicProperties(detail.logicProperties.map((item) => ({ ...item })));
          setDoneStep(2);
        }
      } catch (error) {
        setLoadError(extractRequestErrorMessage(error));
      } finally {
        setLoading(false);
      }
    };

    void loadData();
  }, [basicForm, mode, networkId, objectTypeId, t]);

  const steps = useMemo(
    () => [
      { title: t("common.basicInfo") },
      { title: t("knowledgeNetwork.objectTypeDataProperty") },
      { title: t("knowledgeNetwork.objectTypeLogicProperty") },
    ],
    [t],
  );

  const logicPropertyNames = useMemo(
    () => logicProperties.map((item) => item.name),
    [logicProperties],
  );

  const extractLogicPropertyNameFromError = (errorMessage: string) => {
    for (const pattern of LOGIC_PROPERTY_ERROR_PATTERNS) {
      const matched = pattern.exec(errorMessage);
      if (matched?.[1]?.trim()) {
        return matched[1].trim();
      }
    }
    return null;
  };

  const dataAttributeBasicValue = useMemo(
    () =>
      basicValue
        ? {
            color: basicValue.color,
            id: basicValue.id ?? "",
            icon: basicValue.icon,
            name: basicValue.name,
          }
        : null,
    [basicValue],
  );

  const bindingId = basicValue?.id;
  useEffect(() => {
    if (
      storage.managed ||
      storage.loading ||
      storage.error ||
      currentStep !== 1 ||
      !bindingId ||
      dataSource?.id
    ) {
      setCheckingSource(false);
      return;
    }
    let active = true;
    setCheckingSource(true);
    setSourceError("");
    setCatalogs([]);
    void (async () => {
      const binding = await findObjectResource(networkId, bindingId);
      if (!active) return;
      if (binding) {
        detectedSourceId.current = bindingId;
        setDataSource(binding.source);
        setDataProperties((current) => matchObjectResourceFields(current, binding.fields));
        return;
      }
      const choices = await listWritableObjectResourceCatalogs(networkId);
      if (!active) return;
      setCatalogs(choices);
      setDestination((previous) => {
        const next =
          choices.length === 1
            ? choices[0]
            : choices.find((item) => item.id === previous.catalogId);
        if (
          next?.id === previous.catalogId &&
          previous.schema &&
          next?.schemas.includes(previous.schema)
        ) {
          return previous;
        }
        return { catalogId: next?.id };
      });
    })()
      .catch((error) => {
        if (active) setSourceError(extractRequestErrorMessage(error));
      })
      .finally(() => {
        if (active) setCheckingSource(false);
      });
    return () => {
      active = false;
    };
  }, [
    bindingId,
    currentStep,
    dataSource?.id,
    networkId,
    sourceRefresh,
    storage.managed,
    storage.loading,
    storage.error,
  ]);

  const handleDataAttributeChange = useCallback(
    ({
      dataProperties: nextProperties,
      dataSource: nextDataSource,
    }: {
      dataProperties: ObjectTypeDataProperty[];
      dataSource?: ObjectTypeDataSource;
    }) => {
      if (detectedSourceId.current !== nextDataSource?.id) detectedSourceId.current = undefined;
      setDataProperties((current) =>
        areDataPropertiesEqual(current, nextProperties) ? current : nextProperties,
      );
      setDataSource((current) =>
        areDataSourcesEqual(current, nextDataSource) ? current : nextDataSource,
      );
    },
    [],
  );

  const syncDataAttributeState = useCallback(
    (nextProperties: ObjectTypeDataProperty[], nextDataSource?: ObjectTypeDataSource) => {
      setDataProperties((current) =>
        areDataPropertiesEqual(current, nextProperties) ? current : nextProperties,
      );
      setDataSource((current) =>
        areDataSourcesEqual(current, nextDataSource) ? current : nextDataSource,
      );
    },
    [],
  );

  const goBack = () => {
    void modal.confirm({
      title: t("knowledgeNetwork.objectTypeUnsavedLeaveTitle"),
      content: t("knowledgeNetwork.objectTypeUnsavedLeaveDescription"),
      cancelText: t("common.cancel"),
      okText: t("knowledgeNetwork.objectTypeUnsavedLeaveOk"),
      onOk: () => {
        void navigate(returnPath);
      },
    });
  };

  const syncBasicValueFromForm = async (): Promise<BasicFormValues | null> => {
    try {
      const values = await basicForm.validateFields();
      if (!values.id) {
        values.id =
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
                byte.toString(16).padStart(2, "0"),
              ).join("");
        basicForm.setFieldValue("id", values.id);
      }
      if (detectedSourceId.current && detectedSourceId.current !== values.id) {
        detectedSourceId.current = undefined;
        setDataSource(undefined);
        setDataProperties((current) =>
          current.map((item) => ({ ...item, mappedField: undefined })),
        );
      }
      setBasicValue(values);
      if (mode === "edit") {
        setPageTitle(values.name.trim() || t("knowledgeNetwork.objectTypeEditTitle"));
      }
      return values;
    } catch {
      return null;
    }
  };

  const handleBasicNext = async () => {
    const values = await syncBasicValueFromForm();
    if (!values) {
      return;
    }

    setDoneStep((prev) => Math.max(prev, 1));
    setCurrentStep(1);
  };

  const handleDataPrev = async () => {
    try {
      const values = await dataAttributeRef.current?.getDataProperties();
      if (values) {
        syncDataAttributeState(values.dataProperties, values.dataSource);
      }
      setCurrentStep(0);
    } catch {
      // keep current step
    }
  };

  const handleDataNext = async () => {
    if (checkingSource) return;
    if (
      !storage.managed &&
      !dataSource?.id &&
      (sourceError || !catalogs.some((item) => item.id === catalogId))
    ) {
      void message.error(
        sourceError ||
          t(
            catalogs.length
              ? "knowledgeNetwork.objectTypeSelectTargetCatalog"
              : "knowledgeNetwork.objectTypeNoTargetCatalog",
          ),
      );
      return;
    }
    if (!storage.managed && !dataSource?.id && schemas.length && !schema) {
      void message.error(t("knowledgeNetwork.objectTypeSelectTargetDatabase"));
      return;
    }
    try {
      const values = await dataAttributeRef.current?.validateFields();
      if (!values) {
        return;
      }
      syncDataAttributeState(values.dataProperties, values.dataSource);
      setDoneStep((prev) => Math.max(prev, 2));
      setCurrentStep(2);
    } catch {
      // validation message handled in editor
    }
  };

  const handleLogicPrev = async () => {
    try {
      const values = await logicAttributeRef.current?.validateFields();
      if (values) {
        setLogicProperties(values.logicProperties);
      }
      setCurrentStep(1);
    } catch {
      setCurrentStep(1);
    }
  };

  const handleSubmit = async () => {
    let normalizedBasicValue = basicValue;
    let normalizedDataProperties = dataProperties;
    let normalizedDataSource = dataSource;
    let normalizedLogicProperties = logicProperties;

    if (currentStep === 0) {
      try {
        normalizedBasicValue = await basicForm.validateFields();
        setBasicValue(normalizedBasicValue);
      } catch {
        setCurrentStep(0);
        return;
      }
    } else {
      const storedBasicValue = basicForm.getFieldsValue(true) as Partial<BasicFormValues>;
      normalizedBasicValue = basicValue
        ? {
            color: storedBasicValue.color ?? basicValue.color,
            description: storedBasicValue.description ?? basicValue.description,
            icon: storedBasicValue.icon ?? basicValue.icon,
            id: storedBasicValue.id ?? basicValue.id,
            name: storedBasicValue.name ?? basicValue.name,
          }
        : null;
      if (normalizedBasicValue) {
        setBasicValue(normalizedBasicValue);
      }
    }

    if (!normalizedBasicValue?.name?.trim()) {
      setCurrentStep(0);
      return;
    }

    try {
      const dataValues = await dataAttributeRef.current?.validateFields();
      if (dataValues) {
        normalizedDataProperties = dataValues.dataProperties;
        normalizedDataSource = dataValues.dataSource;
        syncDataAttributeState(dataValues.dataProperties, dataValues.dataSource);
      }
    } catch {
      setCurrentStep(1);
      return;
    }

    try {
      const logicValues = await logicAttributeRef.current?.validateFields();
      if (logicValues) {
        normalizedLogicProperties = logicValues.logicProperties;
        setLogicProperties(logicValues.logicProperties);
      }
    } catch {
      return;
    }

    const existing = mode === "edit" ? original : undefined;
    const payload: KnowledgeNetworkObjectTypeMutationPayload = {
      color: normalizedBasicValue.color,
      conceptGroupIds: existing?.conceptGroupIds ?? [],
      conceptGroupNames: existing?.conceptGroupNames,
      dataProperties: normalizedDataProperties,
      dataSource: normalizedDataSource,
      description: normalizedBasicValue.description,
      icon: normalizedBasicValue.icon,
      id: normalizedBasicValue.id,
      logicProperties: normalizedLogicProperties,
      name: normalizedBasicValue.name,
      tags: existing?.tags ?? [],
    };

    let createdResourceId: string | undefined;
    setSubmitting(true);
    setLogicValidationError(null);
    try {
      const resourceId = normalizedDataSource?.id || normalizedBasicValue.id;
      const checked = validateObjectTypeDataProperties(normalizedDataProperties);
      if (!checked.valid || !resourceId) {
        setCurrentStep(1);
        if (!checked.valid) void message.error(t(`knowledgeNetwork.${checked.messageKey}`));
        return;
      }
      if (storage.managed && mode === "create") {
        await createKnowledgeNetworkObjectType(
          networkId,
          { ...payload, dataSource: undefined, dataProperties: checked.value },
          requestId,
        );
        void message.success(t("knowledgeNetwork.storagePending"));
        void navigate(returnPath);
        return;
      }
      if (storage.managed && !normalizedDataSource?.id) {
        void message.error(t("knowledgeNetwork.objectTypeIndexStateResourceMissing"));
        return;
      }
      let binding = await findObjectResource(networkId, resourceId);
      if (!binding) {
        if (normalizedDataSource?.id) {
          // Preserve the binding on lookup failure. Creating a replacement
          // requires an explicit selection or unlink in the data editor.
          setCurrentStep(1);
          void message.error(t("knowledgeNetwork.objectTypeIndexStateResourceMissing"));
          return;
        }
        const writable = await listWritableObjectResourceCatalogs(networkId);
        const target = catalogId
          ? writable.find((item) => item.id === catalogId)
          : writable.length === 1
            ? writable[0]
            : undefined;
        if (!target) {
          setCurrentStep(1);
          void message.error(
            t(
              writable.length
                ? "knowledgeNetwork.objectTypeSelectTargetCatalog"
                : "knowledgeNetwork.objectTypeNoTargetCatalog",
            ),
          );
          return;
        }
        const targetSchema =
          schema ?? (target.schemas.length === 1 ? target.schemas[0] : undefined);
        if (targetSchema ? !target.schemas.includes(targetSchema) : target.schemas.length > 0) {
          setCurrentStep(1);
          setSourceRefresh((count) => count + 1);
          void message.error(t("knowledgeNetwork.objectTypeSelectTargetDatabase"));
          return;
        }
        await validateKnowledgeNetworkObjectType(
          networkId,
          { ...payload, dataProperties: checked.value },
          mode === "edit" ? objectTypeId : undefined,
        );
        const network = await getKnowledgeNetwork(networkId, { skipErrorToast: true });
        binding = await createObjectResource(
          networkId,
          target.id,
          normalizedBasicValue.name.trim(),
          checked.value,
          targetSchema,
          {
            id: normalizedBasicValue.id || resourceId,
            description: normalizedBasicValue.description,
            networkName: network?.name || networkId,
          },
        );
        detectedSourceId.current = resourceId;
        createdResourceId = binding.source.id;
      }
      const sameBinding = original?.dataSource?.id === binding.source.id;
      const managed = canSyncObjectResource(original, binding.source, networkId);
      if (
        sameBinding &&
        normalizedDataSource?.revision &&
        normalizedDataSource.revision !== binding.source.revision
      ) {
        setDataSource(binding.source);
        setCurrentStep(1);
        void message.warning(t("knowledgeNetwork.objectSyncChanged"));
        return;
      }
      const plan =
        original && sameBinding
          ? planObjectEdit(original, payload, checked.value, binding.fields, managed)
          : undefined;
      if (plan?.blocked) {
        setCurrentStep(1);
        void message.error(t("knowledgeNetwork.objectSyncProtected"));
        return;
      }
      const mapped = plan?.mapped ?? matchObjectResourceFields(checked.value, binding.fields);
      const unmatched = mapped.filter((item) => !item.mappedField);
      if (unmatched.length) {
        setCurrentStep(1);
        void message.error(
          t("knowledgeNetwork.objectTypeAutoMapFailed", {
            fields: unmatched.map((item) => item.name).join(", "),
          }),
        );
        return;
      }
      if (!plan?.additions.length) syncDataAttributeState(mapped, binding.source);
      payload.dataSource = binding.source;
      payload.dataProperties = mapped;
      // A single-object PUT preserves omitted declarations and validates before
      // synchronizing. Batch overwrite validation treats omissions as removals.
      if (mode === "edit" && objectTypeId) {
        if (plan?.changes.length && original) {
          const source = binding.source;
          if (managed && original.revision && source.revision) {
            payload.resourceSync = {
              object_version: original.revision,
              resource_version: source.revision,
              add_fields: plan.additions,
            };
          }
          const confirmed =
            (storage.managed &&
              managed &&
              !plan.changes.some((change) => change.kind === "retain")) ||
            (await new Promise<boolean>((resolve) => {
              modal.confirm({
                title: t("knowledgeNetwork.objectSyncConfirm"),
                width: 620,
                content: (
                  <div>
                    <p>
                      {[source.name, source.schema, source.physicalTable]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <div style={{ maxHeight: 320, overflow: "auto", overflowWrap: "anywhere" }}>
                      {plan.changes.map((change, index) => (
                        <p key={index}>
                          <strong>{t(`knowledgeNetwork.objectSyncChange.${change.kind}`)}</strong>{" "}
                          {change.name}
                          {change.before !== undefined && <> · {change.before || "—"} → </>}
                          {change.after !== undefined && (
                            <>
                              {change.before === undefined ? " · " : ""}
                              {change.after || "—"}
                            </>
                          )}
                        </p>
                      ))}
                    </div>
                    <p>
                      {t(
                        managed
                          ? "knowledgeNetwork.objectSyncSafe"
                          : "knowledgeNetwork.objectSyncExternal",
                      )}
                    </p>
                  </div>
                ),
                okText: t("knowledgeNetwork.objectSyncSave"),
                cancelText: t("common.cancel"),
                onOk: () => {
                  resolve(true);
                },
                onCancel: () => {
                  resolve(false);
                },
              });
            }));
          if (!confirmed) return;
          if (managed && original.name !== payload.name) {
            const prefix = source.name?.endsWith("_" + original.name)
              ? source.name.slice(0, -original.name.length)
              : "";
            payload.dataSource = { ...source, name: prefix + payload.name };
          }
        }
        await updateKnowledgeNetworkObjectType(networkId, objectTypeId, payload);
      } else {
        await validateKnowledgeNetworkObjectType(networkId, payload);
        await createKnowledgeNetworkObjectType(networkId, payload);
      }

      void message.success(t("common.success"));
      void navigate(returnPath);
    } catch (error) {
      const errorMessage = storage.managed
        ? storageError(error)
        : extractRequestErrorMessage(error);
      if (payload.resourceSync) void message.warning(t("knowledgeNetwork.objectSyncRetry"));
      if (createdResourceId) {
        void message.warning(
          t("knowledgeNetwork.objectTypeResourceRetained", { id: createdResourceId }),
        );
      }
      const logicPropertyName = extractLogicPropertyNameFromError(errorMessage);
      if (logicPropertyName) {
        setLogicValidationError({
          message: errorMessage,
          propertyName: logicPropertyName,
          serial: Date.now(),
        });
        setCurrentStep(2);
      }
      void message.error(errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStepChange = (nextStep: number) => {
    if (submitting || nextStep === currentStep || nextStep > doneStep) return;
    if (nextStep === 2 && currentStep === 1) {
      void handleDataNext();
      return;
    }

    void (async () => {
      try {
        if (nextStep === 1 && currentStep === 2) {
          const values = await logicAttributeRef.current?.validateFields();
          if (values) {
            setLogicProperties(values.logicProperties);
          }
        }

        if (nextStep === 0 && currentStep >= 1) {
          const values = await dataAttributeRef.current?.getDataProperties();
          if (values) {
            syncDataAttributeState(values.dataProperties, values.dataSource);
          }
        }

        if (currentStep === 0) {
          const basicValues = await syncBasicValueFromForm();
          if (!basicValues) {
            return;
          }
        }

        setCurrentStep(nextStep);
      } catch {
        // Validation feedback is displayed by the editor; keep the current step.
      }
    })();
  };

  const renderStepContent = () => {
    if (currentStep === 0) {
      return (
        <div className={styles.basicForm}>
          <Form
            colon={false}
            form={basicForm}
            initialValues={{
              color: DEFAULT_RESOURCE_COLOR,
              description: "",
              icon: DEFAULT_RESOURCE_ICON,
            }}
            labelAlign="left"
            labelCol={{ flex: "160px" }}
            wrapperCol={{ flex: "auto" }}
          >
            <Form.Item
              label={t("knowledgeNetwork.objectTypeName")}
              name="name"
              rules={[
                { message: t("knowledgeNetwork.objectTypeNameRequired"), required: true },
                { max: 40, message: t("knowledgeNetwork.objectTypeNameMaxLength") },
              ]}
            >
              <Input maxLength={40} showCount />
            </Form.Item>
            <Form.Item
              label="ID"
              name="id"
              rules={[
                { max: 40, message: t("knowledgeNetwork.objectTypeNameMaxLength") },
                {
                  message: t("knowledgeNetwork.objectTypeIdPattern"),
                  pattern: IDENTIFIER_PATTERN,
                },
              ]}
            >
              <Input disabled={mode === "edit"} />
            </Form.Item>
            <Form.Item label={t("knowledgeNetwork.iconField")} name="icon">
              <ResourceIconSelect inModal={false} />
            </Form.Item>
            <Form.Item label={t("knowledgeNetwork.color")} name="color">
              <ResourceColorSelect inModal={false} />
            </Form.Item>
            <Form.Item label={t("knowledgeNetwork.descriptionField")} name="description">
              <Input.TextArea autoSize={{ minRows: 6, maxRows: 10 }} maxLength={1000} showCount />
            </Form.Item>
          </Form>
        </div>
      );
    }

    if (currentStep === 1) {
      if (!dataAttributeBasicValue) {
        return null;
      }

      return (
        <div className={styles.dataAttributePanel}>
          <ObjectTypeDataAttributeEditor
            basicValue={dataAttributeBasicValue}
            catalogId={catalogId}
            catalogs={catalogs}
            managedStorage={storage.managed}
            checkingSource={checkingSource}
            dataProperties={dataProperties}
            dataSource={dataSource}
            logicPropertyNames={logicPropertyNames}
            networkId={networkId}
            onCatalogChange={(id) => setDestination({ catalogId: id })}
            onSchemaChange={(name) => setDestination({ catalogId, schema: name })}
            schema={schema}
            onChange={handleDataAttributeChange}
            onRetrySource={() => setSourceRefresh((count) => count + 1)}
            physicalResourcesOnly={mode === "edit"}
            syncStatus={
              original && dataSource
                ? t(
                    canSyncObjectResource(original, dataSource, networkId)
                      ? "knowledgeNetwork.objectSyncManaged"
                      : original.resourceShared && original.dataSource?.id === dataSource.id
                        ? "knowledgeNetwork.objectSyncShared"
                        : "knowledgeNetwork.objectSyncExternal",
                  )
                : undefined
            }
            ref={dataAttributeRef}
            sourceError={sourceError}
          />
        </div>
      );
    }

    if (!basicValue) {
      return null;
    }

    return (
      <div className={styles.logicAttributePanel}>
        <ObjectTypeLogicAttributeEditor
          basicValue={{
            color: basicValue.color,
            icon: basicValue.icon,
            name: basicValue.name,
          }}
          dataProperties={dataProperties}
          externalError={logicValidationError}
          logicProperties={logicProperties}
          networkId={networkId}
          objectTypeId={objectTypeId ?? ""}
          onChange={setLogicProperties}
          ref={logicAttributeRef}
        />
      </div>
    );
  };

  if (storage.error)
    return (
      <div role="alert">
        {storage.error}{" "}
        <button type="button" onClick={storage.reload}>
          {t("common.retry")}
        </button>
      </div>
    );
  if (loading || storage.loading) {
    return (
      <ResourceFormStepsShell
        currentStep={0}
        doneStep={0}
        onBack={goBack}
        steps={steps}
        title={pageTitle}
      >
        <div className={styles.loadingState}>
          <Spin />
        </div>
      </ResourceFormStepsShell>
    );
  }

  const stepActions = loadError
    ? undefined
    : currentStep === 0
      ? {
          next: {
            loading: submitting,
            onClick: () => {
              void handleBasicNext();
            },
            text: t("common.next"),
          },
        }
      : currentStep === 1
        ? {
            prev: {
              onClick: () => {
                void handleDataPrev();
              },
              text: t("common.previous"),
            },
            next: {
              loading: checkingSource,
              onClick: () => {
                void handleDataNext();
              },
              text: t("common.next"),
            },
          }
        : currentStep === 2
          ? {
              prev: {
                onClick: () => {
                  void handleLogicPrev();
                },
                text: t("common.previous"),
              },
              save: {
                loading: submitting,
                onClick: () => {
                  void handleSubmit();
                },
                text: t("knowledgeNetwork.objectTypeSaveAndExit"),
              },
            }
          : undefined;

  return (
    <ResourceFormStepsShell
      actions={stepActions}
      currentStep={currentStep}
      doneStep={doneStep}
      onBack={goBack}
      onStepChange={handleStepChange}
      steps={steps}
      title={pageTitle}
    >
      {loadError ? (
        <Alert className={styles.loadError} message={loadError} showIcon type="error" />
      ) : null}
      {loadError ? null : renderStepContent()}
    </ResourceFormStepsShell>
  );
}
