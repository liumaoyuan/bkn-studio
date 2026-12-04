/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { PartitionOutlined, RobotOutlined } from "@ant-design/icons";

import type { ConsoleNavContribution } from "@/app/shell/navigation/types";

export const reportGraphNavigation: ConsoleNavContribution = {
  parentKey: "general-business-knowledge-network",
  items: [
    {
      key: "report-graph",
      labelKey: "reportGraph.navigation.label",
      icon: <PartitionOutlined />,
      path: "/report-graph",
      permission: "data_ingestion:view",
    },
    {
      key: "report-graph-agent",
      labelKey: "reportGraph.navigation.agentLabel",
      icon: <RobotOutlined />,
      path: "/report-graph/agent",
      permission: "data_ingestion:agent_use",
    },
  ],
};
