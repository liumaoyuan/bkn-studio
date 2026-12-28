/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ShareAltOutlined } from "@ant-design/icons";
import { Alert, Form, Input, Spin } from "antd";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { useAppServices } from "@/framework/context/use-app-services";
import { extractRequestErrorMessage } from "@/framework/request/error-message";
import {
  buildRelationTypeMappingRulesFromDetail,
  createDefaultRelationTypeMappingValues,
  normalizeRelationTypeMappingValues,
  validateRelationTypeMappingValues,
  type RelationTypeMappingFormValues,
} from "@/modules/knowledge-network/components/relation-type/mapping-utils";
import { DEFAULT_RESOURCE_COLOR } from "@/modules/knowledge-network/components/shared/ResourceColorSelect";
import {
  ManagedRelation,
  prepareDirectLink,
  type JoinKind,
} from "../components/relation-type/ManagedRelation";
import { useManagedStorage, storageError, newStorageRequest } from "../services/managed-storage";
import { ResourceFormStepsShell } from "@/modules/knowledge-network/components/shared/ResourceFormStepsShell";
import { knowledgeNetworkReturnPath } from "@/modules/knowledge-network/lib/knowledge-network-navigation";
import {
  createKnowledgeNetworkRelationType,
  getKnowledgeNetworkRelationTypeDetail,
  getKnowledgeNetworkObjectType,
  listKnowledgeNetworkObjectTypePage,
  updateKnowledgeNetworkRelationType,
} from "@/modules/knowledge-network/services/knowledge-network.service";
import type {
  KnowledgeNetworkObjectTypeRecord,
  KnowledgeNetworkRelationTypeMutationPayload,
} from "@/modules/knowledge-network/types/knowledge-network";

import styles from "./ObjectTypeFormScene.module.css";

const RelationTypeMappingEditor = lazy(async () => {
  const module =
    await import("@/modules/knowledge-network/components/relation-type/RelationTypeMappingEditor");
  return { default: module.RelationTypeMappingEditor };
});

const IDENTIFIER_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

type BasicFormValues = {
  color: string;
  description: string;
  id?: string;
  name: string;
};

type RelationTypeFormSceneProps = {
  mode: "create" | "edit";
};

export function RelationTypeFormScene({ mode }: RelationTypeFormSceneProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { message, modal } = useAppServices();
  const { networkId = "", relationTypeId = "" } = useParams<{
    networkId: string;
    relationTypeId?: string;
  }>();
  const [basicForm] = Form.useForm<BasicFormValues>();
  const [originalTags, setOriginalTags] = useState<string[]>([]);
  const [joinKind, setJoinKind] = useState<JoinKind>("source");
  const storage = useManagedStorage(networkId);
  const [requestId] = useState(newStorageRequest);
  const [loading, setLoading] = useState(mode === "edit");
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [objectTypes, setObjectTypes] = useState<KnowledgeNetworkObjectTypeRecord[]>([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [doneStep, setDoneStep] = useState(0);
  const [basicValue, setBasicValue] = useState<BasicFormValues | null>(null);
  const [mappingValue, setMappingValue] = useState<RelationTypeMappingFormValues>(
    createDefaultRelationTypeMappingValues(),
  );
  const [pageTitle, setPageTitle] = useState(
    mode === "edit"
      ? t("knowledgeNetwork.relationTypeEditTitle")
      : t("knowledgeNetwork.relationTypeCreateTitle"),
  );

  const listPath = `/knowledge-network/workspace/${networkId}/relation-types`;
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
        const objectTypePage = await listKnowledgeNetworkObjectTypePage(networkId, {
          direction: "asc",
          limit: 20,
          offset: 0,
          sort: "name",
        });
        let nextObjectTypes = objectTypePage.entries;
        setObjectTypes(nextObjectTypes);

        if (mode === "edit" && relationTypeId) {
          setLoading(true);
          const detail = await getKnowledgeNetworkRelationTypeDetail(networkId, relationTypeId);
          if (!detail) {
            throw new Error(t("common.notFound"));
          }

          setOriginalTags(detail.tags ?? []);
          const nextBasic: BasicFormValues = {
            color: detail.color,
            description: detail.description,
            id: detail.id,
            name: detail.name,
          };
          const nextMapping: RelationTypeMappingFormValues = {
            mappingMode: detail.mappingMode,
            mappingRules: buildRelationTypeMappingRulesFromDetail(detail),
          };
          const selectedObjectTypeIds = Array.from(
            new Set(
              [
                nextMapping.mappingRules.sourceObjectTypeId,
                nextMapping.mappingRules.targetObjectTypeId,
              ].filter(Boolean),
            ),
          );
          const selectedObjectTypes = await Promise.all(
            selectedObjectTypeIds
              .filter((id) => !nextObjectTypes.some((item) => item.id === id))
              .map((id) => getKnowledgeNetworkObjectType(networkId, id)),
          );
          nextObjectTypes = [
            ...nextObjectTypes,
            ...selectedObjectTypes.filter((item): item is KnowledgeNetworkObjectTypeRecord =>
              Boolean(item),
            ),
          ];
          setObjectTypes(nextObjectTypes);

          setBasicValue(nextBasic);
          setMappingValue(nextMapping);
          setPageTitle(detail.name);
          basicForm.setFieldsValue(nextBasic);
          setDoneStep(1);
        } else {
          setObjectTypes(nextObjectTypes);
        }
      } catch (error) {
        setLoadError(extractRequestErrorMessage(error));
      } finally {
        setLoading(false);
      }
    };

    void loadData();
  }, [basicForm, mode, networkId, relationTypeId, t]);

  const steps = useMemo(
    () => [
      { title: t("common.basicInfo") },
      { title: t("knowledgeNetwork.relationTypeMappingStep") },
    ],
    [t],
  );

  const validPropertyMappingCount = useMemo(() => {
    if (mappingValue.mappingMode === "resource") {
      return mappingValue.mappingRules.resourceMappings.filter(
        (item) =>
          item.sourceObjectPropertyName &&
          item.resourceSourcePropertyName &&
          item.resourceTargetPropertyName &&
          item.targetObjectPropertyName,
      ).length;
    }

    return mappingValue.mappingRules.propertyMappings.filter(
      (item) => item.sourcePropertyName && item.targetPropertyName,
    ).length;
  }, [mappingValue]);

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
      const nextBasic: BasicFormValues = {
        ...values,
        color: basicValue?.color ?? DEFAULT_RESOURCE_COLOR,
      };
      setBasicValue(nextBasic);
      if (mode === "edit") {
        setPageTitle(nextBasic.name.trim() || t("knowledgeNetwork.relationTypeEditTitle"));
      }
      return nextBasic;
    } catch {
      return null;
    }
  };

  const handleStepChange = (nextStep: number) => {
    void (async () => {
      if (nextStep === currentStep) {
        return;
      }

      if (nextStep > doneStep) {
        if (nextStep === 1 && currentStep === 0) {
          const values = await syncBasicValueFromForm();
          if (!values) {
            return;
          }
          setDoneStep(1);
        } else {
          return;
        }
      }

      if (nextStep === 0 && basicValue) {
        basicForm.setFieldsValue(basicValue);
      }

      setCurrentStep(nextStep);
    })();
  };

  const handleBasicNext = async () => {
    const values = await syncBasicValueFromForm();
    if (!values) {
      return;
    }

    setDoneStep((prev) => Math.max(prev, 1));
    setCurrentStep(1);
  };

  const handleSubmit = async () => {
    let resolvedBasic = basicValue;
    if (currentStep === 0 || !resolvedBasic) {
      resolvedBasic = await syncBasicValueFromForm();
      if (!resolvedBasic) {
        return;
      }
    }

    const automatic = storage.managed && mode === "create";
    const validationError =
      automatic &&
      mappingValue.mappingRules.sourceObjectTypeId &&
      mappingValue.mappingRules.targetObjectTypeId
        ? null
        : validateRelationTypeMappingValues(t, mappingValue);
    if (validationError) {
      void message.error(validationError);
      return;
    }

    const normalizedMapping = normalizeRelationTypeMappingValues(mappingValue);
    const payload: KnowledgeNetworkRelationTypeMutationPayload = {
      color: resolvedBasic.color,
      description: resolvedBasic.description,
      id: resolvedBasic.id || (storage.managed ? "rt_" + requestId.replaceAll("-", "") : undefined),
      mappingMode: normalizedMapping.mappingMode,
      mappingRules: normalizedMapping.mappingRules,
      name: resolvedBasic.name,
      sourceObjectTypeId: normalizedMapping.mappingRules.sourceObjectTypeId,
      tags: mode === "edit" ? originalTags : [],
      targetObjectTypeId: normalizedMapping.mappingRules.targetObjectTypeId,
    };

    setSubmitting(true);
    try {
      if (mode === "edit" && relationTypeId) {
        await updateKnowledgeNetworkRelationType(networkId, relationTypeId, payload);
      } else {
        if (automatic && joinKind !== "bridge") {
          normalizedMapping.mappingRules.propertyMappings = await prepareDirectLink(
            networkId,
            mappingValue,
            joinKind,
            requestId,
          );
        }
        await createKnowledgeNetworkRelationType(
          networkId,
          payload,
          storage.managed ? requestId : undefined,
        );
      }

      void message.success(t("common.success"));
      void navigate(returnPath);
    } catch (error) {
      void message.error(storage.managed ? storageError(error) : extractRequestErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const renderRelationInfoBar = () => {
    if (!basicValue || currentStep === 0) {
      return null;
    }

    const mappingModeLabel =
      mappingValue.mappingMode === "direct"
        ? t("knowledgeNetwork.relationTypeDirectMapping")
        : t("knowledgeNetwork.relationTypeResourceMapping");

    return (
      <div className={styles.objectInfoBar}>
        <div className={styles.objectInfoMain}>
          <span
            className={styles.objectInfoIcon}
            style={{ backgroundColor: basicValue.color ?? DEFAULT_RESOURCE_COLOR }}
          >
            <ShareAltOutlined />
          </span>
          <span className={styles.objectInfoName}>{basicValue.name}</span>
        </div>
        <div className={styles.objectInfoStats}>
          <span>{mappingModeLabel}</span>
          {mappingValue.mappingMode === "direct" ? (
            <span>
              {t("knowledgeNetwork.relationTypePropertyMappingCount", {
                count: validPropertyMappingCount,
              })}
            </span>
          ) : (
            <span>
              {t("knowledgeNetwork.relationTypeResourceMappingCount", {
                count: validPropertyMappingCount,
              })}
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderStepContent = () => {
    if (currentStep === 0) {
      return (
        <div className={styles.basicForm}>
          <Form
            colon={false}
            form={basicForm}
            initialValues={{
              description: "",
              name: "",
            }}
            labelAlign="left"
            labelCol={{ span: 4 }}
            wrapperCol={{ span: 20 }}
          >
            <Form.Item
              label={t("knowledgeNetwork.relationTypeName")}
              name="name"
              rules={[
                {
                  message: t("knowledgeNetwork.relationTypeNameRequired"),
                  required: true,
                },
                {
                  max: 40,
                  message: t("knowledgeNetwork.objectTypeNameMaxLength"),
                },
              ]}
            >
              <Input maxLength={40} showCount />
            </Form.Item>
            <Form.Item
              label="ID"
              name="id"
              rules={[
                {
                  max: 40,
                  message: t("knowledgeNetwork.objectTypeNameMaxLength"),
                },
                {
                  message: t("knowledgeNetwork.objectTypeIdPattern"),
                  pattern: IDENTIFIER_PATTERN,
                },
              ]}
            >
              <Input disabled={mode === "edit"} />
            </Form.Item>
            <Form.Item label={t("knowledgeNetwork.descriptionField")} name="description">
              <Input.TextArea autoSize={{ minRows: 6, maxRows: 10 }} maxLength={1000} showCount />
            </Form.Item>
          </Form>
        </div>
      );
    }

    return (
      <>
        {renderRelationInfoBar()}
        <div className={`${styles.sectionPanel} ${styles.mappingFormPanel}`}>
          <Suspense
            fallback={
              <div className={styles.loadingState}>
                <Spin />
              </div>
            }
          >
            {storage.managed && mode === "edit" ? (
              <Alert
                type="info"
                showIcon
                message={t("knowledgeNetwork.storageRelationLocked")}
                description={[
                  mappingValue.mappingRules.sourceObjectTypeId,
                  mappingValue.mappingRules.targetObjectTypeId,
                ]
                  .map((id) => objectTypes.find((item) => item.id === id)?.name ?? id)
                  .join(" → ")}
              />
            ) : storage.managed ? (
              <ManagedRelation
                kind={joinKind}
                setKind={setJoinKind}
                objects={objectTypes}
                value={mappingValue}
                onChange={setMappingValue}
              />
            ) : (
              <RelationTypeMappingEditor
                networkId={networkId}
                objectTypes={objectTypes}
                onChange={setMappingValue}
                value={mappingValue}
              />
            )}
          </Suspense>
        </div>
      </>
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
      : {
          prev: {
            onClick: () => {
              handleStepChange(0);
            },
            text: t("common.previous"),
          },
          save: {
            loading: submitting,
            onClick: () => {
              void handleSubmit();
            },
            text: t("knowledgeNetwork.relationTypeSaveAndExit"),
          },
        };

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
