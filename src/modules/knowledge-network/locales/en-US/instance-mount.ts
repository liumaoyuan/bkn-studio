/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

export const instanceMountPart = {
  instanceMount: {
    title: "Mount to Ontology",
    description:
      "Attach this data record as evidence for an object type or a specific instance. This does not modify the object type or duplicate the original file.",
    sourceHint: "Current data: {{name}}",
    network: "Knowledge network",
    networkPlaceholder: "Select a knowledge network",
    objectType: "Object type",
    objectTypePlaceholder: "Select an object type",
    scope: "Mount level",
    scopeInstance: "Specific instance",
    scopeObjectType: "Object type",
    searchPlaceholder: "Search by display value or property",
    emptyInstances: "No queryable instances are available for this object type",
    primaryKeyRequired:
      "This object type has no business primary key; its system instance ID will be used for instance-level mounting.",
    target: "Mount target",
    instance: "Instance",
    identity: "Instance key",
    previewTitle: "Mount preview (not submitted)",
    previewSource: "Source data",
    previewTarget: "Target",
    previewRelation: "Relationship",
    previewSelectedRecords_one: "1 record will be mounted: {{records}}",
    previewSelectedRecords_other: "{{count}} records will be mounted: {{records}}",
    relationSemantics: "Mount relationship",
    mountKind: "Mount kind",
    mountReason: "Mount note",
    mountReasonPlaceholder: "For example: 2026 repair photo or equipment acceptance attachment",
    mountStatus: "Status",
    mountedCount: "Mounted to {{count}} targets",
    partialFailure:
      "{{success}} succeeded, {{failed}} failed: {{error}}. Failed targets remain selected so you can retry directly.",
    alreadyMounted: "Mounted",
    notMounted: "Not mounted",
    objectTypeAlreadyMounted: "This record is already mounted to the current object type",
    dataSelector: {
      mountData: "Mount data",
      title: "Mount data to {{target}}",
      description:
        "Select one or more ingested records and mount them to the current ontology target. Source files are linked, not copied, and remain previewable under related data.",
      instanceTarget: "Target instance: {{target}}",
      objectTypeTarget: "Target object type: {{target}}",
      spacePlaceholder: "Select a data space",
      datasetPlaceholder: "Select a dataset",
      recordSearchPlaceholder: "Search by file, source, or record content",
      record: "Data record",
      type: "Type",
      preview: "Preview",
      emptyRecords: "No mountable records are available in this dataset",
      noReadySpace: "No data space is currently available. Check the data space connection.",
      mountSelected: "Mount selected ({{count}})",
    },
    mounted: "Mounted to ontology object or instance",
    mediaEvidenceSynced: "Created or updated the Media Evidence ontology instance",
    mediaEvidenceSyncFailed:
      "The business mount succeeded, but syncing its Media Evidence instance failed: {{error}}",
    mediaEvidenceSync: "Retry media instance sync",
    mediaEvidenceStatus: "Media instance",
    mediaEvidenceStatusSynced: "Synced",
    mediaEvidenceStatusPartial: "Media instance created; relation pending",
    mediaEvidenceStatusFailed: "Sync failed",
    mediaEvidenceStatusNotApplicable: "Not needed",
    mediaEvidenceStatusDisabled: "Disabled",
    mediaEvidenceStatusDeleteFailed: "Delete sync failed",
    unmounted: "Ontology mount removed",
    cancel: "Cancel",
    confirm: "Mount",
    mountedInstances: "Mounted targets",
    noMountedInstances: "This record has not been mounted to an ontology object or instance",
    mountAction: "Mount to ontology",
    unmountAction: "Unmount",
    reconcileAction: "Check current-page relationships",
    reconciling: "Checking",
    reconcileResult:
      "Check complete: {{active}} active, {{stale}} stale, {{orphaned}} orphaned, {{missingAsset}} missing assets, {{skipped}} skipped",
    statusActive: "Active",
    statusStale: "Source missing",
    statusOrphaned: "Target missing",
    statusMissingAsset: "Asset missing",
    statusStaleHint:
      "The source record was deleted, invalidated, or no longer belongs to this dataset. Remount or remove this relationship.",
    statusOrphanedHint:
      "The target knowledge network, object type, or instance was deleted or its primary key changed.",
    statusMissingAssetHint:
      "The relationship exists, but the original object-storage asset is missing.",
    targetDisplay: "Instance display name",
    networkName: "Knowledge network",
    objectTypeName: "Object type",
    mountedAt: "Mounted at",
    mountOrigin: "Origin",
    origins: {
      manual: "Manual",
      auto: "Automatic",
      ai: "AI candidate",
    },
    kinds: {
      evidence: "Instance evidence",
      supporting_data: "Supporting data",
      source_attachment: "Source attachment",
      reference: "Reference material",
    },
  },
} as const;
