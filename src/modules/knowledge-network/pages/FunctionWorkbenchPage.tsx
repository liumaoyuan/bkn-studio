/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Alert } from "antd";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { PermissionGate } from "@/framework/permission/PermissionGate";
import { FunctionWorkbenchScene } from "@/modules/execution-factory/scenes/FunctionWorkbenchScene";
import { KnowledgeNetworkResourceConfigStandalonePage } from "@/modules/knowledge-network/pages/KnowledgeNetworkResourceConfigStandalonePage";

/**
 * Hosts the function workbench inside the knowledge network so viewing or editing a function no
 * longer sends the user into the execution factory. The workbench itself is unchanged.
 */
export function FunctionWorkbenchPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    boxId = "",
    networkId = "",
    toolId = "",
  } = useParams<{
    boxId: string;
    networkId: string;
    toolId: string;
  }>();

  return (
    <KnowledgeNetworkResourceConfigStandalonePage>
      <PermissionGate
        fallback={<Alert message={t("common.noPermission")} showIcon type="warning" />}
        permissions="execution-factory:function:view"
      >
        <FunctionWorkbenchScene
          boxId={boxId}
          onBack={() => {
            void navigate(`/knowledge-network/workspace/${networkId}/functions`, { replace: true });
          }}
          targetToolId={toolId}
          titleOverride={t("knowledgeNetwork.capabilityFunctionsTitle")}
        />
      </PermissionGate>
    </KnowledgeNetworkResourceConfigStandalonePage>
  );
}
