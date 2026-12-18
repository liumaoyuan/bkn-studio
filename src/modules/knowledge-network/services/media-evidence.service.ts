/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

import { instanceMountService } from "@/modules/knowledge-network/services/instance-mount.service";
import { buildMediaEvidencePreview } from "@/modules/knowledge-network/lib/media-evidence-preview";
import { formatSampleRowLabel } from "@/modules/knowledge-network/lib/object-type-instance-identity";
import { getKnowledgeNetworkObjectTypeDetail } from "@/modules/knowledge-network/services/knowledge-network.service";
import { getObjectTypeSampleData } from "@/modules/knowledge-network/services/object-type.service";

function canonicalIdentity(identity: Record<string, unknown>) {
  const canonicalValue = (value: unknown) => {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    if (value == null) return "";
    try {
      return JSON.stringify(value) ?? "";
    } catch {
      return "";
    }
  };
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(identity)
        .map(([key, value]) => [key, canonicalValue(value)] as const)
        .sort(([left], [right]) => left.localeCompare(right)),
    ),
  );
}

export async function loadMediaEvidencePreview(params: {
  networkId: string;
  networkName?: string;
  pageSize?: number;
}) {
  const page = await instanceMountService.listMediaEvidence({
    targetKnId: params.networkId,
    includeUnhealthy: true,
    pageSize: params.pageSize ?? 100,
  });
  const objectTypeIds = [
    ...new Set(
      page.items
        .map((mount) => mount.target_object_type_id)
        .filter((objectTypeId) => Boolean(objectTypeId)),
    ),
  ];
  const resolvedTypes = await Promise.all(
    objectTypeIds.map(async (objectTypeId) => {
      const detail = await getKnowledgeNetworkObjectTypeDetail(
        params.networkId,
        objectTypeId,
      ).catch(() => null);
      if (!detail) {
        return { detail: null, instances: new Map<string, string>(), objectTypeId };
      }
      const sample = await getObjectTypeSampleData(params.networkId, objectTypeId).catch(
        () => null,
      );
      const instances = new Map<string, string>();
      for (const row of sample?.rows ?? []) {
        if (detail.primaryKeys.length === 0) continue;
        const identity = Object.fromEntries(detail.primaryKeys.map((key) => [key, row[key] ?? ""]));
        if (Object.values(identity).some((value) => value === "")) continue;
        instances.set(
          canonicalIdentity(identity),
          formatSampleRowLabel(row, detail.primaryKeys, detail.displayKey),
        );
      }
      return { detail, instances, objectTypeId };
    }),
  );
  const typeResolution = new Map(
    resolvedTypes.map((item) => [
      item.objectTypeId,
      {
        name: item.detail?.name || "",
        instances: item.instances,
      },
    ]),
  );
  return buildMediaEvidencePreview(
    {
      ...page,
      items: page.items.map((mount) => {
        const resolved = typeResolution.get(mount.target_object_type_id);
        return {
          ...mount,
          target_instance_display:
            resolved?.instances.get(canonicalIdentity(mount.target_instance_key)) ||
            mount.target_instance_display,
          target_kn_name: mount.target_kn_name || params.networkName || "",
          target_object_type_name: mount.target_object_type_name || resolved?.name || "",
        };
      }),
    },
    params.networkName,
  );
}
