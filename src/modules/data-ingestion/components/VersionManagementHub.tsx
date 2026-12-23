/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Card, Segmented, Space } from "antd";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { VersionManagementPanel } from "@/modules/data-ingestion/components/VersionManagementPanel";
import { ReportGraphVersionManagementPanel } from "@/modules/data-ingestion/components/ReportGraphVersionManagementPanel";
import type {
  DataIngestionDataset,
  DataIngestionPipelineTemplate,
} from "@/modules/data-ingestion/types/data-ingestion";

type VersionAssetMode = "dataset" | "report_graph";

interface VersionManagementHubProps {
  datasets: DataIngestionDataset[];
  initialDatasetId?: string;
  initialSourceType?: string;
  onDataChanged?: () => void;
  onOpenDataset: (datasetId: string, tableId?: string) => void;
  onOpenGraph: (graphId: string) => void;
  spaceId: string;
  templates: DataIngestionPipelineTemplate[];
}

export function VersionManagementHub({
  datasets,
  initialDatasetId = "",
  initialSourceType = "",
  onDataChanged,
  onOpenDataset,
  onOpenGraph,
  spaceId,
  templates,
}: VersionManagementHubProps) {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode: VersionAssetMode =
    searchParams.get("type") === "report_graph" ? "report_graph" : "dataset";
  const initialGraphId = searchParams.get("graph")?.trim() || "";

  const changeMode = (next: VersionAssetMode) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("type", next);
    if (next === "dataset") {
      nextParams.delete("graph");
    }
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Card>
        <Segmented
          block
          onChange={(value) => changeMode(value as VersionAssetMode)}
          options={[
            {
              label: t("dataIngestion.versionManagement.tabs.dataset"),
              value: "dataset",
            },
            {
              label: t("dataIngestion.versionManagement.tabs.reportGraph"),
              value: "report_graph",
            },
          ]}
          value={mode}
        />
      </Card>
      {mode === "dataset" ? (
        <VersionManagementPanel
          assetType="dataset"
          datasets={datasets}
          initialDatasetId={initialDatasetId}
          initialSourceType={initialSourceType}
          onDataChanged={onDataChanged}
          onOpenDataset={onOpenDataset}
          spaceId={spaceId}
          templates={templates}
        />
      ) : (
        <ReportGraphVersionManagementPanel
          initialGraphId={initialGraphId}
          onOpenGraph={onOpenGraph}
          spaceId={spaceId}
        />
      )}
    </Space>
  );
}
