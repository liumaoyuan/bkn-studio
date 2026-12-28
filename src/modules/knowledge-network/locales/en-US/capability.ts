/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export const capabilityPart = {
  functionTest: "Test run",
  functionDraftSandbox: "Test draft in sandbox",
  functionDraftWarning:
    "Runs the draft without BKN credentials or session. Changes here are not saved. Use test data. External requests may still take effect.",
  functionAiPurpose: "Purpose",
  functionAiGeneral: "General function",
  functionAiLogic: "Compute a logical property",
  functionAiObjects: "Object types",
  functionAiFields: "Input properties",
  functionAiAutoFields: "Let AI choose from this object type’s data properties",
  functionAiGeneralHint:
    "Up to four object types are matched by name or ID in your request. Adjust the selection as needed.",
  functionAiFieldMismatch: "Match the names and types of these inputs to the selected properties {{names}}.",
  functionAiLogicHint:
    "A single matching object type is selected automatically. You can also choose one. Compute one value from a single instance.",
  functionAiNoSchema:
    "No fields available. Check the selected object types and permissions or select again.",
  functionAiInvalidLogic:
    "The inferred parameters cannot be mapped. Use the selected field names as inputs and return one named scalar value.",
  functionAiReplaceParameters:
    "Applying replaces the draft inputs and outputs and keeps existing names and descriptions.",
  functionAiMapping: "Suggested field mappings and result path",
  functionRunTitle: "Sandbox test · {{name}}",
  functionRunDenied: "Execution permission on this knowledge network is required.",
  functionRunUnavailable: "Bind and enable this function first.",
  functionRunStart: "Run in sandbox",
  functionRunClose: "Close",
  functionRunWarning:
    "The sandbox runs the saved code without a BKN access token or session. Use test data. External requests made by the code may still take effect.",
  functionSandboxDenied:
    "Sandbox tests require function debugging permission (function/adhoc) in Execution Factory.",
  functionRunNoCode:
    "No runnable code was returned. Check the function and your access to its definition.",
  functionRunMissing: "Fill in the required parameters {{names}}.",
  functionRunInvalid: "Enter a JSON object. Use {} for a function with no inputs.",
  functionRunCopy: "Copy live MCP call template without test values or session context",
  functionRunSuccess: "Run succeeded",
  functionRunFailed: "Run failed",
  capabilityFunctionsTitle: "Functions",
  capabilityFunctionsDescription:
    "Manage functions for this knowledge network. New functions are bound to this network automatically.",
  capabilitySkillsTitle: "SKILLs",
  capabilityMcpToolsTitle: "MCP",
  capabilityMcpToolsDescription:
    "Mount tools of an MCP Server. They are addressed by name and run over the MCP protocol, a different path from the functions and APIs of a toolset.",
  capabilityApisTitle: "APIs",
  capabilityApisDescription:
    "Mount APIs from an OpenAPI toolset in the execution factory. Same binding as a function; only the owning toolset differs — OpenAPI rather than code.",
  capabilitySkillsDescription:
    "Mount published SKILL packages. Only mounted SKILLs are recalled for this network.",
  capabilityManageInFactory: "Manage in execution factory",
  capabilityUsageTipLabel: "How this is used",
  capabilityUsageTipFunctions:
    "New functions are bound to this network automatically. Its agents and SKILLs can call enabled functions by name.",
  capabilityUsageTipMcpTools:
    "Once mounted, agents and SKILLs of this network can call these MCP tools, dispatched through the MCP proxy. Registering and publishing the Server stays in the execution factory.",
  capabilityUsageTipApis:
    "Once mounted, agents and SKILLs of this network call these APIs by capability name, with identity and trace attached automatically. Registering and publishing them stays in the execution factory.",
  capabilityUsageTipSkills:
    "Only mounted SKILLs are recalled for this network; an unmounted one is neither discoverable nor callable. Importing, updating and publishing a SKILL stays in the execution factory.",
  capabilityCreateFunction: "Create function",
  capabilityCreateFunctionNoPermission:
    "You do not have permission to create functions. Ask an administrator to grant it.",
  capabilityFunctionCreateTitle: "Create function",
  capabilityFunctionAiKnContext:
    'This request comes from knowledge network "{{name}}" (ID: {{id}}), and the generated function targets that network. When the function needs to access the network, use `from bkn_osdk import kn` and add a `kn_id: str = "{{id}}"` parameter as the default so callers can pass another network ID to override it. Do not call `bkn_osdk.configure()`. Document inputs, outputs, units and missing-value handling. Pure calculations need no network access or kn_id parameter.',
  capabilityFunctionCreateSubmit: "Create",
  capabilityFunctionCreateSuccess: "Function created and bound to this knowledge network",
  capabilityFunctionEditTitle: "Edit function",
  capabilityFunctionEditSuccess: "Function saved",
  capabilityFunctionEditLoadFailed: "Failed to load the function",
  capabilityEditFunctionAction: "Edit",
  capabilityEditFunctionNoPermission:
    "You do not have permission to edit functions. Ask an administrator to grant it.",
  capabilityFunctionBindRetrySuccess: "Function bound to this knowledge network",
  capabilityFunctionBindFailedTitle: "Function created, but binding to the network failed",
  capabilityFunctionBindFailedContent:
    "Could not bind “{{name}}” to this knowledge network. {{message}}",
  capabilityFunctionBindFailedCloseHint:
    "Retry binding without creating another function. If you close this window, the unbound function will stay off this list.",
  capabilityFunctionRetryBind: "Retry binding",
  capabilityMountApis: "Mount API",
  capabilityMountMcpTools: "Mount MCP tool",
  capabilityMountSkills: "Mount SKILL",
  capabilityDetach: "Release",
  capabilityDetachSelected: "Release selected",
  capabilityDetachConfirmTitle: "Release this capability?",
  capabilityDetachConfirmContent:
    "The network can no longer call it. The asset itself stays untouched in the execution factory.",
  capabilityDetachSuccess: "Released",
  capabilityMountSuccess: "Mounted {{count}} capabilities",
  capabilityMountSuccess_one: "Mounted {{count}} capability",
  capabilityMountSuccess_other: "Mounted {{count}} capabilities",
  capabilityMountNothingNew: "Everything selected is already mounted",
  capabilityColumnName: "Name",
  capabilityColumnStatus: "Status",
  capabilityColumnReferences: "Referenced by",
  capabilitySourceActionType: "Action [{{names}}]",
  capabilitySourceObjectType: "Object type [{{names}}]",
  capabilityDetachBlockedHint:
    "This capability is here because an object type or an action points at it, so there is no mount to release. Change the referencing type instead.",
  capabilityDetachKeptByReference:
    "The manual mount is gone; the capability stays listed because an object type or an action still references it.",
  capabilityDeleteFunction: "Delete",
  capabilityDeleteFunctionConfirmTitle: "Delete function “{{name}}”?",
  capabilityDeleteFunctionConfirmContent:
    "This permanently deletes the function and removes its binding to this network. Other networks or rules using this function will no longer be able to call it.",
  capabilityDeleteFunctionSuccess: "Deleted",
  capabilityDeleteFunctionBlockedHint:
    "Remove object type or action references before deleting this function.",
  capabilityFunctionMetadataUnavailable: "Function details are unavailable. Refresh and try again.",
  capabilityDeleteFunctionNoPermission: "You do not have permission to delete this function.",
  capabilityDeleteMissingFunctionContent:
    "This function no longer exists. Its binding to this network will be removed.",
  capabilityDeleteFunctionCleanupFailed:
    "The function was deleted, but its network binding remains. Refresh and retry deletion.",
  capabilityDeleteFunctionRefreshFailed: "Failed to reload the function list. Refresh it manually.",
  capabilityColumnComment: "Comment",
  capabilityColumnDescription: "Description",
  capabilityColumnInputParameters: "Input parameters",
  capabilityColumnOutputParameters: "Output parameters",
  capabilityColumnCreateTime: "Created at",
  capabilityStatusMissing: "Missing",
  capabilityStatusEnabled: "Enabled",
  capabilityStatusDisabled: "Disabled",
  capabilityStatusPublished: "Published",
  capabilityStatusUnpublished: "Unpublished",
  capabilityStatusOffline: "Offline",
  capabilityStatusMissingHint:
    "The asset is gone from the execution factory: calls will not hit it. Release it or mount a replacement.",
  capabilityMetadataUnavailable:
    "The execution factory is unreachable, so names and statuses are blank. The bindings themselves are intact — refresh later.",
  capabilityBoxTopUpTitle: "{{boxName}}: {{mounted}}/{{total}} tools mounted",
  capabilityBoxTopUpAction: "Mount {{count}} new tools",
  capabilityBoxTopUpAction_one: "Mount {{count}} new tool",
  capabilityBoxTopUpAction_other: "Mount {{count}} new tools",
  capabilityBoxMissing: "Toolset deleted from the execution factory",
  capabilityEmptyFunctions:
    "No functions yet. New functions are bound to this knowledge network automatically.",
  capabilityEmptyMcpTools:
    "No MCP tool mounted yet. Use Mount MCP tool to pick from an MCP Server.",
  capabilityEmptyApis: "No API mounted yet. Use Mount API to pick from an OpenAPI toolset.",
  capabilityEmptySkills: "No SKILL mounted yet. Use Mount SKILL to pick from the platform.",
  capabilityNoVisibleFunctions: "No function is available to view.",
  capabilityNoVisibleMcpTools: "No MCP tool is available to view.",
  capabilityNoVisibleApis: "No API is available to view.",
  capabilityNoVisibleSkills: "No SKILL is available to view.",
  capabilitySearchNoResult: "No matching capabilities found.",
  capabilitySearchPlaceholder: "Search name or ID",
  capabilityRefresh: "Refresh",
  capabilityPickerSkillTitle: "Mount SKILL",
  capabilityPickerFunctionTitle: "Bind function",
  capabilityPickerApiTitle: "Mount API",
  capabilityPickerMcpTitle: "Mount MCP tool",
  capabilityPickerSearchPlaceholder: "Search by name",
  capabilityPickerSelected: "{{count}} selected",
  capabilityPickerMounted: "Mounted",
  capabilityPickerSelectWholeBox: "Whole toolset",
  capabilityPickerSelectAll: "Select all",
  capabilityPickerBoxToolCount: "{{count}} tools",
  capabilityPickerBoxToolCount_one: "{{count}} tool",
  capabilityPickerBoxToolCount_other: "{{count}} tools",
  capabilityPickerBoxToolCountEnabled: "{{count}} tools, {{enabled}} enabled",
  capabilityPickerBoxToolCountEnabled_one: "{{count}} tool, {{enabled}} enabled",
  capabilityPickerBoxToolCountEnabled_other: "{{count}} tools, {{enabled}} enabled",
  capabilityPickerWholeBoxHint:
    "A whole-toolset mount is expanded at write time into the tools the toolset has enabled now. Disabled tools are skipped, and tools added later are not inherited.",
  capabilityPickerWholeServerHint:
    "A whole-Server mount is expanded at write time into every tool the MCP Server exposes now. Tools added later are not inherited.",
  capabilityPickerReasonBoxUnpublished: "Not published",
  capabilityPickerReasonToolDisabled: "Disabled",
  capabilityPickerReasonNoEnabledTools: "No enabled tools",
  capabilityPickerReasonNoTools: "No tools",
  capabilityPickerReasonNotFound: "No longer exists",
  capabilityPickerReasonLoadFailed: "Failed to load",
  capabilityPickerDeselected: "These picks cannot be mounted right now and were unticked",
  capabilityPickerDeselectedItem: "{{name}}: {{reason}}",
  capabilityPickerEmptySkills: "No SKILL available to mount.",
  capabilityPickerEmptyFunctions: "No functions available to bind.",
  capabilityPickerEmptyMcpTools: "No MCP tool available to mount.",
  capabilityPickerEmptyApis: "No API available to mount.",
  capabilityPickerConfirm: "Mount",
  capabilityErrorTargetNotFound:
    "The target no longer exists — it may have been deleted in the execution factory.",
  capabilityErrorTargetNotAvailable:
    "The target is not published or is disabled. Publish it in the execution factory first.",
  capabilityErrorEmptyToolBox: "This toolset holds no mountable tool.",
  capabilityErrorFactoryUnavailable:
    "The execution factory is unreachable; nothing was written. Try again later.",
} as const;
