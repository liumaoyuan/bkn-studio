/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAppServices } from "@/framework/context/use-app-services";
import type { KnowledgeNetworkWorkspaceSection } from "@/modules/knowledge-network/contracts/scenes";
import { ActionTypeListPanel } from "@/modules/knowledge-network/components/action-type/ActionTypeListPanel";
import { CapabilityListPanel } from "@/modules/knowledge-network/components/capability/CapabilityListPanel";
import { FunctionCreateDrawer } from "@/modules/knowledge-network/components/capability/FunctionCreateDrawer";
import { FunctionEditDrawer } from "@/modules/knowledge-network/components/capability/FunctionEditDrawer";
import { ConceptGroupListPanel } from "@/modules/knowledge-network/components/concept-group/ConceptGroupListPanel";
import { ObjectMetricListPanel } from "@/modules/knowledge-network/components/object-metric/ObjectMetricListPanel";
import { ObjectTypeListPanel } from "@/modules/knowledge-network/components/object-type/ObjectTypeListPanel";
import { RelationTypeListPanel } from "@/modules/knowledge-network/components/relation-type/RelationTypeListPanel";
import { RuleListPanel } from "@/modules/knowledge-network/components/rule/RuleListPanel";
import {
  deleteKnowledgeNetworkConceptGroup,
  deleteKnowledgeNetworkObjectType,
  deleteKnowledgeNetworkRelationType,
  importKnowledgeNetworkConceptGroup,
} from "@/modules/knowledge-network/services/knowledge-network.service";
import {
  attachKnowledgeNetworkCapabilities,
  detachKnowledgeNetworkCapabilities,
} from "@/modules/knowledge-network/services/capability-binding.service";
import { deleteKnowledgeNetworkFunction } from "@/modules/knowledge-network/services/function-creation.service";
import { storageError } from "@/modules/knowledge-network/services/managed-storage";
import { useWorkspaceData } from "@/modules/knowledge-network/scenes/workspace/useWorkspaceData";

type WorkspaceData = ReturnType<typeof useWorkspaceData>;

/** Functions and APIs share a backend capability type but have separate list actions. */
const CAPABILITY_SECTION_KIND = {
  apis: "api",
  functions: "function",
  mcp: "mcp",
  skills: "skill",
} as const;

const CAPABILITY_SECTION_TYPE = {
  apis: "function",
  functions: "function",
  mcp: "mcp_tool",
  skills: "skill",
} as const;

type WorkspaceResourceSectionProps = {
  canDelete: boolean;
  canExecute?: boolean;
  canModify: boolean;
  data: WorkspaceData;
  networkId: string;
  networkName: string;
  section: KnowledgeNetworkWorkspaceSection;
};

export function WorkspaceResourceSection({
  canDelete,
  canExecute,
  canModify,
  data,
  networkId,
  networkName,
  section,
}: WorkspaceResourceSectionProps) {
  const { t } = useTranslation();
  const { message } = useAppServices();
  const [createFunctionOpen, setCreateFunctionOpen] = useState(false);
  const [editingFunction, setEditingFunction] = useState<{
    boxId: string;
    toolId: string;
  } | null>(null);

  switch (section) {
    case "concept-groups":
      return (
        <ConceptGroupListPanel
          canModify={canModify}
          canDelete={canDelete}
          networkId={networkId}
          networkName={networkName}
          onDelete={async (records) => {
            await Promise.all(
              records.map((record) => deleteKnowledgeNetworkConceptGroup(networkId, record.id)),
            );
            void message.success(t("common.success"));
          }}
          onImport={(payload, importMode) =>
            importKnowledgeNetworkConceptGroup(networkId, payload, importMode)
          }
        />
      );
    case "object-types":
      return (
        <ObjectTypeListPanel
          canModify={canModify}
          canDelete={canDelete}
          networkId={networkId}
          networkName={networkName}
          onDelete={async (records) => {
            await Promise.all(
              records.map((record) => deleteKnowledgeNetworkObjectType(networkId, record.id)),
            );
            void message.success(t("common.success"));
          }}
        />
      );
    case "relation-types":
      return (
        <RelationTypeListPanel
          canModify={canModify}
          canDelete={canDelete}
          networkId={networkId}
          networkName={networkName}
          onDelete={async (records) => {
            try {
              await Promise.all(
                records.map((record) => deleteKnowledgeNetworkRelationType(networkId, record.id)),
              );
              void message.success(t("common.success"));
            } catch (error) {
              void message.error(storageError(error));
              throw error;
            }
          }}
        />
      );
    case "action-types":
      return <ActionTypeListPanel key={networkId} networkId={networkId} canModify={canModify} />;
    case "rules":
      return (
        <RuleListPanel
          key={networkId}
          networkId={networkId}
          networkName={networkName}
          onRulesChanged={() => void data.reloadRulesTotal()}
        />
      );
    case "metrics":
      return (
        <ObjectMetricListPanel
          canDelete={canDelete}
          canModify={canModify}
          key={networkId}
          networkId={networkId}
          networkName={networkName}
        />
      );
    case "functions":
    case "apis":
    case "mcp":
    case "skills": {
      const kind = CAPABILITY_SECTION_KIND[section];
      const capabilityType = CAPABILITY_SECTION_TYPE[section];
      const sectionData =
        section === "skills"
          ? data.skills
          : section === "mcp"
            ? data.mcpTools
            : section === "apis"
              ? data.apis
              : data.functions;
      return (
        <>
          <CapabilityListPanel
            canExecute={canExecute}
            networkId={networkId}
            canDelete={canModify}
            canModify={canModify}
            data={sectionData}
            kind={kind}
            loading={data.sectionLoading}
            onCreateFunction={
              section === "functions" ? () => setCreateFunctionOpen(true) : undefined
            }
            onDeleteFunction={(record) => deleteKnowledgeNetworkFunction(networkId, record)}
            onOpenFunction={(record) =>
              setEditingFunction({ boxId: record.boxId, toolId: record.capabilityId })
            }
            onDetach={async (bindingIds) => {
              await detachKnowledgeNetworkCapabilities(networkId, bindingIds);
              await data.reloadCapabilities(capabilityType);
            }}
            onMount={async (inputs) => {
              const created = await attachKnowledgeNetworkCapabilities(networkId, inputs);
              await data.reloadCapabilities(capabilityType);
              return created.length;
            }}
            onRefresh={async () => {
              await data.reloadCapabilities(capabilityType);
            }}
          />
          {section === "functions" ? (
            <>
              <FunctionCreateDrawer
                networkId={networkId}
                networkName={networkName}
                onClose={() => setCreateFunctionOpen(false)}
                onCreated={async () => {
                  await data.reloadCapabilities("function");
                }}
                open={createFunctionOpen}
              />
              <FunctionEditDrawer
                boxId={editingFunction?.boxId ?? ""}
                networkId={networkId}
                networkName={networkName}
                onClose={() => setEditingFunction(null)}
                onSaved={async () => {
                  await data.reloadCapabilities("function");
                }}
                open={editingFunction !== null}
                toolId={editingFunction?.toolId ?? ""}
              />
            </>
          ) : null}
        </>
      );
    }
    default:
      return null;
  }
}
