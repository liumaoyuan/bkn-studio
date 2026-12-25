/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { Segmented, Tabs } from "antd";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { IndexBuildListScene } from "@/modules/data-catalog/scenes/IndexBuildListScene";

import { IngestionRunTaskPanel } from "../components/IngestionRunTaskPanel";
import { ReportExtractionTaskPanel } from "../components/ReportExtractionTaskPanel";
import { BulkBatchTaskPanel } from "../components/BulkBatchTaskPanel";
import {
  DiscoverTaskListPanel,
  SemanticUnderstandingTaskListPanel,
} from "./TaskManagementTaskPanels";
import styles from "./TaskManagementScene.module.css";

type TaskManagementTab = "data-ingestion" | "discover" | "index-build" | "semantic-understanding";
type DataIngestionTaskKind = "ingestion" | "report_extraction" | "bulk";

function resolveTaskManagementTab(value: string | null): TaskManagementTab {
  if (value === "data-ingestion" || value === "index-build" || value === "semantic-understanding") {
    return value;
  }
  return "discover";
}

function resolveDataIngestionTaskKind(value: string | null): DataIngestionTaskKind {
  if (value === "bulk") return "bulk";
  return value === "report_extraction" ? "report_extraction" : "ingestion";
}

export function TaskManagementScene() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveTaskManagementTab(searchParams.get("tab"));
  const dataIngestionTaskKind = resolveDataIngestionTaskKind(searchParams.get("kind"));

  useEffect(() => {
    if (searchParams.get("tab") === activeTab) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", activeTab);
    setSearchParams(nextParams, { replace: true });
  }, [activeTab, searchParams, setSearchParams]);

  return (
    <section className={styles.page}>
      <div className={styles.pageIntro}>
        <h2 className={styles.pageIntroTitle}>{t("dataCatalog.indexBuildTitle")}</h2>
        <p className={styles.pageIntroDescription}>{t("dataCatalog.indexBuildDescription")}</p>
      </div>

      <Tabs
        activeKey={activeTab}
        className={styles.tabs}
        items={[
          {
            key: "data-ingestion",
            label: t("dataCatalog.taskManagement.tabs.dataIngestion"),
            children: (
              <div className={styles.taskKindView}>
                <Segmented
                  block
                  data-testid="task-kind-switch"
                  onChange={(value) => {
                    const nextKind = resolveDataIngestionTaskKind(String(value));
                    const nextParams = new URLSearchParams(searchParams);
                    nextParams.set("tab", "data-ingestion");
                    nextParams.set("kind", nextKind);
                    setSearchParams(nextParams, { replace: true });
                  }}
                  options={[
                    {
                      label: t("dataCatalog.taskManagement.taskKinds.ingestion"),
                      value: "ingestion",
                    },
                    {
                      label: t("dataCatalog.taskManagement.taskKinds.reportExtraction"),
                      value: "report_extraction",
                    },
                    {
                      label: t("dataCatalog.taskManagement.taskKinds.bulk", {
                        defaultValue: "批量任务",
                      }),
                      value: "bulk",
                    },
                  ]}
                  value={dataIngestionTaskKind}
                />
                {dataIngestionTaskKind === "bulk" ? (
                  <BulkBatchTaskPanel />
                ) : dataIngestionTaskKind === "report_extraction" ? (
                  <ReportExtractionTaskPanel />
                ) : (
                  <IngestionRunTaskPanel />
                )}
              </div>
            ),
          },
          {
            key: "discover",
            label: t("dataCatalog.taskManagement.tabs.discover"),
            children: <DiscoverTaskListPanel />,
          },
          {
            key: "index-build",
            label: t("dataCatalog.taskManagement.tabs.indexBuild"),
            children: <IndexBuildListScene />,
          },
          {
            key: "semantic-understanding",
            label: t("dataCatalog.taskManagement.tabs.semanticUnderstanding"),
            children: <SemanticUnderstandingTaskListPanel />,
          },
        ]}
        onChange={(nextTab) => {
          const nextParams = new URLSearchParams(searchParams);
          nextParams.set("tab", nextTab);
          setSearchParams(nextParams, { replace: true });
        }}
      />
    </section>
  );
}
