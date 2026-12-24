/**
 * Copyright (c) 2026 OpenBKN
 * SPDX-License-Identifier: LicenseRef-OpenBKN
 * Licensed under the OpenBKN License, a modified Apache 2.0 with Additional
 * Conditions. See LICENSE for the full text.
 */

const EDITABLE_GRAPH_SELECTOR = 'svg[data-testid="ontology-graph-editor"]';

/** 只取图谱画布，忽略工具栏按钮里的图标 SVG。 */
export function findCopilotGraphSvg(root: ParentNode | null | undefined): SVGSVGElement | null {
  return root?.querySelector<SVGSVGElement>(EDITABLE_GRAPH_SELECTOR) ?? null;
}
