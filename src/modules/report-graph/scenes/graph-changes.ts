/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 */

import type { GraphEdge } from "@/modules/report-graph/types/report-graph";

export type GraphChangeMoment = {
  at: string;
  starts: number;
  ends: number;
};

export function graphChangeMoments(edges: GraphEdge[], limit = 24): GraphChangeMoment[] {
  const moments = new Map<string, GraphChangeMoment>();
  const add = (value: string | null | undefined, field: "starts" | "ends") => {
    if (!value) {
      return;
    }
    const moment = moments.get(value) ?? { at: value, starts: 0, ends: 0 };
    moment[field] += 1;
    moments.set(value, moment);
  };
  for (const edge of edges) {
    add(edge.valid_from ?? edge.occurred_at, "starts");
    add(edge.valid_to, "ends");
  }
  return [...moments.values()]
    .sort((left, right) => new Date(left.at).valueOf() - new Date(right.at).valueOf())
    .slice(0, limit);
}
