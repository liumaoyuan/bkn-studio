/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Button, Space } from "antd";
import { useTranslation } from "react-i18next";

type EvidenceSourceActionsProps = {
  reportId: string;
  onOpenFile: (reportId: string) => void;
  onOpenText: (reportId: string) => void;
};

export function EvidenceSourceActions({
  reportId,
  onOpenFile,
  onOpenText,
}: EvidenceSourceActionsProps) {
  const { t } = useTranslation();

  return (
    <Space wrap>
      <Button data-testid="evidence-open-text" type="primary" onClick={() => onOpenText(reportId)}>
        {t("reportGraph.actions.openText")}
      </Button>
      <Button data-testid="evidence-open-file" onClick={() => onOpenFile(reportId)}>
        {t("reportGraph.actions.openSource")}
      </Button>
    </Space>
  );
}
