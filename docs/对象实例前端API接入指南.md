# 对象实例前端 API 接入指南

适用于保留自有页面、表单或导入流程的 Studio 模块。直接从 `@/modules/knowledge-network` 导入方法，无需挂载弹窗。统一请求层负责网关地址、登录令牌和精度安全的 JSON 转换。迁移时移除同一操作原有的写入请求及手动规则触发逻辑，避免重复执行。

## 1. 导入并读取模型

```ts
import {
  getInstanceSchema,
  createInstance,
  updateInstance,
  deleteInstance,
  batchCreateInstances,
  batchUpdateInstances,
  batchDeleteInstances,
  batchUpsertInstances,
  type InstanceScope,
  type InstanceUpdateInput,
} from "@/modules/knowledge-network";

const scope: InstanceScope = { networkId: "kn1", objectTypeId: "device", branch: "main" };
const schema = await getInstanceSchema(scope);
```

`branch` 是知识网络分支，省略时为 `main`。可按 `schema.primaryKeys` 和 `schema.fields` 组装表单，通过 `canCreate`、`canUpdate`、`canDelete` 判断模型支持的操作。已有字段定义的调用方可以直接写入。后端仍会校验对象类修改权限和资源写权限。

## 2. 单条写入

以下三个调用对应独立的业务事件。示例对象用 `site_code` 和 `serial` 组成复合主键。传入对象模型的**属性名**，保留原有大小写和下划线。超出 JS 安全范围的整数要从读取开始保留为十进制字符串。

```ts
const primaryKeyValues = { site_code: "A", serial: "9007199254740993" };

// 新增时主键和普通属性一起放入 properties
const created = await createInstance(scope, {
  properties: { ...primaryKeyValues, name: "水泵", enabled: false },
});

// 编辑时传完整原始主键，properties 只放变更的非主键属性
const patch: InstanceUpdateInput = {
  primaryKeyValues,
  properties: { name: "备用泵" },
  expectedCurrentValues: { name: "水泵" },
};
const updated = await updateInstance(scope, patch);

// 仅在用户确认物理删除后调用
const removed = await deleteInstance(scope, {
  primaryKeyValues,
  expectedCurrentValues: { name: "备用泵" },
});
```

- `expectedCurrentValues` 可选，用于校验原值。更新时只能校验本次修改的字段，原值冲突返回 409。清空字段可显式传 `null`，不提交的字段请省略。
- 返回值直接包含 `action`、`primaryKeyValues`、`instanceId` 和 `eventWarning`。表资源可能没有 `instanceId`，用完整主键定位。新增另有 `properties`，更新另有 `previousValues` 和 `updatedProperties`。

## 3. 批量写入

第二个参数传数组。同一批的对象类、网络和分支必须一致。每批 1 至 200 条，JSON 请求体最大 8 MiB。超限时调用方分批提交，封装不会自动拆分或重放。

| 方法                                 | 每个数组元素                               |
| ------------------------------------ | ------------------------------------------ |
| `batchCreateInstances(scope, items)` | 与 `createInstance` 的第二个参数相同       |
| `batchUpdateInstances(scope, items)` | 与 `updateInstance` 的第二个参数相同       |
| `batchDeleteInstances(scope, items)` | 与 `deleteInstance` 的第二个参数相同       |
| `batchUpsertInstances(scope, items)` | 同更新。仅在实例不存在且没有原值条件时新增 |

```ts
const items: InstanceUpdateInput[] = [
  { primaryKeyValues, properties: { name: "一号泵" } },
  { primaryKeyValues: { site_code: "A", serial: "102" }, properties: { name: "二号泵" } },
];
const batch = await batchUpsertInstances(scope, items);
const failures = batch.results.flatMap((row) =>
  row.ok ? [] : [{ item: items[row.index], status: row.status, code: row.errorCode }],
);
const warnings = batch.results.filter((row) => row.ok && row.result.eventWarning);
```

**批量请求成功也可能有失败行。** 通过 `succeeded`、`failed` 显示统计，`index` 从 0 开始，对应本批输入位置。成功项不会回滚，Upsert 成功项的 `action` 为 `create` 或 `update`。修正后只重试失败项。

## 4. 异常与规则

- 所有方法的最后一个可选参数均支持 `{ signal, skipErrorToast: true }`。自行展示错误时关闭全局提示，用 `try/catch` 捕获请求或本地校验失败。超时、断连或取消写请求后，先按主键核实结果。
- 新增及实际修改会异步触发已启用的匹配规则，删除只触发显式配置删除事件的规则。若单条 `eventWarning` 或成功行 `row.result.eventWarning` 为 `instance_event_not_queued`，**数据已经写入**。刷新数据并提示维护人员核对事件，勿再次写入。

相关资料：[公开类型](../src/modules/knowledge-network/contracts/object-instance.ts) · [公共编辑弹窗接入](./对象实例编辑组件接入指南.md) · 后端仓库 `bkn-foundry/help/zh/cookbook/对象实例后端接口接入指南.md`。
