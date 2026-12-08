/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Modal, Tabs } from "antd";
import { useTranslation } from "react-i18next";

import { RuleOverviewPanel } from "@/modules/knowledge-network/components/rule/RuleOverviewPanel";
import { RuleRunLogsPanel } from "@/modules/knowledge-network/components/rule/RuleRunLogsPanel";
import type { KnowledgeNetworkRule } from "@/modules/knowledge-network/types/rule";

type RuleDetailModalProps = {
  networkId: string;
  onClose: () => void;
  open: boolean;
  rule: KnowledgeNetworkRule | null;
};

/**
 * Read-only rule detail and run history, opened from the rule list. The list has no route to the
 * detail page, so this modal is the entry point from a listed rule.
 */
export function RuleDetailModal({ networkId, onClose, open, rule }: RuleDetailModalProps) {
  const { t } = useTranslation();
  return (
    <Modal
      destroyOnHidden
      footer={null}
      onCancel={onClose}
      open={open && Boolean(rule)}
      title={rule?.name}
      width={880}
    >
      {rule ? (
        <Tabs
          items={[
            {
              children: <RuleOverviewPanel networkId={networkId} rule={rule} />,
              key: "overview",
              label: t("knowledgeNetwork.ruleDetailTabOverview"),
            },
            {
              children: <RuleRunLogsPanel networkId={networkId} ruleId={rule.id} />,
              key: "runLogs",
              label: t("knowledgeNetwork.ruleRunLogsTab"),
            },
          ]}
        />
      ) : null}
    </Modal>
  );
}
