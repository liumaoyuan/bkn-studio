/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { ImportOutlined, LinkOutlined, ReloadOutlined } from "@ant-design/icons";
import { Alert, Empty, Spin, Table, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { AppButton } from "@/framework/ui/common/AppButton";

import { DataImportWizard } from "@/modules/knowledge-network/components/data-import/DataImportWizard";
import {
  getKnowledgeNetworkObjectTypeDetail,
  listKnowledgeNetworkObjectTypes,
} from "@/modules/knowledge-network/services/object-type.service";
import {
  getKnowledgeNetworkRelationTypeDetail,
  listKnowledgeNetworkRelationTypes,
} from "@/modules/knowledge-network/services/relation-type.service";

import styles from "./MappingsSection.module.css";

type Props = {
  networkId: string;
};

type ObjectRow = {
  key: string;
  id: string;
  name: string;
  sourceName: string;
  bound: boolean;
  properties: number;
  mapped: number;
};

type RelationRow = {
  key: string;
  id: string;
  name: string;
  sourceName: string;
  targetName: string;
  mappings: number;
};

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; objects: ObjectRow[]; relations: RelationRow[] };

/**
 * 映射中心（第 4 条 M2 的只读部分）：把「数据库字段 ↔ 本体属性」「关系映射规则」
 * 集中展示，并给出「导入数据（载入实例）」入口；编辑动作复用对象类编辑与关系映射页。
 */
export function MappingsSection({ networkId }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [importOpen, setImportOpen] = useState(false);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const [objectTypes, relationTypes] = await Promise.all([
        listKnowledgeNetworkObjectTypes(networkId, { allPages: true, skipErrorToast: true }),
        listKnowledgeNetworkRelationTypes(networkId),
      ]);
      const objectDetails = await Promise.all(
        objectTypes.slice(0, 30).map(async (item) => {
          const detail = await getKnowledgeNetworkObjectTypeDetail(networkId, item.id).catch(
            () => null,
          );
          const properties = detail?.dataProperties ?? [];
          const source = detail?.dataSource;
          return {
            key: item.id,
            id: item.id,
            name: item.name,
            sourceName: source?.name ?? "",
            bound: Boolean(source?.id),
            properties: properties.length,
            mapped: properties.filter((property) => property.mappedField).length,
          } satisfies ObjectRow;
        }),
      );
      const nameById = new Map(objectTypes.map((item) => [item.id, item.name]));
      const relationDetails = await Promise.all(
        relationTypes.slice(0, 30).map(async (item) => {
          const detail = await getKnowledgeNetworkRelationTypeDetail(networkId, item.id).catch(
            () => null,
          );
          return {
            key: item.id,
            id: item.id,
            name: item.name,
            sourceName: nameById.get(item.sourceObjectTypeId) ?? item.sourceObjectTypeId,
            targetName: nameById.get(item.targetObjectTypeId) ?? item.targetObjectTypeId,
            mappings: detail?.propertyMappings.length ?? 0,
          } satisfies RelationRow;
        }),
      );
      setState({ status: "ready", objects: objectDetails, relations: relationDetails });
    } catch {
      setState({ status: "error" });
    }
  }, [networkId]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    if (state.status !== "ready") {
      return null;
    }
    const bound = state.objects.filter((item) => item.bound).length;
    const properties = state.objects.reduce((sum, item) => sum + item.properties, 0);
    const mapped = state.objects.reduce((sum, item) => sum + item.mapped, 0);
    const relations = state.relations.filter((item) => item.mappings > 0).length;
    return { bound, mapped, properties, relations, total: state.objects.length };
  }, [state]);

  const columns: ColumnsType<ObjectRow> = [
    {
      key: "name",
      title: t("knowledgeNetwork.mappingsObjectColumn"),
      dataIndex: "name",
      width: 130,
    },
    {
      key: "source",
      title: t("knowledgeNetwork.mappingsSourceColumn"),
      dataIndex: "sourceName",
      render: (value: string) =>
        value ? <span className={styles.muted}>{value}</span> : <Tag>未绑定</Tag>,
    },
    {
      key: "fields",
      title: t("knowledgeNetwork.mappingsFieldsColumn"),
      width: 100,
      render: (_, row) => `${row.mapped}/${row.properties}`,
    },
    {
      key: "status",
      title: t("knowledgeNetwork.mappingsStatusColumn"),
      width: 96,
      render: (_, row) =>
        row.bound ? (
          <Tag color="green">{t("knowledgeNetwork.mappingsBound")}</Tag>
        ) : (
          <Tag>{t("knowledgeNetwork.mappingsUnbound")}</Tag>
        ),
    },
    {
      key: "action",
      title: "",
      width: 120,
      render: (_, row) => (
        <AppButton
          size="small"
          type="link"
          onClick={() => {
            void navigate(`/knowledge-network/workspace/${networkId}/object-types/${row.id}/edit`);
          }}
        >
          {t("knowledgeNetwork.mappingsConfigure")}
        </AppButton>
      ),
    },
  ];

  const relationColumns: ColumnsType<RelationRow> = [
    {
      key: "name",
      title: t("knowledgeNetwork.mappingsRelationColumn"),
      dataIndex: "name",
      width: 130,
    },
    {
      key: "endpoints",
      title: t("knowledgeNetwork.mappingsEndpointColumn"),
      render: (_, row) => `${row.sourceName} → ${row.targetName}`,
    },
    {
      key: "rules",
      title: t("knowledgeNetwork.mappingsRuleColumn"),
      width: 100,
      render: (_, row) =>
        row.mappings > 0 ? (
          <Tag color="blue">{row.mappings}</Tag>
        ) : (
          <Tag>{t("knowledgeNetwork.mappingsNoRule")}</Tag>
        ),
    },
    {
      key: "action",
      title: "",
      width: 140,
      render: (_, row) => (
        <AppButton
          icon={<LinkOutlined />}
          size="small"
          type="link"
          onClick={() => {
            void navigate(
              `/knowledge-network/workspace/${networkId}/relation-types/${row.id}/mapping`,
            );
          }}
        >
          {t("knowledgeNetwork.mappingsConfigure")}
        </AppButton>
      ),
    },
  ];

  return (
    <div className={styles.section} data-mappings-page>
      <header className={styles.header}>
        <div>
          <h2 className={styles.title}>{t("knowledgeNetwork.mappingsTitle")}</h2>
          <p className={styles.subtitle}>{t("knowledgeNetwork.mappingsSubtitle")}</p>
        </div>
        <div className={styles.actions}>
          <AppButton icon={<ReloadOutlined />} onClick={() => void load()}>
            {t("knowledgeNetwork.instanceGraphRefresh")}
          </AppButton>
          <AppButton icon={<ImportOutlined />} type="primary" onClick={() => setImportOpen(true)}>
            {t("knowledgeNetwork.mappingsImport")}
          </AppButton>
        </div>
      </header>

      {stats ? (
        <div className={styles.stats}>
          <span className={styles.stat}>
            {t("knowledgeNetwork.mappingsStatsBound", {
              bound: stats.bound,
              total: stats.total,
            })}
          </span>
          <span className={styles.stat}>
            {t("knowledgeNetwork.mappingsStatsFields", {
              mapped: stats.mapped,
              total: stats.properties,
            })}
          </span>
          <span className={styles.stat}>
            {t("knowledgeNetwork.mappingsStatsRelations", {
              mapped: stats.relations,
              total: state.status === "ready" ? state.relations.length : 0,
            })}
          </span>
        </div>
      ) : null}

      {state.status === "loading" ? (
        <div className={styles.center}>
          <Spin />
        </div>
      ) : state.status === "error" ? (
        <Alert message={t("knowledgeNetwork.instanceGraphLoadFailed")} type="error" showIcon />
      ) : state.objects.length === 0 ? (
        <Empty description={t("knowledgeNetwork.mappingsEmpty")} />
      ) : (
        <div className={styles.panels}>
          <section className={styles.panel}>
            <h3 className={styles.panelTitle}>{t("knowledgeNetwork.mappingsObjectPanel")}</h3>
            <Table
              columns={columns}
              dataSource={state.objects}
              pagination={false}
              rowKey="key"
              size="small"
            />
          </section>
          <section className={styles.panel}>
            <h3 className={styles.panelTitle}>{t("knowledgeNetwork.mappingsRelationPanel")}</h3>
            <Table
              columns={relationColumns}
              dataSource={state.relations}
              pagination={false}
              rowKey="key"
              size="small"
            />
          </section>
        </div>
      )}

      <DataImportWizard
        networkId={networkId}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          setImportOpen(false);
          void load();
        }}
        open={importOpen}
      />
    </div>
  );
}
