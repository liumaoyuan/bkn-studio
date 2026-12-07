/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export const capabilityPart = {
  capabilityFunctionsTitle: "函数",
  capabilityFunctionsDescription:
    "挂载或直接新建执行工厂的函数，供本知识网络的 Agent 与 SKILL 受管调用。绑定的是函数，工具集只是选择时的分组。",
  capabilitySkillsTitle: "SKILLs",
  capabilityMcpToolsTitle: "MCP",
  capabilityMcpToolsDescription:
    "挂载 MCP 服务里的工具。按工具名寻址，调用走 MCP 协议，与工具集里的函数、API 是两条链路。",
  capabilityApisTitle: "API",
  capabilityApisDescription:
    "挂载执行工厂里 OpenAPI 工具集中的 API。与函数同属工具绑定，区别只在工具集是 OpenAPI 类还是代码函数类。",
  capabilitySkillsDescription: "挂载已发布的 SKILL 包。只有挂载过的 SKILL 才会被本知识网络召回。",
  capabilityManageInFactory: "去执行工厂管理",
  capabilityUsageTipLabel: "使用说明",
  capabilityUsageTipFunctions:
    "挂载后，本网络的 Agent 与 SKILL 可按能力名受管调用这些函数，不需要在代码里配 URL 或 Token。也可以在这里直接新建函数：函数会存入本网络的内部工具箱并自动挂载。",
  capabilityUsageTipMcpTools:
    "挂载后，本网络的 Agent 与 SKILL 可调用这些 MCP 工具，调用经 MCP 代理下发。MCP 服务的注册与发布仍在执行工厂。",
  capabilityUsageTipApis:
    "挂载后，本网络的 Agent 与 SKILL 可按能力名受管调用这些 API，调用时自动带上身份与 Trace。API 的注册与发布仍在执行工厂。",
  capabilityUsageTipSkills:
    "挂载后，本网络检索技能时只会召回这里挂过的 SKILL；没挂的不可见也不可调用。SKILL 的导入、更新与发布仍在执行工厂。",
  capabilityCreateFunction: "新建函数",
  capabilityCreateFunctionNoPermission: "没有新建函数的权限，请联系管理员开通。",
  capabilityFunctionCreateTitle: "新建函数",
  capabilityFunctionCreateHint:
    "函数会创建在本知识网络的内部工具箱中，创建成功后自动挂载，无需再到执行工厂操作。",
  capabilityFunctionAiKnContext:
    '当前需求来自知识网络「{{name}}」（ID：{{id}}），生成的函数面向该知识网络。函数需要访问知识网络时，请使用 `from bkn_osdk import kn`，并增加形参 `kn_id: str = "{{id}}"` 作为默认值，调用方可以传入其他网络 ID 覆盖；不要调用 `bkn_osdk.configure()`。',
  capabilityFunctionCreateSubmit: "创建并挂载",
  capabilityFunctionCreateSuccess: "函数已创建并挂载",
  capabilityFunctionMountRetrySuccess: "函数已挂载",
  capabilityFunctionMountFailedTitle: "函数已创建，但挂载失败",
  capabilityFunctionMountFailedContent:
    "函数「{{name}}」已保存在执行工厂的内部工具箱中，但尚未挂载到本知识网络：{{message}}。可直接重试挂载。",
  capabilityFunctionMountFailedCloseHint:
    "如果关闭窗口，函数会留在执行工厂，但不会出现在本知识网络的函数列表中；之后可在执行工厂手动挂载。",
  capabilityFunctionRetryMount: "重试挂载",
  capabilityMountFunctions: "挂载函数",
  capabilityMountApis: "挂载 API",
  capabilityMountMcpTools: "挂载 MCP 工具",
  capabilityMountSkills: "挂载 SKILL",
  capabilityDetach: "解绑",
  capabilityDetachSelected: "解绑所选",
  capabilityDetachConfirmTitle: "确认解绑该能力？",
  capabilityDetachConfirmContent: "解绑后本知识网络不再能调用它，执行工厂中的资产本身不受影响。",
  capabilityDetachSuccess: "已解绑",
  capabilityMountSuccess: "已挂载 {{count}} 项",
  capabilityMountSuccess_one: "已挂载 {{count}} 项",
  capabilityMountSuccess_other: "已挂载 {{count}} 项",
  capabilityMountNothingNew: "所选能力已全部挂载",
  capabilityColumnName: "名称",
  capabilityColumnBox: "工具集 / MCP 服务",
  capabilityColumnStatus: "状态",
  capabilityColumnMountKind: "挂载方式",
  capabilityColumnReferences: "被引用",
  capabilitySourceNotMounted: "未挂载",
  capabilitySourceManual: "手动挂载",
  capabilitySourceActionType: "行动类【{{names}}】",
  capabilitySourceObjectType: "对象类【{{names}}】",
  capabilityDetachBlockedHint:
    "该能力是被对象类或行动类引用才进来的，没有手动挂载可解绑。要移除请去改引用它的对象类或行动类。",
  capabilityDetachKeptByReference: "已取消手动挂载；该能力仍被对象类或行动类引用，继续留在列表中。",
  capabilityDeleteFunction: "删除",
  capabilityDeleteFunctionConfirmTitle: "确认删除该函数？",
  capabilityDeleteFunctionConfirmContent:
    "删除后本知识网络不再能调用该函数，函数资产本身不受影响。",
  capabilityDeleteFunctionSuccess: "已删除",
  capabilityDeleteFunctionBlockedHint:
    "该函数是被对象类或行动类引用才进来的，没有手动挂载可删除。要移除请去改引用它的对象类或行动类。",
  capabilityDeleteFunctionKeptByReference:
    "已取消手动挂载；该函数仍被对象类或行动类引用，继续留在列表中。",
  capabilityColumnComment: "备注",
  capabilityColumnMountTime: "挂载时间",
  capabilityStatusMissing: "已失效",
  capabilityStatusEnabled: "已启用",
  capabilityStatusDisabled: "已停用",
  capabilityStatusPublished: "已发布",
  capabilityStatusUnpublished: "未发布",
  capabilityStatusOffline: "已下线",
  capabilityStatusMissingHint: "执行工厂中的资产已删除，调用时不会命中，请解绑或重新挂载。",
  capabilityMetadataUnavailable:
    "执行工厂暂时不可达，名称与状态取不到；挂载关系本身完好，稍后刷新即可。",
  capabilityBoxTopUpTitle: "{{boxName}}：{{mounted}}/{{total}} 个工具已挂载",
  capabilityBoxTopUpAction: "补挂 {{count}} 个新增工具",
  capabilityBoxTopUpAction_one: "补挂 {{count}} 个新增工具",
  capabilityBoxTopUpAction_other: "补挂 {{count}} 个新增工具",
  capabilityBoxMissing: "工具集已从执行工厂删除",
  capabilityEmptyFunctions:
    "还没有函数。点「新建函数」直接创建，创建成功后会自动挂载到本知识网络。",
  capabilityEmptyMcpTools: "还没有挂载 MCP 工具。点「挂载 MCP 工具」从执行工厂的 MCP 服务中选。",
  capabilityEmptyApis: "还没有挂载 API。点「挂载 API」从执行工厂的 OpenAPI 工具集中选。",
  capabilityEmptySkills: "还没有挂载 SKILL。点「挂载 SKILL」从平台技能中选。",
  capabilityNoVisibleFunctions: "暂无可查看的函数。",
  capabilityNoVisibleMcpTools: "暂无可查看的 MCP 工具。",
  capabilityNoVisibleApis: "暂无可查看的 API。",
  capabilityNoVisibleSkills: "暂无可查看的 SKILL。",
  capabilitySearchNoResult: "没有匹配的能力。",
  capabilitySearchPlaceholder: "搜索名称或 ID",
  capabilityRefresh: "刷新",
  capabilityPickerSkillTitle: "挂载 SKILL",
  capabilityPickerFunctionTitle: "挂载函数",
  capabilityPickerApiTitle: "挂载 API",
  capabilityPickerMcpTitle: "挂载 MCP 工具",
  capabilityPickerSearchPlaceholder: "搜索名称",
  capabilityPickerSelected: "已选 {{count}} 项",
  capabilityPickerMounted: "已挂载",
  capabilityPickerSelectWholeBox: "整集挂载",
  capabilityPickerSelectAll: "全选",
  capabilityPickerBoxToolCount: "{{count}} 个工具",
  capabilityPickerBoxToolCount_one: "{{count}} 个工具",
  capabilityPickerBoxToolCount_other: "{{count}} 个工具",
  capabilityPickerBoxToolCountEnabled: "共 {{count}} 个工具，已启用 {{enabled}} 个",
  capabilityPickerBoxToolCountEnabled_one: "共 {{count}} 个工具，已启用 {{enabled}} 个",
  capabilityPickerBoxToolCountEnabled_other: "共 {{count}} 个工具，已启用 {{enabled}} 个",
  capabilityPickerWholeBoxHint:
    "整集挂载在写入时展开为该工具集当前已启用的工具；未启用的工具不会挂载，集内后续新增的工具也不会自动挂载。",
  capabilityPickerWholeServerHint:
    "整体挂载在写入时展开为该 MCP Server 当前提供的全部工具；之后新增的工具不会自动挂载。",
  capabilityPickerReasonBoxUnpublished: "未发布",
  capabilityPickerReasonToolDisabled: "未启用",
  capabilityPickerReasonNoEnabledTools: "无已启用工具",
  capabilityPickerReasonNoTools: "无工具",
  capabilityPickerReasonNotFound: "已不存在",
  capabilityPickerReasonLoadFailed: "读取失败",
  capabilityPickerDeselected: "以下所选项当前无法挂载，已取消勾选",
  capabilityPickerDeselectedItem: "{{name}}：{{reason}}",
  capabilityPickerEmptySkills: "平台上还没有可挂载的 SKILL。",
  capabilityPickerEmptyFunctions: "执行工厂里还没有可挂载的函数工具。",
  capabilityPickerEmptyMcpTools: "执行工厂里还没有可挂载的 MCP 工具。",
  capabilityPickerEmptyApis: "执行工厂里还没有可挂载的 API 工具。",
  capabilityPickerConfirm: "挂载",
  capabilityErrorTargetNotFound: "目标能力不存在，可能已在执行工厂中删除。",
  capabilityErrorTargetNotAvailable: "目标能力尚未发布或已禁用，请先在执行工厂发布。",
  capabilityErrorEmptyToolBox: "该工具集内没有可挂载的工具。",
  capabilityErrorFactoryUnavailable: "执行工厂不可达，挂载未写入，请稍后重试。",
} as const;
