/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import type {
  CopilotIntrospectDialect,
  CopilotIntrospectFlavor,
} from "../services/ontology-copilot.service";

export type CopilotDatabaseMeta = {
  flavor: CopilotIntrospectFlavor;
  label: string;
  dialect: CopilotIntrospectDialect;
  defaultPort: number;
  /** 是否需要填写「数据库/服务名」。 */
  requiresDatabase: boolean;
  /** 数据库输入框的 i18n 键。 */
  databaseLabelKey: string;
  /** schema 输入框的 i18n 键。 */
  schemaLabelKey: string;
};

export type CopilotDatabaseOptionGroup = {
  label: string;
  options: Array<{ label: string; value: CopilotIntrospectFlavor }>;
};

const DATABASES: CopilotDatabaseMeta[] = [
  {
    flavor: "mysql",
    label: "MySQL",
    dialect: "mysql",
    defaultPort: 3306,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "mariadb",
    label: "MariaDB",
    dialect: "mysql",
    defaultPort: 3306,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "gbase",
    label: "GBase 8a",
    dialect: "mysql",
    defaultPort: 5258,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "oceanbase",
    label: "OceanBase",
    dialect: "mysql",
    defaultPort: 2881,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "tidb",
    label: "TiDB",
    dialect: "mysql",
    defaultPort: 4000,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "postgresql",
    label: "PostgreSQL",
    dialect: "postgres",
    defaultPort: 5432,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "kingbase",
    label: "KingbaseES（人大金仓）",
    dialect: "postgres",
    defaultPort: 54321,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "highgo",
    label: "HighGo（瀚高）",
    dialect: "postgres",
    defaultPort: 5866,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "gaussdb",
    label: "GaussDB",
    dialect: "postgres",
    defaultPort: 8000,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "uxdb",
    label: "UXDB（优炫）",
    dialect: "postgres",
    defaultPort: 5432,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "vastbase",
    label: "Vastbase（海量）",
    dialect: "postgres",
    defaultPort: 5432,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabase",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchema",
  },
  {
    flavor: "sqlserver",
    label: "SQL Server",
    dialect: "sqlserver",
    defaultPort: 1433,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabaseSqlServer",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchemaSqlServer",
  },
  {
    flavor: "oracle",
    label: "Oracle",
    dialect: "oracle",
    defaultPort: 1521,
    requiresDatabase: true,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabaseOracle",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchemaOracle",
  },
  {
    flavor: "dameng",
    label: "达梦 DM",
    dialect: "dameng",
    defaultPort: 5236,
    requiresDatabase: false,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabaseOptional",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchemaDameng",
  },
  {
    flavor: "hana",
    label: "SAP HANA",
    dialect: "hana",
    defaultPort: 30015,
    requiresDatabase: false,
    databaseLabelKey: "knowledgeNetwork.copilotIntrospectDatabaseOptional",
    schemaLabelKey: "knowledgeNetwork.copilotIntrospectSchemaHana",
  },
];

export const COPILOT_DATABASES = DATABASES;

export const COPILOT_DATABASE_OPTIONS: CopilotDatabaseOptionGroup[] = [
  {
    label: "MySQL 协议族",
    options: DATABASES.filter((item) => item.dialect === "mysql").map((item) => ({
      label: item.label,
      value: item.flavor,
    })),
  },
  {
    label: "PostgreSQL 协议族",
    options: DATABASES.filter((item) => item.dialect === "postgres").map((item) => ({
      label: item.label,
      value: item.flavor,
    })),
  },
  {
    label: "其他数据库",
    options: DATABASES.filter(
      (item) => item.dialect !== "mysql" && item.dialect !== "postgres",
    ).map((item) => ({
      label: item.label,
      value: item.flavor,
    })),
  },
];

/** 按产品返回连接元信息；未知产品回退 MySQL。 */
export function getCopilotDatabaseMeta(
  flavor: CopilotIntrospectFlavor | undefined,
): CopilotDatabaseMeta {
  return DATABASES.find((item) => item.flavor === flavor) ?? DATABASES[0];
}
