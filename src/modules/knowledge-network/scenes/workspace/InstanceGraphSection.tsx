/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ReloadOutlined } from "@ant-design/icons";
import { Alert, Empty, Spin, Tag } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { AppButton } from "@/framework/ui/common/AppButton";

import { OntologyGraph } from "@/modules/knowledge-network/components/copilot/OntologyGraph";
import type { CopilotIr } from "@/modules/knowledge-network/services/ontology-copilot.service";
import {
  loadInstanceGraph,
  type InstanceGraphData,
  type InstanceGraphNode,
} from "@/modules/knowledge-network/services/instance-graph.service";

import styles from "./InstanceGraphSection.module.css";

const GRAPH_WIDTH = 1040;
const GRAPH_HEIGHT = 640;

type Props = {
  networkId: string;
  networkName: string;
};

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: InstanceGraphData };

/**
 * 只读实例图谱：已绑定对象类的实例按关系映射 join 出边，复用本体图谱渲染。
 */
export function InstanceGraphSection({ networkId, networkName }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selected, setSelected] = useState<InstanceGraphNode | null>(null);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    setSelected(null);
    try {
      const data = await loadInstanceGraph(networkId);
      setState({ status: "ready", data });
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, [networkId]);

  useEffect(() => {
    void load();
  }, [load]);

  const data = state.status === "ready" ? state.data : null;

  const ir = useMemo<CopilotIr>(() => {
    if (!data) {
      return { networkId, networkName, objectTypes: [], relations: [] };
    }
    const typeNameById = new Map(data.objectTypes.map((item) => [item.id, item.name]));
    return {
      networkId,
      networkName,
      description: t("knowledgeNetwork.instanceGraphSubtitle"),
      objectTypes: data.nodes.map((node) => ({
        id: node.id,
        name: node.label,
        sourceTable: typeNameById.get(node.objectTypeId) ?? node.objectTypeName,
        properties: [],
      })),
      relations: data.edges.map((edge) => ({
        id: edge.id,
        name: edge.name,
        source: edge.source,
        target: edge.target,
      })),
    };
  }, [data, networkId, networkName, t]);

  const nodeMeta = useCallback(
    (node: { id: string; name: string }) => {
      const instance = data?.nodes.find((item) => item.id === node.id);
      return instance?.objectTypeName ?? "";
    },
    [data],
  );

  const nodeInfo = useCallback(
    (node: { id: string; name: string }) =>
      t("knowledgeNetwork.instanceGraphNodeInfo", {
        name: node.name,
        type: data?.nodes.find((item) => item.id === node.id)?.objectTypeName ?? "",
      }),
    [data, t],
  );

  const stats = data?.stats;
  const loadedRelations = data?.relations.filter((item) => item.loaded) ?? [];
  const emptyRelations = loadedRelations.filter((item) => item.edges === 0);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h2 className={styles.title}>{t("knowledgeNetwork.workspaceInstanceGraph")}</h2>
          <p className={styles.subtitle}>{t("knowledgeNetwork.instanceGraphSubtitle")}</p>
        </div>
        <AppButton icon={<ReloadOutlined />} onClick={() => void load()} size="small">
          {t("knowledgeNetwork.instanceGraphRefresh")}
        </AppButton>
      </header>

      {state.status === "loading" ? (
        <div className={styles.center}>
          <Spin />
        </div>
      ) : state.status === "error" ? (
        <Alert
          action={
            <AppButton onClick={() => void load()} size="small" type="primary">
              {t("knowledgeNetwork.instanceGraphReload")}
            </AppButton>
          }
          message={t("knowledgeNetwork.instanceGraphLoadFailed")}
          description={state.message}
          showIcon
          type="error"
        />
      ) : !stats ? null : stats.boundObjectTypes === 0 ? (
        <Empty
          description={
            <div className={styles.emptyCopy}>
              <strong>{t("knowledgeNetwork.instanceGraphNoBound")}</strong>
              <span>{t("knowledgeNetwork.instanceGraphNoBoundHint")}</span>
            </div>
          }
        >
          <AppButton
            onClick={() => {
              void navigate(
                `/knowledge-network/workspace/${encodeURIComponent(networkId)}/object-types`,
              );
            }}
            type="primary"
          >
            {t("knowledgeNetwork.instanceGraphGoBind")}
          </AppButton>
        </Empty>
      ) : (
        <>
          <div className={styles.statRow}>
            <span className={styles.statChip}>
              {t("knowledgeNetwork.instanceGraphBound")}
              <b>
                {stats.boundObjectTypes}/{stats.objectTypes}
              </b>
            </span>
            <span className={styles.statChip}>
              {t("knowledgeNetwork.instanceGraphInstances")}
              <b>{stats.instances}</b>
            </span>
            <span className={styles.statChip}>
              {t("knowledgeNetwork.instanceGraphConnectable")}
              <b>
                {stats.connectableRelations}/{loadedRelations.length}
              </b>
            </span>
            <span className={`${styles.statChip} ${styles.statWarn}`}>
              {t("knowledgeNetwork.instanceGraphEmptyRelations")}
              <b>{emptyRelations.length}</b>
            </span>
            <span className={styles.statChip}>
              {t("knowledgeNetwork.instanceGraphEdges")}
              <b>{stats.edges}</b>
            </span>
            {stats.truncated ? (
              <Tag color="orange">
                {t("knowledgeNetwork.instanceGraphTruncated", { count: stats.objectTypes })}
              </Tag>
            ) : null}
          </div>

          <div className={styles.body}>
            <section className={styles.graphCard}>
              {data.nodes.length === 0 ? (
                <Empty description={t("knowledgeNetwork.instanceGraphEmpty")} />
              ) : (
                <OntologyGraph
                  dense
                  height={GRAPH_HEIGHT}
                  ir={ir}
                  nodeInfo={nodeInfo}
                  nodeMeta={nodeMeta}
                  onSelectNode={(node) =>
                    setSelected(
                      node ? (data.nodes.find((item) => item.id === node.id) ?? null) : null,
                    )
                  }
                  width={GRAPH_WIDTH}
                />
              )}
              <p className={styles.limitNote}>
                {t("knowledgeNetwork.instanceGraphLimitNote", { per: 100, total: 600 })}
              </p>
            </section>

            <aside className={styles.sideCard}>
              <div className={styles.sideTitle}>{t("knowledgeNetwork.instanceGraphRelations")}</div>
              {loadedRelations.length === 0 ? (
                <p className={styles.hint}>{t("knowledgeNetwork.instanceGraphNoRelations")}</p>
              ) : (
                <ul className={styles.relationList}>
                  {loadedRelations.map((relation) => (
                    <li
                      className={`${styles.relationItem} ${
                        relation.edges === 0 ? styles.relationEmpty : ""
                      }`}
                      key={relation.id}
                    >
                      <div className={styles.relationName}>{relation.name}</div>
                      <div className={styles.relationPath}>
                        {relation.sourceObjectTypeName} → {relation.targetObjectTypeName}
                      </div>
                      <div className={styles.relationCount}>
                        {relation.edges === 0 ? (
                          <Tag>{t("knowledgeNetwork.instanceGraphEmptyTag")}</Tag>
                        ) : (
                          <span>
                            {t("knowledgeNetwork.instanceGraphEdgeCount", {
                              count: relation.edges,
                            })}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {selected ? (
                <div className={styles.selectedCard}>
                  <div className={styles.sideTitle}>
                    {t("knowledgeNetwork.instanceGraphSelected")}
                  </div>
                  <div className={styles.relationName}>{selected.label}</div>
                  <div className={styles.relationPath}>{selected.objectTypeName}</div>
                  <code className={styles.instanceId}>{selected.id}</code>
                </div>
              ) : null}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
